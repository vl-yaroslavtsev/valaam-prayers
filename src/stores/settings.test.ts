import { beforeEach, describe, expect, it } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { SETTINGS_KEYS, useSettingsStore } from "@/stores/settings";

describe("useSettingsStore", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("setSetting пишет в localStorage под правильным ключом, loadSettings подхватывает значение", async () => {
    const store = useSettingsStore();
    store.setSetting("language", "ru");

    expect(localStorage.getItem(SETTINGS_KEYS.LANGUAGE)).toBe(JSON.stringify("ru"));

    setActivePinia(createPinia());
    const reloaded = useSettingsStore();
    await reloaded.initStore();

    expect(reloaded.currentLanguage).toBe("ru");
  });

  it("setIsAutoUpdateOfflineDataEnabled пишет флаг в localStorage", () => {
    const store = useSettingsStore();
    store.setIsAutoUpdateOfflineDataEnabled(false);

    expect(localStorage.getItem(SETTINGS_KEYS.AUTO_UPDATE_OFFLINE_DATA)).toBe("false");
    expect(store.isAutoUpdateOfflineDataEnabled).toBe(false);
  });

  it("вид календаря по умолчанию «месяц», выбранный вид запоминается", async () => {
    const store = useSettingsStore();
    expect(store.calendarView).toBe("month");

    store.setCalendarView("week");
    expect(localStorage.getItem(SETTINGS_KEYS.CALENDAR_VIEW)).toBe(JSON.stringify("week"));

    setActivePinia(createPinia());
    const reloaded = useSettingsStore();
    await reloaded.initStore();

    expect(reloaded.calendarView).toBe("week");
  });

  it("меню листания по главам и закладкам по умолчанию включены и сохраняются", async () => {
    const store = useSettingsStore();

    expect(store.isChapterNavToolbarEnabled).toBe(true);
    expect(store.isBookmarkNavToolbarEnabled).toBe(true);

    store.setIsChapterNavToolbarEnabled(false);
    store.setIsBookmarkNavToolbarEnabled(false);

    expect(localStorage.getItem(SETTINGS_KEYS.CHAPTER_NAV_TOOLBAR)).toBe("false");
    expect(localStorage.getItem(SETTINGS_KEYS.BOOKMARK_NAV_TOOLBAR)).toBe("false");

    setActivePinia(createPinia());
    const reloaded = useSettingsStore();
    await reloaded.initStore();

    expect(reloaded.isChapterNavToolbarEnabled).toBe(false);
    expect(reloaded.isBookmarkNavToolbarEnabled).toBe(false);
  });

  it("по умолчанию основной язык — ЦС гражданский, а для Библии и чтений дня — русский", () => {
    const store = useSettingsStore();

    expect(store.getLanguage("default")).toBe("cs-cf");
    expect(store.getLanguage("bible")).toBe("ru");
    expect(store.getLanguage("calendarReadings")).toBe("ru");

    // Смена основного языка не меняет языки Библии и чтений дня
    store.setLanguage("cs");
    expect(store.getLanguage("default")).toBe("cs");
    expect(store.getLanguage("bible")).toBe("ru");
    expect(store.getLanguage("calendarReadings")).toBe("ru");
  });

  it("языки Библии и чтений дня сохраняются отдельно от основного языка и восстанавливаются из localStorage", async () => {
    const store = useSettingsStore();
    store.setLanguage("cs");
    store.setLanguage("cs-cf", "bible");
    store.setLanguage("cs", "calendarReadings");

    expect(localStorage.getItem(SETTINGS_KEYS.LANGUAGE)).toBe(JSON.stringify("cs"));
    expect(localStorage.getItem(SETTINGS_KEYS.LANGUAGE_BIBLE)).toBe(JSON.stringify("cs-cf"));
    expect(localStorage.getItem(SETTINGS_KEYS.LANGUAGE_CALENDAR_READINGS)).toBe(
      JSON.stringify("cs")
    );

    setActivePinia(createPinia());
    const reloaded = useSettingsStore();
    await reloaded.initStore();

    expect(reloaded.getLanguage("default")).toBe("cs");
    expect(reloaded.getLanguage("bible")).toBe("cs-cf");
    expect(reloaded.getLanguage("calendarReadings")).toBe("cs");

    // Смена основного языка не перезаписывает отдельные языки
    reloaded.setLanguage("ru");
    expect(reloaded.getLanguage("default")).toBe("ru");
    expect(reloaded.getLanguage("bible")).toBe("cs-cf");
    expect(reloaded.getLanguage("calendarReadings")).toBe("cs");
  });

  it("getLanguageFromAvailable выбирает запасной язык в порядке cs-cf → cs → ru, не меняя сохранённую настройку", () => {
    const store = useSettingsStore();

    // Основной язык по умолчанию cs-cf; если его нет, выбирается cs
    expect(store.getLanguageFromAvailable(["ru", "cs"], "default")).toBe("cs");
    // Для Библии по умолчанию ru; если его нет, приоритет cs-cf → cs
    expect(store.getLanguageFromAvailable(["cs", "cs-cf"], "bible")).toBe("cs-cf");
    expect(store.getLanguageFromAvailable(["cs"], "calendarReadings")).toBe("cs");

    // Если выбран cs, но есть только ru — выбирается ru
    store.setLanguage("cs", "calendarReadings");
    expect(store.getLanguageFromAvailable(["ru"], "calendarReadings")).toBe("ru");

    // Ни одна из сохранённых настроек не была перезаписана фолбэком
    expect(store.getLanguage("default")).toBe("cs-cf");
    expect(store.getLanguage("bible")).toBe("ru");
    expect(store.getLanguage("calendarReadings")).toBe("cs");
  });

  it("системная яркость по умолчанию включена, свайп по краю выключен; ручная яркость молча сбрасывает системную", async () => {
    const store = useSettingsStore();

    expect(store.useSystemBrightness).toBe(true);
    expect(store.isEdgeBrightnessSwipeEnabled).toBe(false);

    store.setReadingBrightness(42);
    expect(store.useSystemBrightness).toBe(false);
    expect(store.readingBrightness).toBe(42);
    expect(localStorage.getItem(SETTINGS_KEYS.USE_SYSTEM_BRIGHTNESS)).toBe("false");

    // Возврат к системной яркости сохраняет последнее ручное значение
    store.setUseSystemBrightness(true);
    expect(store.useSystemBrightness).toBe(true);
    expect(store.readingBrightness).toBe(42);

    store.setIsEdgeBrightnessSwipeEnabled(true);
    expect(localStorage.getItem(SETTINGS_KEYS.EDGE_BRIGHTNESS_SWIPE)).toBe("true");

    setActivePinia(createPinia());
    const reloaded = useSettingsStore();
    await reloaded.initStore();

    expect(reloaded.useSystemBrightness).toBe(true);
    expect(reloaded.readingBrightness).toBe(42);
    expect(reloaded.isEdgeBrightnessSwipeEnabled).toBe(true);
  });

  it("не гасить экран включено по умолчанию и выключение сохраняется", async () => {
    const store = useSettingsStore();
    expect(store.keepScreenOn).toBe(true);

    store.setKeepScreenOn(false);
    expect(localStorage.getItem(SETTINGS_KEYS.KEEP_SCREEN_ON)).toBe("false");

    setActivePinia(createPinia());
    const reloaded = useSettingsStore();
    await reloaded.initStore();

    expect(reloaded.keepScreenOn).toBe(false);
  });

  it("миграция: при сохранённой ранее ручной яркости без флага useSystemBrightness оставляет ручной режим", async () => {
    localStorage.setItem(SETTINGS_KEYS.READING_BRIGHTNESS, JSON.stringify(65));

    const store = useSettingsStore();
    await store.initStore();

    expect(store.readingBrightness).toBe(65);
    expect(store.useSystemBrightness).toBe(false);
  });
});
