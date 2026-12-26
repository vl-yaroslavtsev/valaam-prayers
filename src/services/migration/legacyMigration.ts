import { getPrayerItemKey } from "@/js/itemKey";
import { ensureNativeBridge, nativeCall } from "@/services/native/nativeRpc";
import type {
  LegacyReadHistoryItem,
  LegacyStorageSnapshot,
} from "@/services/native/protocol";
import { saveEmail } from "@/services/rites/ritesApi";
import { readingHistoryStorage } from "@/services/storage";
import defaultFavorites from "@/services/storage/data/defaultFavorites.json";
import { useFavoritesStore } from "@/stores/favorites";
import { usePrayersStore, type PrayerElement, type PrayerSection } from "@/stores/prayers";
import { useReadingHistoryStore, type ReadingType } from "@/stores/readingHistory";
import { SETTINGS_KEYS, useSettingsStore, type AppSettings } from "@/stores/settings";
import type { PaginationCacheItemHeader } from "@/services/storage/PaginationCacheStorage";
import type { TextTheme } from "@/types/common";

export const LEGACY_MIGRATION_DONE_KEY = "valaam-prayers-legacy-migration-v3";
export const LEGACY_COMPOSED_ANCHORS_KEY = "valaam-prayers-legacy-composed-anchors";
const RITES_EMAIL_KEY = "rites-email";

export interface LegacyComposedAnchor {
  chapterName: string;
  parentSectionName?: string;
  chapterScroll: number;
}
const BARE_NUMERIC_ID_RE = /^\d+$/;
const DEFAULT_FAVORITE_IDS: ReadonlySet<string> = new Set(
  defaultFavorites.map((item) => item.id)
);

const VALID_TEXT_THEMES: ReadonlySet<TextTheme> = new Set([
  "light",
  "dark",
  "cream",
  "sepia",
  "sepia-contrast",
  "yellow",
  "grey",
]);

const VALID_SL_FONTS: ReadonlySet<AppSettings["fontFamily"]> = new Set([
  "PT Sans",
  "PT Serif",
  "Circe",
  "Literata",
  "Noto Sans",
  "Noto Serif",
  "Roboto",
]);

const LEGACY_CS_FONT_MAP: Readonly<Record<string, AppSettings["fontFamilyCs"]>> = {
  "Triodion": "Triodion",
  "Triodion Unicode": "Triodion",
  "Ponomar": "Ponomar",
  "Ponomar Unicode": "Ponomar",
  "Orthodox": "Ponomar",
  "Hirmos": "Ponomar",
  "Acathist": "Acathist",
  "Akathistos": "Acathist",
  "Pochaevsk": "Pochaevsk",
  "Pochaevsk Unicode": "Pochaevsk",
  "Monomakh": "Monomakh",
  "Monomakh Unicode": "Monomakh",
  "StaroUspenskaya": "Monomakh",
  "Fedorovsk": "Fedorovsk",
  "Fedorovsk Unicode": "Fedorovsk",
  "Ostrog": "Fedorovsk",
  "Vilnius": "Vilnius",
};

interface LegacySettingsRaw {
  colorTheme?: unknown;
  slFontFamily?: unknown;
  slFontSize?: unknown;
  slLineHeight?: unknown;
  slFontWeight?: unknown;
  csFontFamily?: unknown;
  csFontSize?: unknown;
  csLineHeight?: unknown;
  csFontWeight?: unknown;
  textAlign?: unknown;
  noPadding?: unknown;
  textHyphens?: unknown;
}

interface LegacyFavoriteRaw {
  id?: unknown;
  type?: unknown;
}

function safeParseJson<T>(raw: string | null | undefined): T | null {
  if (!raw) return null;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

function toFiniteNumber(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value === "string" && value.trim() !== "") {
    const parsed = Number(value);
    if (Number.isFinite(parsed)) return parsed;
  }
  return null;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(Math.max(value, min), max);
}

function isSettingUnset(storageKey: string): boolean {
  return localStorage.getItem(storageKey) === null;
}

/**
 * Переносит настройки интерфейса и текста из старого `ru.valaam.prayers_settings`.
 * Не перезаписывает ключи, которые пользователь уже успел поменять в новом приложении.
 */
