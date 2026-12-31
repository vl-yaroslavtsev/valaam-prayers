import { createApp, defineComponent, h, type Component } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Framework7 from "framework7/lite";
import Framework7Vue, { f7Page } from "framework7-vue";
import type { Router } from "framework7/types";
import SettingsReadingPage from "@/pages/settingsReading.vue";
import { useSettingsStore } from "@/stores/settings";

Framework7.use(Framework7Vue);

const devicePlatform = vi.hoisted(() => ({
  isAndroid: false,
  isIOS: false,
  isBrowser: true,
}));

vi.mock("@/js/device", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/js/device")>();
  return {
    ...actual,
    get isAndroid() {
      return devicePlatform.isAndroid;
    },
    get isIOS() {
      return devicePlatform.isIOS;
    },
    get isBrowser() {
      return devicePlatform.isBrowser;
    },
  };
});

vi.mock("@/composables/useTheme", () => ({
  useTheme: () => ({
    isDarkMode: { value: false },
  }),
}));

const PassThroughStub = (tag = "div") =>
  defineComponent({
    setup(_, { attrs, slots }) {
      return () => h(tag, attrs, slots.default?.());
    },
  });

function mountSettingsReading(query: Record<string, string> = {}, pinia = createPinia()) {
  const host = document.createElement("div");
  document.body.appendChild(host);

  const f7route = {
    path: "/settings/reading/",
    query,
  } as unknown as Router.Route;

  const Root = defineComponent({
    setup() {
      return () => h(SettingsReadingPage as Component, { f7route });
    },
  });

  const app = createApp(Root);
  app.use(pinia);
  app.component("f7-page", f7Page);
  app.component("f7-navbar", PassThroughStub("div"));
  app.component("f7-block-title", PassThroughStub("div"));
  app.component("f7-list", PassThroughStub("ul"));
  app.component("f7-list-item", PassThroughStub("li"));
  app.component("f7-toggle", PassThroughStub("div"));
  app.mount(host);

  return {
    host,
    unmount: () => {
      app.unmount();
      host.remove();
    },
  };
}

