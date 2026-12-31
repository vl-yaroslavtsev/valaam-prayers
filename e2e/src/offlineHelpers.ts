import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import {
  closeSync,
  copyFileSync,
  existsSync,
  mkdtempSync,
  openSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
} from "node:fs";
import os from "node:os";
import path from "node:path";
import { DatabaseSync } from "node:sqlite";
import {
  activePageText,
  ensureWebViewReady,
  goBackInActiveTab,
  openMenuItem,
  openTab,
  waitForImagesLoaded,
} from "./app.js";
import {
  APP_ACTIVITY,
  APP_PACKAGE,
  IOS_BUNDLE_ID,
  isIOS,
  sendNativeRpc,
  setOffline,
  switchToNative,
  switchToWebView,
} from "./platform.js";

export type OfflineTestModuleId = "saints" | "calendarIcons";

const DISK_FILLER_PREFIX = "/data/local/tmp/e2e_disk_filler";

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

function resolveAdbBin(): string {
  const isWin = process.platform === "win32";
  const candidates = [
    process.env.ANDROID_HOME,
    process.env.ANDROID_SDK_ROOT,
    process.env.LOCALAPPDATA && path.join(process.env.LOCALAPPDATA, "Android", "Sdk"),
    process.env.HOME && path.join(process.env.HOME, "Library", "Android", "sdk"),
    process.env.HOME && path.join(process.env.HOME, "Android", "Sdk"),
  ].filter(Boolean) as string[];
  for (const root of candidates) {
    const bin = path.join(root, "platform-tools", isWin ? "adb.exe" : "adb");
    if (existsSync(bin)) return bin;
  }
  return isWin ? "adb.exe" : "adb";
}

const ADB_BIN = resolveAdbBin();

export function getTargetUdid(): string {
  const fromEnv = process.env.UDID?.trim();
  if (fromEnv) return fromEnv;
  const caps = (browser.capabilities || {}) as Record<string, unknown>;
  const fromCaps = String(caps["appium:udid"] || caps.udid || caps["appium:deviceUDID"] || "").trim();
  if (fromCaps) return fromCaps;
  throw new Error("UDID is required for offline resilience tests (set env UDID)");
}

