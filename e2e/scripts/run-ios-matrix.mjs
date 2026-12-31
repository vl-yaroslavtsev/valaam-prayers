import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const E2E_DIR = path.resolve(import.meta.dirname, "..");
const WEB_DIR = path.resolve(E2E_DIR, "..");
const BUNDLE_ID = process.env.BUNDLE_ID || "ru.valaam.tour";
const modeArg = process.argv[2];
const mode = modeArg === "full" || modeArg === "offline" ? modeArg : "smoke";
const dryRun = process.argv.includes("--dry-run");
const skipBuildFlag = process.argv.includes("--no-build") || process.env.E2E_SKIP_BUILD === "true";

function resolveIosProjectDir() {
  const candidates = [
    process.env.IOS_PROJECT_DIR,
    path.resolve(WEB_DIR, "../valaam-prayers-ios"),
    path.resolve(WEB_DIR, "../../valaam-prayers-ios"),
  ].filter(Boolean);
  return candidates.find((p) => existsSync(path.join(p, "Valaam.xcodeproj"))) || candidates[0];
}

const IOS_PROJECT_DIR = resolveIosProjectDir();

/**
 * Матрица устройств iOS (аналог Android-матрицы):
 * - 15.4: минимальная поддерживаемая iOS (IPHONEOS_DEPLOYMENT_TARGET = 15.4, Safari/WebKit 15.4)
 * - 17:   ключевой рубеж (ValaamWidget >= 17.0, EventKit fullAccess >= 17.0, WKWebView.isInspectable >= 16.4)
 * - latest: новейшая установленная версия iOS в Xcode
 * - USB:  реальное подключённое iOS-устройство (только в full, пропускается если не подключено или E2E_SKIP_USB=true)
 */
const DEFAULT_MATRICES = {
  smoke: {
    suite: "smoke",
    includeUsb: false,
    simulators: ["latest", "15.4"],
    noReset: false,
  },
  full: {
    suite: "full",
    includeUsb: true,
    simulators: ["15.4", "17", "latest"],
    noReset: false,
  },
  offline: {
    suite: "offline",
    includeUsb: false,
    simulators: ["15.4", "17", "latest"],
    noReset: true,
  },
};

const baseEnv = { ...process.env };
const isMac = process.platform === "darwin";
const isWin = process.platform === "win32";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

function runCmd(bin, args, allowFail = false) {
  try {
    return execFileSync(bin, args, {
      encoding: "utf8",
      stdio: ["ignore", "pipe", "pipe"],
      maxBuffer: 16 * 1024 * 1024,
    }).trim();
  } catch (err) {
    if (allowFail) return "";
    throw err;
  }
}

function parseVersionTuple(v) {
  return String(v || "")
    .split(".")
    .map((n) => Number.parseInt(n, 10) || 0);
}

function compareVersions(a, b) {
  const pa = parseVersionTuple(a);
  const pb = parseVersionTuple(b);
  const len = Math.max(pa.length, pb.length);
  for (let i = 0; i < len; i++) {
    const diff = (pa[i] || 0) - (pb[i] || 0);
    if (diff !== 0) return diff;
  }
  return 0;
}

function parseRuntimeVersion(runtimeId) {
  // Пример: "com.apple.CoreSimulator.SimRuntime.iOS-17-5" -> "17.5"
  const m = String(runtimeId || "").match(/SimRuntime\.iOS-(\d+(?:-\d+)*)/i);
  if (!m) return "";
  return m[1].replace(/-/g, ".");
}

function listAvailableSimulators() {
  if (!isMac) return [];
  const raw = runCmd("xcrun", ["simctl", "list", "devices", "available", "-j"], true);
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    const devicesMap = parsed.devices || {};
    const list = [];
    for (const [runtimeId, devices] of Object.entries(devicesMap)) {
      const version = parseRuntimeVersion(runtimeId);
      if (!version || !Array.isArray(devices)) continue;
      for (const dev of devices) {
        if (dev.isAvailable === false) continue;
        list.push({
          udid: String(dev.udid || ""),
          name: String(dev.name || ""),
          state: String(dev.state || ""),
          version,
          runtimeId,
        });
      }
    }
    return list;
  } catch {
    return [];
  }
}

