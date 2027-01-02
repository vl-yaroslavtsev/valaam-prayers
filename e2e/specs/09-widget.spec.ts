import assert from "node:assert/strict";
import zlib from "node:zlib";
import { activePageText, ensureWebViewReady } from "../src/app.js";
import {
  APP_PACKAGE,
  getAndroidApiLevel,
  getIOSVersionMajor,
  IOS_BUNDLE_ID,
  isAndroid,
  isIOS,
  setOffline,
  switchToNative,
  switchToWebView,
} from "../src/platform.js";

const ID = (name: string) => `${APP_PACKAGE}:id/${name}`;

interface Rect {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Декодирует 8-битный non-interlaced PNG (RGB/RGBA, стандарт Android screencap)
 * и возвращает медианную яркость (0..255) во внутренней области прямоугольника `rect`
 * (с отступом 15% от краёв, чтобы не захватывать скругления рамки).
 */
function measureRegionMedianLuminance(pngBuffer: Buffer, rect: Rect): number {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  if (!pngBuffer.subarray(0, 8).equals(sig)) {
    throw new Error("Screenshot is not a valid PNG");
  }

  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idatChunks: Buffer[] = [];

  let offset = 8;
  while (offset + 8 <= pngBuffer.length) {
    const length = pngBuffer.readUInt32BE(offset);
    const type = pngBuffer.toString("ascii", offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (type === "IHDR") {
      width = pngBuffer.readUInt32BE(dataStart);
      height = pngBuffer.readUInt32BE(dataStart + 4);
      bitDepth = pngBuffer[dataStart + 8];
      colorType = pngBuffer[dataStart + 9];
    } else if (type === "IDAT") {
      idatChunks.push(pngBuffer.subarray(dataStart, dataEnd));
    } else if (type === "IEND") {
      break;
    }
    offset = dataEnd + 4;
  }

  if (bitDepth !== 8 || (colorType !== 2 && colorType !== 6)) {
    throw new Error(`Unsupported PNG format: bitDepth=${bitDepth}, colorType=${colorType}`);
  }

  const bpp = colorType === 6 ? 4 : 3;
  const stride = width * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idatChunks));
  const recon = Buffer.alloc(height * stride);

  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    const srcOff = y * (stride + 1) + 1;
    const dstOff = y * stride;
    for (let x = 0; x < stride; x++) {
      const byte = raw[srcOff + x];
      const a = x >= bpp ? recon[dstOff + x - bpp] : 0;
      const b = y > 0 ? recon[dstOff - stride + x] : 0;
      const c = x >= bpp && y > 0 ? recon[dstOff - stride + x - bpp] : 0;
      let val = byte;
      if (filter === 1) {
        val = (byte + a) & 0xff;
      } else if (filter === 2) {
        val = (byte + b) & 0xff;
      } else if (filter === 3) {
        val = (byte + ((a + b) >> 1)) & 0xff;
      } else if (filter === 4) {
        const p = a + b - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - b);
        const pc = Math.abs(p - c);
        const pr = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
        val = (byte + pr) & 0xff;
      }
      recon[dstOff + x] = val;
    }
  }

  const insetX = Math.round((rect.right - rect.left) * 0.15);
  const insetY = Math.round((rect.bottom - rect.top) * 0.15);
  const x0 = Math.max(0, Math.min(width - 1, rect.left + insetX));
  const x1 = Math.max(x0 + 1, Math.min(width, rect.right - insetX));
  const y0 = Math.max(0, Math.min(height - 1, rect.top + insetY));
  const y1 = Math.max(y0 + 1, Math.min(height, rect.bottom - insetY));

  const lumas: number[] = [];
  const stepX = Math.max(1, Math.floor((x1 - x0) / 40));
  const stepY = Math.max(1, Math.floor((y1 - y0) / 40));
  for (let y = y0; y < y1; y += stepY) {
    const rowOff = y * stride;
    for (let x = x0; x < x1; x += stepX) {
      const px = rowOff + x * bpp;
      const r = recon[px];
      const g = recon[px + 1];
      const b = recon[px + 2];
      lumas.push(0.299 * r + 0.587 * g + 0.114 * b);
    }
  }
  lumas.sort((a, b) => a - b);
  return lumas.length > 0 ? lumas[Math.floor(lumas.length / 2)] : 0;
}

async function getElementRect(el: {
  getLocation: () => Promise<{ x: number; y: number }>;
  getSize: () => Promise<{ width: number; height: number }>;
}): Promise<Rect> {
  const loc = await el.getLocation();
  const size = await el.getSize();
  return {
    left: Math.round(loc.x),
    top: Math.round(loc.y),
    right: Math.round(loc.x + size.width),
    bottom: Math.round(loc.y + size.height),
  };
}