export function hostAdb(
  args: string[],
  options: { allowFail?: boolean; timeoutMs?: number } = {}
): string {
  const udid = getTargetUdid();
  try {
    return execFileSync(ADB_BIN, ["-s", udid, ...args], {
      encoding: "utf8",
      timeout: options.timeoutMs ?? 30_000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (err) {
    if (options.allowFail) return "";
    throw err;
  }
}

export function hostSimctl(
  args: string[],
  options: { allowFail?: boolean; timeoutMs?: number } = {}
): string {
  try {
    return execFileSync("xcrun", ["simctl", ...args], {
      encoding: "utf8",
      timeout: options.timeoutMs ?? 30_000,
      maxBuffer: 16 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    }).trim();
  } catch (err) {
    if (options.allowFail) return "";
    throw err;
  }
}

function getIosDataContainer(): string {
  const udid = getTargetUdid();
  return hostSimctl(["get_app_container", udid, IOS_BUNDLE_ID, "data"], { allowFail: true });
}

function getIosAppGroupContainer(groupId = "group.ru.valaam.tour.app"): string {
  const udid = getTargetUdid();
  const out = hostSimctl(["get_app_container", udid, IOS_BUNDLE_ID, "groups"], { allowFail: true });
  for (const line of out.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (trimmed.startsWith(groupId)) {
      const parts = trimmed.split(/\s+/);
      if (parts.length >= 2) return parts.slice(1).join(" ");
    }
  }
  return "";
}

function listFilesRecursive(dir: string, rootDir = dir): string[] {
  if (!dir || !existsSync(dir)) return [];
  const results: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      results.push(...listFilesRecursive(full, rootDir));
    } else if (entry.isFile()) {
      results.push(path.relative(rootDir, full).replace(/\\/g, "/"));
    }
  }
  return results;
}

let iosCrashCheckSinceMs = Date.now();

function streamAdbExecOutToFile(args: string[], destPath: string, timeoutMs = 90_000): boolean {
  const udid = getTargetUdid();
  const fd = openSync(destPath, "w");
  try {
    const res = spawnSync(ADB_BIN, ["-s", udid, "exec-out", ...args], {
      timeout: timeoutMs,
      stdio: ["ignore", fd, "pipe"],
    });
    return res.status === 0;
  } catch {
    return false;
  } finally {
    closeSync(fd);
  }
}

let cachedHasSqlite3: boolean | null = null;
function hasDeviceSqlite3(): boolean {
  if (cachedHasSqlite3 !== null) return cachedHasSqlite3;
  const out = hostAdb(["shell", "which", "sqlite3"], { allowFail: true });
  cachedHasSqlite3 = out.trim().startsWith("/");
  return cachedHasSqlite3;
}

function queryDeviceSqlite3(sql: string): string | null {
  if (!hasDeviceSqlite3()) return null;
  const escapedSql = sql.replace(/"/g, '\\"');
  const out = hostAdb(
    ["shell", `run-as ${APP_PACKAGE} sqlite3 -cmd '.timeout 5000' databases/valaam_content "${escapedSql}"`],
    {
      allowFail: true,
      timeoutMs: 15_000,
    }
  );
  if (!out || out.includes("Error:") || out.includes("not found")) return null;
  return out.trim();
}

export function getHostApiLevel(): number {
  if (isIOS()) return 0;
  const raw = hostAdb(["shell", "getprop", "ro.build.version.sdk"], { allowFail: true });
  return Number.parseInt(raw.trim(), 10) || 0;
}

export function clearLogcat(): void {
  if (isIOS()) {
    iosCrashCheckSinceMs = Date.now();
    return;
  }
  hostAdb(["logcat", "-c"], { allowFail: true });
}

export function assertNoCrashOrAnr(contextLabel: string): void {
  if (isIOS()) {
    const reportsDir = path.join(os.homedir(), "Library", "Logs", "DiagnosticReports");
    if (!existsSync(reportsDir)) return;
    const crashes: string[] = [];
    for (const name of readdirSync(reportsDir)) {
      if (!/^Valaam.*\.(ips|crash)$/i.test(name)) continue;
      const full = path.join(reportsDir, name);
      try {
        if (statSync(full).mtimeMs >= iosCrashCheckSinceMs) {
          crashes.push(name);
        }
      } catch {
        // ignore
      }
    }
    assert.equal(
      crashes.length,
      0,
      `[${contextLabel}] Обнаружены крэш-отчёты Valaam в DiagnosticReports: ${crashes.join(", ")}`
    );
    return;
  }
  const dump = hostAdb(["logcat", "-d", "-v", "time"], { allowFail: true, timeoutMs: 30_000 });
  if (!dump) return;
  const lines = dump.split(/\r?\n/);

  const fatalLines: string[] = [];
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (line.includes("FATAL EXCEPTION")) {
      const snippet = lines.slice(i, i + 6).join(" | ");
      if (snippet.includes(APP_PACKAGE) || snippet.includes("ru.valaam")) {
        fatalLines.push(snippet);
      }
    }
    if (line.includes(`ANR in ${APP_PACKAGE}`)) {
      fatalLines.push(line);
    }
    if (line.includes("SQLiteFullException") && (line.includes("ru.valaam") || line.includes(APP_PACKAGE))) {
      fatalLines.push(line);
    }
  }

  assert.equal(
    fatalLines.length,
    0,
    `[${contextLabel}] Обнаружены FATAL EXCEPTION / ANR / SQLiteFullException в logcat:\n${fatalLines.slice(0, 5).join("\n")}`
  );
}

export function setEmulatorNetworkSpeed(speed: string, delay = "none", apiLevel = 0): void {
  if (isIOS()) return;
  const udid = getTargetUdid();
  if (!udid.startsWith("emulator-")) return;
  // На Android 8.0 (API 26) QEMU network speed rate-limiter вешает TLS-сокеты к app.valaam.ru
  if (apiLevel > 0 && apiLevel < 30 && speed !== "full") return;
  hostAdb(["emu", "network", "speed", speed], { allowFail: true });
  hostAdb(["emu", "network", "delay", delay], { allowFail: true });
}

function hasActiveDefaultNetwork(): boolean {
  const out = hostAdb(["shell", "dumpsys", "connectivity"], { allowFail: true, timeoutMs: 10_000 });
  const m = out.match(/Active default network:\s*(\S+)/);
  if (!m) return true;
  return m[1].toLowerCase() !== "none";
}

export async function setAirplaneMode(enabled: boolean, apiLevel: number): Promise<void> {
  if (isIOS()) {
    const udid = getTargetUdid();
    // Сохраняем флаг в UserDefaults симулятора, чтобы состояние пережило перезагрузку (тест 3б)
    hostSimctl(
      ["spawn", udid, "defaults", "write", IOS_BUNDLE_ID, "e2e_debug_offline", "-bool", enabled ? "true" : "false"],
      { allowFail: true }
    );
    await setOffline(enabled).catch(() => {});
    await sleep(800);
    return;
  }
  const state = enabled ? "disable" : "enable";
  const applyToggle = () => {
    if (apiLevel >= 30) {
      hostAdb(["shell", "cmd", "connectivity", "airplane-mode", enabled ? "enable" : "disable"], {
        allowFail: false,
      });
      hostAdb(["shell", "cmd", "wifi", "set-wifi-enabled", enabled ? "disabled" : "enabled"], { allowFail: true });
      hostAdb(["shell", "svc", "wifi", state], { allowFail: true });
      hostAdb(["shell", "svc", "data", state], { allowFail: true });
    } else {
      // На API 26 (Android 8.0) гарантируем airplane_mode_on=0 (чтобы не сломать сеть после reboot)
      // и при выключении сети сначала отключаем cellular (`svc data disable`), затем Wi-Fi,
      // чтобы в момент остановки WorkManager не было 1-2 с окна, когда Wi-Fi уже выключен, а cellular ещё активен.
      hostAdb(["shell", "settings", "put", "global", "airplane_mode_on", "0"], { allowFail: true });
      if (enabled) {
        hostAdb(["shell", "svc", "data", "disable"], { allowFail: true });
      }
      hostAdb(["shell", "am", "broadcast", "-a", "io.appium.settings.wifi", "--es", "setstatus", state], {
        allowFail: true,
      });
      hostAdb(
        [
          "shell",
          "am",
          "broadcast",
          "-n",
          "io.appium.settings/.receivers.WiFiConnectionSettingReceiver",
          "-a",
          "io.appium.settings.wifi",
          "--es",
          "setstatus",
          state,
        ],
        { allowFail: true }
      );
      if (!enabled) {
        hostAdb(["shell", "svc", "data", "enable"], { allowFail: true });
      }
    }
  };

  applyToggle();

  // Ждём фактического переключения Active default network в ConnectivityService (до 20 с),
  // при необходимости повторяя переключение каждые ~4 с (на API 26 broadcast после reboot может сработать со 2-й попытки)
  const deadline = Date.now() + 20_000;
  let tries = 0;
  while (Date.now() < deadline) {
    const onlineNow = hasActiveDefaultNetwork();
    if (enabled ? !onlineNow : onlineNow) break;
    tries++;
    if (tries % 4 === 0) {
      applyToggle();
    }
    await sleep(1000);
  }
  await sleep(1000);
}

export interface ModuleStateSnapshot {
  status: string;
  downloadedBytes: number;
  totalBytes: number;
  error?: string;
  waitingForNetwork?: boolean;
  updatedAt?: number;
}

export interface ContentDbMetrics {
  saintDetailsCount: number;
  saintDetailsDistinctCount: number;
  calendarIconsDbCount: number;
  calendarIconsDistinctPaths: number;
  calendarIconsQueuePending: number;
  diskFilesCount: number;
  diskTmpFilesCount: number;
  moduleState: ModuleStateSnapshot | null;
  lastSyncAt: string | null;
  hasCheckpoint: boolean;
}

function readIosContentDbMetrics(moduleId: OfflineTestModuleId): ContentDbMetrics {
  const dataContainer = getIosDataContainer();
  const groupContainer = getIosAppGroupContainer();
  const srcDbPath = dataContainer
    ? path.join(dataContainer, "Library", "Application Support", "Offline", "Content", "content.sqlite")
    : "";
  const imageCacheDir = groupContainer ? path.join(groupContainer, "ImageCache") : "";

  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "valaam-e2e-ios-db-"));
  try {
    let saintDetailsCount = 0;
    let saintDetailsDistinctCount = 0;
    let calendarIconsDbCount = 0;
    let calendarIconsDistinctPaths = 0;
    let calendarIconsQueuePending = 0;
    let calendarIconPaths: string[] = [];
    let moduleState: ModuleStateSnapshot | null = null;
    let lastSyncAt: string | null = null;
    let hasCheckpoint = false;

    if (srcDbPath && existsSync(srcDbPath)) {
      for (let attempt = 1; attempt <= 5; attempt++) {
        const dbPath = path.join(tmpDir, `content_${attempt}.sqlite`);
        copyFileSync(srcDbPath, dbPath);
        const srcWal = `${srcDbPath}-wal`;
        if (existsSync(srcWal)) {
          copyFileSync(srcWal, `${dbPath}-wal`);
        }
        let db: DatabaseSync | null = null;
        try {
          db = new DatabaseSync(dbPath);
          const sRow = db
            .prepare('SELECT COUNT(*) AS cnt, COUNT(DISTINCT id) AS dist FROM "saint-details"')
            .get() as { cnt: number; dist: number };
          saintDetailsCount = Number(sRow?.cnt ?? 0);
          saintDetailsDistinctCount = Number(sRow?.dist ?? 0);

          const iRow = db
            .prepare(
              "SELECT COUNT(*) AS cnt, COUNT(DISTINCT path) AS dist FROM icon_files WHERE module = 'calendarIcons'"
            )
            .get() as { cnt: number; dist: number };
          calendarIconsDbCount = Number(iRow?.cnt ?? 0);
          calendarIconsDistinctPaths = Number(iRow?.dist ?? 0);

          if (
            saintDetailsCount !== saintDetailsDistinctCount ||
            calendarIconsDbCount !== calendarIconsDistinctPaths
          ) {
            throw new Error(
              `Transient torn WAL snapshot (iOS): saints=${saintDetailsCount}/${saintDetailsDistinctCount}, icons=${calendarIconsDbCount}/${calendarIconsDistinctPaths}`
            );
          }

          const qRow = db
            .prepare("SELECT COUNT(*) AS cnt FROM icon_queue WHERE module = 'calendarIcons' AND done = 0")
            .get() as { cnt: number };
          calendarIconsQueuePending = Number(qRow?.cnt ?? 0);

          const msRow = db.prepare("SELECT state FROM module_state WHERE module = ?").get(moduleId) as
            | { state: string }
            | undefined;
          if (msRow?.state) {
            try {
              const parsed = JSON.parse(msRow.state);
              moduleState = {
                status: String(parsed.status || "idle"),
                downloadedBytes: Number(parsed.downloadedBytes || 0),
                totalBytes: Number(parsed.totalBytes || 0),
                error: parsed.error ? String(parsed.error) : undefined,
                waitingForNetwork: Boolean(parsed.waitingForNetwork),
                updatedAt: parsed.updatedAt ? Number(parsed.updatedAt) : undefined,
              };
            } catch {
              // ignore malformed JSON
            }
          }

          const syncRow = db
            .prepare("SELECT payload FROM metadata WHERE key = ?")
            .get(`last_sync_download_${moduleId}`) as { payload: string } | undefined;
          if (syncRow?.payload) {
            try {
              const parsed = JSON.parse(syncRow.payload);
              if (parsed.value) lastSyncAt = String(parsed.value);
            } catch {
              // ignore
            }
          }

          const ttRow = db
            .prepare("SELECT COUNT(*) AS cnt FROM transfer_task WHERE module = ?")
            .get(moduleId) as { cnt: number };
          hasCheckpoint = Number(ttRow?.cnt ?? 0) > 0 || moduleState?.status === "downloading";

          if (moduleId === "calendarIcons") {
            const pathRows = db
              .prepare("SELECT path FROM icon_files WHERE module = 'calendarIcons'")
              .all() as Array<{ path: string }>;
            calendarIconPaths = pathRows
              .map((r) => String(r.path).replace(/^\/+/, ""))
              .filter(Boolean);
          }
          break;
        } catch (err) {
          if (attempt === 5) throw err;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
        } finally {
          db?.close();
        }
      }
    }

    const files = listFilesRecursive(imageCacheDir);
    const diskTmpFilesCount = files.filter((f) => f.includes(".tmp")).length;
    const cacheRelSet = new Set(files.filter((f) => !f.includes(".tmp")));
    const diskFilesCount =
      moduleId === "calendarIcons" && calendarIconPaths.length > 0
        ? calendarIconPaths.filter((p) => cacheRelSet.has(p)).length
        : cacheRelSet.size;

    return {
      saintDetailsCount,
      saintDetailsDistinctCount,
      calendarIconsDbCount,
      calendarIconsDistinctPaths,
      calendarIconsQueuePending,
      diskFilesCount,
      diskTmpFilesCount,
      moduleState,
      lastSyncAt,
      hasCheckpoint,
    };
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

export function readContentDbMetrics(moduleId: OfflineTestModuleId): ContentDbMetrics {
  if (isIOS()) {
    return readIosContentDbMetrics(moduleId);
  }
  const tmpDir = mkdtempSync(path.join(os.tmpdir(), "valaam-e2e-db-"));
  try {
    let saintDetailsCount = 0;
    let saintDetailsDistinctCount = 0;
    let calendarIconsDbCount = 0;
    let calendarIconsDistinctPaths = 0;
    let calendarIconsQueuePending = 0;
    let calendarIconPaths: string[] = [];
    let moduleState: ModuleStateSnapshot | null = null;
    let lastSyncAt: string | null = null;
    let hasCheckpoint = false;

    const parseModuleState = (raw: string | undefined) => {
      if (!raw) return;
      try {
        const parsed = JSON.parse(raw);
        moduleState = {
          status: String(parsed.status || "idle"),
          downloadedBytes: Number(parsed.downloadedBytes || 0),
          totalBytes: Number(parsed.totalBytes || 0),
          error: parsed.error ? String(parsed.error) : undefined,
          waitingForNetwork: Boolean(parsed.waitingForNetwork),
          updatedAt: parsed.updatedAt ? Number(parsed.updatedAt) : undefined,
        };
      } catch {
        // ignore malformed JSON
      }
    };

    const sqliteFast = queryDeviceSqlite3(
      `SELECT (SELECT COUNT(*) FROM saint_details), (SELECT COUNT(DISTINCT id) FROM saint_details), (SELECT COUNT(*) FROM icon_files WHERE module='calendarIcons'), (SELECT COUNT(DISTINCT path) FROM icon_files WHERE module='calendarIcons'), (SELECT COUNT(*) FROM icon_queue WHERE module='calendarIcons' AND done=0), (SELECT COUNT(*) FROM metadata WHERE key='download_checkpoint_${moduleId}');`
    );

    if (sqliteFast && sqliteFast.includes("|")) {
      const parts = sqliteFast.split("\n")[0].split("|");
      saintDetailsCount = Number(parts[0] || 0);
      saintDetailsDistinctCount = Number(parts[1] || 0);
      calendarIconsDbCount = Number(parts[2] || 0);
      calendarIconsDistinctPaths = Number(parts[3] || 0);
      calendarIconsQueuePending = Number(parts[4] || 0);
      hasCheckpoint = Number(parts[5] || 0) > 0;

      const msRaw = queryDeviceSqlite3(`SELECT payload FROM module_state WHERE id='${moduleId}';`);
      parseModuleState(msRaw || undefined);

      const syncRaw = queryDeviceSqlite3(`SELECT payload FROM metadata WHERE key='last_sync_download_${moduleId}';`);
      if (syncRaw) {
        try {
          const parsed = JSON.parse(syncRaw);
          if (parsed.value) lastSyncAt = String(parsed.value);
        } catch {
          // ignore
        }
      }
      if (moduleId === "calendarIcons") {
        const pathsRaw = queryDeviceSqlite3(`SELECT path FROM icon_files WHERE module='calendarIcons';`);
        calendarIconPaths = (pathsRaw || "")
          .split(/\r?\n/)
          .map((l) => l.trim())
          .filter(Boolean);
      }
    } else {
      // Повторяем снимок до 5 раз на случай конкурентного WAL-чекпоинта во время активной записи
      for (let attempt = 1; attempt <= 5; attempt++) {
        const dbPath = path.join(tmpDir, `valaam_content_${attempt}`);
        const okMain = streamAdbExecOutToFile(["run-as", APP_PACKAGE, "cat", "databases/valaam_content"], dbPath);
        const mainSize = okMain && existsSync(dbPath) ? statSync(dbPath).size : 0;
        const isValidSqlite =
          mainSize > 100 && readFileSync(dbPath).subarray(0, 15).toString("utf8").startsWith("SQLite format 3");

        if (!isValidSqlite) {
          if (attempt < 5) {
            Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1000);
            continue;
          }
          break;
        }

        const walPath = `${dbPath}-wal`;
        streamAdbExecOutToFile(["run-as", APP_PACKAGE, "cat", "databases/valaam_content-wal"], walPath);
        if (existsSync(walPath)) {
          const sz = statSync(walPath).size;
          if (sz === 0 || (sz < 128 && readFileSync(walPath).toString("utf8").includes("No such file"))) {
            rmSync(walPath, { force: true });
          }
        }
        // Не копируем -shm (mmap-индекс с Android несовместим с readOnly на Windows) и открываем временную копию
        // в режиме read-write, чтобы SQLite сам корректно переиграл -wal без SQLITE_CORRUPT.
        let db: DatabaseSync | null = null;
        try {
          db = new DatabaseSync(dbPath);
          const sRow = db
            .prepare("SELECT COUNT(*) AS cnt, COUNT(DISTINCT id) AS dist FROM saint_details")
            .get() as { cnt: number; dist: number };
          saintDetailsCount = Number(sRow?.cnt ?? 0);
          saintDetailsDistinctCount = Number(sRow?.dist ?? 0);

          const iRow = db
            .prepare(
              "SELECT COUNT(*) AS cnt, COUNT(DISTINCT path) AS dist FROM icon_files WHERE module = 'calendarIcons'"
            )
            .get() as { cnt: number; dist: number };
          calendarIconsDbCount = Number(iRow?.cnt ?? 0);
          calendarIconsDistinctPaths = Number(iRow?.dist ?? 0);

          // При PRIMARY KEY несовпадение COUNT(*) и COUNT(DISTINCT) возможно только при torn-копии WAL-чекпоинта
          if (
            saintDetailsCount !== saintDetailsDistinctCount ||
            calendarIconsDbCount !== calendarIconsDistinctPaths
          ) {
            throw new Error(
              `Transient torn WAL snapshot: saints=${saintDetailsCount}/${saintDetailsDistinctCount}, icons=${calendarIconsDbCount}/${calendarIconsDistinctPaths}`
            );
          }

          const qRow = db
            .prepare("SELECT COUNT(*) AS cnt FROM icon_queue WHERE module = 'calendarIcons' AND done = 0")
            .get() as { cnt: number };
          calendarIconsQueuePending = Number(qRow?.cnt ?? 0);

          const msRow = db.prepare("SELECT payload FROM module_state WHERE id = ?").get(moduleId) as
            | { payload: string }
            | undefined;
          parseModuleState(msRow?.payload);

          const syncRow = db
            .prepare("SELECT payload FROM metadata WHERE key = ?")
            .get(`last_sync_download_${moduleId}`) as { payload: string } | undefined;
          if (syncRow?.payload) {
            try {
              const parsed = JSON.parse(syncRow.payload);
              if (parsed.value) lastSyncAt = String(parsed.value);
            } catch {
              // ignore
            }
          }

          const cpRow = db
            .prepare("SELECT key FROM metadata WHERE key = ?")
            .get(`download_checkpoint_${moduleId}`) as { key: string } | undefined;
          hasCheckpoint = Boolean(cpRow?.key);
          if (moduleId === "calendarIcons") {
            const pathRows = db
              .prepare("SELECT path FROM icon_files WHERE module = 'calendarIcons'")
              .all() as Array<{ path: string }>;
            calendarIconPaths = pathRows.map((r) => String(r.path)).filter(Boolean);
          }
          break;
        } catch (err) {
          if (attempt === 5) throw err;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1200);
        } finally {
          db?.close();
        }
      }
    }

    const filesOut = hostAdb(["shell", "run-as", APP_PACKAGE, "find", "files/valaam_cache", "-type", "f"], {
      allowFail: true,
    });
    const files = filesOut
      .split(/\r?\n/)
      .map((l) => l.trim())
      .filter((l) => l.length > 0 && !l.startsWith("find:"));
    const diskTmpFilesCount = files.filter((f) => f.includes(".tmp")).length;
    const cacheRelSet = new Set(
      files
        .filter((f) => !f.includes(".tmp"))
        .map((f) => f.replace(/^files\/valaam_cache\//, ""))
    );
    const diskFilesCount =
      moduleId === "calendarIcons" && calendarIconPaths.length > 0
        ? calendarIconPaths.filter((p) => cacheRelSet.has(p)).length
        : cacheRelSet.size;

    return {
      saintDetailsCount,
      saintDetailsDistinctCount,
      calendarIconsDbCount,
      calendarIconsDistinctPaths,
      calendarIconsQueuePending,
      diskFilesCount,
      diskTmpFilesCount,
      moduleState,
      lastSyncAt,
      hasCheckpoint,
    };
  } finally {
    rmSync(tmpDir, { recursive: true, force: true });
  }
}

export interface ModuleBaseline {
  moduleId: OfflineTestModuleId;
  dbCount: number;
  diskFilesCount: number;
}

export function extractBaseline(moduleId: OfflineTestModuleId, metrics: ContentDbMetrics): ModuleBaseline {
  if (moduleId === "saints") {
    assert.ok(metrics.saintDetailsCount > 100, `Ожидались записи saint_details > 100, получено ${metrics.saintDetailsCount}`);
    assert.equal(
      metrics.saintDetailsCount,
      metrics.saintDetailsDistinctCount,
      "Обнаружены дубликаты id в saint_details"
    );
    return { moduleId, dbCount: metrics.saintDetailsCount, diskFilesCount: 0 };
  }
  assert.ok(
    metrics.calendarIconsDbCount > 50,
    `Ожидались записи icon_files(calendarIcons) > 50, получено ${metrics.calendarIconsDbCount}`
  );
  assert.equal(
    metrics.calendarIconsDbCount,
    metrics.calendarIconsDistinctPaths,
    "Обнаружены дубликаты path в icon_files(calendarIcons)"
  );
  assert.equal(metrics.diskTmpFilesCount, 0, "После завершения загрузки не должно оставаться .tmp файлов");
  return {
    moduleId,
    dbCount: metrics.calendarIconsDbCount,
    diskFilesCount: metrics.diskFilesCount,
  };
}

export function assertMatchesBaseline(
  baseline: ModuleBaseline,
  metrics: ContentDbMetrics,
  contextLabel: string
): void {
  assert.ok(metrics.lastSyncAt, `[${contextLabel}] Отсутствует last_sync_download_${baseline.moduleId}`);
  assert.equal(metrics.hasCheckpoint, false, `[${contextLabel}] Чекпоинт должен быть очищен после завершения`);

  if (baseline.moduleId === "saints") {
    assert.equal(
      metrics.saintDetailsCount,
      metrics.saintDetailsDistinctCount,
      `[${contextLabel}] Обнаружены дубликаты в saint_details`
    );
    assert.equal(
      metrics.saintDetailsCount,
      baseline.dbCount,
      `[${contextLabel}] Число записей saint_details (${metrics.saintDetailsCount}) != эталону (${baseline.dbCount})`
    );
  } else {
    assert.equal(
      metrics.calendarIconsDbCount,
      metrics.calendarIconsDistinctPaths,
      `[${contextLabel}] Обнаружены дубликаты в icon_files(calendarIcons)`
    );
    assert.equal(
      metrics.calendarIconsQueuePending,
      0,
      `[${contextLabel}] В icon_queue остались незавершённые элементы (${metrics.calendarIconsQueuePending})`
    );
    assert.equal(
      metrics.diskTmpFilesCount,
      0,
      `[${contextLabel}] На диске остались .tmp файлы (${metrics.diskTmpFilesCount})`
    );
    assert.equal(
      metrics.calendarIconsDbCount,
      baseline.dbCount,
      `[${contextLabel}] Число записей icon_files (${metrics.calendarIconsDbCount}) != эталону (${baseline.dbCount})`
    );
    assert.equal(
      metrics.diskFilesCount,
      baseline.diskFilesCount,
      `[${contextLabel}] Число файлов на диске (${metrics.diskFilesCount}) != эталону (${baseline.diskFilesCount})`
    );
  }
}

const MODULE_JOB_IDS: Record<OfflineTestModuleId, number> = {
  calendarIcons: 7101,
  saints: 7105,
};

export function assertNoDuplicateConcurrentDownloads(
  moduleId: OfflineTestModuleId,
  apiLevel: number,
  contextLabel: string
): void {
  if (isIOS()) return;
  const dump = hostAdb(["shell", "dumpsys", "jobscheduler"], { allowFail: true, timeoutMs: 20_000 });
  if (!dump) return;

  if (apiLevel >= 34) {
    const jobId = MODULE_JOB_IDS[moduleId];
    // Считаем сколько активных (Currently active jobs / executing) записей DownloadJobService для этого jobId
    const activeSection = dump.match(/Currently active jobs:[\s\S]*?(?=\n\n|\n\s*Pending|\n\s*Job history|$)/i)?.[0] || "";
    const uidtMatches = activeSection.match(new RegExp(`DownloadJobService.*${jobId}|#${jobId}\\b`, "g")) || [];
    assert.ok(
      uidtMatches.length <= 1,
      `[${contextLabel}] Найдено ${uidtMatches.length} одновременных UIDT-задач для ${moduleId}`
    );
    // Проверяем, что одновременно не запущен fallback DownloadWorker вместе с DownloadJobService
    if (uidtMatches.length > 0) {
      const wmActive = activeSection.includes(`${APP_PACKAGE}/androidx.work.impl.background.systemjob.SystemJobService`);
      assert.equal(
        wmActive,
        false,
        `[${contextLabel}] Одновременно запущены и DownloadJobService, и WorkManager SystemJobService!`
      );
    }
  } else {
    // На API < 34 проверяем, что нет двух одновременных SystemJobService для нашего приложения
    const activeSection = dump.match(/Currently active jobs:[\s\S]*?(?=\n\n|\n\s*Pending|\n\s*Job history|$)/i)?.[0] || "";
    const wmMatches =
      activeSection.match(new RegExp(`${APP_PACKAGE}/androidx\\.work\\.impl\\.background\\.systemjob\\.SystemJobService`, "g")) || [];
    assert.ok(
      wmMatches.length <= 1,
      `[${contextLabel}] Найдено ${wmMatches.length} одновременных WorkManager job для ${APP_PACKAGE}`
    );
  }
}

export function hasActiveUidtJob(moduleId: OfflineTestModuleId): boolean {
  if (isIOS()) return false;
  const dump = hostAdb(["shell", "dumpsys", "jobscheduler"], { allowFail: true, timeoutMs: 20_000 });
  if (!dump) return false;
  const activeSection =
    dump.match(/Currently active jobs:[\s\S]*?(?=\n\n|\n\s*Pending|\n\s*Job history|$)/i)?.[0] || "";
  const jobId = MODULE_JOB_IDS[moduleId];
  return activeSection.includes("DownloadJobService") && activeSection.includes(String(jobId));
}

export function hasDownloadNotification(): boolean {
  if (isIOS()) return false;
  let dump = hostAdb(["shell", "dumpsys", "notification", "--noredact"], { allowFail: true });
  if (!dump || dump.includes("Unknown option")) {
    dump = hostAdb(["shell", "dumpsys", "notification"], { allowFail: true });
  }
  if (!dump) return false;
  const lines = dump.split(/\r?\n/);
  // Ищем NotificationRecord для нашего пакета (исключая исторические/отменённые секции)
  let inActiveSection = true;
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (/^\s*(Snoozed|Archived|Historical|Notification History)/i.test(line)) {
      inActiveSection = false;
    }
    if (!inActiveSection) continue;
    if (line.includes(`pkg=${APP_PACKAGE}`) && line.includes("NotificationRecord(")) {
      const block = lines.slice(i, i + 18).join("\n");
      if (
        block.includes("valaam_offline_downloads") ||
        block.includes("Скачивание") ||
        block.includes("Ожидание сети") ||
        /id=710\d/.test(block)
      ) {
        return true;
      }
    }
  }
  return false;
}

