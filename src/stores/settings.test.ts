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

  it("язык по умолчанию — ЦС гражданский, а Библия и чтения дня наследуют основной язык до явного выбора", () => {
    const store = useSettingsStore();

    expect(store.getLanguage("default")).toBe("cs-cf");
    expect(store.getLanguage("bible")).toBe("cs-cf");
    expect(store.getLanguage("calendarReadings")).toBe("cs-cf");

    store.setLanguage("ru");
    expect(store.getLanguage("default")).toBe("ru");
    expect(store.getLanguage("bible")).toBe("ru");
    expect(store.getLanguage("calendarReadings")).toBe("ru");
  });

  it("языки Библии и чтений дня сохраняются отдельно от основного языка и восстанавливаются из localStorage", async () => {
    const store = useSettingsStore();
    store.setLanguage("cs");
    store.setLanguage("ru", "bible");
    store.setLanguage("cs-cf", "calendarReadings");

    expect(localStorage.getItem(SETTINGS_KEYS.LANGUAGE)).toBe(JSON.stringify("cs"));
    expect(localStorage.getItem(SETTINGS_KEYS.LANGUAGE_BIBLE)).toBe(JSON.stringify("ru"));
    expect(localStorage.getItem(SETTINGS_KEYS.LANGUAGE_CALENDAR_READINGS)).toBe(
      JSON.stringify("cs-cf")
    );

    setActivePinia(createPinia());
    const reloaded = useSettingsStore();
    await reloaded.initStore();

    expect(reloaded.getLanguage("default")).toBe("cs");
    expect(reloaded.getLanguage("bible")).toBe("ru");
    expect(reloaded.getLanguage("calendarReadings")).toBe("cs-cf");

    // Смена основного языка не перезаписывает уже заданные отдельные языки
    reloaded.setLanguage("ru");
    expect(reloaded.getLanguage("default")).toBe("ru");
    expect(reloaded.getLanguage("bible")).toBe("ru");
    expect(reloaded.getLanguage("calendarReadings")).toBe("cs-cf");
  });

  it("getLanguageFromAvailable выбирает запасной язык в порядке cs-cf → cs → ru, не меняя сохранённую настройку", () => {
    const store = useSettingsStore();

    // По умолчанию cs-cf; если его нет, выбирается cs
    expect(store.getLanguageFromAvailable(["ru", "cs"], "calendarReadings")).toBe("cs");
    // Если нет ни cs-cf, ни cs — выбирается ru
    expect(store.getLanguageFromAvailable(["ru"], "bible")).toBe("ru");

    // Если выбран ru, но есть только cs и cs-cf — приоритет cs-cf
    store.setLanguage("ru", "bible");
    expect(store.getLanguageFromAvailable(["cs", "cs-cf"], "bible")).toBe("cs-cf");
    // Если выбран cs, но есть только ru — выбирается ru
    store.setLanguage("cs", "calendarReadings");
    expect(store.getLanguageFromAvailable(["ru"], "calendarReadings")).toBe("ru");

    // Ни одна из сохранённых настроек не была перезаписана фолбэком
    expect(store.getLanguage("default")).toBe("cs-cf");
    expect(store.getLanguage("bible")).toBe("ru");
    expect(store.getLanguage("calendarReadings")).toBe("cs");
  });
});