function preferredPhoneRank(name) {
  const n = name.toLowerCase();
  if (!n.includes("iphone")) return 1000;
  if (n.includes("se")) return 500;
  if (n.includes("mini")) return 400;
  if (n.includes("pro max")) return 120;
  if (n.includes("plus")) return 110;
  if (n.includes("pro")) return 90;
  return 50;
}

/**
 * Подбирает симулятор по спецификации:
 * - "latest"
 * - "15.4" / "17" / "17.5"
 * - "iPhone 13:15.4" / "iPhone 16:latest"
 */
function resolveSimulatorTarget(spec, available) {
  const [rawName, rawVer] = spec.includes(":") ? spec.split(":", 2).map((s) => s.trim()) : ["", spec.trim()];
  const wantVer = rawVer || "latest";

  let pool = available.filter((d) =>
    rawName ? d.name.toLowerCase() === rawName.toLowerCase() : d.name.toLowerCase().includes("iphone")
  );
  if (pool.length === 0 && rawName) {
    pool = available.filter((d) => d.name.toLowerCase().includes(rawName.toLowerCase()));
  }
  if (pool.length === 0) return null;

  if (wantVer.toLowerCase() === "latest") {
    pool.sort((a, b) => {
      const vCmp = compareVersions(b.version, a.version);
      if (vCmp !== 0) return vCmp;
      return preferredPhoneRank(a.name) - preferredPhoneRank(b.name);
    });
    return pool[0];
  }

  const exact = pool.filter((d) => d.version === wantVer);
  const prefix = exact.length > 0 ? exact : pool.filter((d) => d.version === wantVer || d.version.startsWith(`${wantVer}.`));
  if (prefix.length === 0) return null;

  prefix.sort((a, b) => {
    const vCmp = compareVersions(b.version, a.version);
    if (vCmp !== 0) return vCmp;
    return preferredPhoneRank(a.name) - preferredPhoneRank(b.name);
  });
  return prefix[0];
}

function listConnectedUsbIosDevices() {
  if (!isMac) return [];

  // 1. Xcode 15+: xcrun devicectl list devices --json-output
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "valaam-ios-devs-"));
  const jsonPath = path.join(tmpDir, "devices.json");
  try {
    runCmd("xcrun", ["devicectl", "list", "devices", "--json-output", jsonPath], true);
    if (existsSync(jsonPath)) {
      const parsed = JSON.parse(readFileSync(jsonPath, "utf8"));
      const rawDevices = parsed?.result?.devices || [];
      const found = [];
      for (const dev of rawDevices) {
        const platform = String(dev?.hardwareProperties?.platform || "").toLowerCase();
        const reality = String(dev?.hardwareProperties?.reality || "").toLowerCase();
        const transport = String(dev?.connectionProperties?.transportType || "").toLowerCase();
        const tunnelState = String(dev?.connectionProperties?.tunnelState || "").toLowerCase();
        if (platform !== "ios" || reality !== "physical") continue;
        // Подключён по USB или активен туннель
        const isConnected =
          transport === "wired" ||
          tunnelState === "connected" ||
          Boolean(dev?.connectionProperties?.pairingState === "paired" && transport);
        if (!isConnected) continue;
        const udid = String(dev?.hardwareProperties?.udid || dev?.identifier || "").trim();
        const name = String(dev?.deviceProperties?.name || dev?.hardwareProperties?.marketingName || udid).trim();
        const version = String(dev?.deviceProperties?.osVersionNumber || "").trim();
        if (udid) {
          found.push({ udid, name, version });
        }
      }
      if (found.length > 0) return found;
    }
  } catch {
    // fallback ниже
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }

  // 2. Fallback: xcrun xctrace list devices
  const traceOut = runCmd("xcrun", ["xctrace", "list", "devices"], true);
  if (!traceOut) return [];
  const devices = [];
  let inDevicesSection = false;
  for (const line of traceOut.split(/\r?\n/)) {
    if (/^==\s*Devices\s*==/i.test(line)) {
      inDevicesSection = true;
      continue;
    }
    if (/^==\s*Simulators\s*==/i.test(line)) {
      break;
    }
    if (!inDevicesSection) continue;
    // Формат: "iPhone 15 Pro (17.5.1) (00008130-001234567890001E)"
    const m = line.match(/^(.+?)\s+\((\d+\.\d+(?:\.\d+)?)\)\s+\(([0-9A-Fa-f-]+)\)$/);
    if (m && /iphone|ipad/i.test(m[1])) {
      devices.push({ name: m[1].trim(), version: m[2].trim(), udid: m[3].trim() });
    }
  }
  return devices;
}

