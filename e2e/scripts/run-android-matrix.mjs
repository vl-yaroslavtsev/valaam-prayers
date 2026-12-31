import { execFileSync, spawn } from "node:child_process";
import { existsSync } from "node:fs";
import net from "node:net";
import path from "node:path";

const E2E_DIR = path.resolve(import.meta.dirname, "..");
const WEB_DIR = path.resolve(E2E_DIR, "..");
const ANDROID_PROJECT_DIR = path.resolve(
  E2E_DIR,
  "../../../../StudioProjects/valaam-prayers-android"
);
const modeArg = process.argv[2];
const mode = modeArg === "full" || modeArg === "offline" ? modeArg : "smoke";
const dryRun = process.argv.includes("--dry-run");
const skipBuildFlag = process.argv.includes("--no-build") || process.env.E2E_SKIP_BUILD === "true";

const DEFAULT_MATRICES = {
  smoke: {
    suite: "smoke",
    includeUsb: false,
    avds: ["valaam_api35", "valaam_api26"],
    noReset: false,
  },
  full: {
    suite: "full",
    includeUsb: true,
    avds: ["valaam_api26", "valaam_api33", "valaam_api35"],
    noReset: false,
  },
  offline: {
    suite: "offline",
    includeUsb: false,
    avds: ["valaam_api26", "valaam_api33", "valaam_api35"],
    noReset: true,
  },
};

function resolveSdkRoot() {
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Android", "Sdk"),
    process.env.HOME && path.join(process.env.HOME, "Library", "Android", "sdk"),
    process.env.HOME && path.join(process.env.HOME, "Android", "Sdk"),
  ].filter(Boolean);
  return candidates.find((p) => existsSync(p)) || "";
}

const sdkRoot = resolveSdkRoot();
const isWin = process.platform === "win32";
const adbBin = sdkRoot
  ? path.join(sdkRoot, "platform-tools", isWin ? "adb.exe" : "adb")
  : isWin
    ? "adb.exe"
    : "adb";
const emulatorBin = sdkRoot
  ? path.join(sdkRoot, "emulator", isWin ? "emulator.exe" : "emulator")
  : isWin
    ? "emulator.exe"
    : "emulator";

