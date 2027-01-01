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
      ...(process.env.PLATFORM_VERSION ? { "appium:platformVersion": process.env.PLATFORM_VERSION } : {}),
      ...(process.env.APP_PATH ? { "appium:app": process.env.APP_PATH } : {}),
      "appium:bundleId": process.env.BUNDLE_ID || "ru.valaam.tour",
      "appium:autoAcceptAlerts": true,
      "appium:noReset": process.env.NO_RESET === "true",
      "appium:newCommandTimeout": Number(process.env.NEW_COMMAND_TIMEOUT || 180),
      "appium:webviewConnectTimeout": 30_000,
      "appium:includeSafariInWebviews": false,
      ...(process.env.XCODE_ORG_ID ? { "appium:xcodeOrgId": process.env.XCODE_ORG_ID } : {}),
      ...(process.env.XCODE_SIGNING_ID ? { "appium:xcodeSigningId": process.env.XCODE_SIGNING_ID } : {}),
      ...(process.env.WDA_LOCAL_PORT ? { "appium:wdaLocalPort": Number(process.env.WDA_LOCAL_PORT) } : {}),
      ...(process.env.UPDATED_WDA_BUNDLE_ID
        ? { "appium:updatedWDABundleId": process.env.UPDATED_WDA_BUNDLE_ID }
        : {}),
      ...(process.env.XCODE_ORG_ID
        ? { "appium:allowProvisioningDeviceRegistration": true }
        : {}),
    },
  ],
};
