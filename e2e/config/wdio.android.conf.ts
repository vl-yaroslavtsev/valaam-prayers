import path from "node:path";
import { sharedConfig } from "./wdio.shared.conf.js";

const DEFAULT_APK = path.resolve(
  import.meta.dirname,
  "../../../../../StudioProjects/valaam-prayers-android/app/build/outputs/apk/debug/app-debug.apk"
);

export const config = {
  ...sharedConfig,
  hostname: process.env.APPIUM_HOST || "127.0.0.1",
  port: Number(process.env.APPIUM_PORT || 4723),
  path: "/",
  capabilities: [
    {
      platformName: "Android",
      "appium:automationName": "UiAutomator2",
      "appium:deviceName": process.env.DEVICE_NAME || "Android Emulator",
      ...(process.env.UDID ? { "appium:udid": process.env.UDID } : {}),
      ...(process.env.PLATFORM_VERSION ? { "appium:platformVersion": process.env.PLATFORM_VERSION } : {}),
      "appium:app": process.env.APK_PATH || DEFAULT_APK,
      "appium:appPackage": process.env.APP_PACKAGE || "ru.valaam.android.guide",
      "appium:appActivity": process.env.APP_ACTIVITY || "ru.valaam.webapp.MainActivity",
      "appium:autoGrantPermissions": true,
      "appium:noReset": process.env.NO_RESET === "true",
      "appium:newCommandTimeout": Number(process.env.NEW_COMMAND_TIMEOUT || 180),
      "appium:chromedriverAutodownload": true,
      "appium:ensureWebviewsHavePages": true,
      "appium:webviewConnectTimeout": 30_000,
    },
  ],
};