export async function waitForNotificationGone(contextLabel: string, timeoutMs = 15_000): Promise<void> {
  if (isIOS()) return;
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (!hasDownloadNotification()) return;
    await sleep(1000);
  }
  assert.equal(
    hasDownloadNotification(),
    false,
    `[${contextLabel}] Уведомление о загрузке не исчезло за ${timeoutMs} мс`
  );
}

export function isAppProcessRunning(): boolean {
  if (isIOS()) {
    const udid = getTargetUdid();
    const out = hostSimctl(["spawn", udid, "launchctl", "list"], { allowFail: true });
    return out.includes(IOS_BUNDLE_ID);
  }
  const pid = hostAdb(["shell", "pidof", APP_PACKAGE], { allowFail: true });
  return pid.trim().length > 0;
}

export function stopAppUnderTest(apiLevel: number): { usedCommand: string } {
  if (isIOS()) {
    const udid = getTargetUdid();
    hostSimctl(["terminate", udid, IOS_BUNDLE_ID], { allowFail: true });
    return { usedCommand: "xcrun simctl terminate" };
  }
  if (apiLevel >= 33) {
    const out = hostAdb(["shell", "cmd", "activity", "stop-app", APP_PACKAGE], { allowFail: true });
    if (!out.toLowerCase().includes("unknown command") && !out.toLowerCase().includes("error")) {
      return { usedCommand: "cmd activity stop-app" };
    }
  }
  hostAdb(["shell", "am", "force-stop", APP_PACKAGE], { allowFail: false });
  return { usedCommand: "am force-stop" };
}

