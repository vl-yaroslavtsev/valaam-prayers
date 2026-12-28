import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import path from "node:path";

const env = { ...process.env };

if (!env.ANDROID_HOME && !env.ANDROID_SDK_ROOT) {
  const candidates = [
    env.LOCALAPPDATA && path.join(env.LOCALAPPDATA, "Android", "Sdk"),
    env.HOME && path.join(env.HOME, "Library", "Android", "sdk"),
    env.HOME && path.join(env.HOME, "Android", "Sdk"),
  ].filter(Boolean);
  const found = candidates.find((p) => existsSync(p));
  if (found) env.ANDROID_HOME = found;
}

if (!env.JAVA_HOME && process.platform === "win32") {
  const jbr = "C:\\Program Files\\Android\\Android Studio\\jbr";
  if (existsSync(jbr)) env.JAVA_HOME = jbr;
}

const appiumBin = path.resolve(
  import.meta.dirname,
  "../node_modules/.bin",
  process.platform === "win32" ? "appium.cmd" : "appium"
);

const child = spawn(appiumBin, ["--allow-insecure=adb_shell,chromedriver_autodownload", ...process.argv.slice(2)], {
  env,
  stdio: "inherit",
  shell: process.platform === "win32",
});

child.on("exit", (code) => process.exit(code ?? 0));