function findLatestDerivedDataApp(sdkSubdir) {
  const home = process.env.HOME;
  if (!home) return "";
  const derivedRoot = path.join(home, "Library", "Developer", "Xcode", "DerivedData");
  if (!existsSync(derivedRoot)) return "";
  const candidates = [];
  for (const entry of readdirSync(derivedRoot)) {
    if (!entry.startsWith("Valaam-")) continue;
    const appPath = path.join(derivedRoot, entry, "Build", "Products", sdkSubdir, "Valaam.app");
    if (existsSync(appPath)) {
      try {
        candidates.push({ appPath, mtimeMs: statSync(appPath).mtimeMs });
      } catch {
        // ignore
      }
    }
  }
  candidates.sort((a, b) => b.mtimeMs - a.mtimeMs);
  return candidates[0]?.appPath || "";
}

function resolveAppPath(isRealDevice) {
  if (isRealDevice) {
    if (baseEnv.IOS_DEVICE_APP_PATH && existsSync(baseEnv.IOS_DEVICE_APP_PATH)) {
      return baseEnv.IOS_DEVICE_APP_PATH;
    }
    if (baseEnv.APP_PATH && existsSync(baseEnv.APP_PATH)) {
      return baseEnv.APP_PATH;
    }
    return findLatestDerivedDataApp("Debug-iphoneos");
  }
  if (baseEnv.APP_PATH && existsSync(baseEnv.APP_PATH)) {
    return baseEnv.APP_PATH;
  }
  return findLatestDerivedDataApp("Debug-iphonesimulator");
}

function getIosBuildPlan(cfg, targets) {
  if (skipBuildFlag) {
    return { build: false, buildSim: false, buildDevice: false, reason: "отключено флагом (--no-build / E2E_SKIP_BUILD)" };
  }
  if (cfg.noReset || baseEnv.NO_RESET === "true") {
    return { build: false, buildSim: false, buildDevice: false, reason: "режим noReset / offline" };
  }
  const hasSim = targets.some((t) => !t.isRealDevice);
  const hasDevice = targets.some((t) => t.isRealDevice);
  const buildSim = hasSim && !baseEnv.APP_PATH;
  const buildDevice = hasDevice && !baseEnv.IOS_DEVICE_APP_PATH && !baseEnv.APP_PATH;

  if (!buildSim && !buildDevice) {
    const explicitPath = baseEnv.IOS_DEVICE_APP_PATH || baseEnv.APP_PATH;
    return {
      build: false,
      buildSim: false,
      buildDevice: false,
      reason: explicitPath ? `указан явный путь к .app (${explicitPath})` : "нет целевых устройств для сборки",
    };
  }
  return { build: true, buildSim, buildDevice, reason: "" };
}

function buildIosDebugApps(plan) {
  const xcodeproj = path.join(IOS_PROJECT_DIR, "Valaam.xcodeproj");
  if (!existsSync(xcodeproj)) {
    throw new Error(`Xcode-проект не найден: ${xcodeproj} (задайте IOS_PROJECT_DIR)`);
  }

  const sdks = [
    ...(plan.buildSim ? ["iphonesimulator"] : []),
    ...(plan.buildDevice ? ["iphoneos"] : []),
  ];
  const totalSteps = 1 + sdks.length;

  console.log(`\n[e2e-ios-matrix] Шаг 1/${totalSteps}: Сборка веба и seed (npm run native:debug)...`);
  execFileSync("npm", ["run", "native:debug"], {
    cwd: WEB_DIR,
    env: baseEnv,
    stdio: "inherit",
    shell: isWin,
  });

  sdks.forEach((sdk, idx) => {
    const stepNum = idx + 2;
    console.log(`\n[e2e-ios-matrix] Шаг ${stepNum}/${totalSteps}: Сборка iOS Debug (${sdk})...`);
    const args = [
      "-project",
      xcodeproj,
      "-scheme",
      "Valaam",
      "-configuration",
      "Debug",
      "-sdk",
      sdk,
      ...(sdk === "iphoneos" ? ["-allowProvisioningUpdates"] : []),
      `WEB_PROJECT_DIR=${WEB_DIR}`,
      "build",
    ];
    execFileSync("xcodebuild", args, {
      cwd: IOS_PROJECT_DIR,
      env: baseEnv,
      stdio: "inherit",
    });
  });

  console.log(`[e2e-ios-matrix] iOS Debug сборка завершена (${sdks.join(", ")}).\n`);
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
    console.log(`[e2e-ios-matrix] Appium уже запущен на порту ${port}.`);
    return null;
  }
  console.log(`[e2e-ios-matrix] Запускаю Appium на порту ${port}...`);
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
      console.log(`[e2e-ios-matrix] Appium готов на порту ${port}.`);
      return appiumProc;
    }
    await sleep(500);
  }
  appiumProc.kill();
  throw new Error(`Appium не поднялся на порту ${port} за 30 с`);
}