export async function swipeAppFromRecentsApi26(): Promise<void> {
  await switchToNative();
  // Открываем экран недавних приложений (KEYCODE_APP_SWITCH = 187)
  hostAdb(["shell", "input", "keyevent", "187"], { allowFail: true });
  await sleep(1500);
  // На Android 8.0 карточки расположены вертикально в центре экрана; свайп вправо смахивает верхнюю карточку
  const sizeOut = hostAdb(["shell", "wm", "size"], { allowFail: true });
  const m = sizeOut.match(/(\d+)x(\d+)/);
  const w = m ? Number(m[1]) : 1080;
  const h = m ? Number(m[2]) : 1920;
  hostAdb(
    ["shell", "input", "swipe", String(Math.round(w * 0.2)), String(Math.round(h * 0.65)), String(Math.round(w * 0.95)), String(Math.round(h * 0.65)), "200"],
    { allowFail: true }
  );
  await sleep(1000);
  // Возвращаемся на рабочий стол (KEYCODE_HOME = 3)
  hostAdb(["shell", "input", "keyevent", "3"], { allowFail: true });
  await sleep(1000);
}

export async function rebootEmulatorAndWait(): Promise<void> {
  if (isIOS()) {
    const udid = getTargetUdid();
    hostSimctl(["shutdown", udid], { allowFail: true, timeoutMs: 30_000 });
    await sleep(3000);
    hostSimctl(["boot", udid], { allowFail: true, timeoutMs: 30_000 });
    hostSimctl(["bootstatus", udid, "-b"], { allowFail: false, timeoutMs: 180_000 });
    await sleep(3000);
    return;
  }
  hostAdb(["reboot"], { allowFail: true });
  await sleep(6000);

  const deadline = Date.now() + 180_000;
  let booted = false;
  while (Date.now() < deadline) {
    const completed = hostAdb(["shell", "getprop", "sys.boot_completed"], { allowFail: true, timeoutMs: 8000 });
    if (completed.trim() === "1") {
      booted = true;
      break;
    }
    await sleep(3000);
  }
  assert.equal(booted, true, "Эмулятор не завершил загрузку после adb reboot за 180 с");
  await sleep(4000);
  // Снимаем экран блокировки (если появился после перезагрузки)
  hostAdb(["shell", "input", "keyevent", "82"], { allowFail: true });
  hostAdb(["shell", "wm", "dismiss-keyguard"], { allowFail: true });
  await sleep(1500);
}

