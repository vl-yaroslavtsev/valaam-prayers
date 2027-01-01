import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import {
  activePageText,
  dismissTutorials,
  ensureWebViewReady,
  goToHomeRoot,
  openFavoriteByTitle,
  openMenuItem,
  openTab,
  setInputValue,
} from "../src/app.js";
import { openOfflineSettingsPage } from "../src/offlineHelpers.js";
import {
  connectionCountFor,
  formatAnalysis,
  maxConcurrentFor,
  startUsbPacketCapture,
  type CaptureAnalysis,
  type PacketCaptureHandle,
} from "../src/iosPacketCapture.js";
import {
  IOS_BUNDLE_ID,
  isBrowserStack,
  isIOS,
  sendNativeRpc,
  switchToNative,
  switchToWebView,
  tapCssPoint,
} from "../src/platform.js";

const TEXT_MODULES = ["molitvoslov", "liturgicalBooks", "spiritualLiterature"] as const;
const SIZE_MODULES = [
  "molitvoslov",
  "liturgicalBooks",
  "spiritualLiterature",
  "aboutMonastery",
  "calendar",
  "saints",
] as const;

function currentUdid(): string {
  const fromEnv = process.env.UDID?.trim();
  if (fromEnv) return fromEnv;
  const caps = (browser.capabilities || {}) as Record<string, unknown>;
  return String(caps["appium:udid"] || caps.udid || "").trim();
}

function isRealUsbIphone(): boolean {
  if (!isIOS() || isBrowserStack()) return false;
  if (process.env.IS_REAL_DEVICE === "true") return true;
  return /^00008[0-9A-Fa-f-]+$/.test(currentUdid());
}

