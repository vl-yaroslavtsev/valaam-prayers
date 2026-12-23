import { createApp, defineComponent, h, type Component } from "vue";
import { afterEach, describe, expect, it } from "vitest";
import FootnoteSheet from "@/components/FootnoteSheet.vue";
import type { Language } from "@/types/common";

const F7SheetStub = defineComponent({
  name: "F7Sheet",
  setup(_, { slots }) {
    return () => h("div", { class: "sheet-modal" }, slots.default?.());
  },
});

function mountFootnoteSheet(props: { html: string; lang?: Language | null }) {
  const host = document.createElement("div");
  document.body.appendChild(host);

  const app = createApp(
    defineComponent({
      setup() {
        return () => h(FootnoteSheet as Component, { opened: true, ...props });
      },
    })
  );
  app.component("f7-sheet", F7SheetStub);
  app.mount(host);

  return {
    body: host.querySelector<HTMLElement>(".footnote-sheet__body"),
    unmount: () => {
      app.unmount();
      host.remove();
    },
  };
}

describe("FootnoteSheet", () => {
  const unmounts: Array<() => void> = [];

  afterEach(() => {
    while (unmounts.length > 0) {
      unmounts.pop()?.();
    }
  });

  it("добавляет классы prayer-text и lang-cs для текста на ЦСЯ", () => {
    const view = mountFootnoteSheet({
      html: "<p><strong>Х</strong>рⷭ҇то́съ воскр҃се</p>",
      lang: "cs",
    });
    unmounts.push(view.unmount);

    expect(view.body?.classList.contains("prayer-text")).toBe(true);
    expect(view.body?.classList.contains("lang-cs")).toBe(true);
  });

  it("добавляет prayer-text и lang-ru для молитвенного текста гражданским шрифтом", () => {
    const view = mountFootnoteSheet({
      html: "<p><strong>Х</strong>ристос воскресе</p>",
      lang: "ru",
    });
    unmounts.push(view.unmount);

    expect(view.body?.classList.contains("prayer-text")).toBe(true);
    expect(view.body?.classList.contains("lang-ru")).toBe(true);
    expect(view.body?.classList.contains("lang-cs")).toBe(false);
  });

  it("не добавляет prayer-text, если у документа нет языкового оформления (lang=null)", () => {
    const view = mountFootnoteSheet({
      html: "<p><strong>Примечание</strong></p>",
      lang: null,
    });
    unmounts.push(view.unmount);

    expect(view.body?.classList.contains("prayer-text")).toBe(false);
    expect(view.body?.classList.contains("lang-cs")).toBe(false);
  });
});