describe("settingsReading page", () => {
  const unmounts: Array<() => void> = [];

  beforeEach(() => {
    setActivePinia(createPinia());
    devicePlatform.isAndroid = false;
    devicePlatform.isIOS = false;
    devicePlatform.isBrowser = true;
  });

  afterEach(() => {
    while (unmounts.length > 0) {
      unmounts.pop()?.();
    }
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("добавляет класс no-toolbar при открытии из читалки (?from=reader)", () => {
    const mounted = mountSettingsReading({ from: "reader" });
    unmounts.push(mounted.unmount);

    const pageEl = mounted.host.querySelector<HTMLElement>('.page[data-name="settings-reading"]');
    expect(pageEl?.classList.contains("no-toolbar")).toBe(true);
  });

  it("не добавляет класс no-toolbar при открытии из общих настроек", () => {
    const mounted = mountSettingsReading();
    unmounts.push(mounted.unmount);

    const pageEl = mounted.host.querySelector<HTMLElement>('.page[data-name="settings-reading"]');
    expect(pageEl?.classList.contains("no-toolbar")).toBe(false);
  });

  it("разбивает настройки чтения на секции Экран, Листание и Оформление текста", () => {
    const mounted = mountSettingsReading();
    unmounts.push(mounted.unmount);

    const groupTitles = Array.from(
      mounted.host.querySelectorAll<HTMLElement>(".settings-group-title")
    ).map((el) => el.textContent?.trim());
    expect(groupTitles).toEqual(["Экран", "Листание", "Оформление текста"]);

    const itemTitles = Array.from(mounted.host.querySelectorAll<HTMLElement>("li")).map((el) =>
      el.getAttribute("title")
    );
    expect(itemTitles).toEqual([
      "Яркость свайпом по краю",
      "Не гасить экран",
      "Системные панели",
      "Анимация листания",
      "Кнопки громкости",
      "Листание по главам",
      "Листание по закладкам",
      "Выравнивание по ширине",
      "Переносы слов",
      "Поля страницы",
    ]);

    const systemBarOptions = Array.from(
      mounted.host.querySelectorAll<HTMLOptionElement>('select[name="readingSystemBars"] option')
    ).map((el) => el.textContent?.trim());
    expect(systemBarOptions).toEqual(["Показаны", "Скрыть статус-бар", "Полный экран"]);
  });

  it("на iOS скрывает кнопки громкости и пункт «Полный экран» в системных панелях", () => {
    devicePlatform.isIOS = true;
    devicePlatform.isBrowser = false;
    vi.stubEnv("PROD", true);

    const pinia = createPinia();
    setActivePinia(pinia);
    const settingsStore = useSettingsStore();
    settingsStore.setReadingSystemBars("fullscreen");

    const mounted = mountSettingsReading({}, pinia);
    unmounts.push(mounted.unmount);

    const groupTitles = Array.from(
      mounted.host.querySelectorAll<HTMLElement>(".settings-group-title")
    ).map((el) => el.textContent?.trim());
    expect(groupTitles).toEqual(["Экран", "Листание", "Оформление текста"]);

    const itemTitles = Array.from(mounted.host.querySelectorAll<HTMLElement>("li")).map((el) =>
      el.getAttribute("title")
    );
    expect(itemTitles).not.toContain("Кнопки громкости");
    expect(itemTitles).toContain("Яркость свайпом по краю");
    expect(itemTitles).toContain("Не гасить экран");
    expect(itemTitles).toContain("Системные панели");

    const selectEl = mounted.host.querySelector<HTMLSelectElement>(
      'select[name="readingSystemBars"]'
    );
    const systemBarOptions = Array.from(selectEl?.options ?? []).map((el) =>
      el.textContent?.trim()
    );
    expect(systemBarOptions).toEqual(["Показаны", "Скрыть статус-бар"]);
    expect(selectEl?.value).toBe("hide-status-bar");
  });

  it("в prod-версии веба скрывает секцию Экран и кнопки громкости", () => {
    devicePlatform.isBrowser = true;
    devicePlatform.isIOS = false;
    devicePlatform.isAndroid = false;
    vi.stubEnv("PROD", true);

    const mounted = mountSettingsReading();
    unmounts.push(mounted.unmount);

    const groupTitles = Array.from(
      mounted.host.querySelectorAll<HTMLElement>(".settings-group-title")
    ).map((el) => el.textContent?.trim());
    expect(groupTitles).toEqual(["Листание", "Оформление текста"]);

    const itemTitles = Array.from(mounted.host.querySelectorAll<HTMLElement>("li")).map((el) =>
      el.getAttribute("title")
    );
    expect(itemTitles).toEqual([
      "Анимация листания",
      "Листание по главам",
      "Листание по закладкам",
      "Выравнивание по ширине",
      "Переносы слов",
      "Поля страницы",
    ]);
  });

  it("на Android в prod показывает все настройки и все режимы системных панелей", () => {
    devicePlatform.isAndroid = true;
    devicePlatform.isBrowser = false;
    vi.stubEnv("PROD", true);

    const mounted = mountSettingsReading();
    unmounts.push(mounted.unmount);

    const itemTitles = Array.from(mounted.host.querySelectorAll<HTMLElement>("li")).map((el) =>
      el.getAttribute("title")
    );
    expect(itemTitles).toContain("Яркость свайпом по краю");
    expect(itemTitles).toContain("Не гасить экран");
    expect(itemTitles).toContain("Системные панели");
    expect(itemTitles).toContain("Кнопки громкости");

    const systemBarOptions = Array.from(
      mounted.host.querySelectorAll<HTMLOptionElement>('select[name="readingSystemBars"] option')
    ).map((el) => el.textContent?.trim());
    expect(systemBarOptions).toEqual(["Показаны", "Скрыть статус-бар", "Полный экран"]);
  });
});