function assertWebInspectorEnabled(udid: string): void {
  try {
    execFileSync("python3", ["-m", "pymobiledevice3", "webinspector", "opened-tabs", "--udid", udid], {
      encoding: "utf8",
      timeout: 20_000,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (err) {
    const text = String((err as { stderr?: string; message?: string }).stderr || (err as Error).message || err);
    if (/Web inspector is not enabled/i.test(text)) {
      throw new Error(
        "На iPhone выключен Веб-инспектор. Включите Настройки → Приложения → Safari → Дополнения → Веб-инспектор."
      );
    }
    throw err;
  }
}

async function moduleDownloaded(moduleId: string): Promise<boolean> {
  const info = await sendNativeRpc<{ downloaded?: boolean }>("download.getModuleInfo", { moduleId });
  return Boolean(info && info.downloaded);
}

async function deleteModuleIfDownloaded(moduleId: string): Promise<void> {
  if (!(await moduleDownloaded(moduleId))) return;
  await openOfflineSettingsPage();
  await browser.execute(function (id: string) {
    var row = document.querySelector('[data-module-id="' + id + '"]');
    var btn = row ? (row.querySelector(".offline-action") as HTMLElement | null) : null;
    if (btn) btn.click();
  }, moduleId);
  await browser.waitUntil(
    async () =>
      browser.execute(function () {
        var buttons = [].slice.call(document.querySelectorAll(".dialog-button, .dialog .button")) as HTMLElement[];
        return buttons.some(function (el) {
          return (el.innerText || "").trim() === "Удалить";
        });
      }),
    { timeout: 8000, timeoutMsg: `Диалог удаления ${moduleId} не открылся` }
  );
  await browser.execute(function () {
    var buttons = [].slice.call(document.querySelectorAll(".dialog-button, .dialog .button")) as HTMLElement[];
    var target = buttons.filter(function (el) {
      return (el.innerText || "").trim() === "Удалить";
    })[0];
    if (target) target.click();
  });
  await browser.waitUntil(async () => !(await moduleDownloaded(moduleId)), {
    timeout: 20_000,
    timeoutMsg: `Модуль ${moduleId} не удалился`,
  });
}

async function waitForModuleProgress(moduleId: string, timeoutMs = 90_000): Promise<void> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const progress = await sendNativeRpc<{ status?: string; downloadedBytes?: number }>("download.getProgress", {
      moduleId,
    });
    if (progress && (progress.status === "downloading" || progress.status === "completed")) {
      if (progress.status === "completed" || Number(progress.downloadedBytes || 0) > 0) return;
    }
    if (await moduleDownloaded(moduleId)) return;
    await browser.pause(800);
  }
  throw new Error(`Модуль ${moduleId} не начал скачиваться`);
}

async function cancelDownloads(): Promise<void> {
  for (const moduleId of TEXT_MODULES) {
    await sendNativeRpc("download.cancel", { moduleId }).catch(() => null);
  }
}

async function openSaintFromCalendar(): Promise<void> {
  await openTab("calendar");
  await browser.pause(600);
  await browser.execute(function () {
    var btns = [].slice.call(document.querySelectorAll("#view-calendar .navbar .button")) as HTMLElement[];
    if (btns[0]) btns[0].click();
  });
  await browser.pause(500);
  const dayPt = await browser.execute(function () {
    var card = document.querySelector("#view-calendar .calendar-month-card") as HTMLElement | null;
    if (!card) return null;
    var cr = card.getBoundingClientRect();
    var days = [].slice.call(
      card.querySelectorAll(".calendar-day:not(.calendar-day-next):not(.calendar-day-prev)")
    ) as HTMLElement[];
    var target = days.filter(function (e) {
      if ((e.innerText || "").trim() !== "19") return false;
      var r = e.getBoundingClientRect();
      return r.width > 0 && r.left >= cr.left - 2 && r.right <= cr.right + 2;
    })[0];
    if (!target) return null;
    var tr = target.getBoundingClientRect();
    return { x: tr.left + tr.width / 2, y: tr.top + tr.height / 2 };
  });
  assert.ok(dayPt, "День 19 должен быть виден в текущем месяце");
  await tapCssPoint(dayPt.x, dayPt.y);
  await browser.waitUntil(
    async () =>
      browser.execute(function () {
        return document.querySelectorAll("#view-calendar .swiper-slide-active a").length >= 3;
      }),
    { timeout: 15_000, timeoutMsg: "В дне календаря не появились ссылки" }
  );
  const opened = await browser.execute(function () {
    var links = [].slice.call(document.querySelectorAll("#view-calendar .swiper-slide-active a")) as HTMLAnchorElement[];
    var saint = links.filter(function (a) {
      return (a.getAttribute("href") || "").indexOf("/saints/") !== -1;
    })[0];
    if (!saint) return false;
    saint.click();
    return true;
  });
  assert.ok(opened, "На странице дня нет ссылки на святого");
  await browser.pause(1200);
  await dismissTutorials();
}

function namedDomainRows(analysis: CaptureAnalysis, role: "native" | "web") {
  return analysis.concurrency.filter(
    (row) => row.role === role && !row.domain.startsWith("ip:") && row.domain.includes("valaam.ru")
  );
}

describe("Одно HTTP/2-соединение на домен: нативка и веб", function () {
  this.timeout(720_000);

  let capture: PacketCaptureHandle | null = null;
  let analysis: CaptureAnalysis | null = null;

  before(async function () {
    if (!isRealUsbIphone()) {
      this.skip();
    }
    const udid = currentUdid();
    assert.ok(udid, "Для захвата пакетов нужен UDID реального iPhone");
    assertWebInspectorEnabled(udid);
    const dir = path.resolve(import.meta.dirname, "../artifacts", `connections-${Date.now()}`);
    capture = await startUsbPacketCapture(udid, dir);

    await switchToNative();
    await browser.terminateApp(IOS_BUNDLE_ID);
    await browser.pause(800);
    await browser.activateApp(IOS_BUNDLE_ID);
    await ensureWebViewReady();
    await browser.setTimeout({ script: 60_000 });
  });

  after(async () => {
    await cancelDownloads().catch(() => {});
    if (capture) {
      analysis = await capture.stop();
      capture = null;
    }
  });

  it("нативка: холодный старт, размеры разделов и параллельные загрузки", async () => {
    await openOfflineSettingsPage();
    for (const moduleId of SIZE_MODULES) {
      await sendNativeRpc("download.getSize", { moduleId });
    }

    for (const moduleId of TEXT_MODULES) {
      await deleteModuleIfDownloaded(moduleId);
    }
    for (const moduleId of TEXT_MODULES) {
      await sendNativeRpc("download.start", { moduleId });
    }
    for (const moduleId of TEXT_MODULES) {
      await waitForModuleProgress(moduleId);
    }
    await browser.pause(4000);
  });

  it("веб: молитвы, книги, поиск, календарь, святой, записки и настройки", async () => {
    await goToHomeRoot();
    await openFavoriteByTitle("молитвы утренние");
    await browser.pause(800);

    await openTab("prayers");
    await browser.pause(800);
    await openTab("books");
    await browser.pause(800);

    await openMenuItem("menu-search");
    await $(".tab-active .page-current.search-page").waitForExist({ timeout: 8000 });
    await setInputValue(
      ".tab-active .page-current.search-page input[type='search'], .tab-active .page-current.search-page .searchbar input",
      "Николай"
    );
    await browser.execute(function () {
      var form = document.querySelector(".tab-active .page-current.search-page form.searchbar") as HTMLFormElement | null;
      if (form) form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    });
    await browser.pause(1500);

    await openSaintFromCalendar();
    await browser.waitUntil(async () => (await activePageText()).length > 40, {
      timeout: 15_000,
      timeoutMsg: "Страница святого не открылась",
    });

    await openTab("rites");
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          var p = document.querySelector(".tab-active .page-current") as HTMLElement | null;
          if (!p) return false;
          if (p.querySelector(".rites-state[aria-busy='true']")) return false;
          return !!(p.querySelector(".rites-empty") || p.querySelector(".rites-items") || p.querySelector(".load-error"));
        }),
      { timeout: 25_000, timeoutMsg: "Записки не загрузились" }
    );

    await openMenuItem("menu-settings");
    await browser.pause(600);
    await openMenuItem("menu-about-monastery");
    await browser.waitUntil(async () => (await activePageText()).includes("Валаам"), {
      timeout: 15_000,
      timeoutMsg: "Раздел «О монастыре» не открылся",
    });
  });

  it("фон и возврат во время работы нативки и веба", async () => {
    await switchToNative();
    await browser.background(8);
    await browser.pause(1000);
    await ensureWebViewReady();
    await browser.setTimeout({ script: 60_000 });
    await openTab("calendar");
    await sendNativeRpc("download.getSize", { moduleId: "calendarIcons" });
    await browser.pause(2500);
  });

  it("нативка держит не больше одного соединения на домен", async () => {
    if (capture) {
      analysis = await capture.stop();
      capture = null;
    }
    assert.ok(analysis, "Захват пакетов не дал результат");
    const report = formatAnalysis(analysis);
    assert.ok(
      connectionCountFor(analysis, "native") > 0,
      `Нативка не открыла ни одного соединения к valaam.\n${report}`
    );
    const rows = namedDomainRows(analysis, "native");
    assert.ok(rows.length > 0, `У нативки нет соединений с известным доменом valaam.\n${report}`);
    for (const row of rows) {
      assert.equal(
        row.maxConcurrent,
        1,
        `Нативка открыла ${row.maxConcurrent} одновременных соединений к ${row.domain}.\n${report}`
      );
    }
    assert.equal(
      maxConcurrentFor(analysis, "native"),
      1,
      `Нативка держала больше одного соединения одновременно.\n${report}`
    );
  });

  it("веб держит не больше одного соединения на домен", async () => {
    if (capture) {
      analysis = await capture.stop();
      capture = null;
    }
    assert.ok(analysis, "Захват пакетов не дал результат");
    const report = formatAnalysis(analysis);
    assert.ok(connectionCountFor(analysis, "web") > 0, `WebView не открыл ни одного соединения к valaam.\n${report}`);
    const rows = namedDomainRows(analysis, "web");
    assert.ok(rows.length > 0, `У WebView нет соединений с известным доменом valaam.\n${report}`);
    for (const row of rows) {
      assert.equal(
        row.maxConcurrent,
        1,
        `Веб открыл ${row.maxConcurrent} одновременных соединений к ${row.domain}.\n${report}`
      );
    }
  });
});