export async function reconnectAppiumSession(): Promise<void> {
  // После перезагрузки текущая сессия мертва; reloadSession поднимает новую.
  // В offline-suite запускаем с NO_RESET=true, чтобы reloadSession НЕ очищал данные приложения.
  await browser.reloadSession();
  if (isIOS()) {
    await browser.activateApp(IOS_BUNDLE_ID);
    await sleep(3000);
    await ensureWebViewReady();
    return;
  }
  hostAdb(["shell", "wm", "dismiss-keyguard"], { allowFail: true });
  hostAdb(["shell", "am", "start", "-W", "-n", `${APP_PACKAGE}/${APP_ACTIVITY}`], { allowFail: false });
  await sleep(3000);
  await ensureWebViewReady();
}

export async function resetAppDataAndLaunch(apiLevel: number, grantNotifications = true): Promise<void> {
  if (isIOS()) {
    const udid = getTargetUdid();
    await switchToNative().catch(() => {});
    hostSimctl(["terminate", udid, IOS_BUNDLE_ID], { allowFail: true });
    await sleep(800);

    const dataContainer = getIosDataContainer();
    if (dataContainer) {
      rmSync(path.join(dataContainer, "Library", "Application Support", "Offline"), {
        recursive: true,
        force: true,
      });
      rmSync(path.join(dataContainer, "Library", "WebKit"), { recursive: true, force: true });
      rmSync(path.join(dataContainer, "Library", "Caches"), { recursive: true, force: true });
    }
    const groupContainer = getIosAppGroupContainer();
    if (groupContainer) {
      rmSync(path.join(groupContainer, "ImageCache"), { recursive: true, force: true });
    }
    hostSimctl(["spawn", udid, "defaults", "delete", IOS_BUNDLE_ID, "e2e_debug_offline"], { allowFail: true });
    hostSimctl(["privacy", udid, "grant", "calendar", IOS_BUNDLE_ID], { allowFail: true });
    clearLogcat();
    await browser.activateApp(IOS_BUNDLE_ID);
    await sleep(3000);
    await ensureWebViewReady();
    return;
  }
  await switchToNative().catch(() => {});
  hostAdb(["shell", "wm", "dismiss-keyguard"], { allowFail: true });
  hostAdb(["shell", "pm", "clear", APP_PACKAGE], { allowFail: false });
  if (apiLevel >= 33) {
    hostAdb(
      ["shell", "pm", grantNotifications ? "grant" : "revoke", APP_PACKAGE, "android.permission.POST_NOTIFICATIONS"],
      { allowFail: true }
    );
  }
  clearLogcat();
  hostAdb(["shell", "am", "start", "-W", "-n", `${APP_PACKAGE}/${APP_ACTIVITY}`], { allowFail: false });
  await sleep(3000);
  await ensureWebViewReady();
}

