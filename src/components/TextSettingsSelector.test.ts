import { createApp, defineComponent, h, nextTick, type Component } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import Framework7 from "framework7/lite";
import Framework7Vue, { f7ListItem } from "framework7-vue";
import TextSettingsSelector from "@/components/TextSettingsSelector.vue";
import { useSettingsStore } from "@/stores/settings";

Framework7.use(Framework7Vue);

const devicePlatform = vi.hoisted(() => ({
  isBrowser: true,
}));

vi.mock("@/js/device", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/js/device")>();
  return {
    ...actual,
    get isBrowser() {
      return devicePlatform.isBrowser;
    },
  };
});

const sheetCloseMock = vi.fn();

vi.mock("framework7-vue", async (importOriginal) => {
  const actual = await importOriginal<typeof import("framework7-vue")>();
  return {
    ...actual,
    f7: {
      sheet: {
        close: (...args: unknown[]) => sheetCloseMock(...args),
      },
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

function mountTextSettingsSelector(pinia = createPinia()) {
  const host = document.createElement("div");
  document.body.appendChild(host);

  const Root = defineComponent({
    setup() {
      return () =>
        h(TextSettingsSelector as Component, {
          language: "ru",
          isOpened: true,
        });
    },
  });

  const app = createApp(Root);
  app.use(pinia);
  app.component("f7-sheet", PassThroughStub("div"));
  app.component("f7-page-content", PassThroughStub("div"));
  app.component("f7-list", PassThroughStub("ul"));
  app.component("f7-list-item", f7ListItem);
  app.component("f7-stepper", PassThroughStub("div"));
  app.component("f7-toggle", PassThroughStub("div"));
  app.component("f7-range", PassThroughStub("div"));
  app.mount(host);

  return {
    host,
    pinia,
    unmount: () => {
      app.unmount();
      host.remove();
    },
  };
}

describe("TextSettingsSelector", () => {
  const unmounts: Array<() => void> = [];

  beforeEach(() => {
    setActivePinia(createPinia());
    devicePlatform.isBrowser = true;
    sheetCloseMock.mockReset();
  });

  afterEach(() => {
    while (unmounts.length > 0) {
      unmounts.pop()?.();
    }
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it("открывает дополнительные настройки в текущем view и закрывает шторку без анимации", () => {
    const mounted = mountTextSettingsSelector();
    unmounts.push(mounted.unmount);

    const link = mounted.host.querySelector<HTMLAnchorElement>(
      'a.item-link[href="/settings/reading/?from=reader"]'
    );
    expect(link).not.toBeNull();
    // Шторка f7-sheet переносится в корень #app вне всех .view: без data-view="current"
    // клик уходит в main view (#view-home) вместо активной вкладки.
    expect(link?.getAttribute("data-view")).toBe("current");

    const sheetEl = mounted.host.querySelector<HTMLElement>(".text-settings-sheet");
    link?.addEventListener("click", (event) => event.preventDefault());
    link?.click();
    expect(sheetCloseMock).toHaveBeenCalledWith(sheetEl, false);
  });

  it("скрывает ползунок яркости при включённой системной яркости и показывает при выключенной", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const settingsStore = useSettingsStore();

    const mounted = mountTextSettingsSelector(pinia);
    unmounts.push(mounted.unmount);

    expect(mounted.host.querySelector(".brightness-slider-item")).toBeNull();

    settingsStore.setUseSystemBrightness(false);
    await nextTick();
    expect(mounted.host.querySelector(".brightness-slider-item")).not.toBeNull();

    settingsStore.setUseSystemBrightness(true);
    await nextTick();
    expect(mounted.host.querySelector(".brightness-slider-item")).toBeNull();
  });

  it("содержит только основные настройки шторки в нужном порядке", () => {
    const pinia = createPinia();
    setActivePinia(pinia);

    const mounted = mountTextSettingsSelector(pinia);
    unmounts.push(mounted.unmount);

    const titles = Array.from(mounted.host.querySelectorAll(".item-title")).map((el) =>
      el.textContent?.trim()
    );
    expect(titles).toEqual([
      "Яркость как в системе",
      "Тема",
      "Размер шрифта",
      "Шрифт",
      "Высота строки",
      "Жирный",
      "Листать стр.",
      "Дополнительные настройки",
    ]);
  });

  it("обновляет подпись SmartSelect темы при внешнем изменении settingsStore.textTheme", async () => {
    const pinia = createPinia();
    setActivePinia(pinia);
    const settingsStore = useSettingsStore();
    settingsStore.setTextTheme("night");

    const mounted = mountTextSettingsSelector(pinia);
    unmounts.push(mounted.unmount);

    const smartSelectEl = mounted.host.querySelector<
      HTMLElement & { f7SmartSelect?: { setValue: (value: string) => void } }
    >(".text-theme-select .smart-select");
    expect(smartSelectEl).not.toBeNull();

    const setValue = vi.fn();
    smartSelectEl!.f7SmartSelect = { setValue };

    settingsStore.setTextTheme("sepia");
    await nextTick();

    const selectEl = mounted.host.querySelector<HTMLSelectElement>('select[name="textTheme"]');
    expect(selectEl?.value).toBe("sepia");
    expect(setValue).toHaveBeenCalledWith("sepia");
  });

  it("в prod-версии веба скрывает переключатель и ползунок яркости", () => {
    devicePlatform.isBrowser = true;
    vi.stubEnv("PROD", true);

    const pinia = createPinia();
    setActivePinia(pinia);
    const settingsStore = useSettingsStore();
    settingsStore.setUseSystemBrightness(false);

    const mounted = mountTextSettingsSelector(pinia);
    unmounts.push(mounted.unmount);

    expect(mounted.host.querySelector(".brightness-system-item")).toBeNull();
    expect(mounted.host.querySelector(".brightness-slider-item")).toBeNull();

    const titles = Array.from(mounted.host.querySelectorAll(".item-title")).map((el) =>
      el.textContent?.trim()
    );
    expect(titles).not.toContain("Яркость как в системе");
  });

  it("в нативном приложении в prod показывает настройки яркости", () => {
    devicePlatform.isBrowser = false;
    vi.stubEnv("PROD", true);

    const pinia = createPinia();
    setActivePinia(pinia);

    const mounted = mountTextSettingsSelector(pinia);
    unmounts.push(mounted.unmount);

    expect(mounted.host.querySelector(".brightness-system-item")).not.toBeNull();
  });
});
