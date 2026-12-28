import { existsSync, readdirSync } from "node:fs";
import path from "node:path";
import { APP_PACKAGE, isAndroid, isBrowserStack } from "./platform.js";

const VENDOR_DIR = path.resolve(import.meta.dirname, "../vendor");
const UPDATE_BUTTON_ID = `${APP_PACKAGE}:id/update_button`;
const MIN_CHROME_MAJOR = 106;

export type WebViewTarget = "chrome" | "webview";

export interface WebViewGateResult {
  handled: boolean;
  target?: WebViewTarget;
  apkPath?: string;
}

async function adbShell(command: string, args: string[] = []): Promise<string> {
  const result = await browser.execute("mobile: shell", { command, args });
  return typeof result === "string" ? result : String(result ?? "");
}

async function getDeviceAbis(): Promise<string[]> {
  if (!isAndroid() || isBrowserStack()) return [];
  const raw = await adbShell("getprop", ["ro.product.cpu.abilist"]);
  return raw
    .trim()
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean);
}

/**
 * Ищет заранее скачанный APK версии 106 в `e2e/vendor/`.
 * Приоритет: переменная окружения (`CHROME_106_APK` / `WEBVIEW_106_APK`),
 * затем файл с подходящим ABI (например, `webview-106-x86_64.apk`),
 * затем любой `chrome-106*.apk` / `webview-106*.apk`.
 */
export function resolveBundledApk(target: WebViewTarget, deviceAbis: string[] = []): string | null {
  const envVar = target === "chrome" ? process.env.CHROME_106_APK : process.env.WEBVIEW_106_APK;
  if (envVar) {
    const resolved = path.resolve(envVar);
    return existsSync(resolved) ? resolved : null;
  }

  if (!existsSync(VENDOR_DIR)) return null;

  const prefix = target === "chrome" ? "chrome-106" : "webview-106";
  const entries = readdirSync(VENDOR_DIR)
    .filter((name) => name.toLowerCase().startsWith(prefix) && name.toLowerCase().endsWith(".apk"))
    .map((name) => path.join(VENDOR_DIR, name));

  if (entries.length === 0) return null;

const KNOWN_ABIS = ["arm64-v8a", "armeabi-v7a", "x86_64", "x86"];

  for (const abi of deviceAbis) {
    const match = entries.find((file) => {
      const name = path.basename(file).toLowerCase();
      return name.includes(abi.toLowerCase()) && !(abi === "x86" && name.includes("x86_64"));
    });
    if (match) return match;
  }

  // Не подставляем APK с явно чужой архитектурой (например, armeabi-v7a на x86_64 эмулятор)
  if (deviceAbis.length > 0) {
    const untagged = entries.find((file) => {
      const name = path.basename(file).toLowerCase();
      return !KNOWN_ABIS.some((abi) => name.includes(abi));
    });
    return untagged ?? null;
  }

  return entries[0];
}

function classifyTarget(buttonText: string, providerPackage: string): WebViewTarget {
  const combined = `${buttonText} ${providerPackage}`.toLowerCase();
  if (combined.includes("webview")) return "webview";
  if (combined.includes("chrome")) return "chrome";
  return "chrome";
}

async function getCurrentWebViewProvider(): Promise<string> {
  if (!isAndroid() || isBrowserStack()) return "";
  const out = await adbShell("dumpsys", ["webviewupdate"]);
  const m = out.match(/Current WebView package[^\n]*?([a-zA-Z0-9._]+)/i);
  return m ? m[1] : "";
}

/**
 * Если на Android (< Chrome/WebView 106) появилось нативное окно обновления:
 * 1. Нажимает кнопку «Обновить Google Chrome» / «Обновить Android System WebView».
 * 2. Определяет, ведёт ли она на Chrome или WebView.
 * 3. Устанавливает соответствующий APK 106 из `e2e/vendor/`.
 * 4. Перезапускает приложение.
 */
export async function handleWebViewUpdateScreenIfShown(waitMs = 4000): Promise<WebViewGateResult> {
  if (!isAndroid()) return { handled: false };

  await browser.switchContext("NATIVE_APP");

  // Если WebView уже готов — окно обновления не показывалось
  const start = Date.now();
  let buttonVisible = false;
  while (Date.now() - start < waitMs) {
    const contexts = (await browser.getContexts()) as string[];
    if (contexts.some((c) => c.toUpperCase().includes("WEBVIEW"))) {
      return { handled: false };
    }
    const btn = await $(`id=${UPDATE_BUTTON_ID}`);
    if (await btn.isExisting()) {
      buttonVisible = true;
      break;
    }
    await browser.pause(400);
  }

  if (!buttonVisible) return { handled: false };

  const btn = await $(`id=${UPDATE_BUTTON_ID}`);
  const buttonText = (await btn.getText().catch(() => "")) || "";
  const providerPkg = await getCurrentWebViewProvider();

  // Идём по кнопке «Обновить ...» (как требует сценарий)
  await btn.click();
  await browser.pause(1500);

  // Дополнительно проверяем, не открылась ли ссылка Play Store / браузера с конкретным id
  const currentPkg = (await browser.getCurrentPackage().catch(() => "")) || "";
  const target = classifyTarget(`${buttonText} ${currentPkg}`, providerPkg);
  console.log(
    `[webview-gate] Update screen detected ("${buttonText}", provider="${providerPkg}", min=${MIN_CHROME_MAJOR}) -> target=${target}`
  );

  if (isBrowserStack()) {
    throw new Error(
      `BrowserStack device has outdated ${target} (< ${MIN_CHROME_MAJOR}). Pick a newer OS/device or pre-update ${target}.`
    );
  }

  const abis = await getDeviceAbis();
  const apkPath = resolveBundledApk(target, abis);
  if (!apkPath) {
    throw new Error(
      `Update screen requires ${target} ${MIN_CHROME_MAJOR}, but no matching APK found in ${VENDOR_DIR} ` +
        `(device ABIs: ${abis.join(", ") || "unknown"}). ` +
        `Expected ${target}-106*.apk or env ${target === "chrome" ? "CHROME_106_APK" : "WEBVIEW_106_APK"}.`
    );
  }

  console.log(`[webview-gate] Installing ${apkPath} ...`);
  await browser.installApp(apkPath);

  console.log(`[webview-gate] Relaunching ${APP_PACKAGE} ...`);
  await browser.terminateApp(APP_PACKAGE);
  await browser.pause(500);
  await browser.activateApp(APP_PACKAGE);
  await browser.pause(2500);

  // Убеждаемся, что окно обновления больше не показывается
  const btnAfter = await $(`id=${UPDATE_BUTTON_ID}`);
  if (await btnAfter.isExisting()) {
    const afterProvider = await getCurrentWebViewProvider();
    throw new Error(
      `WebView update screen is still shown after installing ${apkPath} (provider: ${afterProvider}). ` +
        `Ensure APK ABI matches device (${abis.join(", ")}) and its versionCode is >= installed version.`
    );
  }

  return { handled: true, target, apkPath };
}
