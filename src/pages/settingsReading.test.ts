import { createApp, defineComponent, h, type Component } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Framework7 from "framework7/lite";
import Framework7Vue, { f7Page } from "framework7-vue";
import type { Router } from "framework7/types";
import SettingsReadingPage from "@/pages/settingsReading.vue";

Framework7.use(Framework7Vue);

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

function mountSettingsReading(query: Record<string, string> = {}) {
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
  app.use(createPinia());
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
  });

  afterEach(() => {
    while (unmounts.length > 0) {
      unmounts.pop()?.();
    }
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
  });
});