export function migrateLegacySettings(rawSettingsJson: string | null | undefined): number {
  const raw = safeParseJson<LegacySettingsRaw>(rawSettingsJson);
  if (!raw || typeof raw !== "object") return 0;

  const settingsStore = useSettingsStore();
  let migrated = 0;

  if (
    typeof raw.colorTheme === "string" &&
    VALID_TEXT_THEMES.has(raw.colorTheme as TextTheme)
  ) {
    const theme = raw.colorTheme as TextTheme;
    if (isSettingUnset(SETTINGS_KEYS.TEXT_THEME)) {
      settingsStore.setTextTheme(theme);
      migrated++;
    }
    if (isSettingUnset(SETTINGS_KEYS.APP_THEME)) {
      settingsStore.setAppTheme(theme === "dark" ? "dark" : "light");
      migrated++;
    }
  }

  if (
    typeof raw.slFontFamily === "string" &&
    VALID_SL_FONTS.has(raw.slFontFamily as AppSettings["fontFamily"]) &&
    isSettingUnset(SETTINGS_KEYS.FONT_FAMILY)
  ) {
    settingsStore.setFontFamily(raw.slFontFamily as AppSettings["fontFamily"]);
    migrated++;
  }

  const slFontSize = toFiniteNumber(raw.slFontSize);
  if (slFontSize !== null && isSettingUnset(SETTINGS_KEYS.FONT_SIZE)) {
    settingsStore.setFontSize(clamp(slFontSize, 12, 48));
    migrated++;
  }

  const slLineHeight = toFiniteNumber(raw.slLineHeight);
  if (slLineHeight !== null && isSettingUnset(SETTINGS_KEYS.LINE_HEIGHT)) {
    settingsStore.setLineHeight(clamp(slLineHeight, 0.9, 2.5));
    migrated++;
  }

  if (typeof raw.csFontFamily === "string" && isSettingUnset(SETTINGS_KEYS.FONT_FAMILY_CS)) {
    const mapped = LEGACY_CS_FONT_MAP[raw.csFontFamily];
    if (mapped) {
      settingsStore.setFontFamilyCs(mapped);
      migrated++;
    }
  }

  const csFontSize = toFiniteNumber(raw.csFontSize);
  if (csFontSize !== null && isSettingUnset(SETTINGS_KEYS.FONT_SIZE_CS)) {
    settingsStore.setFontSizeCs(clamp(csFontSize, 12, 60));
    migrated++;
  }

  const csLineHeight = toFiniteNumber(raw.csLineHeight);
  if (csLineHeight !== null && isSettingUnset(SETTINGS_KEYS.LINE_HEIGHT_CS)) {
    settingsStore.setLineHeightCs(clamp(csLineHeight, 0.7, 2.5));
    migrated++;
  }

  const slWeight = toFiniteNumber(raw.slFontWeight);
  const csWeight = toFiniteNumber(raw.csFontWeight);
  if (
    (slWeight !== null || csWeight !== null) &&
    isSettingUnset(SETTINGS_KEYS.TEXT_BOLD)
  ) {
    const isBold = (slWeight !== null && slWeight >= 700) || (csWeight !== null && csWeight >= 700);
    settingsStore.setIsTextBold(isBold);
    migrated++;
  }

  if (typeof raw.textAlign === "string" && isSettingUnset(SETTINGS_KEYS.TEXT_ALIGN_JUSTIFIED)) {
    settingsStore.setIsTextAlignJustified(raw.textAlign === "justify");
    migrated++;
  }

  if (typeof raw.textHyphens === "boolean" && isSettingUnset(SETTINGS_KEYS.TEXT_WORDS_BREAK)) {
    settingsStore.setIsTextWordsBreak(raw.textHyphens);
    migrated++;
  }

  if (typeof raw.noPadding === "boolean" && isSettingUnset(SETTINGS_KEYS.TEXT_PAGE_PADDING)) {
    settingsStore.setIsTextPagePadding(!raw.noPadding);
    migrated++;
  }

  return migrated;
}

/**
 * Переносит сохранённый email для записок (`ru.valaam.prayers_rite-email` → `rites-email`).
 */
export function migrateLegacyEmail(rawEmailJson: string | null | undefined): boolean {
  if (!rawEmailJson || localStorage.getItem(RITES_EMAIL_KEY)) return false;
  const parsed = safeParseJson<unknown>(rawEmailJson);
  const candidate = typeof parsed === "string" ? parsed.trim() : rawEmailJson.trim();
  if (!candidate || !candidate.includes("@")) return false;
  saveEmail(candidate);
  return true;
}