async function bootSimulatorAndWait(sim) {
  if (sim.state === "Booted") {
    console.log(`[e2e-ios-matrix] Симулятор ${sim.name} (iOS ${sim.version}, ${sim.udid}) уже запущен, переиспользую.`);
    return { udid: sim.udid, startedByUs: false };
  }
  console.log(`[e2e-ios-matrix] Запускаю симулятор ${sim.name} (iOS ${sim.version}, ${sim.udid})...`);
  runCmd("xcrun", ["simctl", "boot", sim.udid], true);
  runCmd("xcrun", ["simctl", "bootstatus", sim.udid, "-b"], false);
  await sleep(1500);
  console.log(`[e2e-ios-matrix] Симулятор ${sim.name} (${sim.udid}) загрузился.`);
  return { udid: sim.udid, startedByUs: true };
}

function shutdownSimulator(udid) {
  console.log(`[e2e-ios-matrix] Останавливаю симулятор ${udid}...`);
  runCmd("xcrun", ["simctl", "shutdown", udid], true);
}

function prepareSimulatorApp(udid, appPath, noReset) {
  if (!noReset && appPath && existsSync(appPath)) {
    console.log(`[e2e-ios-matrix] Устанавливаю свежий Valaam.app на симулятор ${udid}...`);
    runCmd("xcrun", ["simctl", "install", udid, appPath], false);
  } else if (!appPath) {
    console.warn(`[e2e-ios-matrix] Valaam.app не найден (задайте APP_PATH или соберите Debug-сборку в Xcode) — использую уже установленное приложение.`);
  }
  // Выдаём доступ к системному календарю, чтобы тест напоминаний (п. 14) не блокировался системным алертом
  runCmd("xcrun", ["simctl", "privacy", udid, "grant", "calendar", BUNDLE_ID], true);
}

function runWdio({ suite, udid, deviceName, platformVersion, appPath, isRealDevice = false, noReset = false }) {
  return new Promise((resolve) => {
    const startedAt = Date.now();
    const wdioBin = path.join(E2E_DIR, "node_modules", ".bin", isWin ? "wdio.cmd" : "wdio");
    const args = ["run", "config/wdio.ios.conf.ts", "--suite", suite];
    const env = {
      ...baseEnv,
      ...(noReset
        ? {
            NO_RESET: "true",
            MOCHA_TIMEOUT: baseEnv.MOCHA_TIMEOUT || "900000",
            NEW_COMMAND_TIMEOUT: baseEnv.NEW_COMMAND_TIMEOUT || "600",
          }
        : {}),
      UDID: udid,
      DEVICE_NAME: deviceName,
      ...(platformVersion ? { PLATFORM_VERSION: platformVersion } : {}),
      ...(appPath ? { APP_PATH: appPath } : {}),
      IS_REAL_DEVICE: isRealDevice ? "true" : "false",
    };

    console.log(`\n============================================================`);
    console.log(
      `[e2e-ios-matrix] Запуск suite="${suite}" на ${deviceName}${platformVersion ? ` (iOS ${platformVersion})` : ""} [${udid}]`
    );
    console.log(`============================================================\n`);

    const child = spawn(wdioBin, args, {
      cwd: E2E_DIR,
      env,
      stdio: "inherit",
      shell: isWin,
    });
    child.on("exit", (code) => {
      resolve({
        deviceName: platformVersion ? `${deviceName} (iOS ${platformVersion})` : deviceName,
        udid,
        passed: code === 0,
        durationSec: Math.round((Date.now() - startedAt) / 1000),
      });
    });
  });
}

