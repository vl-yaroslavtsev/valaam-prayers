import type { Options } from "@wdio/types";
import { mkdirSync } from "node:fs";
import path from "node:path";

const REPORTS_DIR = path.resolve(import.meta.dirname, "../artifacts");

export const sharedConfig: Omit<Options.Testrunner, "capabilities"> = {
  runner: "local",
  specs: ["../specs/**/*.spec.ts"],
  suites: {
    smoke: [
      "../specs/01-offline-and-theme.spec.ts",
      "../specs/02-reader.spec.ts",
      "../specs/03-calendar-and-saint.spec.ts",
    ],
    full: [
      "../specs/01-offline-and-theme.spec.ts",
      "../specs/02-reader.spec.ts",
      "../specs/03-calendar-and-saint.spec.ts",
      "../specs/04-rites.spec.ts",
      "../specs/05-rites-payment-storage.spec.ts",
    ],
  },
  maxInstances: 1,
  logLevel: (process.env.LOG_LEVEL as Options.Testrunner["logLevel"]) || "warn",
  waitforTimeout: 15_000,
  connectionRetryTimeout: 120_000,
  connectionRetryCount: 2,
  framework: "mocha",
  reporters: ["spec"],
  mochaOpts: {
    ui: "bdd",
    timeout: 180_000,
    grep: process.env.MOCHA_GREP,
  },
  beforeTest() {
    mkdirSync(REPORTS_DIR, { recursive: true });
  },
  async afterTest(test, _context, { passed }) {
    if (!passed) {
      const safe = test.title.replace(/[^\p{L}\p{N}_-]+/gu, "_").slice(0, 80);
      await browser.saveScreenshot(path.join(REPORTS_DIR, `FAIL_${safe}.png`)).catch(() => {});
    }
  },
};
