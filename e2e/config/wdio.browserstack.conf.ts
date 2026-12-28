import { sharedConfig } from "./wdio.shared.conf.js";

const bsPlatform = (process.env.BS_PLATFORM || "android").toLowerCase();
const isIOS = bsPlatform === "ios";

const androidCaps = {
  platformName: "Android",
  "appium:automationName": "UiAutomator2",
  "appium:deviceName": process.env.BS_DEVICE || "Samsung Galaxy S23",
  "appium:platformVersion": process.env.BS_OS_VERSION || "13.0",
  "appium:app": process.env.BS_APP,
  "appium:autoGrantPermissions": true,
  "appium:ensureWebviewsHavePages": true,
  "bstack:options": {
    userName: process.env.BS_USER,
    accessKey: process.env.BS_KEY,
    projectName: process.env.BS_PROJECT || "Valaam Prayers",
    buildName: process.env.BS_BUILD || `android-${new Date().toISOString().slice(0, 10)}`,
    sessionName: "Valaam Prayers E2E (Android)",
    debug: true,
    networkLogs: true,
  },
};

const iosCaps = {
  platformName: "iOS",
  "appium:automationName": "XCUITest",
  "appium:deviceName": process.env.BS_DEVICE || "iPhone 15",
  "appium:platformVersion": process.env.BS_OS_VERSION || "17",
  "appium:app": process.env.BS_APP,
  "appium:autoAcceptAlerts": true,
  "bstack:options": {
    userName: process.env.BS_USER,
    accessKey: process.env.BS_KEY,
    projectName: process.env.BS_PROJECT || "Valaam Prayers",
    buildName: process.env.BS_BUILD || `ios-${new Date().toISOString().slice(0, 10)}`,
    sessionName: "Valaam Prayers E2E (iOS)",
    debug: true,
    networkLogs: true,
  },
};

export const config = {
  ...sharedConfig,
  protocol: "https" as const,
  hostname: "hub-cloud.browserstack.com",
  port: 443,
  path: "/wd/hub",
  user: process.env.BS_USER,
  key: process.env.BS_KEY,
  capabilities: [isIOS ? iosCaps : androidCaps],
};