export async function openAppAndEnsureWebView(): Promise<void> {
  await switchToNative().catch(() => {});
  if (isIOS()) {
    await browser.activateApp(IOS_BUNDLE_ID);
    await sleep(2500);
    await ensureWebViewReady();
    return;
  }
  hostAdb(["shell", "am", "start", "-n", `${APP_PACKAGE}/${APP_ACTIVITY}`], { allowFail: false });
  await sleep(2500);
  await ensureWebViewReady();
}

export async function sendAppToBackground(): Promise<void> {
  await switchToNative();
  if (isIOS()) {
    await browser.execute("mobile: pressButton", { name: "home" });
    await sleep(1500);
    return;
  }
  hostAdb(["shell", "input", "keyevent", "3"], { allowFail: true });
  await sleep(1500);
}

export async function bringAppToForeground(): Promise<void> {
  if (isIOS()) {
    await browser.activateApp(IOS_BUNDLE_ID);
    await sleep(2000);
    await switchToWebView();
    return;
  }
  hostAdb(["shell", "am", "start", "-n", `${APP_PACKAGE}/${APP_ACTIVITY}`], { allowFail: false });
  await sleep(2000);
  await switchToWebView();
}

export function getDataAvailableKb(): number {
  const out = hostAdb(["shell", "df", "-k", "/data"], { allowFail: false });
  const lines = out
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
  const dataLine = lines[lines.length - 1] || "";
  const parts = dataLine.split(/\s+/);
  // Filesystem 1K-blocks Used Available Use% Mounted on
  const availKb = Number.parseInt(parts[3] || "", 10);
  assert.ok(Number.isFinite(availKb) && availKb >= 0, `Не удалось распарсить df -k /data: ${out}`);
  return availKb;
}

export async function clearDiskFiller(): Promise<void> {
  if (isIOS()) {
    await sendNativeRpc("debug.setFreeSpaceBytes", { bytes: null }).catch(() => null);
    return;
  }
  hostAdb(["shell", `rm -f ${DISK_FILLER_PREFIX}*.bin`], { allowFail: true });
  hostAdb(["shell", `run-as ${APP_PACKAGE} sh -c 'rm -f files/e2e_disk_filler_*.bin'`], { allowFail: true });
}

