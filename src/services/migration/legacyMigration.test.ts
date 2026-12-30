import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import {
  applyLegacySnapshot,
  consumeLegacyComposedAnchor,
  LEGACY_MIGRATION_DONE_KEY,
  migrateLegacyEmail,
  migrateLegacySettings,
  peekLegacyComposedAnchor,
  resolveAnchorPage,
  runLegacyMigrationIfNeeded,
} from "@/services/migration/legacyMigration";
import { useFavoritesStore } from "@/stores/favorites";
import { BIBLE_SECTION_ID, BOOKS_SECTION_ID, usePrayersStore } from "@/stores/prayers";
import { useReadingHistoryStore } from "@/stores/readingHistory";
import { useSettingsStore, SETTINGS_KEYS } from "@/stores/settings";
import { getSavedEmail } from "@/services/rites/ritesApi";
import defaultFavorites from "@/services/storage/data/defaultFavorites.json";
import {
  buildLastReadingItems,
  hydrateFavoriteItem,
} from "@/components/home/favoritesFilter";
import type { LegacyStorageSnapshot } from "@/services/native/protocol";

const { rpcMocks } = vi.hoisted(() => ({
  rpcMocks: {
    ensureNativeBridge: vi.fn<() => Promise<boolean>>(),
    nativeCall: vi.fn<() => Promise<LegacyStorageSnapshot>>(),
  },
}));

vi.mock("@/services/native/nativeRpc", () => ({
  ensureNativeBridge: rpcMocks.ensureNativeBridge,
  nativeCall: rpcMocks.nativeCall,
}));

vi.mock("@/services/storage", () => ({
  favoritesStorage: {
    getAll: vi.fn().mockResolvedValue([]),
    put: vi.fn().mockResolvedValue(undefined),
    putAll: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  },
  readingHistoryStorage: {
    getAll: vi.fn().mockResolvedValue([]),
    put: vi.fn().mockResolvedValue(undefined),
    delete: vi.fn().mockResolvedValue(undefined),
  },
  prayersIndexStorage: { getAll: vi.fn().mockResolvedValue([]) },
  prayerDetailsStorage: { get: vi.fn().mockResolvedValue(null) },
  sectionsStorage: { getAll: vi.fn().mockResolvedValue([]) },
  metadataStorage: { getLastSyncTime: vi.fn().mockResolvedValue(null) },
}));

function seedPrayersTree() {
  const prayersStore = usePrayersStore();
  prayersStore.sections = [
    { id: 842, name: "Молитвослов", parent: null, sort: 1, compose: false, book_root: false, url: "/prayers/842" },
    { id: BOOKS_SECTION_ID, name: "Книги", parent: null, sort: 2, compose: false, book_root: false, url: `/prayers/${BOOKS_SECTION_ID}` },
    { id: BIBLE_SECTION_ID, name: "Библия", parent: null, sort: 3, compose: false, book_root: false, url: `/prayers/${BIBLE_SECTION_ID}` },
    // Составная книга в Библии (Евангелие от Матфея)
    { id: 2000, name: "От Матфея", parent: BIBLE_SECTION_ID, sort: 1, compose: true, book_root: true, url: "/prayers/composed-text/2000" },
    // Обычный раздел в Молитвослове
    { id: 850, name: "Утренние молитвы", parent: 842, sort: 1, compose: false, book_root: false, url: "/prayers/850" },
  ];
  prayersStore.elements = [
    { id: 101, name: "Молитва 1", parent: 850, parents: [842, 850], sort: 1, lang: ["ru"], url: "/prayers/text/101" },
    { id: 102, name: "Молитва 2", parent: 850, parents: [842, 850], sort: 2, lang: ["ru"], url: "/prayers/text/102" },
    // 4 главы составной книги 2000
    { id: 2001, name: "Глава 1", parent: 2000, parents: [BIBLE_SECTION_ID, 2000], sort: 1, lang: ["ru"], url: "/prayers/text/2001" },
    { id: 2002, name: "Глава 2", parent: 2000, parents: [BIBLE_SECTION_ID, 2000], sort: 2, lang: ["ru"], url: "/prayers/text/2002" },
    { id: 2003, name: "Глава 3", parent: 2000, parents: [BIBLE_SECTION_ID, 2000], sort: 3, lang: ["ru"], url: "/prayers/text/2003" },
    { id: 2004, name: "Глава 4", parent: 2000, parents: [BIBLE_SECTION_ID, 2000], sort: 4, lang: ["ru"], url: "/prayers/text/2004" },
  ];
}

