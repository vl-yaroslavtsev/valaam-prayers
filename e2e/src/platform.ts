export const APP_PACKAGE = process.env.APP_PACKAGE || "ru.valaam.android.guide";
export const APP_ACTIVITY = process.env.APP_ACTIVITY || "ru.valaam.webapp.MainActivity";
export const IOS_BUNDLE_ID = process.env.BUNDLE_ID || "ru.valaam.tour";

export const isAndroid = () => browser.isAndroid;
export const isIOS = () => browser.isIOS;
export const isBrowserStack = () => Boolean(process.env.BS_USER && process.env.BS_KEY);

async function adbShell(command: string, args: string[] = []): Promise<string> {
  const result = await browser.execute("mobile: shell", { command, args });
  return typeof result === "string" ? result : String(result ?? "");
}

export async function switchToWebView(timeoutMs = 30_000): Promise<string> {
  let found: string | undefined;
  await browser.waitUntil(
    async () => {
      const contexts = (await browser.getContexts()) as string[];
      found = contexts.find((c) => c.toUpperCase().includes("WEBVIEW"));
      return Boolean(found);
    },
    { timeout: timeoutMs, timeoutMsg: "WEBVIEW context did not appear" }
  );
  await browser.switchContext(found!);
  return found!;
}

export async function switchToNative(): Promise<void> {
  await browser.switchContext("NATIVE_APP");
}

export async function getAndroidApiLevel(): Promise<number> {
  if (!isAndroid() || isBrowserStack()) return 0;
  const raw = await adbShell("getprop", ["ro.build.version.sdk"]);
  return Number.parseInt(raw.trim(), 10) || 0;
}

export async function setOffline(offline: boolean): Promise<void> {
  if (isBrowserStack()) {
    await browser.execute(
      `browserstack_executor: ${JSON.stringify({
        action: "setNetworkProfile",
        arguments: { profile: offline ? "offline" : "reset" },
      })}`
    );
    return;
  }

  if (isAndroid()) {
    const state = offline ? "disable" : "enable";
    // На Android 8.0 `svc wifi/data` выполняет действие, но иногда завершается с SIGKILL (exit code 137)
    await adbShell("svc", ["wifi", state]).catch(() => "");
    await adbShell("svc", ["data", state]).catch(() => "");
    await browser.pause(1500);
    return;
  }

  throw new Error("Offline toggle on local iOS simulator is not supported via Appium; use BrowserStack or a proxy.");
}

export async function setSystemDarkMode(enabled: boolean): Promise<void> {
  if (isAndroid()) {
    const api = await getAndroidApiLevel();
    if (api > 0 && api < 29) {
      throw new Error(`System dark mode requires Android 10+ (API 29); current device is API ${api}`);
    }
    await adbShell("cmd", ["uimode", "night", enabled ? "yes" : "no"]);
    await browser.pause(800);
    return;
  }
  await browser.execute("mobile: setAppearance", { style: enabled ? "dark" : "light" });
  await browser.pause(800);
}

/**
 * Android: читает mScreenBrightnessOverrideFromWindowManager из `dumpsys power`.
 * Значение "-1" означает системную яркость. На iOS возвращает null (проверка только на живом устройстве).
 */
export async function getWindowBrightnessOverride(): Promise<number | null> {
  if (!isAndroid() || isBrowserStack()) return null;
  const out = await adbShell("dumpsys", ["power"]);
  const m = out.match(/mScreenBrightnessOverrideFromWindowManager=([-\d.]+)/);
  return m ? Number(m[1]) : null;
}

/** Android: флаги system UI (для проверки п. 19: Показаны / Скрыть статус-бар / Полный экран). */
export async function getSystemUiFlags(): Promise<string | null> {
  if (!isAndroid() || isBrowserStack()) return null;
  const out = await adbShell("dumpsys", ["window", "windows"]);
  const lines = out.split(/\r?\n/);
  const idx = lines.findIndex((l) => l.includes(`${APP_PACKAGE}/`));
  if (idx === -1) return null;
  const block = lines.slice(idx, idx + 35).join(" ");
  const m = block.match(/vsysui=(0x[0-9a-fA-F]+)/);
  return m ? m[1] : null;
}

