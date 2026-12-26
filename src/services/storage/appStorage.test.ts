import fs from "node:fs";
import path from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  appStorage,
  flushAppStorage,
  initAppStorage,
  isNativeAppStorageActive,
  resetAppStorageToBrowser,
} from "@/services/storage/appStorage";
import { getClientId, getConfirmedEmail, rememberConfirmedEmail } from "@/services/rites/ritesApi";
import { FakeNativeBackend, FakeNativeError } from "@/test/fakeNativeBackend";

let uninstall: (() => void) | null = null;

beforeEach(() => {
  localStorage.clear();
  resetAppStorageToBrowser();
});

afterEach(() => {
  uninstall?.();
  uninstall = null;
  resetAppStorageToBrowser();
  localStorage.clear();
});

describe("appStorage", () => {
  it("в браузерном режиме работает напрямую с localStorage", () => {
    expect(isNativeAppStorageActive()).toBe(false);

    appStorage.setItem("k1", "v1");
    expect(localStorage.getItem("k1")).toBe("v1");
    expect(appStorage.getItem("k1")).toBe("v1");

    appStorage.removeItem("k1");
    expect(localStorage.getItem("k1")).toBeNull();
    expect(appStorage.getItem("k1")).toBeNull();
  });

  it("в нативном режиме читает user-kv и разово переносит недостающие ключи из localStorage", async () => {
    localStorage.setItem("rites-client-id", "mt.from-ls");
    localStorage.setItem("rites-email", "old@valaam.ru");

    const backend = new FakeNativeBackend();
    uninstall = backend.install({ platform: "android" });
    await backend.calls; // noop
    // Предзаполняем один ключ в нативной БД — он должен иметь приоритет над localStorage
    const { nativeCall } = await import("@/services/native/nativeRpc");
    await nativeCall("db.put", {
      table: "user-kv",
      item: { key: "rites-email", value: "native@valaam.ru" },
    });

    const active = await initAppStorage();
    expect(active).toBe(true);
    expect(isNativeAppStorageActive()).toBe(true);

    expect(appStorage.getItem("rites-email")).toBe("native@valaam.ru");
    expect(appStorage.getItem("rites-client-id")).toBe("mt.from-ls");

    const dump = backend.dump("user-kv") as Array<{ key: string; value: string }>;
    expect(dump).toEqual(
      expect.arrayContaining([
        { key: "rites-email", value: "native@valaam.ru" },
        { key: "rites-client-id", value: "mt.from-ls" },
      ])
    );
  });

  it("переживает полную очистку localStorage (имитация WebStorage.deleteAllData из SDK ЮKassa)", async () => {
    const backend = new FakeNativeBackend();
    uninstall = backend.install({ platform: "android" });
    await initAppStorage();

    const firstId = getClientId();
    rememberConfirmedEmail("user@valaam.ru|hash123");
    await flushAppStorage();

    // Симулируем очистку WebStorage внутри процесса
    localStorage.clear();

    // В текущем процессе данные не пропадают
    expect(getClientId()).toBe(firstId);
    expect(getConfirmedEmail()).toBe("user@valaam.ru|hash123");

    // И после «перезапуска» приложения (сброс кэша в памяти) всё восстанавливается из user-kv
    resetAppStorageToBrowser();
    await initAppStorage();
    expect(getClientId()).toBe(firstId);
    expect(getConfirmedEmail()).toBe("user@valaam.ru|hash123");
  });

  it("сохраняет порядок последовательных setItem / removeItem для одного ключа", async () => {
    const backend = new FakeNativeBackend();
    uninstall = backend.install({ platform: "ios" });
    await initAppStorage();

    appStorage.setItem("foo", "1");
    appStorage.setItem("foo", "2");
    appStorage.removeItem("foo");
    appStorage.setItem("foo", "3");
    await flushAppStorage();

    expect(appStorage.getItem("foo")).toBe("3");
    expect(backend.dump("user-kv")).toEqual([{ key: "foo", value: "3" }]);

    appStorage.removeItem("foo");
    await flushAppStorage();
    expect(appStorage.getItem("foo")).toBeNull();
    expect(backend.dump("user-kv")).toEqual([]);
  });

  it("откатывается на localStorage, если старая нативка не знает таблицу user-kv", async () => {
    localStorage.setItem("rites-client-id", "mt.keep");
    const backend = new FakeNativeBackend();
    backend.on("db.getAll", ({ table }) => {
      if (table === "user-kv") {
        throw new FakeNativeError("UNKNOWN_TABLE", "Table user-kv is unknown");
      }
      return [];
    });
    uninstall = backend.install({ platform: "android" });

    const active = await initAppStorage();
    expect(active).toBe(false);
    expect(isNativeAppStorageActive()).toBe(false);
    expect(appStorage.getItem("rites-client-id")).toBe("mt.keep");
  });

  it("в production-коде src/ нет прямых обращений к localStorage вне appStorage.ts", () => {
    const srcRoot = path.resolve(import.meta.dirname, "../..");
    const allowedRelative = path.normalize("services/storage/appStorage.ts");
    const offenders: string[] = [];

    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) {
          if (entry.name === "test" && dir === srcRoot) continue;
          walk(full);
          continue;
        }
        if (!/\.(?:ts|vue|js)$/.test(entry.name) || entry.name.includes(".test.")) continue;
        const rel = path.relative(srcRoot, full);
        if (rel === allowedRelative) continue;

        const source = fs.readFileSync(full, "utf8");
        const withoutComments = source
          .replace(/\/\*[\s\S]*?\*\//g, "")
          .replace(/\/\/[^\n]*/g, "");
        if (/\blocalStorage\b/.test(withoutComments)) {
          offenders.push(rel);
        }
      }
    };

    walk(srcRoot);

    expect(
      offenders,
      "Нельзя обращаться к localStorage напрямую — используйте appStorage (@/services/storage/appStorage). " +
        "В Android SDK ЮKassa AdditionalInfoWebViewActivity.onDestroy() вызывает WebStorage.getInstance().deleteAllData(), " +
        "целиком стирая localStorage. Найдено в: " +
        offenders.join(", ")
    ).toEqual([]);
  });
});
