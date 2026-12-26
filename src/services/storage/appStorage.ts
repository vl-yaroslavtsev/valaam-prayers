import { nativeCall } from "@/services/native/nativeRpc";

const USER_KV_TABLE = "user-kv";

interface UserKvRow {
  key: string;
  value: string;
}

/**
 * Синхронное key-value хранилище приложения.
 *
 * ВАЖНО: не пишите напрямую в `localStorage` нигде в приложении — всегда используйте `appStorage`.
 * В нативном Android-приложении SDK ЮKassa (`AdditionalInfoWebViewActivity.onDestroy()`) вызывает
 * `WebStorage.getInstance().deleteAllData()`, что целиком стирает `localStorage` и `IndexedDB`
 * всех origin'ов приложения.
 *
 * В браузере `appStorage` работает напрямую с `localStorage`.
 * В нативном приложении (`initAppStorage` в `initStorage`) держит кэш в памяти
 * и пишет в пользовательскую таблицу `user-kv` нативной БД (`ValaamUserDatabase` / `user.sqlite`),
 * благодаря чему данные не стираются ЮKassa SDK и попадают в облачный бэкап.
 */
let nativeCache: Map<string, string> | null = null;
const pendingWrites = new Map<string, Promise<void>>();

function readBrowserStorage(key: string): string | null {
  if (typeof localStorage === "undefined") return null;
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeBrowserStorage(key: string, value: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.setItem(key, value);
  } catch {
    // Игнорируем ограничения хранилища
  }
}

function removeBrowserStorage(key: string): void {
  if (typeof localStorage === "undefined") return;
  try {
    localStorage.removeItem(key);
  } catch {
    // Игнорируем ограничения хранилища
  }
}

function enqueueNativeWrite(key: string, op: () => Promise<unknown>): void {
  const prev = pendingWrites.get(key) ?? Promise.resolve();
  const next = prev
    .then(op)
    .catch((err) => {
      console.error(`appStorage: не удалось записать ключ "${key}" в ${USER_KV_TABLE}:`, err);
    })
    .then(() => {
      if (pendingWrites.get(key) === next) {
        pendingWrites.delete(key);
      }
    });
  pendingWrites.set(key, next);
}

function collectBrowserEntries(): UserKvRow[] {
  if (typeof localStorage === "undefined") return [];
  const entries: UserKvRow[] = [];
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const key = localStorage.key(i);
      if (key === null) continue;
      const value = localStorage.getItem(key);
      if (value !== null) entries.push({ key, value });
    }
  } catch {
    // Доступ к localStorage может быть ограничен
  }
  return entries;
}

/**
 * Подключает нативную таблицу `user-kv` и разово переносит туда ключи,
 * которые уже успели сохраниться в `localStorage`.
 * Если нативная сборка старая и не знает таблицу `user-kv`, остаёмся на `localStorage`.
 */
export async function initAppStorage(): Promise<boolean> {
  try {
    const rows = (await nativeCall("db.getAll", { table: USER_KV_TABLE })) as UserKvRow[];
    const cache = new Map<string, string>();
    for (const row of rows) {
      if (row && typeof row.key === "string" && typeof row.value === "string") {
        cache.set(row.key, row.value);
      }
    }

    const toMigrate: UserKvRow[] = [];
    for (const entry of collectBrowserEntries()) {
      if (!cache.has(entry.key)) {
        cache.set(entry.key, entry.value);
        toMigrate.push(entry);
      }
    }
    if (toMigrate.length > 0) {
      await nativeCall("db.putAll", { table: USER_KV_TABLE, items: toMigrate });
    }

    nativeCache = cache;
    return true;
  } catch (err) {
    console.warn("appStorage: нативная таблица user-kv недоступна, работаем через localStorage:", err);
    nativeCache = null;
    return false;
  }
}

export function resetAppStorageToBrowser(): void {
  nativeCache = null;
  pendingWrites.clear();
}

export async function flushAppStorage(): Promise<void> {
  await Promise.all([...pendingWrites.values()]);
}

export function isNativeAppStorageActive(): boolean {
  return nativeCache !== null;
}

export const appStorage = {
  getItem(key: string): string | null {
    if (nativeCache !== null) {
      return nativeCache.get(key) ?? null;
    }
    return readBrowserStorage(key);
  },

  setItem(key: string, value: string): void {
    const strValue = String(value);
    if (nativeCache !== null) {
      nativeCache.set(key, strValue);
      enqueueNativeWrite(key, () =>
        nativeCall("db.put", { table: USER_KV_TABLE, item: { key, value: strValue } })
      );
      return;
    }
    writeBrowserStorage(key, strValue);
  },

  removeItem(key: string): void {
    if (nativeCache !== null) {
      nativeCache.delete(key);
      enqueueNativeWrite(key, () => nativeCall("db.delete", { table: USER_KV_TABLE, key }));
      return;
    }
    removeBrowserStorage(key);
  },
};