export async function pressVolumeKey(direction: "up" | "down"): Promise<void> {
  if (!isAndroid()) {
    throw new Error("Hardware volume keys are not scriptable on iOS simulator.");
  }
  // KEYCODE_VOLUME_UP = 24, KEYCODE_VOLUME_DOWN = 25
  await browser.pressKeyCode(direction === "up" ? 24 : 25);
  await browser.pause(450);
}

export async function pressBackKey(): Promise<void> {
  if (!isAndroid()) {
    throw new Error("Hardware back key is Android-only.");
  }
  // KEYCODE_BACK = 4
  await browser.pressKeyCode(4);
  await browser.pause(500);
}

export async function queryAndroidCalendarEvents(): Promise<{ count: number; raw: string }> {
  const raw = await adbShell("content", [
    "query",
    "--uri",
    "content://com.android.calendar/events",
    "--projection",
    "_id:title:dtstart",
  ]);
  if (!raw || raw.includes("No result found")) return { count: 0, raw };
  const count = raw.split(/\r?\n/).filter((l) => l.startsWith("Row:")).length;
  return { count, raw };
}

export async function queryAndroidCalendarReminderMinutes(): Promise<number[]> {
  const raw = await adbShell("content", [
    "query",
    "--uri",
    "content://com.android.calendar/reminders",
    "--projection",
    "event_id:minutes",
  ]);
  const values: number[] = [];
  for (const line of raw.split(/\r?\n/)) {
    const m = line.match(/minutes=(-?\d+)/);
    if (m) values.push(Number(m[1]));
  }
  return values;
}

export async function openDeepLink(
  url: string,
  explicitAndroidComponent = false,
  coldStart = true
): Promise<void> {
  const prevCtx = (await browser.getContext()) as string;
  await switchToNative();

  if (isAndroid()) {
    if (coldStart) {
      await browser.terminateApp(APP_PACKAGE);
    }
    if (explicitAndroidComponent && !isBrowserStack()) {
      await adbShell("am", [
        "start",
        "-n",
        `${APP_PACKAGE}/${APP_ACTIVITY}`,
        "-a",
        "android.intent.action.VIEW",
        "-d",
        url,
      ]);
    } else {
      await browser.execute("mobile: deepLink", { url, package: APP_PACKAGE });
    }
  } else {
    if (coldStart) {
      await browser.terminateApp(IOS_BUNDLE_ID);
    }
    await browser.url(url);
  }

  await browser.pause(coldStart ? 3500 : 1500);
  if (prevCtx.toUpperCase().includes("WEBVIEW")) {
    await switchToWebView();
  }
}

export async function canResolveDeepLinkOnAndroid(url: string): Promise<boolean> {
  if (!isAndroid() || isBrowserStack()) return true;
  const out = await adbShell("cmd", [
    "package",
    "query-activities",
    "--brief",
    "-a",
    "android.intent.action.VIEW",
    "-d",
    url,
  ]);
  return out.includes(APP_PACKAGE);
}