const baseEnv = { ...process.env };
if (sdkRoot && !baseEnv.ANDROID_HOME) baseEnv.ANDROID_HOME = sdkRoot;
if (!baseEnv.JAVA_HOME && isWin) {
  const jbr = "C:\\Program Files\\Android\\Android Studio\\jbr";
  if (existsSync(jbr)) baseEnv.JAVA_HOME = jbr;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function runAdb(args, allowFail = false) {
  try {
    return execFileSync(adbBin, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
  } catch (err) {
    if (allowFail) return "";
    throw err;
  }
}

function listConnectedDevices() {
  const out = runAdb(["devices"], true);
  return out
    .split(/\r?\n/)
    .slice(1)
    .map((line) => line.trim().split(/\s+/))
    .filter((parts) => parts.length >= 2 && parts[1] === "device")
    .map(([serial]) => serial);
}

function getEmulatorAvdName(serial) {
  const out = runAdb(["-s", serial, "emu", "avd", "name"], true);
  const firstLine = out.split(/\r?\n/).map((l) => l.trim()).find((l) => l && l !== "OK");
  return firstLine || "";
}

function isDeviceLocked(serial) {
  const win = runAdb(["-s", serial, "shell", "dumpsys", "window"], true);
  if (/mDreamingLockscreen=true|isStatusBarKeyguard=true|mShowingLockscreen=true/.test(win)) {
    return true;
  }
  const power = runAdb(["-s", serial, "shell", "dumpsys", "power"], true);
  return /mWakefulness=Asleep|mWakefulness=Dozing/.test(power);
}

function listAvailableAvds() {
  try {
    const out = execFileSync(emulatorBin, ["-list-avds"], {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
    });
    return out
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter(Boolean);
  } catch {
    return [];
  }
}

function isPortOpen(port, host = "127.0.0.1") {
  return new Promise((resolve) => {
    const socket = net.createConnection({ port, host });
    socket.once("connect", () => {
      socket.destroy();
      resolve(true);
    });
    socket.once("error", () => {
      socket.destroy();
      resolve(false);
    });
  });
}

async function ensureAppiumRunning() {
  const port = Number(baseEnv.APPIUM_PORT || 4723);
  if (await isPortOpen(port)) {
    console.log(`[e2e-matrix] Appium уже запущен на порту ${port}.`);
    return null;
  }
  console.log(`[e2e-matrix] Запускаю Appium на порту ${port}...`);
  const appiumProc = spawn(process.execPath, [path.join(E2E_DIR, "scripts", "start-appium.mjs")], {
    cwd: E2E_DIR,
    env: baseEnv,
    stdio: "ignore",
  });

  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (appiumProc.exitCode !== null) {
      throw new Error(`Appium завершился преждевременно с кодом ${appiumProc.exitCode}`);
    }
    if (await isPortOpen(port)) {
      console.log(`[e2e-matrix] Appium готов на порту ${port}.`);
      return appiumProc;
    }
    await sleep(500);
  }
  appiumProc.kill();
  throw new Error(`Appium не поднялся на порту ${port} за 30 с`);
}

async function startAvdAndWait(avdName) {
  // Проверяем, не запущен ли уже этот AVD
  const existingEmulators = listConnectedDevices().filter((s) => s.startsWith("emulator-"));
  for (const serial of existingEmulators) {
    if (getEmulatorAvdName(serial) === avdName) {
      console.log(`[e2e-matrix] Эмулятор ${avdName} уже запущен (${serial}), переиспользую.`);
      return { serial, startedByUs: false, proc: null };
    }
  }

  console.log(`[e2e-matrix] Запускаю эмулятор ${avdName}...`);
  const before = new Set(existingEmulators);
  const proc = spawn(emulatorBin, ["-avd", avdName, "-no-boot-anim"], {
    env: baseEnv,
    stdio: "ignore",
    detached: false,
  });

  let serial = "";
  const appearDeadline = Date.now() + 90_000;
  while (Date.now() < appearDeadline) {
    if (proc.exitCode !== null) {
      throw new Error(`Эмулятор ${avdName} завершился с кодом ${proc.exitCode}`);
    }
    const emus = listConnectedDevices().filter((s) => s.startsWith("emulator-"));
    for (const s of emus) {
      if (!before.has(s) || getEmulatorAvdName(s) === avdName) {
        serial = s;
        break;
      }
    }
    if (serial) break;
    await sleep(1500);
  }
  if (!serial) {
    proc.kill();
    throw new Error(`Эмулятор ${avdName} не появился в adb devices за 90 с`);
  }

  const bootDeadline = Date.now() + 120_000;
  while (Date.now() < bootDeadline) {
    const completed = runAdb(["-s", serial, "shell", "getprop", "sys.boot_completed"], true);
    if (completed === "1") {
      await sleep(2000);
      console.log(`[e2e-matrix] Эмулятор ${avdName} (${serial}) загрузился.`);
      return { serial, startedByUs: true, proc };
    }
    await sleep(2000);
  }

  runAdb(["-s", serial, "emu", "kill"], true);
  throw new Error(`Эмулятор ${avdName} (${serial}) не завершил загрузку за 120 с`);
}

async function stopAvd(serial) {
  console.log(`[e2e-matrix] Останавливаю эмулятор ${serial}...`);
  runAdb(["-s", serial, "emu", "kill"], true);
  const deadline = Date.now() + 20_000;
  while (Date.now() < deadline) {
    if (!listConnectedDevices().includes(serial)) break;
    await sleep(1000);
  }
}

const DEFAULT_APK = path.join(
  ANDROID_PROJECT_DIR,
  "app",
  "build",
  "outputs",
  "apk",
  "debug",
  "app-debug.apk"
);

function shouldBuildApk(cfg) {
  if (skipBuildFlag) return { build: false, reason: "отключено флагом (--no-build / E2E_SKIP_BUILD)" };
  if (cfg.noReset || baseEnv.NO_RESET === "true") return { build: false, reason: "режим noReset / offline" };
  if (baseEnv.APK_PATH) return { build: false, reason: `указан явный APK_PATH (${baseEnv.APK_PATH})` };
  return { build: true, reason: "" };
}

function buildDebugApk() {
  console.log(`\n[e2e-matrix] Шаг 1/2: Сборка веба и seed (npm run native:debug)...`);
  execFileSync("npm", ["run", "native:debug"], {
    cwd: WEB_DIR,
    env: baseEnv,
    stdio: "inherit",
    shell: isWin,
  });

  const gradleWrapper = path.join(ANDROID_PROJECT_DIR, isWin ? "gradlew.bat" : "gradlew");
  if (!existsSync(gradleWrapper)) {
    throw new Error(`Gradle wrapper не найден: ${gradleWrapper}`);
  }

  console.log(`\n[e2e-matrix] Шаг 2/2: Сборка Android debug APK (:app:assembleDebug)...`);
  execFileSync(isWin ? "gradlew.bat" : "./gradlew", [":app:assembleDebug"], {
    cwd: ANDROID_PROJECT_DIR,
    env: baseEnv,
    stdio: "inherit",
    shell: isWin,
  });

  if (!existsSync(DEFAULT_APK)) {
    throw new Error(`После сборки APK не найден по пути ${DEFAULT_APK}`);
  }
  console.log(`[e2e-matrix] APK готов: ${DEFAULT_APK}\n`);
}

function installDebugApkIfNeeded(serial) {
  if (baseEnv.NO_RESET === "true") return;
  const apkPath = baseEnv.APK_PATH || DEFAULT_APK;
  if (!existsSync(apkPath)) {
    console.warn(`[e2e-matrix] APK не найден по пути ${apkPath}, пропускаю предварительную установку.`);
    return;
  }
  console.log(`[e2e-matrix] Устанавливаю свежий APK на ${serial}: ${path.basename(apkPath)}...`);
  execFileSync(adbBin, ["-s", serial, "install", "-r", "-t", apkPath], {
    stdio: "inherit",
  });
}

function runWdio({ suite, udid, deviceName, noReset = false }) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const wdioBin = path.join(E2E_DIR, "node_modules", ".bin", isWin ? "wdio.cmd" : "wdio");
    const args = ["run", "config/wdio.android.conf.ts", "--suite", suite];
    const env = {
      ...baseEnv,
      ...(noReset ? { NO_RESET: "true", MOCHA_TIMEOUT: baseEnv.MOCHA_TIMEOUT || "900000", NEW_COMMAND_TIMEOUT: baseEnv.NEW_COMMAND_TIMEOUT || "600" } : {}),
      UDID: udid,
      DEVICE_NAME: deviceName,
    };

    console.log(`\n============================================================`);
    console.log(`[e2e-matrix] Запуск suite="${suite}" на ${deviceName} (${udid})`);
    console.log(`============================================================\n`);

    const child = spawn(wdioBin, args, {
      cwd: E2E_DIR,
      env,
      stdio: "inherit",
      shell: isWin,
    });
    child.on("exit", (code) => {
      resolve({
        deviceName,
        udid,
        passed: code === 0,
        durationSec: Math.round((Date.now() - startedAt) / 1000),
      });
    });
  });
}