interface PrayerTreeLookup {
  sectionsById: Map<number, PrayerSection>;
  elementsById: Map<number, PrayerElement>;
  childrenByParent: Map<number | null, Array<PrayerSection | PrayerElement>>;
}

function buildTreeLookup(
  sections: PrayerSection[],
  elements: PrayerElement[]
): PrayerTreeLookup {
  const sectionsById = new Map<number, PrayerSection>();
  const elementsById = new Map<number, PrayerElement>();
  const childrenByParent = new Map<number | null, Array<PrayerSection | PrayerElement>>();

  const pushChild = (parent: number | null, node: PrayerSection | PrayerElement) => {
    let list = childrenByParent.get(parent);
    if (!list) {
      list = [];
      childrenByParent.set(parent, list);
    }
    list.push(node);
  };

  for (const s of sections) {
    sectionsById.set(s.id, s);
    pushChild(s.parent, s);
  }
  for (const e of elements) {
    elementsById.set(e.id, e);
    pushChild(e.parent, e);
  }

  // Порядок глав внутри составной книги совпадает с getItemsBySection в prayersStore
  for (const list of childrenByParent.values()) {
    list.sort((a, b) => a.sort - b.sort);
  }

  return { sectionsById, elementsById, childrenByParent };
}

/**
 * Если элемент (или секция) лежит внутри раздела с `compose = true`,
 * возвращает ID самого верхнего такого раздела. Иначе — null.
 */
function findComposedAncestorId(
  itemId: number,
  lookup: PrayerTreeLookup
): number | null {
  const start = lookup.elementsById.get(itemId) ?? lookup.sectionsById.get(itemId);
  if (!start) return null;

  let outermostCompose: number | null =
    "compose" in start && start.compose ? start.id : null;

  const visited = new Set<number>([start.id]);
  let parentId = start.parent;
  while (parentId !== null && !visited.has(parentId)) {
    visited.add(parentId);
    const section = lookup.sectionsById.get(parentId);
    if (!section) break;
    if (section.compose) {
      outermostCompose = section.id;
    }
    parentId = section.parent;
  }

  return outermostCompose;
}

function collectLeafIds(sectionId: number, lookup: PrayerTreeLookup): number[] {
  const result: number[] = [];
  const visited = new Set<number>();
  const walk = (id: number) => {
    if (visited.has(id)) return;
    visited.add(id);
    const children = lookup.childrenByParent.get(id);
    if (!children) return;
    for (const child of children) {
      if ("parents" in child) {
        result.push(child.id);
      } else {
        walk(child.id);
      }
    }
  };
  walk(sectionId);
  return result;
}

/**
 * Удаляет битые числовые ключи без префикса (`"101"` вместо `"prayer:101"`),
 * которые могли остаться от первой тестовой версии миграции (v1).
 */
async function cleanupBareNumericIds(): Promise<void> {
  const favoritesStore = useFavoritesStore();
  const brokenFavIds = favoritesStore.favorites
    .filter((f) => BARE_NUMERIC_ID_RE.test(f.id))
    .map((f) => f.id);
  for (const id of brokenFavIds) {
    await favoritesStore.deleteFavorite(id);
  }

  const readingHistoryStore = useReadingHistoryStore();
  const brokenHistoryIds = readingHistoryStore.history
    .filter((h) => BARE_NUMERIC_ID_RE.test(h.id))
    .map((h) => h.id);
  if (brokenHistoryIds.length > 0) {
    readingHistoryStore.history = readingHistoryStore.history.filter(
      (h) => !BARE_NUMERIC_ID_RE.test(h.id)
    );
    for (const id of brokenHistoryIds) {
      await readingHistoryStorage?.delete(id);
    }
  }
}

/**
 * Переносит избранное (`ru.valaam.prayers_favorites`).
 * Главы из книг с `compose = true` сворачиваются в саму составную книгу (без дубликатов).
 * Если у пользователя есть избранное из старого приложения, стартовый набор по умолчанию
 * заменяется пользовательским списком.
 */
