export const APP_PACKAGE = process.env.APP_PACKAGE || "ru.valaam.android.guide";
export const APP_ACTIVITY = process.env.APP_ACTIVITY || "ru.valaam.webapp.MainActivity";
export const IOS_BUNDLE_ID = process.env.BUNDLE_ID || "ru.valaam.tour";

export const isAndroid = () => browser.isAndroid;
export const isIOS = () => browser.isIOS;
export const isBrowserStack = () => Boolean(process.env.BS_USER && process.env.BS_KEY);
export const getAppId = () => (isAndroid() ? APP_PACKAGE : IOS_BUNDLE_ID);

export function getIOSVersionMajor(): number {
  if (!isIOS()) return 0;
  const caps = (browser.capabilities || {}) as Record<string, unknown>;
  const raw = String(
    process.env.PLATFORM_VERSION || caps["appium:platformVersion"] || caps.platformVersion || ""
  ).trim();
  const major = Number.parseInt(raw.split(".")[0] || "", 10);
  return Number.isFinite(major) ? major : 0;
}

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
  // Если в процессе приложения несколько WebView window handles (например, после пересоздания
  // Activity или открытия нового экземпляра MainActivity из виджета), выбираем видимый foreground-handle.
  const handles = await browser.getWindowHandles().catch(() => [] as string[]);
  if (handles.length > 1) {
    for (const h of handles.slice().reverse()) {
      try {
        await browser.switchToWindow(h);
        const visible = await browser.execute(function () {
          return document.visibilityState === "visible";
        });
        if (visible) break;
      } catch {
        // пробуем следующий handle
      }
    }
  }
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

/**
 * Кроссплатформенный вызов нативного RPC-моста:
 * - iOS: `window.webkit.messageHandlers.nativeRpc.postMessage(json)` (возвращает Promise с JSON-ответом)
 * - Android: `window.valaamNativeRpcPort.postMessage(json)`
 */
export async function sendNativeRpc<T = Record<string, unknown>>(
  method: string,
  params: Record<string, unknown> = {}
): Promise<T | null> {
  const prevCtx = (await browser.getContext().catch(() => "NATIVE_APP")) as string;
  const switched = !prevCtx.toUpperCase().includes("WEBVIEW");
  if (switched) {
    await switchToWebView();
  }
  try {
    const raw = await browser.executeAsync<string | null, [string, string]>(
      function (rpcMethod: string, paramsJson: string, done: (res: string | null) => void) {
        var parsedParams: Record<string, unknown> = {};
        try {
          parsedParams = JSON.parse(paramsJson);
        } catch (_e) {
          parsedParams = {};
        }
        var reqId = String(Math.floor(Math.random() * 1000000) + 500000);
        var payload = JSON.stringify({ id: reqId, method: rpcMethod, params: parsedParams });

        var wk = (window as any).webkit;
        if (wk && wk.messageHandlers && wk.messageHandlers.nativeRpc) {
          Promise.resolve(wk.messageHandlers.nativeRpc.postMessage(payload))
            .then(function (reply: unknown) {
              done(typeof reply === "string" ? reply : JSON.stringify(reply ?? null));
            })
            .catch(function () {
              done(null);
            });
          return;
        }

        var port = (window as any).valaamNativeRpcPort;
        if (port && typeof port.postMessage === "function") {
          port.postMessage(payload);
          setTimeout(function () {
            done(JSON.stringify({ id: reqId, ok: true, result: { sent: true } }));
          }, 450);
          return;
        }
        done(null);
      },
      method,
      JSON.stringify(params)
    );
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw);
      if (parsed && typeof parsed === "object" && "result" in parsed) {
        return parsed.result as T;
      }
      return parsed as T;
    } catch {
      return null;
    }
  } finally {
    if (switched) {
      await switchToNative().catch(() => {});
    }
  }
}

/**
 * Очищает WebStorage (localStorage, IndexedDB, CacheStorage):
 * - Android: `window.androidJsHandler.debugDeleteWebStorage()`
 * - iOS: `nativeRpc("debug.deleteWebStorage")` -> `WKWebsiteDataStore.default().removeData(...)`
 */
export async function deleteWebStorage(): Promise<boolean> {
  if (isAndroid()) {
    return browser.execute(function () {
      var h = (window as any).androidJsHandler;
      if (h && typeof h.debugDeleteWebStorage === "function") {
        h.debugDeleteWebStorage();
        return true;
      }
      return false;
    });
  }
  const res = await sendNativeRpc<{ cleared?: boolean }>("debug.deleteWebStorage");
  return Boolean(res && res.cleared);
}

/**
 * Эмулирует офлайн/онлайн внутри WKWebView (navigator.onLine, fetch, XHR) для iOS-симулятора,
 * где нет системного авиарежима без отключения Wi-Fi хоста macOS.
 */