async function main() {
  const cfg = DEFAULT_MATRICES[mode];
  const buildDecision = shouldBuildApk(cfg);

  // Если явно передан UDID — запускаем только на одном выбранном устройстве (обратная совместимость)
  if (baseEnv.UDID) {
    const target = {
      kind: "explicit",
      udid: baseEnv.UDID,
      deviceName: baseEnv.DEVICE_NAME || baseEnv.UDID,
    };
    if (dryRun) {
      console.log(
        `[dry-run] mode=${mode} suite=${cfg.suite} build=${buildDecision.build}${buildDecision.reason ? ` (${buildDecision.reason})` : ""} target=${JSON.stringify(target)}`
      );
      return;
    }
    if (buildDecision.build) {
      buildDebugApk();
    } else {
      console.log(`[e2e-matrix] Сборка APK пропущена: ${buildDecision.reason}.`);
    }
    const appiumProc = await ensureAppiumRunning();
    try {
      installDebugApkIfNeeded(target.udid);
      const res = await runWdio({
        suite: cfg.suite,
        udid: target.udid,
        deviceName: target.deviceName,
        noReset: Boolean(cfg.noReset),
      });
      process.exitCode = res.passed ? 0 : 1;
    } finally {
      appiumProc?.kill();
    }
    return;
  }

  const availableAvds = new Set(listAvailableAvds());
  const requestedAvds = baseEnv.E2E_AVDS
    ? baseEnv.E2E_AVDS.split(",").map((s) => s.trim()).filter(Boolean)
    : cfg.avds;

  const targets = [];

  // 1. Для full автоматически добавляем подключённый по USB реальный телефон (если не отключено через E2E_SKIP_USB=true)
  if (cfg.includeUsb && baseEnv.E2E_SKIP_USB !== "true") {
    const usbDevices = listConnectedDevices().filter((s) => !s.startsWith("emulator-"));
    if (usbDevices.length > 0) {
      for (const serial of usbDevices) {
        const model = runAdb(["-s", serial, "shell", "getprop", "ro.product.model"], true) || serial;
        if (isDeviceLocked(serial)) {
          console.warn(
            `[e2e-matrix] USB-телефон ${model} (${serial}) заблокирован — пропускаю (разблокируйте экран для прогона на нём).`
          );
          continue;
        }
        targets.push({ kind: "usb", udid: serial, deviceName: `${model} (${serial})` });
      }
    } else {
      console.log(`[e2e-matrix] Реальный телефон по USB не подключён — пропускаю USB-шаг.`);
    }
  }

  // 2. Эмуляторы из матрицы
  for (const avd of requestedAvds) {
    if (availableAvds.size > 0 && !availableAvds.has(avd)) {
      console.warn(`[e2e-matrix] AVD "${avd}" не найден среди установленных (${[...availableAvds].join(", ")}) — пропускаю.`);
      continue;
    }
    targets.push({ kind: "avd", avdName: avd, deviceName: avd });
  }

  if (targets.length === 0) {
    console.error("[e2e-matrix] Не найдено ни одного целевого устройства для запуска.");
    process.exit(1);
  }

  console.log(`[e2e-matrix] Режим: ${mode} (suite="${cfg.suite}"), устройства (${targets.length}):`);
  for (const t of targets) {
    console.log(`  - ${t.deviceName} [${t.kind}]`);
  }
  console.log(
    `[e2e-matrix] Сборка APK: ${buildDecision.build ? "да (native:debug + :app:assembleDebug)" : `нет (${buildDecision.reason})`}`
  );

  if (dryRun) {
    return;
  }

  if (buildDecision.build) {
    buildDebugApk();
  }

  const appiumProc = await ensureAppiumRunning();
  const results = [];

  try {
    for (const target of targets) {
      if (target.kind === "usb") {
        installDebugApkIfNeeded(target.udid);
        const res = await runWdio({
          suite: cfg.suite,
          udid: target.udid,
          deviceName: target.deviceName,
          noReset: Boolean(cfg.noReset),
        });
        results.push(res);
      } else {
        let avdHandle = null;
        try {
          avdHandle = await startAvdAndWait(target.avdName);
          installDebugApkIfNeeded(avdHandle.serial);
          const res = await runWdio({
            suite: cfg.suite,
            udid: avdHandle.serial,
            deviceName: target.avdName,
            noReset: Boolean(cfg.noReset),
          });
          results.push(res);
        } catch (err) {
          console.error(`[e2e-matrix] Ошибка на ${target.avdName}:`, err);
          results.push({
            deviceName: target.avdName,
            udid: avdHandle?.serial || "n/a",
            passed: false,
            durationSec: 0,
          });
        } finally {
          if (avdHandle?.startedByUs) {
            await stopAvd(avdHandle.serial);
          }
        }
      }
    }
  } finally {
    appiumProc?.kill();
  }

  console.log(`\n==================== ИТОГИ E2E (${mode.toUpperCase()}) ====================`);
  for (const r of results) {
    const icon = r.passed ? "PASS" : "FAIL";
    console.log(`  [${icon}] ${r.deviceName} (${r.udid}) — ${r.durationSec}s`);
  }
  console.log(`============================================================\n`);

  if (results.some((r) => !r.passed)) {
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error("[e2e-matrix] Критическая ошибка:", err);
  process.exit(1);
});
