import { createApp, defineComponent, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import { handoverSheetKeyboard, primeSheetKeyboard, releaseSheetKeyboard, useSheetFocusScrollLock } from "./focusSheetInput";
import { useKeyboardInset } from "./useKeyboardInset";

vi.mock("framework7-vue", () => ({
  f7: { params: { input: { scrollIntoViewOnFocus: true } } },
}));

function makeFakeVisualViewport(initial: { height: number; offsetTop: number }) {
  const listeners = new Map<string, Set<EventListener>>();
  const vp = {
    height: initial.height,
    offsetTop: initial.offsetTop,
    addEventListener(type: string, fn: EventListener) {
      let set = listeners.get(type);
      if (!set) {
        set = new Set();
        listeners.set(type, set);
      }
      set.add(fn);
    },
    removeEventListener(type: string, fn: EventListener) {
      listeners.get(type)?.delete(fn);
    },
    dispatch(type: string) {
      for (const fn of listeners.get(type) ?? []) {
        fn(new Event(type));
      }
    },
  };
  return vp;
}

function dispatchTouch(
  target: EventTarget,
  type: "touchstart" | "touchmove",
  x: number,
  y: number,
): TouchEvent {
  const event = new Event(type, { bubbles: true, cancelable: true }) as TouchEvent;
  Object.defineProperty(event, "touches", {
    value: [{ clientX: x, clientY: y }],
  });
  target.dispatchEvent(event);
  return event;
}

describe("useSheetFocusScrollLock & useKeyboardInset", () => {
  const originalVisualViewport = window.visualViewport;
  const originalScrollTo = window.scrollTo;

  afterEach(() => {
    Object.defineProperty(window, "visualViewport", {
      configurable: true,
      value: originalVisualViewport,
    });
    window.scrollTo = originalScrollTo;
    document.body.innerHTML = "";
    vi.restoreAllMocks();
  });

  it("блокирует touchmove на подложке и сбрасывает visualViewport.offsetTop только пока шторка открыта", async () => {
    const vp = makeFakeVisualViewport({ height: 500, offsetTop: 0 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: vp });
    const scrollToSpy = vi.fn();
    window.scrollTo = scrollToSpy;

    const opened = ref(false);
    const host = document.createElement("div");
    const backdrop = document.createElement("div");
    backdrop.className = "rite-sheet-backdrop";
    document.body.append(host, backdrop);

    const app = createApp(
      defineComponent({
        setup() {
          useSheetFocusScrollLock(opened);
          return () => null;
        },
      }),
    );
    app.mount(host);

    // Пока шторка закрыта — touchmove не блокируется
    dispatchTouch(backdrop, "touchstart", 100, 200);
    expect(dispatchTouch(backdrop, "touchmove", 100, 150).defaultPrevented).toBe(false);

    // Открываем шторку — touchmove на подложке блокируется
    opened.value = true;
    await nextTick();
    dispatchTouch(backdrop, "touchstart", 100, 200);
    expect(dispatchTouch(backdrop, "touchmove", 100, 150).defaultPrevented).toBe(true);

    // Смещение visualViewport сразу возвращается в (0, 0)
    vp.offsetTop = 80;
    vp.dispatch("scroll");
    expect(scrollToSpy).toHaveBeenCalledWith(0, 0);

    // После закрытия блокировка снимается
    scrollToSpy.mockClear();
    opened.value = false;
    await nextTick();
    dispatchTouch(backdrop, "touchstart", 100, 200);
    expect(dispatchTouch(backdrop, "touchmove", 100, 150).defaultPrevented).toBe(false);
    vp.dispatch("scroll");
    expect(scrollToSpy).not.toHaveBeenCalled();

    app.unmount();
  });

  it("разрешает прокрутку только внутри переполненного тела шторки, в том числе за список подсказок", async () => {
    const opened = ref(true);
    const host = document.createElement("div");
    const body = document.createElement("div");
    body.className = "rite-name-sheet__body";
    Object.defineProperty(body, "clientHeight", { configurable: true, value: 200 });
    Object.defineProperty(body, "scrollHeight", { configurable: true, value: 400 });
    // Список подсказок лежит в теле шторки и сам не прокручивается
    const dropdown = document.createElement("div");
    dropdown.className = "autocomplete-dropdown";
    body.append(dropdown);
    document.body.append(host, body);

    const app = createApp(
      defineComponent({
        setup() {
          useSheetFocusScrollLock(opened);
          return () => null;
        },
      }),
    );
    app.mount(host);
    await nextTick();

    expect(dispatchTouch(body, "touchmove", 100, 180).defaultPrevented).toBe(false);
    expect(dispatchTouch(dropdown, "touchmove", 100, 180).defaultPrevented).toBe(false);

    // Без переполнения — всегда блокируем
    Object.defineProperty(body, "scrollHeight", { configurable: true, value: 200 });
    expect(dispatchTouch(body, "touchmove", 100, 170).defaultPrevented).toBe(true);
    expect(dispatchTouch(dropdown, "touchmove", 100, 170).defaultPrevented).toBe(true);

    app.unmount();
  });

  it("useKeyboardInset считает высоту клавиатуры без дёргания от visualViewport.offsetTop", () => {
    const vp = makeFakeVisualViewport({ height: 844, offsetTop: 0 });
    Object.defineProperty(document.documentElement, "clientHeight", { configurable: true, value: 844 });
    Object.defineProperty(window, "visualViewport", { configurable: true, value: vp });

    const host = document.createElement("div");
    document.body.append(host);
    let insetRef!: ReturnType<typeof useKeyboardInset>;

    const app = createApp(
      defineComponent({
        setup() {
          insetRef = useKeyboardInset();
          return () => null;
        },
      }),
    );
    app.mount(host);

    expect(insetRef.value).toBe(0);

    // innerHeight сжался вместе с клавиатурой, высота документа осталась прежней
    Object.defineProperty(window, "innerHeight", { configurable: true, value: 510 });
    vp.height = 510;
    vp.dispatch("resize");
    expect(insetRef.value).toBe(334);

    // Случайный scroll/offsetTop на iOS не должен менять inset и дёргать шторку
    vp.offsetTop = 60;
    vp.dispatch("scroll");
    expect(insetRef.value).toBe(334);

    app.unmount();
  });

  it("primeSheetKeyboard ставит фокус на служебное поле, пока настоящая шторка ещё закрыта", () => {
    primeSheetKeyboard();
    const primer = document.getElementById("sheet-keyboard-primer");
    expect(primer).toBeInstanceOf(HTMLInputElement);
    expect(document.activeElement).toBe(primer);
    expect(primer?.getAttribute("inputmode")).toBe("text");

    releaseSheetKeyboard();
    expect(document.activeElement).not.toBe(primer);
  });

  it("primeSheetKeyboard передаёт inputmode поля суммы", () => {
    primeSheetKeyboard("numeric");
    expect(document.getElementById("sheet-keyboard-primer")?.getAttribute("inputmode")).toBe("numeric");
    releaseSheetKeyboard();
  });

  it("handoverSheetKeyboard переносит фокус на видимое поле шторки", () => {
    const sheet = document.createElement("div");
    sheet.className = "rite-name-sheet";
    const input = document.createElement("input");
    input.name = "sheet-name";
    sheet.append(input);
    document.body.append(sheet);

    input.getClientRects = () => [{ width: 10, height: 10 }] as unknown as DOMRectList;
    primeSheetKeyboard();
    handoverSheetKeyboard();
    expect(document.activeElement).toBe(input);

    sheet.remove();
    releaseSheetKeyboard();
  });
});