describe("legacyMigration", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    rpcMocks.ensureNativeBridge.mockReset();
    rpcMocks.nativeCall.mockReset();
  });

  it("переносит настройки текста и темы и не перезаписывает уже заданные", () => {
    const settingsStore = useSettingsStore();
    settingsStore.setFontSize(26); // пользователь уже успел поменять размер шрифта в новом приложении

    const count = migrateLegacySettings(
      JSON.stringify({
        colorTheme: "sepia",
        slFontFamily: "Literata",
        slFontSize: "19.5",
        slLineHeight: "1.45",
        slFontWeight: "700",
        csFontFamily: "Ponomar Unicode",
        csFontSize: "24.0",
        csLineHeight: "1.35",
        textAlign: "left",
        noPadding: true,
        textHyphens: false,
        hideStatusbar: false,
      })
    );

    expect(count).toBeGreaterThan(0);
    expect(settingsStore.textTheme).toBe("sepia");
    expect(settingsStore.appTheme).toBe("auto"); // тема приложения остаётся системной
    expect(settingsStore.fontFamily).toBe("Literata");
    expect(settingsStore.fontSize).toBe(26); // не перезаписано
    expect(settingsStore.lineHeight).toBe(1.45);
    expect(settingsStore.fontFamilyCs).toBe("Ponomar");
    expect(settingsStore.fontSizeCs).toBe(24);
    expect(settingsStore.lineHeightCs).toBe(1.35);
    expect(settingsStore.isTextBold).toBe(true);
    expect(settingsStore.isTextAlignJustified).toBe(false);
    expect(settingsStore.isTextPagePadding).toBe(false);
    expect(settingsStore.isTextWordsBreak).toBe(false);
    expect(settingsStore.readingSystemBars).toBe("hide-status-bar"); // не меняется при миграции
  });

  it("переносит тёмную тему читалки в textTheme = dark и оставляет appTheme системной", () => {
    const settingsStore = useSettingsStore();
    migrateLegacySettings(JSON.stringify({ colorTheme: "dark" }));
    expect(settingsStore.appTheme).toBe("auto");
    expect(settingsStore.textTheme).toBe("dark");
  });

  it("переносит email для записок и не перезаписывает существующий", () => {
    expect(migrateLegacyEmail(JSON.stringify("user@example.com"))).toBe(true);
    expect(getSavedEmail()).toBe("user@example.com");

    expect(migrateLegacyEmail(JSON.stringify("other@example.com"))).toBe(false);
    expect(getSavedEmail()).toBe("user@example.com");
  });

  it("переносит избранное с ключом prayer:<id>, заменяет дефолтное избранное и сворачивает compose-книги", async () => {
    seedPrayersTree();

    // Имитируем стартовый набор по умолчанию + битую запись от v1 без префикса
    const favoritesStore = useFavoritesStore();
    favoritesStore.favorites = [
      ...(defaultFavorites as typeof favoritesStore.favorites),
      { id: "101", type: "prayers", sort: 99 },
    ];

    const completed = await applyLegacySnapshot({
      status: "ok",
      favorites: JSON.stringify([
        { id: "101", type: "prayer-e" },
        { id: "2001", type: "prayer-e" }, // глава 1 книги 2000
        { id: "2003", type: "prayer-e" }, // глава 3 той же книги 2000 -> дедупликация
        { id: "102", type: "prayer-e" },
        { id: "99999", type: "prayer-e" }, // несуществующий элемент -> пропуск
      ]),
    });

    expect(completed).toBe(true);
    expect(favoritesStore.getFavoritesByType("prayers").map((f) => f.id)).toEqual([
      "prayer:101",
      "prayer:102",
    ]);
    expect(favoritesStore.getFavoritesByType("bible").map((f) => f.id)).toEqual([
      "prayer:2000",
    ]);

    // Проверяем, что главная страница корректно гидрирует названия и ссылки
    const prayersStore = usePrayersStore();
    const hydrated = favoritesStore.favorites.map((f) =>
      hydrateFavoriteItem(f, {
        getPrayerById: prayersStore.getItemById,
        getPrayerLanguages: () => ["ru"],
        getSaintById: () => undefined,
        getHistoryItem: () => undefined,
      })
    );
    expect(hydrated.map((h) => h.name)).toEqual(["Молитва 1", "От Матфея", "Молитва 2"]);
    expect(hydrated.every((h) => h.url.length > 0)).toBe(true);
  });

  it("сохраняет дефолтное избранное, если в старом приложении избранное было пустым", async () => {
    seedPrayersTree();
    const favoritesStore = useFavoritesStore();
    favoritesStore.favorites = [...(defaultFavorites as typeof favoritesStore.favorites)];

    await applyLegacySnapshot({
      status: "ok",
      favorites: JSON.stringify([]),
    });

    expect(favoritesStore.favorites).toHaveLength(defaultFavorites.length);
  });

  it("переносит прогресс чтения с ключом prayer:<id>, сохраняет pages для обычных текстов и чистит битые v1-записи", async () => {
    seedPrayersTree();

    const historyStore = useReadingHistoryStore();
    historyStore.history = [
      { id: "101", progress: 0.1, pages: 0, type: "prayers", lastReadAt: new Date() },
    ];

    const olderDate = "2026-01-10T10:00:00.000Z";
    const newerDate = "2026-02-15T12:00:00.000Z";

    await applyLegacySnapshot({
      status: "ok",
      readHistory: [
        { id: "101", scroll: 0.42, pages: 22, date: olderDate },
        // Глава 1 (idx 0) читалась раньше
        { id: "2001", scroll: 1, pages: 10, date: olderDate },
        // Глава 3 (idx 2 из 4) читалась позже на 50% -> (2 + 0.5) / 4 = 0.625
        { id: "2003", scroll: 0.5, pages: 12, date: newerDate },
      ],
    });

    expect(historyStore.getItem("101")).toBeUndefined();

    const regular = historyStore.getItem("prayer:101");
    expect(regular?.progress).toBeCloseTo(0.42, 4);
    expect(regular?.pages).toBe(22);
    expect(regular?.type).toBe("prayers");
    expect(regular?.lastReadAt.toISOString()).toBe(olderDate);

    const composed = historyStore.getItem("prayer:2000");
    expect(composed?.progress).toBeCloseTo(0.625, 4);
    // Среднее по главам (10 и 12) = 11 страниц * 4 главы = 44
    expect(composed?.pages).toBe(44);
    expect(composed?.type).toBe("books");
    expect(composed?.lastReadAt.toISOString()).toBe(newerDate);

    // Сохранился точный якорь главы для первого открытия
    expect(peekLegacyComposedAnchor("prayer:2000")).toEqual({
      chapterName: "Глава 3",
      chapterScroll: 0.5,
    });
    expect(consumeLegacyComposedAnchor("prayer:2000")?.chapterName).toBe("Глава 3");
    expect(peekLegacyComposedAnchor("prayer:2000")).toBeNull();

    // Проверяем, что «Сейчас читаю» гидрирует названия и ссылки
    const prayersStore = usePrayersStore();
    const cards = buildLastReadingItems(historyStore.history, prayersStore.getItemById);
    expect(cards.map((c) => c.name)).toEqual(["Молитва 1", "От Матфея"]);
    expect(cards.every((c) => c.url.length > 0)).toBe(true);
  });

  it("resolveAnchorPage находит точную страницу главы с учётом родительского раздела (От Марка -> Глава 4)", () => {
    const headers = [
      { text: "От Матфея", level: 2, page: 1 },
      { text: "Глава 4", level: 3, page: 15 },
      { text: "Глава 5", level: 3, page: 25 },
      { text: "От Марка", level: 2, page: 120 },
      { text: "Глава 3", level: 3, page: 130 },
      { text: "Глава 4", level: 3, page: 140 },
      { text: "Глава 5", level: 3, page: 160 },
    ];

    const page = resolveAnchorPage(headers, 400, {
      parentSectionName: "От Марка",
      chapterName: "Глава 4",
      chapterScroll: 0.25,
    });

    // 140 + round(0.25 * (160 - 140)) = 145
    expect(page).toBe(145);
  });

  it("при status = retry не ставит флаг завершения, а при status = empty завершает миграцию", async () => {
    rpcMocks.ensureNativeBridge.mockResolvedValue(true);
    rpcMocks.nativeCall.mockResolvedValueOnce({ status: "retry" });

    await runLegacyMigrationIfNeeded();
    expect(localStorage.getItem(LEGACY_MIGRATION_DONE_KEY)).toBeNull();

    rpcMocks.nativeCall.mockResolvedValueOnce({ status: "empty" });
    await runLegacyMigrationIfNeeded();
    expect(localStorage.getItem(LEGACY_MIGRATION_DONE_KEY)).toBe("done");

    // Повторный запуск уже не дёргает нативный мост
    await runLegacyMigrationIfNeeded();
    expect(rpcMocks.nativeCall).toHaveBeenCalledTimes(2);
  });

  it("откладывает завершение, если есть избранное, но дерево молитв ещё пустое", async () => {
    const completed = await applyLegacySnapshot({
      status: "ok",
      settings: JSON.stringify({ slFontSize: 22 }),
      favorites: JSON.stringify([{ id: "101", type: "prayer-e" }]),
    });

    expect(completed).toBe(false);
    // При этом настройки всё равно уже применились
    expect(localStorage.getItem(SETTINGS_KEYS.FONT_SIZE)).toBe("22");
  });

  it("не показывает экран обновления при чистой установке (status = empty, hasLegacyApp = false)", async () => {
    const settingsStore = useSettingsStore();

    await applyLegacySnapshot({ status: "empty", hasLegacyApp: false });
    expect(settingsStore.legacyUpdateNotice).toBe("none");
    expect(settingsStore.shouldShowLegacyUpdateNotice).toBe(false);
  });

  it("планирует показ экрана обновления при наличии следов старого приложения даже без избранного и настроек (только 3D-тур)", async () => {
    const settingsStore = useSettingsStore();

    const completed = await applyLegacySnapshot({
      status: "ok",
      hasLegacyApp: true,
      settings: null,
      favorites: null,
      riteEmail: null,
      readHistory: [],
    });

    expect(completed).toBe(true);
    expect(settingsStore.legacyUpdateNotice).toBe("pending");
    expect(settingsStore.shouldShowLegacyUpdateNotice).toBe(true);
  });

  it("показывает экран обновления сразу при офлайн-запуске (status = retry, hasLegacyApp = true) и не открывает повторно после закрытия", async () => {
    const settingsStore = useSettingsStore();

    const firstAttempt = await applyLegacySnapshot({
      status: "retry",
      hasLegacyApp: true,
    });
    expect(firstAttempt).toBe(false);
    expect(settingsStore.shouldShowLegacyUpdateNotice).toBe(true);

    // Пользователь закрыл шторку до завершения сетевой части миграции
    settingsStore.markLegacyUpdateNoticeSeen();
    expect(settingsStore.shouldShowLegacyUpdateNotice).toBe(false);

    // На следующем запуске онлайн миграция дочитывает данные, но шторку повторно не открывает
    const secondAttempt = await applyLegacySnapshot({
      status: "ok",
      hasLegacyApp: true,
      settings: JSON.stringify({ slFontSize: 21 }),
    });
    expect(secondAttempt).toBe(true);
    expect(settingsStore.legacyUpdateNotice).toBe("seen");
    expect(settingsStore.shouldShowLegacyUpdateNotice).toBe(false);
  });
});
