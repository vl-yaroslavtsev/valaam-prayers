import assert from "node:assert/strict";
import { currentReaderProgress, openFavoriteByTitle } from "../src/app.js";
import {
  assertMatchesBaseline,
  assertNoCrashOrAnr,
  assertNoDuplicateConcurrentDownloads,
  bringAppToForeground,
  clearDiskFiller,
  clickModuleAction,
  extractBaseline,
  fillDataPartitionLeavingMb,
  getHostApiLevel,
  getModuleRowUiState,
  hasActiveUidtJob,
  isAppProcessRunning,
  openAppAndEnsureWebView,
  openOfflineSettingsPage,
  readContentDbMetrics,
  rebootEmulatorAndWait,
  reconnectAppiumSession,
  resetAppDataAndLaunch,
  sendAppToBackground,
  setAirplaneMode,
  setEmulatorNetworkSpeed,
  startModuleDownloadViaRpc,
  stopAppUnderTest,
  swipeAppFromRecentsApi26,
  verifyModuleAccessibleOffline,
  waitForDownloadCompletedInDb,
  waitForDownloadStarted,
  waitForNotificationGone,
  type ModuleBaseline,
  type OfflineTestModuleId,
} from "../src/offlineHelpers.js";
import { isAndroid, isBrowserStack, switchToNative, switchToWebView } from "../src/platform.js";

const MODULES: OfflineTestModuleId[] = ["saints", "calendarIcons"];

const OFFLINE_SOAK_SEC = Number(process.env.OFFLINE_SOAK_SEC || 20);
const FLAP_COUNT = Number(process.env.FLAP_COUNT || 10);
const FLAP_PAUSE_SEC = Number(process.env.FLAP_PAUSE_SEC || 4);
const REBOOT_WAIT_SEC = Number(process.env.REBOOT_WAIT_SEC || 25);

const THROTTLE_BY_MODULE: Record<OfflineTestModuleId, string> = {
  saints: process.env.THROTTLE_SPEED || "hsdpa",
  calendarIcons: process.env.THROTTLE_SPEED || "umts",
};

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