export async function fillDataPartitionLeavingMb(leaveFreeMb: number): Promise<{ beforeKb: number; afterKb: number }> {
  if (isIOS()) {
    const targetBytes = leaveFreeMb * 1024 * 1024;
    await sendNativeRpc("debug.setFreeSpaceBytes", { bytes: targetBytes });
    return { beforeKb: 1024 * 1024, afterKb: leaveFreeMb * 1024 };
  }
  await clearDiskFiller();
  const beforeKb = getDataAvailableKb();
  let afterKb = beforeKb;
  let hitEnospc = false;
  let useDd = false;

  // Заполняем кусками по <= 512 МБ с уменьшением размера чанка при нехватке места (metadata/ext4 overhead)
  let maxChunkMb = 512;
  for (let idx = 0; idx < 48; idx++) {
    afterKb = getDataAvailableKb();
    const needMb = Math.floor(afterKb / 1024) - leaveFreeMb;
    if (needMb <= 4 || hitEnospc) break;

    const chunkMb = Math.min(needMb, maxChunkMb);
    const chunkPath = `${DISK_FILLER_PREFIX}_${idx}.bin`;

    if (!useDd) {
      const chunkBytes = chunkMb * 1024 * 1024;
      const out = hostAdb(["shell", `fallocate -l ${chunkBytes} ${chunkPath} 2>&1 || true`], {
        allowFail: true,
        timeoutMs: 60_000,
      });
      const nextKb = getDataAvailableKb();
      if (nextKb < afterKb - 512) {
        afterKb = nextKb;
        continue;
      }
      hostAdb(["shell", `rm -f ${chunkPath}`], { allowFail: true });
      if (/no space|enospc/i.test(out)) {
        if (chunkMb > 2) {
          maxChunkMb = Math.max(1, Math.floor(chunkMb / 2));
          continue;
        }
        hitEnospc = true;
        break;
      }
      if (/not found|operation not supported|inaccessible/i.test(out)) {
        useDd = true;
      } else if (chunkMb > 2) {
        maxChunkMb = Math.max(1, Math.floor(chunkMb / 2));
        continue;
      } else {
        useDd = true;
      }
    }

    const bs = chunkMb >= 4 ? 4194304 : 1048576;
    const count = chunkMb >= 4 ? Math.floor(chunkMb / 4) : Math.max(1, chunkMb);
    const ddOut = hostAdb(
      ["shell", `dd if=/dev/zero of=${chunkPath} bs=${bs} count=${count} 2>&1 || true`],
      { allowFail: true, timeoutMs: 180_000 }
    );
    const nextKb = getDataAvailableKb();
    if (/no space|enospc/i.test(ddOut)) {
      if (chunkMb > 2) {
        maxChunkMb = Math.max(1, Math.floor(chunkMb / 2));
        continue;
      }
      hitEnospc = true;
      break;
    }
    if (nextKb >= afterKb - 512) {
      if (chunkMb > 2) {
        maxChunkMb = Math.max(1, Math.floor(chunkMb / 2));
        continue;
      }
      hitEnospc = true;
      break;
    }
    afterKb = nextKb;
  }

  afterKb = getDataAvailableKb();
  // Если в /data/local/tmp не удалось дозаполнить (например, на API 26), дозаполняем внутри каталога приложения
  if (afterKb >= (leaveFreeMb + 12) * 1024) {
    let appChunkMb = 128;
    for (let idx = 0; idx < 24; idx++) {
      afterKb = getDataAvailableKb();
      const needMb = Math.floor(afterKb / 1024) - leaveFreeMb;
      if (needMb <= 4) break;
      const chunkMb = Math.min(needMb, appChunkMb);
      const chunkBytes = chunkMb * 1024 * 1024;
      const appPath = `files/e2e_disk_filler_${idx}.bin`;
      hostAdb(["shell", "run-as", APP_PACKAGE, "fallocate", "-l", String(chunkBytes), appPath], {
        allowFail: true,
        timeoutMs: 60_000,
      });
      const nextKb = getDataAvailableKb();
      if (nextKb >= afterKb - 512) {
        hostAdb(["shell", "run-as", APP_PACKAGE, "rm", "-f", appPath], { allowFail: true });
        if (chunkMb > 2) {
          appChunkMb = Math.max(1, Math.floor(chunkMb / 2));
          continue;
        }
        break;
      }
      afterKb = nextKb;
    }
  }

  afterKb = getDataAvailableKb();
  assert.ok(
    afterKb < (leaveFreeMb + 12) * 1024,
    `Не удалось заполнить /data до ~${leaveFreeMb} МБ свободного места (осталось ${Math.round(afterKb / 1024)} МБ)`
  );
  return { beforeKb, afterKb };
}

export async function openOfflineSettingsPage(): Promise<void> {
  const alreadyThere = await browser.execute(function () {
    return !!document.querySelector(".tab-active .page-current[data-name='settings-offline']");
  });
  if (alreadyThere) return;

  await openMenuItem("menu-settings");
  await browser.pause(500);
  await browser.execute(function () {
    var links = [].slice.call(document.querySelectorAll(".tab-active .page-current .item-link")) as HTMLElement[];
    var target = links.filter(function (el) {
      return (el.innerText || "").indexOf("Доступ без интернета") !== -1;
    })[0];
    if (target) target.click();
  });
  await browser.waitUntil(
    async () =>
      browser.execute(function () {
        return !!document.querySelector(".tab-active .page-current[data-name='settings-offline'] [data-module-id='saints']");
      }),
    { timeout: 15_000, timeoutMsg: "Экран «Доступ без интернета» не открылся" }
  );
  await browser.pause(600);
}

export interface ModuleRowUiState {
  exists: boolean;
  text: string;
  actionLabel: string;
  isWaitingForNetwork: boolean;
  isError: boolean;
  isDownloaded: boolean;
  hasProgress: boolean;
}

export async function getModuleRowUiState(moduleId: OfflineTestModuleId): Promise<ModuleRowUiState> {
  return browser.execute(function (id: string) {
    var row = document.querySelector('[data-module-id="' + id + '"]') as HTMLElement | null;
    if (!row) {
      return {
        exists: false,
        text: "",
        actionLabel: "",
        isWaitingForNetwork: false,
        isError: false,
        isDownloaded: false,
        hasProgress: false,
      };
    }
    var txt = (row.innerText || "").replace(/\s+/g, " ").trim();
    var btn = row.querySelector(".offline-action") as HTMLElement | null;
    return {
      exists: true,
      text: txt,
      actionLabel: btn ? btn.getAttribute("aria-label") || "" : "",
      isWaitingForNetwork: txt.indexOf("Ожидание сети") !== -1,
      isError: txt.indexOf("Не удалось скачать") !== -1,
      isDownloaded: txt.indexOf("Скачано") !== -1,
      hasProgress: txt.indexOf("МБ из") !== -1,
    };
  }, moduleId);
}

export async function clickModuleAction(moduleId: OfflineTestModuleId): Promise<boolean> {
  return browser.execute(function (id: string) {
    var row = document.querySelector('[data-module-id="' + id + '"]');
    var btn = row ? (row.querySelector(".offline-action") as HTMLElement | null) : null;
    if (!btn) return false;
    btn.click();
    return true;
  }, moduleId);
}

export async function startModuleDownloadViaRpc(moduleId: OfflineTestModuleId): Promise<boolean> {
  const res = await sendNativeRpc("download.start", { moduleId, imageSize: "s" });
  return res !== null;
}