/** Нативный свайп в долях экрана (0..1), одинаково работает на Android и iOS. */
export async function swipeRatio(
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  durationMs = 300
): Promise<void> {
  const prevCtx = (await browser.getContext()) as string;
  if (prevCtx.toUpperCase().includes("WEBVIEW")) {
    await switchToNative();
  }
  const { width, height } = await browser.getWindowSize();
  await browser.performActions([
    {
      type: "pointer",
      id: "finger1",
      parameters: { pointerType: "touch" },
      actions: [
        { type: "pointerMove", duration: 0, x: Math.round(width * startX), y: Math.round(height * startY) },
        { type: "pointerDown", button: 0 },
        { type: "pause", duration: 50 },
        { type: "pointerMove", duration: durationMs, x: Math.round(width * endX), y: Math.round(height * endY) },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
  if (prevCtx.toUpperCase().includes("WEBVIEW")) {
    await switchToWebView();
  }
}

export async function tapRatio(x: number, y: number): Promise<void> {
  const prevCtx = (await browser.getContext()) as string;
  if (prevCtx.toUpperCase().includes("WEBVIEW")) {
    await switchToNative();
  }
  const { width, height } = await browser.getWindowSize();
  await browser.performActions([
    {
      type: "pointer",
      id: "finger1",
      parameters: { pointerType: "touch" },
      actions: [
        { type: "pointerMove", duration: 0, x: Math.round(width * x), y: Math.round(height * y) },
        { type: "pointerDown", button: 0 },
        { type: "pause", duration: 50 },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
  if (prevCtx.toUpperCase().includes("WEBVIEW")) {
    await switchToWebView();
  }
}

async function getNativeWebViewRect(): Promise<{ x: number; y: number; width: number; height: number }> {
  const selector = isAndroid()
    ? 'android=new UiSelector().className("android.webkit.WebView")'
    : '-ios class chain:**/XCUIElementTypeWebView';
  try {
    const webview = await $(selector);
    if (await webview.isExisting()) {
      const loc = await webview.getLocation();
      const size = await webview.getSize();
      if (size.width > 0 && size.height > 0) {
        return { x: loc.x, y: loc.y, width: size.width, height: size.height };
      }
    }
  } catch {
    // Fallback to full native window size
  }
  const win = await browser.getWindowSize();
  return { x: 0, y: 0, width: win.width, height: win.height };
}

/** Выполняет нативный тап по CSS-координатам внутри WebView (корректно учитывает status/nav bar). */
export async function tapCssPoint(cssX: number, cssY: number): Promise<void> {
  const vp = await browser.execute(function () {
    return { w: window.innerWidth || 1, h: window.innerHeight || 1 };
  });
  const prevCtx = (await browser.getContext()) as string;
  if (prevCtx.toUpperCase().includes("WEBVIEW")) {
    await switchToNative();
  }
  const rect = await getNativeWebViewRect();
  const x = Math.round(rect.x + (cssX / vp.w) * rect.width);
  const y = Math.round(rect.y + (cssY / vp.h) * rect.height);
  await browser.performActions([
    {
      type: "pointer",
      id: "finger1",
      parameters: { pointerType: "touch" },
      actions: [
        { type: "pointerMove", duration: 0, x, y },
        { type: "pointerDown", button: 0 },
        { type: "pause", duration: 50 },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
  if (prevCtx.toUpperCase().includes("WEBVIEW")) {
    await switchToWebView();
  }
}

/** Выполняет нативный свайп/перетаскивание по CSS-координатам внутри WebView. */
export async function swipeCssPoints(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  durationMs = 350
): Promise<void> {
  const vp = await browser.execute(function () {
    return { w: window.innerWidth || 1, h: window.innerHeight || 1 };
  });
  const prevCtx = (await browser.getContext()) as string;
  if (prevCtx.toUpperCase().includes("WEBVIEW")) {
    await switchToNative();
  }
  const rect = await getNativeWebViewRect();
  const sx = Math.round(rect.x + (x1 / vp.w) * rect.width);
  const sy = Math.round(rect.y + (y1 / vp.h) * rect.height);
  const ex = Math.round(rect.x + (x2 / vp.w) * rect.width);
  const ey = Math.round(rect.y + (y2 / vp.h) * rect.height);
  await browser.performActions([
    {
      type: "pointer",
      id: "finger1",
      parameters: { pointerType: "touch" },
      actions: [
        { type: "pointerMove", duration: 0, x: sx, y: sy },
        { type: "pointerDown", button: 0 },
        { type: "pause", duration: 60 },
        { type: "pointerMove", duration: durationMs, x: ex, y: ey },
        { type: "pause", duration: 60 },
        { type: "pointerUp", button: 0 },
      ],
    },
  ]);
  await browser.releaseActions();
  if (prevCtx.toUpperCase().includes("WEBVIEW")) {
    await switchToWebView();
  }
}
