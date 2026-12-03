import { createApp, defineComponent, h, nextTick, type Component } from "vue";
import { createPinia, setActivePinia } from "pinia";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import LoadErrorState from "@/components/LoadErrorState.vue";
import type { DownloadModuleId } from "@/services/download/types";
import type { LoadErrorKind } from "@/services/loadError";

const isDownloadedMock = vi.fn<(moduleId: DownloadModuleId) => Promise<boolean>>();

vi.mock("@/stores/downloads", () => ({
  useDownloadsStore: () => ({
    isDownloaded: isDownloadedMock,
  }),
}));

vi.mock("@/composables/useTheme", () => ({
  useTheme: () => ({
    isDarkMode: { value: false },
  }),
}));

const F7ButtonStub = defineComponent({
  name: "F7Button",
  emits: ["click"],
  setup(_, { emit, slots }) {
    return () => h("button", { type: "button", onClick: () => emit("click") }, slots.default?.());
  },
});

interface MountOptions {
  kind: LoadErrorKind;
  offlineModule?: DownloadModuleId | null;
  autoRetry?: boolean;
  loading?: boolean;
  wrapperClass?: string;
}

function mountLoadError(options: MountOptions) {
  const onRetry = vi.fn();
  const host = document.createElement("div");
  if (options.wrapperClass) {
    host.className = options.wrapperClass;
  }
  document.body.appendChild(host);

  const Root = defineComponent({
    setup() {
      return () =>
        h(LoadErrorState as Component, {
          kind: options.kind,
          offlineModule: options.offlineModule ?? null,
          autoRetry: options.autoRetry ?? true,
          loading: options.loading ?? false,
          onRetry,
        });
    },
  });

  const app = createApp(Root);
  app.use(createPinia());
  app.component("f7-button", F7ButtonStub);
  app.mount(host);

  // В jsdom getClientRects() возвращает пустой список — имитируем видимый элемент
  const rootEl = host.querySelector<HTMLElement>(".load-error");
  if (rootEl) {
    vi.spyOn(rootEl, "getClientRects").mockReturnValue([new DOMRect(0, 0, 100, 100)] as unknown as DOMRectList);
  }

  return {
    host,
    onRetry,
    unmount: () => {
      app.unmount();
      host.remove();
    },
  };
}

describe("LoadErrorState", () => {
  const unmounts: Array<() => void> = [];

  beforeEach(() => {
    setActivePinia(createPinia());
    isDownloadedMock.mockReset();
    isDownloadedMock.mockResolvedValue(false);
  });

  afterEach(() => {
    while (unmounts.length > 0) {
      unmounts.pop()?.();
    }
    vi.restoreAllMocks();
  });

  it("при offline и нескачанном модуле показывает подсказку и ссылку с highlight", async () => {
    const view = mountLoadError({ kind: "offline", offlineModule: "molitvoslov" });
    unmounts.push(view.unmount);

    await vi.waitFor(() => expect(view.host.querySelector(".load-error__hint")).not.toBeNull());

    expect(view.host.querySelector(".load-error__title")?.textContent).toBe(
      "Нет подключения к интернету"
    );
    expect(view.host.querySelector(".load-error__hint")?.textContent).toContain("Молитвослов");
    expect(view.host.querySelector<HTMLAnchorElement>(".load-error__link")?.getAttribute("href")).toBe(
      "/settings/offline/?highlight=molitvoslov"
    );
  });

  it("не показывает подсказку, если модуль уже скачан или не задан", async () => {
    isDownloadedMock.mockResolvedValueOnce(true);
    const downloadedView = mountLoadError({ kind: "offline", offlineModule: "calendar" });
    unmounts.push(downloadedView.unmount);

    await nextTick();
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(downloadedView.host.querySelector(".load-error__hint")).toBeNull();

    const noModuleView = mountLoadError({ kind: "offline", offlineModule: null });
    unmounts.push(noModuleView.unmount);
    await nextTick();
    expect(noModuleView.host.querySelector(".load-error__hint")).toBeNull();
  });

  it("при ошибке сервера не запрашивает isDownloaded и не показывает офлайн-подсказку", async () => {
    const view = mountLoadError({ kind: "server", offlineModule: "saints" });
    unmounts.push(view.unmount);
    await nextTick();

    expect(view.host.querySelector(".load-error__title")?.textContent).toBe(
      "Не удалось загрузить данные"
    );
    expect(view.host.querySelector(".load-error__hint")).toBeNull();
    expect(isDownloadedMock).not.toHaveBeenCalled();
  });

  it("клик по «Повторить» вызывает retry", async () => {
    const view = mountLoadError({ kind: "server" });
    unmounts.push(view.unmount);
    await nextTick();

    view.host.querySelector<HTMLButtonElement>("button")?.click();
    expect(view.onRetry).toHaveBeenCalledTimes(1);
  });

  it("при появлении сети автоматически вызывает retry только на видимой offline-странице", async () => {
    const activeOffline = mountLoadError({ kind: "offline" });
    const hiddenPage = mountLoadError({ kind: "offline", wrapperClass: "page-previous" });
    const disabledAutoRetry = mountLoadError({ kind: "offline", autoRetry: false });
    const serverError = mountLoadError({ kind: "server" });
    unmounts.push(
      activeOffline.unmount,
      hiddenPage.unmount,
      disabledAutoRetry.unmount,
      serverError.unmount
    );

    await nextTick();
    window.dispatchEvent(new Event("online"));

    expect(activeOffline.onRetry).toHaveBeenCalledTimes(1);
    expect(hiddenPage.onRetry).not.toHaveBeenCalled();
    expect(disabledAutoRetry.onRetry).not.toHaveBeenCalled();
    expect(serverError.onRetry).not.toHaveBeenCalled();
  });
});
