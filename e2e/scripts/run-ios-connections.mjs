import { execFileSync, spawn } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import net from "node:net";
import os from "node:os";
import path from "node:path";

const E2E_DIR = path.resolve(import.meta.dirname, "..");
const BUNDLE_ID = process.env.BUNDLE_ID || "ru.valaam.tour";
const TEAM_ID = process.env.XCODE_ORG_ID || "UPP599X9V4";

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

function findUsbIphone() {
  if (process.env.UDID) {
    return {
      udid: process.env.UDID,
      name: process.env.DEVICE_NAME || process.env.UDID,
      version: process.env.PLATFORM_VERSION || "",
    };
  }
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "valaam-ios-conn-"));
  const jsonPath = path.join(tmpDir, "devices.json");
  try {
    runCmd("xcrun", ["devicectl", "list", "devices", "--json-output", jsonPath], true);
    if (!existsSync(jsonPath)) return null;
    const parsed = JSON.parse(readFileSync(jsonPath, "utf8"));
    for (const dev of parsed?.result?.devices || []) {
      const platform = String(dev?.hardwareProperties?.platform || "").toLowerCase();
      const reality = String(dev?.hardwareProperties?.reality || "").toLowerCase();
      const transport = String(dev?.connectionProperties?.transportType || "").toLowerCase();
      if (platform !== "ios" || reality !== "physical") continue;
      if (transport && transport !== "wired" && transport !== "usb") continue;
      const udid = String(dev?.hardwareProperties?.udid || "").trim();
      if (!udid) continue;
      return {
        udid,
        name: String(dev?.deviceProperties?.name || udid),
        version: String(dev?.deviceProperties?.osVersionNumber || ""),
      };
    }
    return null;
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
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
  const port = Number(process.env.APPIUM_PORT || 4723);
  if (await isPortOpen(port)) return null;
  const appiumProc = spawn(process.execPath, [path.join(E2E_DIR, "scripts", "start-appium.mjs")], {
    cwd: E2E_DIR,
    env: process.env,
    stdio: "ignore",
  });
  const deadline = Date.now() + 30_000;
  while (Date.now() < deadline) {
    if (appiumProc.exitCode !== null) {
      throw new Error(`Appium завершился преждевременно с кодом ${appiumProc.exitCode}`);
    }
    if (await isPortOpen(port)) return appiumProc;
    await new Promise((r) => setTimeout(r, 400));
  }
  appiumProc.kill();
  throw new Error("Appium не поднялся за 30 с");
}

async function main() {
  const device = findUsbIphone();
  if (!device) {
    console.error("[e2e-ios-connections] Реальный iPhone по USB не найден.");
    process.exit(1);
  }

  const appPath =
    process.env.IOS_DEVICE_APP_PATH ||
    process.env.APP_PATH ||
    "";
  if (appPath && existsSync(appPath)) {
    console.log(`[e2e-ios-connections] Ставлю ${appPath} на ${device.udid}`);
    execFileSync("xcrun", ["devicectl", "device", "install", "app", "--device", device.udid, appPath], {
      stdio: "inherit",
    });
  }

  const appiumProc = await ensureAppiumRunning();
  const wdioBin = path.join(E2E_DIR, "node_modules", ".bin", "wdio");
  const env = {
    ...process.env,
    UDID: device.udid,
    DEVICE_NAME: device.name,
    PLATFORM_VERSION: device.version,
    IS_REAL_DEVICE: "true",
    NO_RESET: "true",
    BUNDLE_ID,
    XCODE_ORG_ID: TEAM_ID,
    XCODE_SIGNING_ID: process.env.XCODE_SIGNING_ID || "Apple Development",
    UPDATED_WDA_BUNDLE_ID: process.env.UPDATED_WDA_BUNDLE_ID || "ru.valaam.WebDriverAgentRunner",
    MOCHA_TIMEOUT: process.env.MOCHA_TIMEOUT || "720000",
    NEW_COMMAND_TIMEOUT: process.env.NEW_COMMAND_TIMEOUT || "600",
  };

  console.log(`[e2e-ios-connections] ${device.name} iOS ${device.version} [${device.udid}]`);
  const code = await new Promise((resolve) => {
    const child = spawn(wdioBin, ["run", "config/wdio.ios.conf.ts", "--suite", "connections"], {
      cwd: E2E_DIR,
      env,
      stdio: "inherit",
    });
    child.on("exit", (exitCode) => resolve(exitCode ?? 1));
  });
  appiumProc?.kill();
  process.exit(code);
}

main().catch((err) => {
  console.error("[e2e-ios-connections]", err);
  process.exit(1);
});