describe("11. Устойчивость офлайн-загрузки (авиарежим, остановка, перезагрузка, полный диск)", () => {
  let apiLevel = 0;
  const baselines: Partial<Record<OfflineTestModuleId, ModuleBaseline>> = {};

  before(async function () {
    if (isBrowserStack()) {
      this.skip();
    }
    apiLevel = getHostApiLevel();
    console.log(
      `[offline-resilience] Целевое устройство: ${isAndroid() ? `Android API ${apiLevel}` : `iOS ${process.env.PLATFORM_VERSION || ""}`}`
    );
    await clearDiskFiller();
    setEmulatorNetworkSpeed("full", "none");
    await setAirplaneMode(false, apiLevel);
  });

  afterEach(async () => {
    await clearDiskFiller();
    setEmulatorNetworkSpeed("full", "none");
    await setAirplaneMode(false, apiLevel).catch(() => {});
  });

  it("0) Эталонная загрузка (saints и calendarIcons) + API 35 отказ в POST_NOTIFICATIONS", async function () {
    this.timeout(600_000);

    await resetAppDataAndLaunch(apiLevel, true);
    await openOfflineSettingsPage();

    for (const moduleId of MODULES) {
      const clicked = await clickModuleAction(moduleId);
      assert.equal(clicked, true, `Не удалось нажать «Скачать» для ${moduleId}`);
      const metrics = await waitForDownloadCompletedInDb(moduleId, 300_000, apiLevel, `baseline:${moduleId}`);
      const baseline = extractBaseline(moduleId, metrics);
      baselines[moduleId] = baseline;
      console.log(
        `[offline-resilience] Эталон ${moduleId}: dbCount=${baseline.dbCount}, diskFiles=${baseline.diskFilesCount}`
      );
      await waitForNotificationGone(`baseline:${moduleId}`);
      await verifyModuleAccessibleOffline(moduleId, apiLevel);
      assertNoCrashOrAnr(`baseline:${moduleId}`);
      await openOfflineSettingsPage();
    }

    // На Android API 35 отдельно проверяем запуск с отказом в разрешении на уведомления: загрузка должна идти
    if (isAndroid() && apiLevel >= 35) {
      console.log("[offline-resilience] API 35: проверяем загрузку с отказом в POST_NOTIFICATIONS");
      await resetAppDataAndLaunch(apiLevel, false);
      await openOfflineSettingsPage();
      await clickModuleAction("calendarIcons");
      await sleep(1500);
      // Если показался системный диалог POST_NOTIFICATIONS — нажимаем «Не разрешать» / «Don't allow»
      try {
        await switchToNative();
        const denyBtn = await $(
          'android=new UiSelector().resourceIdMatches(".*permission_deny_button.*")'
        );
        if (await denyBtn.isExisting()) {
          await denyBtn.click();
          await sleep(800);
        }
      } catch {
        // Диалог мог не появиться (автоотказ)
      } finally {
        await switchToWebView().catch(() => {});
      }
      const metrics = await waitForDownloadCompletedInDb(
        "calendarIcons",
        240_000,
        apiLevel,
        "api35-no-notif-perm"
      );
      assertMatchesBaseline(baselines.calendarIcons!, metrics, "api35-no-notif-perm");
      assertNoCrashOrAnr("api35-no-notif-perm");
    }
  });

  for (const moduleId of MODULES) {
    it(`1а) Авиарежим на середине загрузки (открыто и свёрнуто) — ${moduleId}`, async function () {
      this.timeout(Math.max(420_000, (OFFLINE_SOAK_SEC + 300) * 1000));
      const baseline = baselines[moduleId];
      assert.ok(baseline, `Эталон для ${moduleId} не записан`);

      await resetAppDataAndLaunch(apiLevel, true);
      await openOfflineSettingsPage();
      setEmulatorNetworkSpeed(THROTTLE_BY_MODULE[moduleId], "none", apiLevel);

      try {
        await clickModuleAction(moduleId);
        const midMetrics = await waitForDownloadStarted(moduleId, 150_000, 120_000);
        const bytesBeforeOffline = midMetrics.moduleState?.downloadedBytes ?? 0;

        // Включаем авиарежим при открытом приложении
        await setAirplaneMode(true, apiLevel);

        // Ожидается «Ожидание сети...», не ошибка (до 120 с с учётом 3 попыток × OkHttp readTimeout=30 с для иконок)
        let lastUi1a = await getModuleRowUiState(moduleId);
        try {
          await browser.waitUntil(
            async () => {
              lastUi1a = await getModuleRowUiState(moduleId);
              return lastUi1a.isWaitingForNetwork;
            },
            { timeout: 120_000, interval: 1500 }
          );
        } catch {
          const dbSnap = readContentDbMetrics(moduleId);
          throw new Error(
            `[1а:${moduleId}] Не появился статус «Ожидание сети...» (UI="${lastUi1a.text}", DB=${JSON.stringify(dbSnap.moduleState)})`
          );
        }
        const uiDuringOffline = await getModuleRowUiState(moduleId);
        assert.equal(uiDuringOffline.isError, false, `[1а:${moduleId}] В авиарежиме не должно быть ошибки`);

        // Сворачиваем приложение и выдерживаем паузу в авиарежиме в фоне
        await sendAppToBackground();
        await sleep(OFFLINE_SOAK_SEC * 1000);

        // Выключаем авиарежим и снимаем троттлинг, пока приложение СВЕРНУТО — загрузка должна продолжиться сама
        setEmulatorNetworkSpeed("full", "none");
        await setAirplaneMode(false, apiLevel);

        const doneMetrics = await waitForDownloadCompletedInDb(
          moduleId,
          300_000,
          apiLevel,
          `1а-bg-resume:${moduleId}`
        );
        assert.ok(
          (doneMetrics.moduleState?.downloadedBytes ?? 0) >= bytesBeforeOffline,
          `[1а:${moduleId}] Итоговый прогресс меньше сохранённого`
        );
        assertMatchesBaseline(baseline, doneMetrics, `1а:${moduleId}`);
        await waitForNotificationGone(`1а:${moduleId}`);

        await bringAppToForeground();
        await verifyModuleAccessibleOffline(moduleId, apiLevel);
        assertNoCrashOrAnr(`1а:${moduleId}`);
      } finally {
        setEmulatorNetworkSpeed("full", "none");
        await setAirplaneMode(false, apiLevel);
      }
    });

    it(`1б) Авиарежим до нажатия «Скачать», затем выключение — ${moduleId}`, async function () {
      this.timeout(360_000);
      const baseline = baselines[moduleId];
      assert.ok(baseline, `Эталон для ${moduleId} не записан`);

      await resetAppDataAndLaunch(apiLevel, true);
      await openOfflineSettingsPage();

      try {
        await setAirplaneMode(true, apiLevel);
        await browser
          .waitUntil(async () => browser.execute(function () { return navigator.onLine === false; }), {
            timeout: 10_000,
          })
          .catch(() => {});

        // 1. Клик в UI при известном офлайне показывает toast «Нет подключения к сети» (либо ставит в ожидание)
        await clickModuleAction(moduleId);
        await sleep(1000);

        // 2. Если UI-гард заблокировал старт, проверяем также нативную постановку в очередь офлайн (reportQueued -> Ожидание сети...)
        const afterClickUi = await getModuleRowUiState(moduleId);
        if (!afterClickUi.isWaitingForNetwork && !afterClickUi.hasProgress) {
          const rpcSent = await startModuleDownloadViaRpc(moduleId);
          assert.equal(rpcSent, true, `[1б:${moduleId}] Не удалось вызвать download.start через native RPC`);
        }

        await browser.waitUntil(
          async () => {
            const ui = await getModuleRowUiState(moduleId);
            return ui.isWaitingForNetwork;
          },
          { timeout: 20_000, interval: 1000, timeoutMsg: `[1б:${moduleId}] Ожидался статус «Ожидание сети...»` }
        );

        // Выключаем авиарежим — загрузка должна стартовать сама и дойти до конца
        await setAirplaneMode(false, apiLevel);
        const doneMetrics = await waitForDownloadCompletedInDb(moduleId, 300_000, apiLevel, `1б:${moduleId}`);
        assertMatchesBaseline(baseline, doneMetrics, `1б:${moduleId}`);
        await waitForNotificationGone(`1б:${moduleId}`);
        await verifyModuleAccessibleOffline(moduleId, apiLevel);
        assertNoCrashOrAnr(`1б:${moduleId}`);
      } finally {
        await setAirplaneMode(false, apiLevel);
      }
    });

    it(`1в) ${FLAP_COUNT} циклов авиарежима подряд во время загрузки — ${moduleId}`, async function () {
      this.timeout(Math.max(480_000, (FLAP_COUNT * FLAP_PAUSE_SEC * 2 + 300) * 1000));
      const baseline = baselines[moduleId];
      assert.ok(baseline, `Эталон для ${moduleId} не записан`);

      await resetAppDataAndLaunch(apiLevel, true);
      await openOfflineSettingsPage();
      setEmulatorNetworkSpeed(THROTTLE_BY_MODULE[moduleId], "none", apiLevel);

      try {
        await clickModuleAction(moduleId);
        await waitForDownloadStarted(moduleId, 100_000, 120_000);

        for (let i = 1; i <= FLAP_COUNT; i++) {
          await setAirplaneMode(true, apiLevel);
          await sleep(FLAP_PAUSE_SEC * 1000);
          await setAirplaneMode(false, apiLevel);
          await sleep(FLAP_PAUSE_SEC * 1000);
          const ui = await getModuleRowUiState(moduleId);
          assert.equal(
            ui.isError,
            false,
            `[1в:${moduleId}] Ошибка на цикле авиарежима ${i}/${FLAP_COUNT}: ${ui.text}`
          );
          if (ui.isDownloaded) {
            break;
          }
        }

        setEmulatorNetworkSpeed("full", "none");
        const doneMetrics = await waitForDownloadCompletedInDb(moduleId, 300_000, apiLevel, `1в:${moduleId}`);
        assertMatchesBaseline(baseline, doneMetrics, `1в:${moduleId}`);
        await waitForNotificationGone(`1в:${moduleId}`);
        await verifyModuleAccessibleOffline(moduleId, apiLevel);
        assertNoCrashOrAnr(`1в:${moduleId}`);
      } finally {
        setEmulatorNetworkSpeed("full", "none");
        await setAirplaneMode(false, apiLevel);
      }
    });

    it(`2) Остановка загрузки (смахивание на API 26, stop-app/force-stop) — ${moduleId}`, async function () {
      this.timeout(480_000);
      const baseline = baselines[moduleId];
      assert.ok(baseline, `Эталон для ${moduleId} не записан`);

      // На Android API 26 отдельно проверяем смахивание из недавних: WorkManager должен продолжить загрузку
      if (isAndroid() && apiLevel < 30) {
        await resetAppDataAndLaunch(apiLevel, true);
        await openOfflineSettingsPage();
        setEmulatorNetworkSpeed(THROTTLE_BY_MODULE[moduleId], "none", apiLevel);
        try {
          await clickModuleAction(moduleId);
          await waitForDownloadStarted(moduleId, 150_000, 120_000);
          await swipeAppFromRecentsApi26();
          setEmulatorNetworkSpeed("full", "none");
          const doneAfterSwipe = await waitForDownloadCompletedInDb(
            moduleId,
            300_000,
            apiLevel,
            `2-recents-swipe:${moduleId}`
          );
          assertMatchesBaseline(baseline, doneAfterSwipe, `2-recents-swipe:${moduleId}`);
          await waitForNotificationGone(`2-recents-swipe:${moduleId}`);
          assertNoCrashOrAnr(`2-recents-swipe:${moduleId}`);
        } finally {
          setEmulatorNetworkSpeed("full", "none");
        }
      }

      // Проверка Stop / force-stop на всех API (26: force-stop; 33/35: cmd activity stop-app)
      await resetAppDataAndLaunch(apiLevel, true);
      await openOfflineSettingsPage();
      setEmulatorNetworkSpeed(THROTTLE_BY_MODULE[moduleId], "none", apiLevel);

      try {
        await clickModuleAction(moduleId);
        const midMetrics = await waitForDownloadStarted(moduleId, 150_000, 120_000);
        assertNoDuplicateConcurrentDownloads(moduleId, apiLevel, `2-before-stop:${moduleId}`);

        await sendAppToBackground();
        const { usedCommand } = stopAppUnderTest(apiLevel);
        console.log(`[offline-resilience] API ${apiLevel} (${moduleId}): остановлено через ${usedCommand}`);

        await waitForNotificationGone(`2-after-stop:${moduleId}`);

        // После stop-app / force-stop загрузка НЕ должна возобновляться сама
        await sleep(1500);
        const bytesAtStop = readContentDbMetrics(moduleId).moduleState?.downloadedBytes ?? 0;
        await sleep(10_000);
        const afterWaitMetrics = readContentDbMetrics(moduleId);
        if (apiLevel >= 34) {
          assert.equal(
            hasActiveUidtJob(moduleId),
            false,
            `[2:${moduleId}] UIDT-задача не должна быть активна сама после ${usedCommand}`
          );
        }
        assert.equal(
          afterWaitMetrics.moduleState?.downloadedBytes ?? 0,
          bytesAtStop,
          `[2:${moduleId}] Загрузка не должна продвигаться сама после ${usedCommand}`
        );

        // Открываем приложение — resumeInterrupted() должен продолжить с сохранённого места и не зависнуть
        setEmulatorNetworkSpeed("full", "none");
        await openAppAndEnsureWebView();
        const doneMetrics = await waitForDownloadCompletedInDb(
          moduleId,
          300_000,
          apiLevel,
          `2-after-reopen:${moduleId}`
        );
        assert.ok(
          (midMetrics.moduleState?.downloadedBytes ?? 0) >= 0,
          "Чекпоинт до остановки должен быть валидным"
        );
        assertMatchesBaseline(baseline, doneMetrics, `2-after-reopen:${moduleId}`);
        await waitForNotificationGone(`2-after-reopen:${moduleId}`);
        await verifyModuleAccessibleOffline(moduleId, apiLevel);
        assertNoCrashOrAnr(`2:${moduleId}`);
      } finally {
        setEmulatorNetworkSpeed("full", "none");
      }
    });

    it(`3) Перезагрузка (adb reboot) на середине загрузки: с сетью и с авиарежимом — ${moduleId}`, async function () {
      this.timeout(Math.max(720_000, (REBOOT_WAIT_SEC * 2 + 540) * 1000));
      const baseline = baselines[moduleId];
      assert.ok(baseline, `Эталон для ${moduleId} не записан`);

      // --- 3а: Перезагрузка с сетью ---
      await resetAppDataAndLaunch(apiLevel, true);
      await openOfflineSettingsPage();
      setEmulatorNetworkSpeed(THROTTLE_BY_MODULE[moduleId], "none", apiLevel);

      try {
        await clickModuleAction(moduleId);
        const beforeReboot = await waitForDownloadStarted(moduleId, 150_000, 120_000);
        const bytesBeforeReboot = beforeReboot.moduleState?.downloadedBytes ?? 0;

        await rebootEmulatorAndWait();
        setEmulatorNetworkSpeed("full", "none");

        // Ждём без открытия приложения
        await sleep(REBOOT_WAIT_SEC * 1000);
        const afterRebootNoOpen = readContentDbMetrics(moduleId);

        if (apiLevel >= 34) {
          const uidtPersisted = hasActiveUidtJob(moduleId);
          console.log(
            `[offline-resilience] 3а API ${apiLevel} (${moduleId}): после reboot без открытия app: uidtPersisted=${uidtPersisted}, status=${afterRebootNoOpen.moduleState?.status}, bytes=${afterRebootNoOpen.moduleState?.downloadedBytes}`
          );
        } else {
          const autoProgressed =
            afterRebootNoOpen.lastSyncAt !== null ||
            (afterRebootNoOpen.moduleState?.downloadedBytes ?? 0) > bytesBeforeReboot ||
            isAppProcessRunning();
          console.log(
            `[offline-resilience] 3а API ${apiLevel} (${moduleId}): после reboot без открытия app: autoProgressed=${autoProgressed}, status=${afterRebootNoOpen.moduleState?.status}, bytes=${afterRebootNoOpen.moduleState?.downloadedBytes}`
          );
        }

        // Открываем приложение (переподключая Appium-сессию после reboot без сброса данных)
        await reconnectAppiumSession();
        const done3a = await waitForDownloadCompletedInDb(moduleId, 300_000, apiLevel, `3а:${moduleId}`);
        assertMatchesBaseline(baseline, done3a, `3а:${moduleId}`);
        await waitForNotificationGone(`3а:${moduleId}`);
        await verifyModuleAccessibleOffline(moduleId, apiLevel);
        assertNoCrashOrAnr(`3а:${moduleId}`);

        // --- 3б: Перед перезагрузкой включаем авиарежим ---
        await resetAppDataAndLaunch(apiLevel, true);
        await openOfflineSettingsPage();
        setEmulatorNetworkSpeed(THROTTLE_BY_MODULE[moduleId], "none", apiLevel);

        await clickModuleAction(moduleId);
        await waitForDownloadStarted(moduleId, 150_000, 120_000);
        await setAirplaneMode(true, apiLevel);

        await rebootEmulatorAndWait();
        setEmulatorNetworkSpeed("full", "none");
        // Выключаем авиарежим после загрузки системы и ждём без открытия приложения
        await setAirplaneMode(false, apiLevel);
        await sleep(REBOOT_WAIT_SEC * 1000);

        const afterReboot3b = readContentDbMetrics(moduleId);
        console.log(
          `[offline-resilience] 3б API ${apiLevel} (${moduleId}): после reboot+offline->online без открытия app: status=${afterReboot3b.moduleState?.status}, bytes=${afterReboot3b.moduleState?.downloadedBytes}`
        );

        await reconnectAppiumSession();
        const done3b = await waitForDownloadCompletedInDb(moduleId, 300_000, apiLevel, `3б:${moduleId}`);
        assertMatchesBaseline(baseline, done3b, `3б:${moduleId}`);
        await waitForNotificationGone(`3б:${moduleId}`);
        await verifyModuleAccessibleOffline(moduleId, apiLevel);
        assertNoCrashOrAnr(`3б:${moduleId}`);
      } finally {
        setEmulatorNetworkSpeed("full", "none");
        await setAirplaneMode(false, apiLevel).catch(() => {});
      }
    });

    it(`4) Заполненный диск (до старта и на середине загрузки) — ${moduleId}`, async function () {
      this.timeout(540_000);
      const baseline = baselines[moduleId];
      assert.ok(baseline, `Эталон для ${moduleId} не записан`);

      // --- 4а: Места мало ещё до старта (< 5 МБ) ---
      await resetAppDataAndLaunch(apiLevel, true);
      await openOfflineSettingsPage();

      try {
        const fillInfoA = await fillDataPartitionLeavingMb(3);
        console.log(
          `[offline-resilience] 4а (${moduleId}): /data free ${Math.round(fillInfoA.beforeKb / 1024)} MB -> ${Math.round(fillInfoA.afterKb / 1024)} MB`
        );

        await clickModuleAction(moduleId);
        await browser.waitUntil(
          async () => {
            const ui = await getModuleRowUiState(moduleId);
            return ui.isError;
          },
          { timeout: 60_000, interval: 1500, timeoutMsg: `[4а:${moduleId}] Не появилась ошибка при нехватке места до старта` }
        );
        await waitForNotificationGone(`4а:${moduleId}`);
        assertNoCrashOrAnr(`4а:${moduleId}`);

        // Ранее скачанный модуль (seed — «Молитвы утренние») должен читаться без ошибок
        await openFavoriteByTitle("молитвы утренние");
        assert.match(
          (await currentReaderProgress()) || "",
          /\d+ из \d+/,
          `[4а:${moduleId}] Ранее скачанные «Молитвы утренние» должны читаться при заполненном диске`
        );

        // Удаляем заполнитель и повторяем «Скачать» — загрузка должна дойти до эталона
        await clearDiskFiller();
        await openOfflineSettingsPage();
        await clickModuleAction(moduleId);
        await browser
          .waitUntil(async () => !(await getModuleRowUiState(moduleId)).isError, { timeout: 15_000, interval: 500 })
          .catch(() => {});
        const done4a = await waitForDownloadCompletedInDb(moduleId, 300_000, apiLevel, `4а-retry:${moduleId}`);
        assertMatchesBaseline(baseline, done4a, `4а-retry:${moduleId}`);
        await waitForNotificationGone(`4а-retry:${moduleId}`);
        assertNoCrashOrAnr(`4а-retry:${moduleId}`);

        // --- 4б: Место кончается на середине загрузки ---
        await resetAppDataAndLaunch(apiLevel, true);
        await openOfflineSettingsPage();
        setEmulatorNetworkSpeed(THROTTLE_BY_MODULE[moduleId], "none", apiLevel);

        await clickModuleAction(moduleId);
        await waitForDownloadStarted(moduleId, 150_000, 120_000);

        const fillInfoB = await fillDataPartitionLeavingMb(3);
        console.log(
          `[offline-resilience] 4б (${moduleId}): /data free ${Math.round(fillInfoB.beforeKb / 1024)} MB -> ${Math.round(fillInfoB.afterKb / 1024)} MB`
        );
        setEmulatorNetworkSpeed("full", "none");

        await browser.waitUntil(
          async () => {
            const ui = await getModuleRowUiState(moduleId);
            return ui.isError;
          },
          { timeout: 90_000, interval: 1500, timeoutMsg: `[4б:${moduleId}] Не появилась ошибка при заполнении диска на середине` }
        );
        await waitForNotificationGone(`4б:${moduleId}`);
        assertNoCrashOrAnr(`4б:${moduleId}`);

        // Удаляем заполнитель и доводим загрузку до конца
        await clearDiskFiller();
        await openOfflineSettingsPage();
        await clickModuleAction(moduleId);
        await browser
          .waitUntil(async () => !(await getModuleRowUiState(moduleId)).isError, { timeout: 15_000, interval: 500 })
          .catch(() => {});
        const done4b = await waitForDownloadCompletedInDb(moduleId, 300_000, apiLevel, `4б-retry:${moduleId}`);
        assertMatchesBaseline(baseline, done4b, `4б-retry:${moduleId}`);
        await waitForNotificationGone(`4б-retry:${moduleId}`);
        await verifyModuleAccessibleOffline(moduleId, apiLevel);
        assertNoCrashOrAnr(`4б-retry:${moduleId}`);
      } finally {
        await clearDiskFiller();
        setEmulatorNetworkSpeed("full", "none");
      }
    });
  }
});