export async function waitForDownloadStarted(
  moduleId: OfflineTestModuleId,
  minBytes = 200_000,
  timeoutMs = 90_000
): Promise<ContentDbMetrics> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    // Быстрая проверка через UI (если WebView активен на экране офлайн-доступа)
    const ui = await getModuleRowUiState(moduleId).catch(() => null);
    if (ui && ui.exists) {
      if (ui.isDownloaded) {
        return readContentDbMetrics(moduleId);
      }
      if (ui.hasProgress) {
        // Парсим «1.2 МБ из 65.4 МБ» — возвращаем прогресс без чтения 170 МБ live WAL-базы
        const m = ui.text.match(/(\d+(?:\.\d+)?)\s*МБ\s*из\s*(\d+(?:\.\d+)?)/);
        const curMb = m ? Number(m[1]) : 0;
        const totMb = m ? Number(m[2]) : 0;
        if (curMb * 1024 * 1024 >= minBytes) {
          return {
            saintDetailsCount: 0,
            saintDetailsDistinctCount: 0,
            calendarIconsDbCount: 0,
            calendarIconsDistinctPaths: 0,
            calendarIconsQueuePending: 0,
            diskFilesCount: 0,
            diskTmpFilesCount: 0,
            moduleState: {
              status: "downloading",
              downloadedBytes: Math.round(curMb * 1024 * 1024),
              totalBytes: Math.round(totMb * 1024 * 1024),
            },
            lastSyncAt: null,
            hasCheckpoint: true,
          };
        }
      }
      await sleep(400);
      continue;
    }

    const lastMetrics = readContentDbMetrics(moduleId);
    const bytes = lastMetrics.moduleState?.downloadedBytes ?? 0;
    const partial =
      moduleId === "saints" ? lastMetrics.saintDetailsCount > 0 : lastMetrics.calendarIconsDbCount > 5;
    if ((bytes >= minBytes || partial) && lastMetrics.moduleState?.status === "downloading") {
      return lastMetrics;
    }
    if (lastMetrics.lastSyncAt && lastMetrics.moduleState?.status === "completed") {
      return lastMetrics;
    }
    await sleep(3000);
  }
  const finalMetrics = readContentDbMetrics(moduleId);
  throw new Error(
    `Загрузка ${moduleId} не набрала прогресс за ${timeoutMs} мс. Последнее состояние: ${JSON.stringify(finalMetrics.moduleState)}`
  );
}

export async function waitForDownloadCompletedInDb(
  moduleId: OfflineTestModuleId,
  timeoutMs = 300_000,
  apiLevel = 0,
  contextLabel = ""
): Promise<ContentDbMetrics> {
  const deadline = Date.now() + timeoutMs;
  let checkedConcurrency = false;
  while (Date.now() < deadline) {
    // Если WebView активен и мы на экране настроек офлайн — поллим UI (10 мс вместо чтения 170 МБ SQLite)
    const ui = await getModuleRowUiState(moduleId).catch(() => null);
    if (ui && ui.exists) {
      if ((ui.hasProgress || ui.isWaitingForNetwork) && !checkedConcurrency && apiLevel > 0) {
        assertNoDuplicateConcurrentDownloads(moduleId, apiLevel, contextLabel || moduleId);
        checkedConcurrency = true;
      }
      if (ui.isError) {
        const m = readContentDbMetrics(moduleId);
        throw new Error(`[${contextLabel}] Загрузка ${moduleId} завершилась ошибкой: ${m.moduleState?.error || ui.text}`);
      }
      if (ui.isDownloaded) {
        // Небольшая пауза чтобы WAL сбросился и чекпоинт очистился, затем один раз читаем точные метрики БД
        await sleep(800);
        const m = readContentDbMetrics(moduleId);
        if (m.lastSyncAt && !m.hasCheckpoint) return m;
      }
      await sleep(1500);
      continue;
    }

    // Приложение свёрнуто / в фоне — читаем напрямую из БД (игнорируем transient torn WAL read во время активной записи)
    let m: ContentDbMetrics;
    try {
      m = readContentDbMetrics(moduleId);
    } catch {
      await sleep(4000);
      continue;
    }
    if (m.moduleState?.status === "downloading" && !checkedConcurrency && apiLevel > 0) {
      assertNoDuplicateConcurrentDownloads(moduleId, apiLevel, contextLabel || moduleId);
      checkedConcurrency = true;
    }
    if (m.moduleState?.status === "error") {
      throw new Error(`[${contextLabel}] Загрузка ${moduleId} завершилась ошибкой: ${m.moduleState.error}`);
    }
    if (m.lastSyncAt && !m.hasCheckpoint && (m.moduleState?.status === "completed" || !m.moduleState)) {
      await sleep(1500);
      const settled = readContentDbMetrics(moduleId);
      return settled.lastSyncAt ? settled : m;
    }
    await sleep(4000);
  }
  const finalState = readContentDbMetrics(moduleId);
  throw new Error(
    `[${contextLabel}] Загрузка ${moduleId} не завершилась в БД за ${timeoutMs} мс. Состояние: ${JSON.stringify(finalState.moduleState)}`
  );
}

export async function verifyModuleAccessibleOffline(
  moduleId: OfflineTestModuleId,
  apiLevel: number
): Promise<void> {
  await setAirplaneMode(true, apiLevel);
  try {
    await openTab("calendar");
    for (let i = 0; i < 8; i++) {
      const hasBack = await browser.execute(function () {
        return !!document.querySelector("#view-calendar .page-current .navbar .back");
      });
      if (!hasBack) break;
      await goBackInActiveTab();
      await browser.pause(300);
    }

    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return document.querySelectorAll("#view-calendar .page-current .navbar .button").length >= 3;
        }),
      { timeout: 10_000, timeoutMsg: "Не удалось открыть корневой экран календаря" }
    );

    // Переключаем Месяц -> День, чтобы перерисовать активный слайд
    await browser.execute(function () {
      var btns = [].slice.call(document.querySelectorAll("#view-calendar .page-current .navbar .button")) as HTMLElement[];
      if (btns[0]) btns[0].click();
    });
    await browser.pause(350);
    await browser.execute(function () {
      var btns = [].slice.call(document.querySelectorAll("#view-calendar .page-current .navbar .button")) as HTMLElement[];
      if (btns[2]) btns[2].click();
    });

    if (moduleId === "calendarIcons") {
      await browser.waitUntil(
        async () =>
          browser.execute(function () {
            return document.querySelectorAll("#view-calendar .swiper-slide-active img").length > 0;
          }),
        { timeout: 15_000, timeoutMsg: "В авиарежиме в календаре (День) не появились иконы" }
      );
      await browser.pause(800);
      const imgs = await waitForImagesLoaded("#view-calendar .swiper-slide-active");
      assert.ok(
        imgs.count > 0 && imgs.broken.length === 0,
        `В авиарежиме найдены битые иконы календаря: ${imgs.broken.join(", ")}`
      );
    } else {
      // saints: открываем первого святого из дня календаря
      await browser.waitUntil(
        async () =>
          browser.execute(function () {
            return !!document.querySelector("#view-calendar .swiper-slide-active a[href^='/saints/']");
          }),
        { timeout: 15_000, timeoutMsg: "В календаре (День) не найдена ссылка на святого" }
      );
      await browser.execute(function () {
        var link = document.querySelector("#view-calendar .swiper-slide-active a[href^='/saints/']") as HTMLElement | null;
        if (link) link.click();
      });
      await browser.waitUntil(
        async () => {
          const text = await activePageText();
          return text.length > 120 && !text.includes("Нет подключения");
        },
        { timeout: 15_000, timeoutMsg: "В авиарежиме страница святого не открылась или пуста" }
      );
      await goBackInActiveTab();
    }
  } finally {
    await setAirplaneMode(false, apiLevel);
  }
}