export async function migrateLegacyFavorites(
  rawFavoritesJson: string | null | undefined,
  lookup: PrayerTreeLookup
): Promise<number> {
  const rawList = safeParseJson<LegacyFavoriteRaw[]>(rawFavoritesJson);
  if (!Array.isArray(rawList) || rawList.length === 0) return 0;

  const prayersStore = usePrayersStore();
  const favoritesStore = useFavoritesStore();

  const resolvedIds: number[] = [];
  const seen = new Set<number>();

  for (const item of rawList) {
    if (!item || typeof item !== "object") continue;
    // В старом приложении избранное молитв/книг имело type === 'prayer-e'
    if (item.type && item.type !== "prayer-e") continue;

    const numId = toFiniteNumber(item.id);
    if (numId === null) continue;
    if (!lookup.elementsById.has(numId) && !lookup.sectionsById.has(numId)) continue;

    const targetId = findComposedAncestorId(numId, lookup) ?? numId;
    if (seen.has(targetId)) continue;
    seen.add(targetId);
    resolvedIds.push(targetId);
  }

  if (resolvedIds.length === 0) return 0;

  // Если в избранном сейчас только стартовый набор по умолчанию — убираем его,
  // чтобы не смешивать дефолтное избранное с пользовательским из старого приложения.
  const onlyDefaults =
    favoritesStore.favorites.length > 0 &&
    favoritesStore.favorites.every((f) => DEFAULT_FAVORITE_IDS.has(f.id));
  if (onlyDefaults) {
    const defaultIdsToRemove = favoritesStore.favorites.map((f) => f.id);
    for (const id of defaultIdsToRemove) {
      await favoritesStore.deleteFavorite(id);
    }
  }

  // addFavorite вставляет элемент в начало списка (sort: -1), поэтому идём с конца,
  // чтобы сохранить привычный пользователю порядок избранного.
  let migrated = 0;
  for (let i = resolvedIds.length - 1; i >= 0; i--) {
    const targetId = resolvedIds[i];
    const itemKey = getPrayerItemKey(targetId);
    if (favoritesStore.isFavorite(itemKey)) continue;
    const type = prayersStore.getFavoriteType(targetId);
    await favoritesStore.addFavorite(itemKey, type);
    migrated++;
  }

  return migrated;
}

function parseLegacyProgress(item: LegacyReadHistoryItem): number | null {
  const scroll = toFiniteNumber(item.scroll);
  if (scroll !== null) return clamp(scroll, 0, 1);

  const pct = toFiniteNumber(item.progress);
  if (pct !== null) return clamp(pct / 100, 0, 1);

  return null;
}

function parseLegacyDate(value: unknown): Date {
  if (value instanceof Date && !Number.isNaN(value.getTime())) return value;
  if (typeof value === "number" && Number.isFinite(value)) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  if (typeof value === "string" && value.trim()) {
    const d = new Date(value);
    if (!Number.isNaN(d.getTime())) return d;
  }
  return new Date();
}

function readComposedAnchors(): Record<string, LegacyComposedAnchor> {
  if (typeof localStorage === "undefined") return {};
  const parsed = safeParseJson<Record<string, LegacyComposedAnchor>>(
    localStorage.getItem(LEGACY_COMPOSED_ANCHORS_KEY)
  );
  return parsed && typeof parsed === "object" ? parsed : {};
}

function writeComposedAnchors(anchors: Record<string, LegacyComposedAnchor>): void {
  if (typeof localStorage === "undefined") return;
  if (Object.keys(anchors).length === 0) {
    localStorage.removeItem(LEGACY_COMPOSED_ANCHORS_KEY);
  } else {
    localStorage.setItem(LEGACY_COMPOSED_ANCHORS_KEY, JSON.stringify(anchors));
  }
}

export function peekLegacyComposedAnchor(itemId: string): LegacyComposedAnchor | null {
  return readComposedAnchors()[itemId] ?? null;
}

export function consumeLegacyComposedAnchor(itemId: string): LegacyComposedAnchor | null {
  const anchors = readComposedAnchors();
  const anchor = anchors[itemId] ?? null;
  if (anchor) {
    delete anchors[itemId];
    writeComposedAnchors(anchors);
  }
  return anchor;
}

