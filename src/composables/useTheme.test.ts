import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { SETTINGS_KEYS, useSettingsStore } from "@/stores/settings";

const mocks = vi.hoisted(() => ({
  getTheme: vi.fn<() => Promise<"light" | "dark">>(),
  setStatusBarTextColor: vi.fn(),
  setStatusBarColor: vi.fn(),
  setDarkMode: vi.fn(),
}));

vi.mock("@/js/device", () => ({
  device: {
    getTheme: mocks.getTheme,
    setStatusBarTextColor: mocks.setStatusBarTextColor,
    setStatusBarColor: mocks.setStatusBarColor,
  },
  isBrowser: false,
}));

vi.mock("framework7-vue", () => ({
  f7: {
    setDarkMode: mocks.setDarkMode,
  },
}));

async function loadUseTheme() {
  vi.resetModules();
  const mod = await import("@/composables/useTheme");
  return mod.useTheme;
}

describe("useTheme", () => {
  let mediaListeners: Array<(event: MediaQueryListEvent) => void>;
  let mediaMatches: boolean;

  function triggerSystemThemeChange(dark: boolean) {
    mediaMatches = dark;
    const event = { matches: dark } as MediaQueryListEvent;
    mediaListeners.forEach((listener) => listener(event));
  }

  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
    mocks.getTheme.mockReset();
    mocks.setStatusBarTextColor.mockReset();
    mocks.setStatusBarColor.mockReset();
    mocks.setDarkMode.mockReset();
    mediaListeners = [];
    mediaMatches = false;

    Object.defineProperty(window, "matchMedia", {
      writable: true,
      value: vi.fn().mockImplementation(() => ({
        get matches() {
          return mediaMatches;
        },
        addEventListener: (_event: string, cb: (event: MediaQueryListEvent) => void) => {
          mediaListeners.push(cb);
        },
        removeEventListener: vi.fn(),
      })),
    });
  });

  it("initTheme не перезаписывает сохранённую светлую textTheme при системной тёмной теме", async () => {
    const settingsStore = useSettingsStore();
    settingsStore.setTextTheme("sepia");
    mocks.getTheme.mockResolvedValue("dark");

    const useTheme = await loadUseTheme();
    const { initTheme, isDarkMode } = useTheme();
    await initTheme();

    expect(isDarkMode.value).toBe(true);
    expect(settingsStore.appTheme).toBe("auto");
    expect(localStorage.getItem(SETTINGS_KEYS.APP_THEME)).toBeNull();
    expect(settingsStore.textTheme).toBe("sepia");
  });

  it("initTheme не перезаписывает сохранённую тёмную textTheme при системной светлой теме", async () => {
    const settingsStore = useSettingsStore();
    settingsStore.setTextTheme("dark");
    mocks.getTheme.mockResolvedValue("light");

    const useTheme = await loadUseTheme();
    const { initTheme, isDarkMode } = useTheme();
    await initTheme();

    expect(isDarkMode.value).toBe(false);
    expect(settingsStore.appTheme).toBe("auto");
    expect(settingsStore.textTheme).toBe("dark");
  });

  it("initTheme на чистой установке подстраивает textTheme под системную тёмную тему", async () => {
    const settingsStore = useSettingsStore();
    mocks.getTheme.mockResolvedValue("dark");

    const useTheme = await loadUseTheme();
    const { initTheme, isDarkMode } = useTheme();
    await initTheme();

    expect(isDarkMode.value).toBe(true);
    expect(settingsStore.textTheme).toBe("dark");
  });

  it("setTheme при ручном переключении запоминает и возвращает последние светлую и тёмную textTheme", async () => {
    const settingsStore = useSettingsStore();
    settingsStore.setTextTheme("sepia");

    const useTheme = await loadUseTheme();
    const { setTheme } = useTheme();

    await setTheme("dark");
    expect(settingsStore.appTheme).toBe("dark");
    expect(settingsStore.textTheme).toBe("dark");

    // Пользователь выбрал конкретную тёмную тему
    settingsStore.setTextTheme("night-contrast");

    await setTheme("light");
    expect(settingsStore.appTheme).toBe("light");
    expect(settingsStore.textTheme).toBe("sepia");

    await setTheme("dark");
    expect(settingsStore.appTheme).toBe("dark");
    expect(settingsStore.textTheme).toBe("night-contrast");
  });

  it("при смене системной темы на лету в режиме auto переключает интерфейс и парную textTheme", async () => {
    const settingsStore = useSettingsStore();
    settingsStore.setTextTheme("cream");
    mocks.getTheme.mockResolvedValue("light");

    const useTheme = await loadUseTheme();
    const { initTheme, isDarkMode } = useTheme();
    await initTheme();

    expect(isDarkMode.value).toBe(false);
    expect(settingsStore.textTheme).toBe("cream");

    // Система переходит в тёмную тему
    triggerSystemThemeChange(true);
    expect(isDarkMode.value).toBe(true);
    expect(settingsStore.textTheme).toBe("dark");

    // Пользователь выбрал "night" в читалке
    settingsStore.setTextTheme("night");

    // Система возвращается в светлую тему → возвращается сохранённая "cream"
    triggerSystemThemeChange(false);
    expect(isDarkMode.value).toBe(false);
    expect(settingsStore.textTheme).toBe("cream");

    // И обратно в тёмную → возвращается сохранённая "night"
    triggerSystemThemeChange(true);
    expect(isDarkMode.value).toBe(true);
    expect(settingsStore.textTheme).toBe("night");
  });

  it("при смене системной темы на лету ничего не меняет, если appTheme зафиксирована вручную", async () => {
    const settingsStore = useSettingsStore();
    settingsStore.setTextTheme("sepia");
    mocks.getTheme.mockResolvedValue("light");

    const useTheme = await loadUseTheme();
    const { initTheme, setTheme, isDarkMode } = useTheme();
    await initTheme();
    await setTheme("light");

    triggerSystemThemeChange(true);
    expect(isDarkMode.value).toBe(false);
    expect(settingsStore.textTheme).toBe("sepia");
  });

  it("сохраняет существующую светлую textTheme из прошлой версии при первом переходе на тёмную тему", async () => {
    // Имитация пользователя с прошлой версии: в localStorage есть только textTheme = "yellow", без lastLightTextTheme
    localStorage.setItem(SETTINGS_KEYS.TEXT_THEME, JSON.stringify("yellow"));
    const settingsStore = useSettingsStore();
    await settingsStore.initStore();
    mocks.getTheme.mockResolvedValue("light");

    const useTheme = await loadUseTheme();
    const { initTheme } = useTheme();
    await initTheme();

    triggerSystemThemeChange(true);
    expect(settingsStore.textTheme).toBe("dark");

    triggerSystemThemeChange(false);
    expect(settingsStore.textTheme).toBe("yellow");
  });
});
