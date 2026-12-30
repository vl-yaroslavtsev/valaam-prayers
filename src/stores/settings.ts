import { defineStore } from "pinia";
import { computed, ref, readonly } from "vue";
import { isDarkTextTheme, type Language, type LanguageScope, type TextTheme } from "@/types/common";
import { device } from "@/js/device";
import { appStorage } from "@/services/storage/appStorage";

// Единый префикс для всех настроек
const SETTINGS_PREFIX = "valaam-prayers-";

// Ключи настроек
const SETTINGS_KEYS = {
  LANGUAGE: `${SETTINGS_PREFIX}language`,
  LANGUAGE_BIBLE: `${SETTINGS_PREFIX}language-bible`,
  LANGUAGE_CALENDAR_READINGS: `${SETTINGS_PREFIX}language-calendar-readings`,
  APP_THEME: `${SETTINGS_PREFIX}app-theme`,
  TEXT_THEME: `${SETTINGS_PREFIX}text-theme`,
  LAST_LIGHT_TEXT_THEME: `${SETTINGS_PREFIX}last-light-text-theme`,
  LAST_DARK_TEXT_THEME: `${SETTINGS_PREFIX}last-dark-text-theme`,
  FONT_FAMILY: `${SETTINGS_PREFIX}font-family`,
  FONT_SIZE: `${SETTINGS_PREFIX}font-size`,
  LINE_HEIGHT: `${SETTINGS_PREFIX}line-height`,
  FONT_FAMILY_CS: `${SETTINGS_PREFIX}font-family-cs`,
  FONT_SIZE_CS: `${SETTINGS_PREFIX}font-size-cs`,
  LINE_HEIGHT_CS: `${SETTINGS_PREFIX}line-height-cs`,
  TEXT_ALIGN_JUSTIFIED: `${SETTINGS_PREFIX}text-align-justified`,
  TEXT_WORDS_BREAK: `${SETTINGS_PREFIX}text-words-break`,
  TEXT_PAGE_PADDING: `${SETTINGS_PREFIX}text-page-padding`,
  TEXT_BOLD: `${SETTINGS_PREFIX}text-bold`,
  READING_BRIGHTNESS: `${SETTINGS_PREFIX}reading-brightness`,
  USE_SYSTEM_BRIGHTNESS: `${SETTINGS_PREFIX}use-system-brightness`,
  EDGE_BRIGHTNESS_SWIPE: `${SETTINGS_PREFIX}edge-brightness-swipe`,
  KEEP_SCREEN_ON: `${SETTINGS_PREFIX}keep-screen-on`,
  READING_SYSTEM_BARS: `${SETTINGS_PREFIX}reading-system-bars`,
  PAGE_MODE: `${SETTINGS_PREFIX}page-mode`,
  VOLUME_BUTTONS_SCROLL: `${SETTINGS_PREFIX}volume-buttons-scroll`,
  PAGE_TURN_ANIMATION: `${SETTINGS_PREFIX}page-turn-animation`,
  CHAPTER_NAV_TOOLBAR: `${SETTINGS_PREFIX}chapter-nav-toolbar`,
  BOOKMARK_NAV_TOOLBAR: `${SETTINGS_PREFIX}bookmark-nav-toolbar`,
  AUTO_UPDATE_OFFLINE_DATA: `${SETTINGS_PREFIX}auto-update-offline`,
  HAS_SEEN_READING_BASICS_TUTORIAL: `${SETTINGS_PREFIX}has-seen-reading-basics-tutorial`,
  HAS_SEEN_TOP_MENU_HINT: `${SETTINGS_PREFIX}has-seen-top-menu-hint`,
  HAS_SEEN_RESET_PROGRESS_HINT: `${SETTINGS_PREFIX}has-seen-reset-progress-hint`,
  HAS_SEEN_CHAPTER_NAV_HINT: `${SETTINGS_PREFIX}has-seen-chapter-nav-hint`,
  HAS_SEEN_BOOKMARK_NAV_HINT: `${SETTINGS_PREFIX}has-seen-bookmark-nav-hint`,
  HAS_SEEN_HOME_FAVORITES_TUTORIAL: `${SETTINGS_PREFIX}has-seen-home-favorites-tutorial`,
  HAS_SEEN_HOME_SORT_TUTORIAL: `${SETTINGS_PREFIX}has-seen-home-sort-tutorial`,
  LEGACY_UPDATE_NOTICE: `${SETTINGS_PREFIX}legacy-update-notice`,
  CALENDAR_VIEW: `${SETTINGS_PREFIX}calendar-view`,
} as const;