async function setWebViewSimulatedOffline(offline: boolean): Promise<void> {
  const prevCtx = (await browser.getContext().catch(() => "NATIVE_APP")) as string;
  if (!prevCtx.toUpperCase().includes("WEBVIEW")) return;
  await browser.execute(function (isOff: boolean) {
    var w = window as any;
    if (!w.__e2eOfflinePatched) {
      w.__e2eOfflinePatched = true;
      w.__e2eSimulatedOffline = false;
      var origFetch = window.fetch ? window.fetch.bind(window) : null;
      var origXhrOpen = XMLHttpRequest.prototype.open;
      var origXhrSend = XMLHttpRequest.prototype.send;

      try {
        Object.defineProperty(Navigator.prototype, "onLine", {
          configurable: true,
          get: function () {
            return !w.__e2eSimulatedOffline;
          },
        });
      } catch (_e) {
        try {
          Object.defineProperty(navigator, "onLine", {
            configurable: true,
            get: function () {
              return !w.__e2eSimulatedOffline;
            },
          });
        } catch (_e2) {
          // ignore
        }
      }

      if (origFetch) {
        var boundFetch = origFetch;
        window.fetch = function (input: any, init?: any) {
          var urlStr = typeof input === "string" ? input : (input && input.url) || "";
          if (w.__e2eSimulatedOffline && /^https?:\/\//i.test(urlStr)) {
            return Promise.reject(new TypeError("Failed to fetch (e2e simulated offline)"));
          }
          return boundFetch(input, init);
        };
      }

      XMLHttpRequest.prototype.open = function (method: string, url: string | URL) {
        (this as any).__e2eUrl = String(url || "");
        return origXhrOpen.apply(this, arguments as any);
      };
      XMLHttpRequest.prototype.send = function () {
        var urlStr = String((this as any).__e2eUrl || "");
        if (w.__e2eSimulatedOffline && /^https?:\/\//i.test(urlStr)) {
          var self = this;
          setTimeout(function () {
            self.dispatchEvent(new Event("error"));
            self.dispatchEvent(new Event("loadend"));
          }, 10);
          return;
        }
        return origXhrSend.apply(this, arguments as any);
      };
    }

    var changed = Boolean(w.__e2eSimulatedOffline) !== Boolean(isOff);
    w.__e2eSimulatedOffline = Boolean(isOff);
    if (changed) {
      window.dispatchEvent(new Event(isOff ? "offline" : "online"));
    }
  }, offline);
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
    // На Android 8.0 `svc wifi` завершается с SIGKILL (137) и не выключает Wi-Fi;
    // через `io.appium.settings.wifi` (установлен Appium) переключение Wi-Fi работает стабильно на API 26+.
    const api = await getAndroidApiLevel();
    if (api > 0 && api < 29) {
      await adbShell("am", ["broadcast", "-a", "io.appium.settings.wifi", "--es", "setstatus", state]).catch(() => "");
      await adbShell("svc", ["data", state]).catch(() => "");
    } else {
      try {
        await browser.execute("mobile: setConnectivity", {
          wifi: !offline,
          data: !offline,
        });
      } catch {
        await adbShell("svc", ["wifi", state]).catch(() => "");
        await adbShell("svc", ["data", state]).catch(() => "");
      }
    }
    await browser.pause(2000);
    return;
  }

  // iOS (Debug-сборка): переводим нативный OfflineCoordinator/BackgroundTransfer и WKWebView в офлайн/онлайн
  await sendNativeRpc("debug.setOffline", { offline }).catch(() => null);
  await setWebViewSimulatedOffline(offline).catch(() => {});
  await browser.pause(800);
}

export async function setSystemDarkMode(enabled: boolean): Promise<void> {
  if (isAndroid()) {
    const api = await getAndroidApiLevel();
    if (api > 0 && api < 29) {
      throw new Error(`System dark mode requires Android 10+ (API 29); current device is API ${api}`);
    }
    const prevCtx = (await browser.getContext().catch(() => "NATIVE_APP")) as string;
    const wasWebView = prevCtx.toUpperCase().includes("WEBVIEW");
    const oldHandle = wasWebView ? await browser.getWindowHandle().catch(() => "") : "";
    // При смене uiMode без configChanges="uiMode" Android пересоздаёт Activity и WebView;
    // переключаемся в NATIVE_APP заранее, чтобы ChromeDriver не повис на уничтоженном рендерере.
    if (wasWebView) {
      await switchToNative();
    }
    await adbShell("cmd", ["uimode", "night", enabled ? "yes" : "no"]);
    await browser.pause(3500);
    if (wasWebView) {
      await switchToWebView();
      // При пересоздании Activity внутри того же процесса появляется новый window handle WebView,
      // а ChromeDriver может остаться на старом (detached) handle, который отдаёт старый DOM и вешает screenshot.
      const handles = await browser.getWindowHandles().catch(() => [] as string[]);
      const ordered = [
        ...handles.filter((h) => h && h !== oldHandle).reverse(),
        ...handles.filter((h) => h === oldHandle),
      ];
      for (const h of ordered) {
        try {
          await browser.switchToWindow(h);
          const visible = await browser.execute(function () {
            return document.visibilityState === "visible";
          });
          if (visible) break;
        } catch {
          // пробуем следующий handle
        }
      }
      await browser.waitUntil(
        async () =>
          browser.execute(function () {
            return document.readyState === "complete" && !!document.querySelector(".framework7-root");
          }),
        { timeout: 25_000, timeoutMsg: "WebView did not recover after uimode night change" }
      );
      await browser.pause(600);
    }
    return;
  }
  await browser.execute("mobile: setAppearance", { style: enabled ? "dark" : "light" });
  await browser.pause(1000);
}

