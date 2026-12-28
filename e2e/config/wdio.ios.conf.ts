import { sharedConfig } from "./wdio.shared.conf.js";

export const config = {
  ...sharedConfig,
  hostname: process.env.APPIUM_HOST || "127.0.0.1",
  port: Number(process.env.APPIUM_PORT || 4723),
  path: "/",
  capabilities: [
    {
      platformName: "iOS",
      "appium:automationName": "XCUITest",
      "appium:deviceName": process.env.DEVICE_NAME || "iPhone 15",
      ...(process.env.UDID ? { "appium:udid": process.env.UDID } : {}),
      "appium:platformVersion": process.env.PLATFORM_VERSION || "17.5",
      ...(process.env.APP_PATH ? { "appium:app": process.env.APP_PATH } : {}),
      "appium:bundleId": process.env.BUNDLE_ID || "ru.valaam.tour",
      "appium:autoAcceptAlerts": true,
      "appium:noReset": process.env.NO_RESET === "true",
      "appium:newCommandTimeout": 180,
      "appium:webviewConnectTimeout": 30_000,
    },
  ],
};