type ReadingSystemBars = "normal" | "hide-status-bar" | "fullscreen";

type CalendarView = "month" | "week" | "day";

type LegacyUpdateNoticeState = "none" | "pending" | "seen";

// Интерфейс настроек приложения
interface AppSettings {
  // Язык
  language: Language;
  languageBible: Language;
  languageCalendarReadings: Language;

  // Темы
  appTheme: "light" | "dark" | "auto";
  textTheme: TextTheme;
  lastLightTextTheme: TextTheme;
  lastDarkTextTheme: TextTheme;

  // Шрифты
  fontFamily:
    | "PT Sans"
    | "PT Serif"
    | "Circe"
    | "Literata"
    | "Noto Sans"
    | "Noto Serif"
    | "Roboto"
    | "Системный";

   // Шрифты ЦС
   fontFamilyCs:
   | "Triodion"
   | "Ponomar"
   | "Acathist"
   | "Fedorovsk"
   | "Monomakh"
   | "Pochaevsk"
   | "Vilnius";

  fontSize: number;
  lineHeight: number;

  fontSizeCs: number;
  lineHeightCs: number;

  // Настройки отображения текста
  isTextAlignJustified: boolean;
  isTextWordsBreak: boolean;
  isTextPagePadding: boolean;
  isTextBold: boolean;

  // Режим чтения
  readingBrightness: number;
  useSystemBrightness: boolean;
  isEdgeBrightnessSwipeEnabled: boolean;
  keepScreenOn: boolean;
  pageMode: "horizontal" | "vertical";

  // Интерфейс: системные панели при чтении
  // normal — показаны; hide-status-bar — скрыт только статус-бар (жест «Назад» работает с первого раза);
  // fullscreen — скрыты статус-бар и нижняя системная панель (режим погружения)
  readingSystemBars: ReadingSystemBars;

  // Другие настройки
  isVolumeButtonsScrollEnabled: boolean;
  isPageTurnAnimationEnabled: boolean;
  isChapterNavToolbarEnabled: boolean;
  isBookmarkNavToolbarEnabled: boolean;

  // Автообновление скачанных офлайн-данных (см. src/services/download/AutoUpdate.ts)
  isAutoUpdateOfflineDataEnabled: boolean;

  // Обучающий режим читалки и главной (см. useReadingTutorial.ts, useHomeTutorial.ts)
  hasSeenReadingBasicsTutorial: boolean;
  hasSeenTopMenuHint: boolean;
  hasSeenResetProgressHint: boolean;
  hasSeenChapterNavHint: boolean;
  hasSeenBookmarkNavHint: boolean;
  hasSeenHomeFavoritesTutorial: boolean;
  hasSeenHomeSortTutorial: boolean;

  // Уведомление об обновлении со старого приложения («Валаам» с 3D-туром)
  legacyUpdateNotice: LegacyUpdateNoticeState;

  // Вид календаря: запоминается между открытиями вкладки
  calendarView: CalendarView;
}

// Настройки по умолчанию
const DEFAULT_SETTINGS: AppSettings = {
  language: "cs-cf",
  languageBible: "ru",
  languageCalendarReadings: "ru",
  appTheme: "auto",
  textTheme: "grey",
  lastLightTextTheme: "grey",
  lastDarkTextTheme: "dark",
  fontFamily: "PT Sans",
  fontSize: 20,
  lineHeight: 1.3,
  fontFamilyCs: "Triodion",
  fontSizeCs: 22,
  lineHeightCs: 1.25,
  isTextAlignJustified: true,
  isTextWordsBreak: true,
  isTextPagePadding: true,
  isTextBold: false,
  readingBrightness: -1,
  useSystemBrightness: true,
  isEdgeBrightnessSwipeEnabled: false,
  keepScreenOn: true,
  pageMode: "horizontal",
  readingSystemBars: "hide-status-bar",
  isVolumeButtonsScrollEnabled: false,
  isPageTurnAnimationEnabled: true,
  isChapterNavToolbarEnabled: true,
  isBookmarkNavToolbarEnabled: true,
  isAutoUpdateOfflineDataEnabled: true,
  hasSeenReadingBasicsTutorial: false,
  hasSeenTopMenuHint: false,
  hasSeenResetProgressHint: false,
  hasSeenChapterNavHint: false,
  hasSeenBookmarkNavHint: false,
  hasSeenHomeFavoritesTutorial: false,
  hasSeenHomeSortTutorial: false,
  legacyUpdateNotice: "none",
  calendarView: "month",
};