async function main() {
  const cfg = DEFAULT_MATRICES[mode];

  if (!isMac && !dryRun) {
    console.error("[e2e-ios-matrix] Локальный запуск iOS e2e требует macOS с Xcode и xcrun simctl.");
    console.error("[e2e-ios-matrix] Для облачного прогона с Windows используйте BrowserStack: BS_PLATFORM=ios npm run e2e:bs");
    process.exit(1);
  }

  // Если явно передан UDID — запускаем только на одном выбранном устройстве (обратная совместимость)
  if (baseEnv.UDID) {
    const isRealDevice = baseEnv.IS_REAL_DEVICE === "true";
    const target = {
      kind: "explicit",
      udid: baseEnv.UDID,
      deviceName: baseEnv.DEVICE_NAME || baseEnv.UDID,
      platformVersion: baseEnv.PLATFORM_VERSION || "",
      isRealDevice,
    };
    const buildPlan = getIosBuildPlan(cfg, [target]);
    if (dryRun) {
      const appPath = resolveAppPath(isRealDevice);
      const sdks = [...(buildPlan.buildSim ? ["iphonesimulator"] : []), ...(buildPlan.buildDevice ? ["iphoneos"] : [])];
      console.log(
        `[dry-run] mode=${mode} suite=${cfg.suite} build=${buildPlan.build}${buildPlan.build ? ` (${sdks.join("+")})` : ` (${buildPlan.reason})`} target=${JSON.stringify({ ...target, appPath })}`
      );
      return;
    }
    if (buildPlan.build) {
      buildIosDebugApps(buildPlan);
    } else {
      console.log(`[e2e-ios-matrix] Сборка .app пропущена: ${buildPlan.reason}.`);
    }
    const appPath = resolveAppPath(isRealDevice);
    const appiumProc = await ensureAppiumRunning();
    try {
      if (!isRealDevice) {
        prepareSimulatorApp(target.udid, appPath, Boolean(cfg.noReset));
      }
      const res = await runWdio({
        suite: cfg.suite,
        udid: target.udid,
        deviceName: target.deviceName,
        platformVersion: target.platformVersion,
        appPath,
        isRealDevice,
        noReset: Boolean(cfg.noReset),
      });
      process.exitCode = res.passed ? 0 : 1;
    } finally {
      appiumProc?.kill();
    }
    return;
  }

  const requestedSpecs = baseEnv.E2E_IOS_SIMULATORS
    ? baseEnv.E2E_IOS_SIMULATORS.split(",").map((s) => s.trim()).filter(Boolean)
    : cfg.simulators;

  if (!isMac && dryRun) {
    const mockTargets = [
      ...(cfg.includeUsb && baseEnv.E2E_SKIP_USB !== "true" ? [{ isRealDevice: true }] : []),
      ...requestedSpecs.map(() => ({ isRealDevice: false })),
    ];
    const buildPlan = getIosBuildPlan(cfg, mockTargets);
    const sdks = [...(buildPlan.buildSim ? ["iphonesimulator"] : []), ...(buildPlan.buildDevice ? ["iphoneos"] : [])];
    console.log(
      `[dry-run] mode=${mode} suite=${cfg.suite} includeUsb=${cfg.includeUsb && baseEnv.E2E_SKIP_USB !== "true"} requestedSimulators=${JSON.stringify(requestedSpecs)} noReset=${cfg.noReset} build=${buildPlan.build}${buildPlan.build ? ` (${sdks.join("+")})` : ` (${buildPlan.reason})`}`
    );
    return;
  }

  const targets = [];

  // 1. Для full автоматически добавляем подключённое по USB реальное iOS-устройство (если не отключено через E2E_SKIP_USB=true)
  if (cfg.includeUsb && baseEnv.E2E_SKIP_USB !== "true") {
    const usbDevices = listConnectedUsbIosDevices();
    if (usbDevices.length > 0) {
      for (const dev of usbDevices) {
        targets.push({
          kind: "usb",
          udid: dev.udid,
          deviceName: dev.name,
          platformVersion: dev.version,
          isRealDevice: true,
        });
      }
    } else {
      console.log(`[e2e-ios-matrix] Реальное iOS-устройство по USB не подключено — пропускаю USB-шаг.`);
    }
  }

  // 2. Симуляторы из матрицы
  const availableSims = listAvailableSimulators();
  const seenUdids = new Set();
  for (const spec of requestedSpecs) {
    const resolved = resolveSimulatorTarget(spec, availableSims);
    if (!resolved) {
      console.warn(
        `[e2e-ios-matrix] Симулятор для "${spec}" не найден среди установленных в Xcode — пропускаю (установите runtime iOS ${spec} в Xcode Settings -> Platforms).`
      );
      continue;
    }
    if (seenUdids.has(resolved.udid)) {
      console.log(
        `[e2e-ios-matrix] Спецификация "${spec}" совпала с уже добавленным ${resolved.name} (iOS ${resolved.version}) — пропускаю дубликат.`
      );
      continue;
    }
    seenUdids.add(resolved.udid);
    targets.push({
      kind: "simulator",
      sim: resolved,
      udid: resolved.udid,
      deviceName: resolved.name,
      platformVersion: resolved.version,
      isRealDevice: false,
    });
  }

  if (targets.length === 0) {
    console.error("[e2e-ios-matrix] Не найдено ни одного целевого iOS-устройства/симулятора для запуска.");
    process.exit(1);
  }

  const buildPlan = getIosBuildPlan(cfg, targets);
  const buildSdks = [
    ...(buildPlan.buildSim ? ["iphonesimulator"] : []),
    ...(buildPlan.buildDevice ? ["iphoneos"] : []),
  ];

  console.log(`[e2e-ios-matrix] Режим: ${mode} (suite="${cfg.suite}"), устройства (${targets.length}):`);
  for (const t of targets) {
    console.log(`  - ${t.deviceName} (iOS ${t.platformVersion || "?"}) [${t.kind}] (${t.udid})`);
  }
  console.log(
    `[e2e-ios-matrix] Сборка .app: ${buildPlan.build ? `да (native:debug + xcodebuild: ${buildSdks.join(", ")})` : `нет (${buildPlan.reason})`}`
  );

  if (dryRun) {
    return;
  }

  if (buildPlan.build) {
    buildIosDebugApps(buildPlan);
  }

  const appiumProc = await ensureAppiumRunning();
  const results = [];

  try {
    for (const target of targets) {
      const appPath = resolveAppPath(target.isRealDevice);
      if (target.kind === "usb") {
        const res = await runWdio({
          suite: cfg.suite,
          udid: target.udid,
          deviceName: target.deviceName,
          platformVersion: target.platformVersion,
          appPath,
          isRealDevice: true,
          noReset: Boolean(cfg.noReset),
        });
        results.push(res);
      } else {
        let simHandle = null;
        try {
          simHandle = await bootSimulatorAndWait(target.sim);
          prepareSimulatorApp(simHandle.udid, appPath, Boolean(cfg.noReset));
          const res = await runWdio({
            suite: cfg.suite,
            udid: simHandle.udid,
            deviceName: target.deviceName,
            platformVersion: target.platformVersion,
            appPath,
            isRealDevice: false,
            noReset: Boolean(cfg.noReset),
          });
          results.push(res);
        } catch (err) {
          console.error(`[e2e-ios-matrix] Ошибка на ${target.deviceName} (iOS ${target.platformVersion}):`, err);
          results.push({
            deviceName: `${target.deviceName} (iOS ${target.platformVersion})`,
            udid: target.udid,
            passed: false,
            durationSec: 0,
          });
        } finally {
          if (simHandle?.startedByUs) {
            shutdownSimulator(simHandle.udid);
          }
        }
      }
    }
  } finally {
    appiumProc?.kill();
  }

  console.log(`\n==================== ИТОГИ iOS E2E (${mode.toUpperCase()}) ====================`);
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
  console.error("[e2e-ios-matrix] Критическая ошибка:", err);
  process.exit(1);
});