async function swipeHomeLeft(): Promise<void> {
  const { width, height } = await browser.getWindowSize();
  await browser.performActions([
    {
      type: "pointer",
      id: "finger1",
      parameters: { pointerType: "touch" },
      actions: [
        { type: "pointerMove", duration: 0, x: Math.round(width * 0.85), y: Math.round(height * 0.5) },
        { type: "pointerDown", button: 0 },
        { type: "pause", duration: 100 },
        { type: "pointerMove", duration: 350, x: Math.round(width * 0.15), y: Math.round(height * 0.5) },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
  await browser.pause(600);
}

async function goToHomeAndFindLargeWidget(): Promise<void> {
  await switchToNative();
  // KEYCODE_HOME = 3
  await browser.pressKeyCode(3);
  await browser.pause(1000);

  const daySel = `android=new UiSelector().resourceId("${ID("day_of_month")}")`;
  const saintsSel = `android=new UiSelector().resourceId("${ID("saints_container")}")`;

  for (let page = 0; page < 4; page++) {
    const dayEl = await $(daySel);
    const saintsEl = await $(saintsSel);
    if ((await dayEl.isExisting()) && (await saintsEl.isExisting())) {
      return;
    }
    await swipeHomeLeft();
  }
  throw new Error("Большой виджет календаря не найден на рабочем столе лаунчера");
}

async function ensureLargeWidgetPinned(): Promise<void> {
  await ensureWebViewReady();
  const existing = await browser.execute(function () {
    var h = (window as any).androidJsHandler;
    return h && typeof h.debugGetPinnedWidgetCount === "function" ? h.debugGetPinnedWidgetCount("large") : -1;
  });
  assert.ok(existing >= 0, "debugGetPinnedWidgetCount недоступен (требуется свежий app-debug.apk)");
  if (existing > 0) return;

  const requested = await browser.execute(function () {
    var h = (window as any).androidJsHandler;
    return h && typeof h.debugRequestPinWidget === "function" ? h.debugRequestPinWidget("large") : false;
  });
  assert.equal(requested, true, "Лаунчер не поддерживает AppWidgetManager.requestPinAppWidget");

  await switchToNative();
  const confirmSelectors = [
    'android=new UiSelector().className("android.widget.Button").textMatches("(?i)^(Add automatically|Add to Home screen|Add|Добавить автоматически|Добавить)$")',
    'android=new UiSelector().className("android.widget.Button").textContains("Add")',
    'android=new UiSelector().className("android.widget.Button").textContains("Добавить")',
    'android=new UiSelector().resourceId("android:id/button1")',
  ];

  let confirmed = false;
  await browser.waitUntil(
    async () => {
      for (const sel of confirmSelectors) {
        const btn = await $(sel);
        if (await btn.isExisting()) {
          await btn.click();
          confirmed = true;
          return true;
        }
      }
      return false;
    },
    { timeout: 12_000, timeoutMsg: "Системный диалог добавления виджета не появился" }
  );
  assert.equal(confirmed, true);
  await browser.pause(2000);

  // Возвращаемся в приложение, чтобы убедиться, что виджет зарегистрирован
  await browser.activateApp(APP_PACKAGE);
  await browser.pause(1000);
  await switchToWebView();
  await browser.waitUntil(
    async () =>
      browser.execute(function () {
        var h = (window as any).androidJsHandler;
        return h && typeof h.debugGetPinnedWidgetCount === "function" ? h.debugGetPinnedWidgetCount("large") > 0 : false;
      }),
    { timeout: 15_000, timeoutMsg: "Большой виджет не появился в AppWidgetManager после подтверждения" }
  );
}

async function goToIosHomeAndFindWidget() {
  await switchToNative();
  await browser.execute("mobile: pressButton", { name: "home" });
  await browser.pause(1000);

  const widgetPred =
    '-ios predicate string:label CONTAINS[c] "по старому стилю" OR label CONTAINS[c] "Валаам" OR name CONTAINS[c] "ValaamWidget"';
  for (let page = 0; page < 4; page++) {
    const el = await $(widgetPred);
    if (await el.isExisting()) {
      return el;
    }
    await swipeHomeLeft();
  }
  return null;
}

describe("37–39. Виджет календаря (Large)", () => {
  before(async function () {
    if (isIOS()) {
      const major = getIOSVersionMajor();
      if (major > 0 && major < 17) {
        this.skip();
      }
    }
    await ensureWebViewReady();
  });

  after(async () => {
    await setOffline(false).catch(() => {});
    const appId = isAndroid() ? APP_PACKAGE : IOS_BUNDLE_ID;
    await browser.activateApp(appId).catch(() => {});
    await switchToWebView().catch(() => {});
  });

  it("37) Виджет (Large): добавление на рабочий стол, отображение из seed без сети, переключение дней и открытие дня", async function () {
    if (isIOS()) {
      await setOffline(true);
      try {
        const widgetEl = await goToIosHomeAndFindWidget();
        if (!widgetEl) {
          console.log(
            "[widget-ios] Виджет «Валаам» не закреплён на домашнем экране симулятора — пропускаю (добавьте Large-виджет вручную один раз на симулятор)."
          );
          this.skip();
        }
        await widgetEl.click();
        await browser.pause(2000);
        await switchToWebView();
        const txt = await activePageText();
        assert.ok(txt.length > 80, "После тапа по iOS-виджету приложение должно открыть календарь дня");
      } finally {
        await setOffline(false).catch(() => {});
      }
      return;
    }
    await ensureLargeWidgetPinned();

    await setOffline(true);
    try {
      await goToHomeAndFindLargeWidget();

      const dayEl = await $(`android=new UiSelector().resourceId("${ID("day_of_month")}")`);
      const fullDateEl = await $(`android=new UiSelector().resourceId("${ID("full_date")}")`);
      const nextBtn = await $(`android=new UiSelector().resourceId("${ID("slider_next")}")`);
      const prevBtn = await $(`android=new UiSelector().resourceId("${ID("slider_prev")}")`);
      const todayBtnSel = `android=new UiSelector().resourceId("${ID("button_today")}")`;

      // Ждём заполнения данных из seed (не скелетон)
      await browser.waitUntil(
        async () => {
          const d = (await dayEl.getText().catch(() => "")).trim();
          return /^\d{1,2}$/.test(d);
        },
        { timeout: 15_000, timeoutMsg: "Виджет не отобразил число месяца из seed без сети" }
      );

      const initialDay = (await dayEl.getText()).trim();
      const initialFullDate = (await fullDateEl.getText()).trim();
      assert.ok(initialFullDate.length > 3, `Ожидалась дата в full_date, получено: "${initialFullDate}"`);

      const saintTexts = await $$(`android=new UiSelector().resourceId("${ID("saint_text")}")`);
      assert.ok((await saintTexts.length) > 0, "В нижнем блоке большого виджета должны отображаться святые");

      // Перелистываем на следующий день -> число меняется, появляется кнопка «Сегодня»
      // На реальном устройстве с уже закреплённым виджетом после pm clear (noReset: false)
      // WidgetSeedManager может ещё дописывать seed-дни в Room БД — при необходимости повторяем тап.
      await nextBtn.click();
      await browser.waitUntil(
        async () => {
          const d = (await dayEl.getText().catch(() => "")).trim();
          if (d.length > 0 && d !== initialDay) return true;
          await nextBtn.click().catch(() => {});
          return false;
        },
        {
          timeout: 25_000,
          interval: 2500,
          timeoutMsg: "Кнопка «Следующий день» на виджете не переключила дату без сети",
        }
      );
      const nextDay = (await dayEl.getText()).trim();
      const todayBtn = await $(todayBtnSel);
      assert.equal(await todayBtn.isExisting(), true, "После смены дня должна появиться кнопка «Сегодня»");

      // Возвращаемся на сегодня через кнопку «Сегодня»
      await todayBtn.click();
      await browser.waitUntil(
        async () => (await dayEl.getText().catch(() => "")).trim() === initialDay,
        { timeout: 12_000, timeoutMsg: "Кнопка «Сегодня» не вернула исходную дату" }
      );

      // Листаем назад на 1 день, затем тапаем по виджету -> приложение открывает этот день
      await prevBtn.click();
      await browser.waitUntil(
        async () => {
          const d = (await dayEl.getText().catch(() => "")).trim();
          return d.length > 0 && d !== initialDay && d !== nextDay;
        },
        { timeout: 12_000, timeoutMsg: "Кнопка «Предыдущий день» на виджете не переключила дату" }
      );
      const prevDay = (await dayEl.getText()).trim();
      await browser.pause(600);

      await dayEl.click();
      await browser.waitUntil(
        async () => {
          const pkg = await browser.getCurrentPackage().catch(() => "");
          if (pkg === APP_PACKAGE) return true;
          // На Android 8.0 первый тап сразу после обновления RemoteViews может потеряться — повторяем по заголовку даты
          const d = await $(`android=new UiSelector().resourceId("${ID("full_date")}")`);
          if (await d.isExisting()) await d.click().catch(() => {});
          return false;
        },
        { timeout: 15_000, interval: 1500, timeoutMsg: "Тап по виджету не открыл приложение MainActivity" }
      );
      await browser.pause(1000);

      await switchToWebView();
      let lastHref = "";
      let lastSnippet = "";
      try {
        await browser.waitUntil(
          async () => {
            lastHref = await browser.execute(function () {
              return window.location.href;
            });
            const txt = await activePageText();
            lastSnippet = txt.slice(0, 140).replace(/\s+/g, " ");
            return txt.includes(prevDay) && txt.length > 80;
          },
          { timeout: 20_000 }
        );
      } catch {
        throw new Error(
          `После тапа по виджету не открылся день ${prevDay} в календаре (href=${lastHref}, text="${lastSnippet}")`
        );
      }
    } finally {
      await setOffline(false).catch(() => {});
    }
  });

  it("38) Виджет (Large): смена темы виджета при смене системной темы (светлая / тёмная)", async function () {
    if (isIOS()) {
      try {
        await switchToNative();
        await browser.execute("mobile: setAppearance", { style: "light" });
        await browser.pause(1500);
        const widgetLight = await goToIosHomeAndFindWidget();
        if (!widgetLight) {
          this.skip();
        }
        const lightRect = await getElementRect(widgetLight);
        const lightPng = Buffer.from(await browser.takeScreenshot(), "base64");
        const lightLuma = measureRegionMedianLuminance(lightPng, lightRect);

        await browser.execute("mobile: setAppearance", { style: "dark" });
        await browser.pause(2000);
        const widgetDark = await goToIosHomeAndFindWidget();
        assert.ok(widgetDark, "iOS-виджет должен оставаться на домашнем экране после смены темы");
        const darkRect = await getElementRect(widgetDark);
        const darkPng = Buffer.from(await browser.takeScreenshot(), "base64");
        const darkLuma = measureRegionMedianLuminance(darkPng, darkRect);

        assert.ok(
          lightLuma > 150,
          `Светлая тема iOS-виджета должна иметь светлый фон (получена яркость ${lightLuma.toFixed(1)})`
        );
        assert.ok(
          darkLuma < 110,
          `Тёмная тема iOS-виджета должна иметь тёмный фон (получена яркость ${darkLuma.toFixed(1)})`
        );
        assert.ok(
          lightLuma - darkLuma >= 60,
          `Контраст между светлой (${lightLuma.toFixed(1)}) и тёмной (${darkLuma.toFixed(1)}) темой iOS-виджета слишком мал`
        );
      } finally {
        await switchToNative().catch(() => {});
        await browser.execute("mobile: setAppearance", { style: "light" }).catch(() => {});
        await browser.pause(1000);
        await browser.activateApp(IOS_BUNDLE_ID).catch(() => {});
        await switchToWebView().catch(() => {});
      }
      return;
    }

    const api = await getAndroidApiLevel();
    if (api > 0 && api < 29) {
      this.skip();
    }

    await ensureLargeWidgetPinned();

    try {
      await switchToNative();
      await browser.execute("mobile: shell", { command: "cmd", args: ["uimode", "night", "no"] });
      await browser.pause(2500);
      await goToHomeAndFindLargeWidget();

      // Возвращаем виджет на «Сегодня», чтобы фон не попал на особую пасхальную карточку
      const todayBtn = await $(`android=new UiSelector().resourceId("${ID("button_today")}")`);
      if (await todayBtn.isExisting()) {
        await todayBtn.click();
        await browser.pause(1000);
      }

      const cardElLight = await $(`android=new UiSelector().resourceId("${ID("data_container")}")`);
      const lightRect = await getElementRect(cardElLight);
      const lightPng = Buffer.from(await browser.takeScreenshot(), "base64");
      const lightLuma = measureRegionMedianLuminance(lightPng, lightRect);

      await browser.execute("mobile: shell", { command: "cmd", args: ["uimode", "night", "yes"] });
      await browser.pause(3500);
      await goToHomeAndFindLargeWidget();

      const cardElDark = await $(`android=new UiSelector().resourceId("${ID("data_container")}")`);
      const darkRect = await getElementRect(cardElDark);
      const darkPng = Buffer.from(await browser.takeScreenshot(), "base64");
      const darkLuma = measureRegionMedianLuminance(darkPng, darkRect);

      assert.ok(
        lightLuma > 150,
        `Светлая тема виджета должна иметь светлый фон (получена яркость ${lightLuma.toFixed(1)})`
      );
      assert.ok(
        darkLuma < 110,
        `Тёмная тема виджета должна иметь тёмный фон (получена яркость ${darkLuma.toFixed(1)})`
      );
      assert.ok(
        lightLuma - darkLuma >= 60,
        `Контраст между светлой (${lightLuma.toFixed(1)}) и тёмной (${darkLuma.toFixed(1)}) темой виджета слишком мал`
      );
    } finally {
      await switchToNative().catch(() => {});
      await browser.execute("mobile: shell", { command: "cmd", args: ["uimode", "night", "no"] }).catch(() => {});
      await browser.pause(2500);
      await browser.activateApp(APP_PACKAGE).catch(() => {});
      await switchToWebView().catch(() => {});
    }
  });

  it("39) Виджет (Large): листание и проверка вёрстки святых по всему году (365 дней) без выхода за края и обрезания", async function () {
    if (isIOS()) {
      // На iOS полный аудит вёрстки виджета покрывается Xcode-таргетом ValaamWidgetSeedTests
      this.skip();
    }
    this.timeout(240_000);
    await ensureLargeWidgetPinned();

    // 1. Живое листание на лаунчере (5 дней подряд): проверяем, что строки святых внутри карточки
    await goToHomeAndFindLargeWidget();
    const dayEl = await $(`android=new UiSelector().resourceId("${ID("day_of_month")}")`);
    const nextBtn = await $(`android=new UiSelector().resourceId("${ID("slider_next")}")`);
    const cardEl = await $(`android=new UiSelector().resourceId("${ID("data_container")}")`);
    const cardRect = await getElementRect(cardEl);

    for (let step = 0; step < 5; step++) {
      const beforeDay = (await dayEl.getText().catch(() => "")).trim();
      await nextBtn.click();
      await browser.waitUntil(
        async () => {
          const afterDay = (await dayEl.getText().catch(() => "")).trim();
          return afterDay.length > 0 && afterDay !== beforeDay;
        },
        { timeout: 12_000, timeoutMsg: `Не удалось перелистнуть виджет на шаге ${step + 1}` }
      );
      const saints = await $$(`android=new UiSelector().resourceId("${ID("saint_text")}")`);
      for (const s of saints) {
        const r = await getElementRect(s);
        assert.ok(
          r.right <= cardRect.right + 2 && r.bottom <= cardRect.bottom + 2,
          `На шаге ${step + 1} блок святых (${JSON.stringify(r)}) вышел за границы виджета (${JSON.stringify(cardRect)})`
        );
      }
    }

    const todayBtn = await $(`android=new UiSelector().resourceId("${ID("button_today")}")`);
    if (await todayBtn.isExisting()) {
      await todayBtn.click();
      await browser.pause(800);
    }

    // 2. Полный аудит всех дней года (365/366 дней) через реальный RemoteViews + measure/layout в размерах лаунчера
    await browser.activateApp(APP_PACKAGE);
    await browser.pause(800);
    await switchToWebView();

    const rawReport = await browser.execute(function () {
      var h = (window as any).androidJsHandler;
      return h && typeof h.debugAuditLargeWidgetYear === "function" ? h.debugAuditLargeWidgetYear() : "";
    });
    assert.ok(rawReport && rawReport.length > 2, "debugAuditLargeWidgetYear не вернул отчёт");

    const report = JSON.parse(rawReport) as {
      year: string;
      checkedDays: number;
      daysWithSaints: number;
      widgetWidthDp: number;
      widgetHeightDp: number;
      pinnedCount: number;
      violationCount: number;
      violations: Array<{
        date: string;
        reason: string;
        saintsListMeasuredH: number;
        saintsContainerH: number;
        text?: string;
      }>;
    };

    assert.ok(
      report.checkedDays >= 350,
      `Ожидался аудит полного года (>= 350 дней), проверено: ${report.checkedDays} (${report.year})`
    );
    assert.ok(
      report.daysWithSaints >= 300,
      `Слишком мало дней со святыми: ${report.daysWithSaints} из ${report.checkedDays}`
    );

    if (report.violationCount > 0) {
      const sample = report.violations
        .slice(0, 10)
        .map((v) => `${v.date}: ${v.reason}${v.text ? ` ["${v.text}"]` : ""}`)
        .join("\n  ");
      assert.fail(
        `Обнаружены нарушения вёрстки святых в большом виджете (${report.widgetWidthDp}x${report.widgetHeightDp}dp, год ${report.year}): ` +
          `${report.violationCount} нарушений из ${report.checkedDays} дней:\n  ${sample}`
      );
    }
  });
});