/**
 * Android: читает mScreenBrightnessOverrideFromWindowManager из `dumpsys power`.
 * iOS (Debug): читает `activeReadingBrightness` из `ViewController` через `debug.getBrightness`.
 * Значение -1 означает системную яркость (override сброшен).
 */
export async function getWindowBrightnessOverride(): Promise<number | null> {
  if (isBrowserStack()) return null;
  if (isAndroid()) {
    const powerOut = await adbShell("dumpsys", ["power"]);
    const mPower = powerOut.match(/mScreenBrightnessOverrideFromWindowManager=([-\d.]+|NaN)/);
    if (mPower) {
      return mPower[1] === "NaN" ? -1 : Number(mPower[1]);
    }
    // Android 16+/17 (Samsung One UI): override переместился из dumpsys power в dumpsys display
    const displayOut = await adbShell("dumpsys", ["display"]);
    const mDisplay =
      displayOut.match(/mWindowManagerBrightnessOverride=([-\d.]+|NaN)/) ||
      displayOut.match(/screenBrightnessOverride=([-\d.]+|NaN)/);
    if (!mDisplay) return null;
    return mDisplay[1] === "NaN" ? -1 : Number(mDisplay[1]);
  }
  const res = await sendNativeRpc<{ screen?: number; activeReading?: number | null }>("debug.getBrightness");
  if (!res) return null;
  return typeof res.activeReading === "number" ? res.activeReading : -1;
}

/**
 * Android: флаги system UI (для проверки п. 19: Показаны / Скрыть статус-бар / Полный экран).
 * iOS (Debug): состояние `prefersStatusBarHidden` (`sb=true` / `sb=false`).
 */
export async function getSystemUiFlags(): Promise<string | null> {
  if (isBrowserStack()) return null;
  if (isAndroid()) {
    const out = await adbShell("dumpsys", ["window", "windows"]);
    const lines = out.split(/\r?\n/);
    let vsysui: string | null = null;
    const idx = lines.findIndex((l) => l.includes(`${APP_PACKAGE}/`));
    if (idx !== -1) {
      const block = lines.slice(idx, idx + 45).join(" ");
      const m = block.match(/vsysui=(?:0x)?([0-9a-fA-F]+)/);
      if (m) vsysui = `0x${m[1].toLowerCase()}`;
    }
    // На Android 11+ (WindowInsetsController, в т.ч. Samsung One UI / API 35–37) vsysui может
    // оставаться константой (например 0x2000 = LIGHT_STATUS_BAR) при скрытии панелей,
    // поэтому приоритетно читаем фактическую видимость StatusBar и NavigationBar/Taskbar.
    const findBarVisible = (pattern: RegExp): string => {
      const barIdx = lines.findIndex((l) => pattern.test(l));
      if (barIdx === -1) return "?";
      for (let i = barIdx + 1; i < lines.length; i++) {
        if (/^\s*Window #\d+/.test(lines[i])) break;
        const vis = lines[i].match(/isVisible=(true|false)/);
        if (vis) return vis[1];
      }
      return "?";
    };
    const sb = findBarVisible(/Window\{[^\n]*StatusBar/i);
    const nb = findBarVisible(/Window\{[^\n]*(?:NavigationBar|Taskbar)/i);
    if (sb !== "?" || nb !== "?") {
      return vsysui ? `sb=${sb},nb=${nb},vsysui=${vsysui}` : `sb=${sb},nb=${nb}`;
    }
    return vsysui;
  }
  const res = await sendNativeRpc<{ hidden?: boolean }>("debug.getStatusBarHidden");
  if (!res || typeof res.hidden !== "boolean") return null;
  return res.hidden ? "sb=false" : "sb=true";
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

export async function queryCalendarEventsSummary(): Promise<{ count: number; alarmCount: number }> {
  if (isAndroid()) {
    const events = await queryAndroidCalendarEvents();
    const reminders = await queryAndroidCalendarReminderMinutes();
    return { count: events.count, alarmCount: reminders.length };
  }
  const res = await sendNativeRpc<{ count?: number; alarmCount?: number }>("debug.getCalendarEvents");
  return {
    count: Number(res?.count ?? 0),
    alarmCount: Number(res?.alarmCount ?? 0),
  };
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
      await browser.pause(600);
    }
    try {
      await browser.execute("mobile: deepLink", { url, bundleId: IOS_BUNDLE_ID });
    } catch {
      await browser.url(url);
    }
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