function normalizeHeaderText(text: string): string {
  return text.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * По заголовкам пагинатора находит точную страницу главы и смещение внутри неё
 * для составной книги (`compose = true`), перенесённой из старого приложения.
 */
export function resolveAnchorPage(
  headers: readonly PaginationCacheItemHeader[],
  totalPages: number,
  anchor: LegacyComposedAnchor
): number | null {
  if (headers.length === 0 || totalPages <= 0) return null;

  const targetChapter = normalizeHeaderText(anchor.chapterName);
  const targetParent = anchor.parentSectionName
    ? normalizeHeaderText(anchor.parentSectionName)
    : null;

  let chapterIdx = -1;

  if (targetParent) {
    for (let i = 0; i < headers.length; i++) {
      if (normalizeHeaderText(headers[i].text) !== targetParent) continue;
      const parentLevel = headers[i].level;
      for (let j = i + 1; j < headers.length; j++) {
        if (headers[j].level <= parentLevel) break;
        if (normalizeHeaderText(headers[j].text) === targetChapter) {
          chapterIdx = j;
          break;
        }
      }
      if (chapterIdx >= 0) break;
    }
  }

  if (chapterIdx < 0) {
    chapterIdx = headers.findIndex((h) => normalizeHeaderText(h.text) === targetChapter);
  }

  if (chapterIdx < 0) return null;

  const chapterHeader = headers[chapterIdx];
  const startPage = Math.max(1, chapterHeader.page);

  let endPage = totalPages;
  for (let j = chapterIdx + 1; j < headers.length; j++) {
    if (headers[j].level <= chapterHeader.level) {
      endPage = Math.max(startPage, headers[j].page);
      break;
    }
  }

  const scroll = clamp(anchor.chapterScroll, 0, 1);
  return clamp(startPage + Math.round(scroll * (endPage - startPage)), 1, totalPages);
}

/**
 * Переносит прогресс чтения (`IndexedDB 'phonegap' → 'read_history'`).
 * Для составных книг (`compose = true`) берётся последняя по дате прочитанная глава:
 * - оценивается прогресс и общее число страниц для отображения на главной до первого открытия;
 * - сохраняется точный якорь (глава + scroll внутри главы), по которому читалка
 *   при первом открытии книги перейдёт на точное место и запишет реальные страницы.
 */
export async function migrateLegacyReadHistory(
  items: LegacyReadHistoryItem[] | undefined,
  lookup: PrayerTreeLookup
): Promise<number> {
  if (!Array.isArray(items) || items.length === 0) return 0;

  const prayersStore = usePrayersStore();
  const readingHistoryStore = useReadingHistoryStore();

  const regularItems: Array<{ id: number; progress: number; pages: number; date: Date }> = [];
  const composedBest = new Map<
    number,
    { chapterId: number; chapterProgress: number; date: Date }
  >();
  const composedPageSamples = new Map<number, number[]>();

  for (const raw of items) {
    if (!raw || typeof raw !== "object") continue;
    const numId = toFiniteNumber(raw.id);
    if (numId === null) continue;
    if (!lookup.elementsById.has(numId) && !lookup.sectionsById.has(numId)) continue;

    const progress = parseLegacyProgress(raw);
    if (progress === null || progress <= 0) continue;

    const rawPages = toFiniteNumber(raw.pages);
    const pages = rawPages !== null && rawPages > 0 ? Math.round(rawPages) : 0;
    const date = parseLegacyDate(raw.date);
    const composedId = findComposedAncestorId(numId, lookup);

    if (composedId !== null) {
      if (pages > 0) {
        const samples = composedPageSamples.get(composedId) ?? [];
        samples.push(pages);
        composedPageSamples.set(composedId, samples);
      }
      const prev = composedBest.get(composedId);
      if (!prev || date.getTime() > prev.date.getTime()) {
        composedBest.set(composedId, {
          chapterId: numId,
          chapterProgress: progress,
          date,
        });
      }
    } else {
      regularItems.push({ id: numId, progress, pages, date });
    }
  }

  let migrated = 0;

  for (const entry of regularItems) {
    const itemKey = getPrayerItemKey(entry.id);
    if (readingHistoryStore.getItem(itemKey)) continue;
    const type: ReadingType = prayersStore.isBook(entry.id) ? "books" : "prayers";
    await readingHistoryStore.updateProgress(
      itemKey,
      entry.progress,
      entry.pages,
      type,
      undefined,
      entry.date
    );
    migrated++;
  }

  const anchors = readComposedAnchors();
  let anchorsChanged = false;

  for (const [composedId, entry] of composedBest.entries()) {
    const itemKey = getPrayerItemKey(composedId);
    const existing = readingHistoryStore.getItem(itemKey);
    // Если книга уже открывалась в новом приложении (pages > 0), не перезаписываем её прогресс.
    // Если запись осталась от v2 с pages === 0, обновляем оценку страниц и сохраняем точный якорь.
    if (existing && existing.pages > 0) continue;

    const leaves = collectLeafIds(composedId, lookup);
    if (leaves.length === 0) continue;

    const chapterIdx = leaves.indexOf(entry.chapterId);
    const bookProgress =
      chapterIdx >= 0
        ? clamp((chapterIdx + entry.chapterProgress) / leaves.length, 0, 1)
        : entry.chapterProgress;

    const samples = composedPageSamples.get(composedId);
    const estimatedPages =
      samples && samples.length > 0
        ? Math.max(
            1,
            Math.round(
              (samples.reduce((sum, p) => sum + p, 0) / samples.length) * leaves.length
            )
          )
        : 0;

    const type: ReadingType = prayersStore.isBook(composedId) ? "books" : "prayers";
    await readingHistoryStore.updateProgress(
      itemKey,
      bookProgress,
      estimatedPages,
      type,
      undefined,
      entry.date
    );

    const chapterEl = lookup.elementsById.get(entry.chapterId);
    if (chapterEl) {
      const parentSectionName =
        chapterEl.parent !== null && chapterEl.parent !== composedId
          ? lookup.sectionsById.get(chapterEl.parent)?.name
          : undefined;
      anchors[itemKey] = {
        chapterName: chapterEl.name,
        ...(parentSectionName ? { parentSectionName } : {}),
        chapterScroll: entry.chapterProgress,
      };
      anchorsChanged = true;
    }

    migrated++;
  }

  if (anchorsChanged) {
    writeComposedAnchors(anchors);
  }

  return migrated;
}

/**
 * Определяет, было ли на устройстве установлено старое приложение:
 * сначала по явному флагу нативки `hasLegacyApp`, а для старых сборок моста —
 * по наличию любых непустых пользовательских данных в снимке.
 */
export function isLegacyAppDetected(snapshot: LegacyStorageSnapshot): boolean {
  if (snapshot.hasLegacyApp === true) return true;
  if (snapshot.hasLegacyApp === false) return false;
  return Boolean(
    snapshot.settings ||
      (snapshot.favorites && snapshot.favorites !== "[]") ||
      snapshot.riteEmail ||
      (snapshot.readHistory && snapshot.readHistory.length > 0)
  );
}

/**
 * Применяет снимок старых данных к текущим store.
 * Возвращает true, если миграцию можно считать завершённой.
 */
export async function applyLegacySnapshot(snapshot: LegacyStorageSnapshot): Promise<boolean> {
  if (isLegacyAppDetected(snapshot)) {
    useSettingsStore().requestLegacyUpdateNotice();
  }

  if (snapshot.status === "empty") return true;
  if (snapshot.status !== "ok") return false;

  migrateLegacySettings(snapshot.settings);
  migrateLegacyEmail(snapshot.riteEmail);

  const hasFavorites = Boolean(snapshot.favorites && snapshot.favorites !== "[]");
  const hasHistory = Boolean(snapshot.readHistory && snapshot.readHistory.length > 0);

  if (hasFavorites || hasHistory) {
    const prayersStore = usePrayersStore();
    if (prayersStore.elements.length === 0 && prayersStore.sections.length === 0) {
      // Дерево молитв ещё не загружено — отложим перенос избранного/прогресса до следующего запуска
      return false;
    }

    await cleanupBareNumericIds();

    const lookup = buildTreeLookup(prayersStore.sections, prayersStore.elements);
    await migrateLegacyFavorites(snapshot.favorites, lookup);
    await migrateLegacyReadHistory(snapshot.readHistory, lookup);
  }

  return true;
}

/**
 * Одноразовая тихая миграция локальных данных старого приложения (`https://valaam.ru`)
 * через нативный мост (`legacy.readStorage`).
 */
export async function runLegacyMigrationIfNeeded(): Promise<void> {
  if (typeof localStorage === "undefined") return;
  if (localStorage.getItem(LEGACY_MIGRATION_DONE_KEY) === "done") return;

  const supported = await ensureNativeBridge("legacyMigration");
  if (!supported) return;

  try {
    const snapshot = await nativeCall("legacy.readStorage");
    const completed = await applyLegacySnapshot(snapshot);
    if (completed) {
      localStorage.setItem(LEGACY_MIGRATION_DONE_KEY, "done");
    }
  } catch (err) {
    console.warn("Legacy migration failed, will retry on next launch:", err);
  }
}