export const useSettingsStore = defineStore("settings", () => {
  const version = import.meta.env.VITE_APP_VER;
  const settings = ref<AppSettings>({ ...DEFAULT_SETTINGS });

  // Загрузка всех настроек из localStorage
  const loadSettings = () => {
    // Миграция старых настроек
    Object.keys(DEFAULT_SETTINGS).forEach((key) => {
      const storageKey = getStorageKey(key as keyof AppSettings);
      const saved = appStorage.getItem(storageKey);
      if (saved !== null) {
        try {
          const parsedValue = JSON.parse(saved);
          (settings.value as any)[key] = parsedValue;
        } catch {
          // Для строковых значений
          (settings.value as any)[key] = saved;
        }
      }
    });

    // Миграция: если пользователь ранее выставлял ручную яркость (readingBrightness !== -1),
    // сохраняем ручной режим вместо системной яркости по умолчанию.
    if (
      appStorage.getItem(SETTINGS_KEYS.USE_SYSTEM_BRIGHTNESS) === null &&
      settings.value.readingBrightness !== -1
    ) {
      settings.value.useSystemBrightness = false;
    }
  };

  // Получение ключа для localStorage
  const getStorageKey = (key: keyof AppSettings): string => {
    const keyMap: Record<keyof AppSettings, string> = {
      language: SETTINGS_KEYS.LANGUAGE,
      languageBible: SETTINGS_KEYS.LANGUAGE_BIBLE,
      languageCalendarReadings: SETTINGS_KEYS.LANGUAGE_CALENDAR_READINGS,
      appTheme: SETTINGS_KEYS.APP_THEME,
      textTheme: SETTINGS_KEYS.TEXT_THEME,
      lastLightTextTheme: SETTINGS_KEYS.LAST_LIGHT_TEXT_THEME,
      lastDarkTextTheme: SETTINGS_KEYS.LAST_DARK_TEXT_THEME,
      fontFamily: SETTINGS_KEYS.FONT_FAMILY,
      fontSize: SETTINGS_KEYS.FONT_SIZE,
      lineHeight: SETTINGS_KEYS.LINE_HEIGHT,
      fontFamilyCs: SETTINGS_KEYS.FONT_FAMILY_CS,
      fontSizeCs: SETTINGS_KEYS.FONT_SIZE_CS,
      lineHeightCs: SETTINGS_KEYS.LINE_HEIGHT_CS,
      isTextAlignJustified: SETTINGS_KEYS.TEXT_ALIGN_JUSTIFIED,
      isTextWordsBreak: SETTINGS_KEYS.TEXT_WORDS_BREAK,
      isTextPagePadding: SETTINGS_KEYS.TEXT_PAGE_PADDING,
      isTextBold: SETTINGS_KEYS.TEXT_BOLD,
      readingBrightness: SETTINGS_KEYS.READING_BRIGHTNESS,
      useSystemBrightness: SETTINGS_KEYS.USE_SYSTEM_BRIGHTNESS,
      isEdgeBrightnessSwipeEnabled: SETTINGS_KEYS.EDGE_BRIGHTNESS_SWIPE,
      keepScreenOn: SETTINGS_KEYS.KEEP_SCREEN_ON,
      pageMode: SETTINGS_KEYS.PAGE_MODE,
      readingSystemBars: SETTINGS_KEYS.READING_SYSTEM_BARS,
      isVolumeButtonsScrollEnabled: SETTINGS_KEYS.VOLUME_BUTTONS_SCROLL,
      isPageTurnAnimationEnabled: SETTINGS_KEYS.PAGE_TURN_ANIMATION,
      isChapterNavToolbarEnabled: SETTINGS_KEYS.CHAPTER_NAV_TOOLBAR,
      isBookmarkNavToolbarEnabled: SETTINGS_KEYS.BOOKMARK_NAV_TOOLBAR,
      isAutoUpdateOfflineDataEnabled: SETTINGS_KEYS.AUTO_UPDATE_OFFLINE_DATA,
      hasSeenReadingBasicsTutorial: SETTINGS_KEYS.HAS_SEEN_READING_BASICS_TUTORIAL,
      hasSeenTopMenuHint: SETTINGS_KEYS.HAS_SEEN_TOP_MENU_HINT,
      hasSeenResetProgressHint: SETTINGS_KEYS.HAS_SEEN_RESET_PROGRESS_HINT,
      hasSeenChapterNavHint: SETTINGS_KEYS.HAS_SEEN_CHAPTER_NAV_HINT,
      hasSeenBookmarkNavHint: SETTINGS_KEYS.HAS_SEEN_BOOKMARK_NAV_HINT,
      hasSeenHomeFavoritesTutorial: SETTINGS_KEYS.HAS_SEEN_HOME_FAVORITES_TUTORIAL,
      hasSeenHomeSortTutorial: SETTINGS_KEYS.HAS_SEEN_HOME_SORT_TUTORIAL,
      legacyUpdateNotice: SETTINGS_KEYS.LEGACY_UPDATE_NOTICE,
      calendarView: SETTINGS_KEYS.CALENDAR_VIEW,
    };
    return keyMap[key];
  };

  // Универсальный метод для сохранения настройки
  const setSetting = <K extends keyof AppSettings>(
    key: K,
    value: AppSettings[K]
  ) => {
    settings.value[key] = value;
    const storageKey = getStorageKey(key);
    appStorage.setItem(storageKey, JSON.stringify(value));
      };

  // Удобные геттеры
  const currentLanguage = computed(() => settings.value.language);
  const appTheme = computed(() => settings.value.appTheme);
  const textTheme = computed(() => settings.value.textTheme);
  const lastLightTextTheme = computed(() => settings.value.lastLightTextTheme);
  const lastDarkTextTheme = computed(() => settings.value.lastDarkTextTheme);
  const fontFamily = computed(() => settings.value.fontFamily);
  const fontSize = computed(() => settings.value.fontSize);
  const lineHeight = computed(() => settings.value.lineHeight);
  const fontFamilyCs = computed(() => settings.value.fontFamilyCs);
  const fontSizeCs = computed(() => settings.value.fontSizeCs);
  const lineHeightCs = computed(() => settings.value.lineHeightCs);
  const isTextAlignJustified = computed(() => settings.value.isTextAlignJustified);
  const isTextWordsBreak = computed(() => settings.value.isTextWordsBreak);
  const isTextPagePadding = computed(() => settings.value.isTextPagePadding);
  const isTextBold = computed(() => settings.value.isTextBold);
  const readingBrightness = computed(() => settings.value.readingBrightness);
  const useSystemBrightness = computed(() => settings.value.useSystemBrightness);
  const isEdgeBrightnessSwipeEnabled = computed(
    () => settings.value.isEdgeBrightnessSwipeEnabled
  );
  const pageMode = computed(() => settings.value.pageMode);
  const readingSystemBars = computed(() => settings.value.readingSystemBars);
  const keepScreenOn = computed(() => settings.value.keepScreenOn);
  const isVolumeButtonsScrollEnabled = computed(
    () => settings.value.isVolumeButtonsScrollEnabled
  );
  const isPageTurnAnimationEnabled = computed(
    () => settings.value.isPageTurnAnimationEnabled
  );
  const isChapterNavToolbarEnabled = computed(
    () => settings.value.isChapterNavToolbarEnabled
  );
  const isBookmarkNavToolbarEnabled = computed(
    () => settings.value.isBookmarkNavToolbarEnabled
  );
  const isAutoUpdateOfflineDataEnabled = computed(
    () => settings.value.isAutoUpdateOfflineDataEnabled
  );
  const hasSeenReadingBasicsTutorial = computed(
    () => settings.value.hasSeenReadingBasicsTutorial
  );
  const hasSeenTopMenuHint = computed(() => settings.value.hasSeenTopMenuHint);
  const hasSeenResetProgressHint = computed(
    () => settings.value.hasSeenResetProgressHint
  );
  const hasSeenChapterNavHint = computed(
    () => settings.value.hasSeenChapterNavHint
  );
  const hasSeenBookmarkNavHint = computed(
    () => settings.value.hasSeenBookmarkNavHint
  );
  const hasSeenHomeFavoritesTutorial = computed(
    () => settings.value.hasSeenHomeFavoritesTutorial
  );
  const hasSeenHomeSortTutorial = computed(
    () => settings.value.hasSeenHomeSortTutorial
  );
  const legacyUpdateNotice = computed(() => settings.value.legacyUpdateNotice);
  const shouldShowLegacyUpdateNotice = computed(
    () => settings.value.legacyUpdateNotice === "pending"
  );
  const calendarView = computed(() => settings.value.calendarView);

  const getLanguage = (scope: LanguageScope = "default"): Language => {
    if (scope === "bible") {
      return settings.value.languageBible;
    }
    if (scope === "calendarReadings") {
      return settings.value.languageCalendarReadings;
    }
    return settings.value.language;
  };

  const setLanguage = (lang: Language, scope: LanguageScope = "default") => {
    if (scope === "bible") {
      setSetting("languageBible", lang);
    } else if (scope === "calendarReadings") {
      setSetting("languageCalendarReadings", lang);
    } else {
      setSetting("language", lang);
    }
  };

  // Получение языка с приоритетом из доступных языков
  const getLanguageFromAvailable = (
    availableLanguages: Language[],
    scope: LanguageScope = "default"
  ): Language | null => {
    const priority: Language[] = ["cs-cf", "cs", "ru"];
    const preferred = getLanguage(scope);

    // Проверяем, есть ли предпочтительный язык для области в доступных
    if (availableLanguages.includes(preferred)) {
      return preferred;
    }

    // Если нет, выбираем по приоритету
    for (const lang of priority) {
      if (availableLanguages.includes(lang)) {
        return lang;
      }
    }

    // Если ни один из приоритетных языков не найден, берем первый доступный
    if (availableLanguages.length > 0) {
      return availableLanguages[0];
    }

    // Если доступных языков нет, возвращаем по умолчанию
    return null;
  };

  const initStore = async () => {
    loadSettings();
    console.log("Settings store initialized");
  };

  return {
    version,
    settings: readonly(settings),

    // Геттеры
    currentLanguage,
    appTheme,
    textTheme,
    lastLightTextTheme,
    lastDarkTextTheme,
    fontFamily,
    fontSize,
    lineHeight,
    fontFamilyCs,
    fontSizeCs,
    lineHeightCs,
    isTextAlignJustified,
    isTextWordsBreak,
    isTextPagePadding,
    isTextBold,
    readingBrightness,
    useSystemBrightness,
    isEdgeBrightnessSwipeEnabled,
    pageMode,
    readingSystemBars,
    keepScreenOn,
    isVolumeButtonsScrollEnabled,
    isPageTurnAnimationEnabled,
    isChapterNavToolbarEnabled,
    isBookmarkNavToolbarEnabled,
    isAutoUpdateOfflineDataEnabled,
    hasSeenReadingBasicsTutorial,
    hasSeenTopMenuHint,
    hasSeenResetProgressHint,
    hasSeenChapterNavHint,
    hasSeenBookmarkNavHint,
    hasSeenHomeFavoritesTutorial,
    hasSeenHomeSortTutorial,
    legacyUpdateNotice,
    shouldShowLegacyUpdateNotice,
    calendarView,

    // Универсальный метод
    setSetting,

    // Специфичные методы для удобства
    getLanguage,
    setLanguage,
    setAppTheme: (theme: AppSettings["appTheme"]) =>
      setSetting("appTheme", theme),
    setTextTheme: (theme: AppSettings["textTheme"]) => {
      setSetting("textTheme", theme);
      if (isDarkTextTheme(theme)) {
        setSetting("lastDarkTextTheme", theme);
      } else {
        setSetting("lastLightTextTheme", theme);
      }
    },
    setLastLightTextTheme: (theme: AppSettings["textTheme"]) =>
      setSetting("lastLightTextTheme", theme),
    setLastDarkTextTheme: (theme: AppSettings["textTheme"]) =>
      setSetting("lastDarkTextTheme", theme),
    setFontFamily: (family: AppSettings["fontFamily"]) =>
      setSetting("fontFamily", family),
    setFontSize: (size: number) => setSetting("fontSize", size),
    setLineHeight: (height: number) => setSetting("lineHeight", height),
    setFontFamilyCs: (family: AppSettings["fontFamilyCs"]) =>
      setSetting("fontFamilyCs", family),
    setFontSizeCs: (size: number) => setSetting("fontSizeCs", size),
    setLineHeightCs: (height: number) => setSetting("lineHeightCs", height),
    setIsTextAlignJustified: (justified: boolean) => setSetting("isTextAlignJustified", justified),
    setIsTextWordsBreak: (wordsBreak: boolean) => setSetting("isTextWordsBreak", wordsBreak),
    setIsTextPagePadding: (pagePadding: boolean) => setSetting("isTextPagePadding", pagePadding),
    setIsTextBold: (bold: boolean) => setSetting("isTextBold", bold),
    setReadingBrightness: (brightness: number) => {
      if (settings.value.useSystemBrightness) {
        setSetting("useSystemBrightness", false);
      }
      setSetting("readingBrightness", brightness);
      device.setBrightness(brightness);
    },
    setUseSystemBrightness: (useSystem: boolean) => {
      setSetting("useSystemBrightness", useSystem);
      if (useSystem) {
        device.resetBrightness();
      } else if (settings.value.readingBrightness !== -1) {
        device.setBrightness(settings.value.readingBrightness);
      }
    },
    setIsEdgeBrightnessSwipeEnabled: (enabled: boolean) => {
      setSetting("isEdgeBrightnessSwipeEnabled", enabled);
    },
    setKeepScreenOn: (keepOn: boolean) => {
      setSetting("keepScreenOn", keepOn);
    },
    setReadingSystemBars: (mode: ReadingSystemBars) => {
      setSetting("readingSystemBars", mode);
    },
    setIsVolumeButtonsScrollEnabled: (enabled: boolean) => {
      setSetting("isVolumeButtonsScrollEnabled", enabled);
    },
    setPageMode: (mode: AppSettings["pageMode"]) =>
      setSetting("pageMode", mode),
    setIsPageTurnAnimationEnabled: (enabled: boolean) =>
      setSetting("isPageTurnAnimationEnabled", enabled),
    setIsChapterNavToolbarEnabled: (enabled: boolean) =>
      setSetting("isChapterNavToolbarEnabled", enabled),
    setIsBookmarkNavToolbarEnabled: (enabled: boolean) =>
      setSetting("isBookmarkNavToolbarEnabled", enabled),
    setIsAutoUpdateOfflineDataEnabled: (enabled: boolean) =>
      setSetting("isAutoUpdateOfflineDataEnabled", enabled),
    setHasSeenReadingBasicsTutorial: (seen: boolean) =>
      setSetting("hasSeenReadingBasicsTutorial", seen),
    setHasSeenTopMenuHint: (seen: boolean) =>
      setSetting("hasSeenTopMenuHint", seen),
    setHasSeenResetProgressHint: (seen: boolean) =>
      setSetting("hasSeenResetProgressHint", seen),
    setHasSeenChapterNavHint: (seen: boolean) =>
      setSetting("hasSeenChapterNavHint", seen),
    setHasSeenBookmarkNavHint: (seen: boolean) =>
      setSetting("hasSeenBookmarkNavHint", seen),
    setHasSeenHomeFavoritesTutorial: (seen: boolean) =>
      setSetting("hasSeenHomeFavoritesTutorial", seen),
    setHasSeenHomeSortTutorial: (seen: boolean) =>
      setSetting("hasSeenHomeSortTutorial", seen),
    requestLegacyUpdateNotice: () => {
      if (settings.value.legacyUpdateNotice === "none") {
        setSetting("legacyUpdateNotice", "pending");
      }
    },
    markLegacyUpdateNoticeSeen: () => setSetting("legacyUpdateNotice", "seen"),
    setCalendarView: (view: CalendarView) => setSetting("calendarView", view),

    // Утилиты
    getLanguageFromAvailable,
    initStore,
  };
});

// Экспорт типов для использования в других файлах
export type { AppSettings, ReadingSystemBars, CalendarView, LegacyUpdateNoticeState };
export { SETTINGS_KEYS };
