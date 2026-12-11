import { createApp, defineComponent, ref } from "vue";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  BRIGHTNESS_HUD_HIDE_DELAY_MS,
  useEdgeBrightnessSwipe,
  type UseEdgeBrightnessSwipeOptions,
} from "@/composables/useEdgeBrightnessSwipe";

function createTouchEvent(
  type: "touchstart" | "touchmove" | "touchend" | "touchcancel",
  touches: Array<{ clientX: number; clientY: number; identifier?: number }>
): TouchEvent {
  const event = new Event(type, { bubbles: true, cancelable: true }) as TouchEvent;
  const touchList = touches.map((t) => ({
    clientX: t.clientX,
    clientY: t.clientY,
    identifier: t.identifier ?? 1,
  }));
  Object.defineProperty(event, "touches", { value: touchList });
  Object.defineProperty(event, "changedTouches", { value: touchList });
  return event;
}

function mountEdgeSwipe(opts?: Partial<UseEdgeBrightnessSwipeOptions>) {
  const el = document.createElement("div");
  document.body.appendChild(el);
  vi.spyOn(el, "getBoundingClientRect").mockReturnValue({
    left: 0,
    top: 0,
    right: 400,
    bottom: 800,
    width: 400,
    height: 800,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });

  const target = ref<HTMLElement | null>(el);
  const onBrightnessChange = vi.fn();
  let api!: ReturnType<typeof useEdgeBrightnessSwipe>;

  const host = document.createElement("div");
  const app = createApp(
    defineComponent({
      setup() {
        api = useEdgeBrightnessSwipe({
          target,
          isEnabled: opts?.isEnabled ?? (() => true),
          getPageMode: opts?.getPageMode ?? (() => "horizontal"),
          getInitialBrightness: opts?.getInitialBrightness ?? (() => 50),
          onBrightnessChange: opts?.onBrightnessChange ?? onBrightnessChange,
        });
        return () => null;
      },
    })
  );
  app.mount(host);

  return {
    el,
    api,
    onBrightnessChange: opts?.onBrightnessChange ?? onBrightnessChange,
    unmount: () => {
      app.unmount();
      el.remove();
    },
  };
}

describe("useEdgeBrightnessSwipe", () => {
  const unmounts: Array<() => void> = [];

  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    while (unmounts.length > 0) {
      unmounts.pop()?.();
    }
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("меняет яркость при вертикальном свайпе по левому краю, показывает HUD и скрывает его с задержкой", () => {
    const h = mountEdgeSwipe({ getInitialBrightness: () => 50 });
    unmounts.push(h.unmount);

    h.el.dispatchEvent(createTouchEvent("touchstart", [{ clientX: 16, clientY: 400 }]));
    // Ниже порога активации — свайп ещё не начат
    h.el.dispatchEvent(createTouchEvent("touchmove", [{ clientX: 16, clientY: 392 }]));
    expect(h.api.isSwiping.value).toBe(false);
    expect(h.onBrightnessChange).not.toHaveBeenCalled();

    // Превышаем порог вертикально — активируется свайп, anchorY = 380
    const activateMove = createTouchEvent("touchmove", [{ clientX: 16, clientY: 380 }]);
    h.el.dispatchEvent(activateMove);
    expect(activateMove.defaultPrevented).toBe(true);
    expect(h.api.isSwiping.value).toBe(true);
    expect(h.api.isHudVisible.value).toBe(true);

    // Ведём вверх на 220px (половина диапазона 800 * 0.55 = 440px → +50% → 100%)
    h.el.dispatchEvent(createTouchEvent("touchmove", [{ clientX: 18, clientY: 160 }]));
    expect(h.api.brightness.value).toBe(100);
    expect(h.onBrightnessChange).toHaveBeenLastCalledWith(100);

    // Ведём вниз ниже старта — уменьшает яркость и не уходит ниже 0
    h.el.dispatchEvent(createTouchEvent("touchmove", [{ clientX: 18, clientY: 700 }]));
    expect(h.api.brightness.value).toBe(0);
    expect(h.onBrightnessChange).toHaveBeenLastCalledWith(0);

    h.el.dispatchEvent(createTouchEvent("touchend", []));
    expect(h.api.isSwiping.value).toBe(false);
    expect(h.api.isHudVisible.value).toBe(true);
    expect(h.api.consumeEdgeSwipe()).toBe(true);
    expect(h.api.consumeEdgeSwipe()).toBe(false);

    vi.advanceTimersByTime(BRIGHTNESS_HUD_HIDE_DELAY_MS);
    expect(h.api.isHudVisible.value).toBe(false);
  });

  it("игнорирует горизонтальный свайп (не мешает листанию и системному жесту Назад)", () => {
    const h = mountEdgeSwipe();
    unmounts.push(h.unmount);

    h.el.dispatchEvent(createTouchEvent("touchstart", [{ clientX: 12, clientY: 400 }]));
    const move = createTouchEvent("touchmove", [{ clientX: 40, clientY: 404 }]);
    h.el.dispatchEvent(move);

    expect(move.defaultPrevented).toBe(false);
    expect(h.api.isSwiping.value).toBe(false);
    expect(h.onBrightnessChange).not.toHaveBeenCalled();
  });

  it("игнорирует касания вне левой полосы, у верхнего/нижнего края и при выключенной настройке", () => {
    const enabled = ref(true);
    const h = mountEdgeSwipe({ isEnabled: () => enabled.value });
    unmounts.push(h.unmount);

    // Далеко от левого края
    h.el.dispatchEvent(createTouchEvent("touchstart", [{ clientX: 120, clientY: 400 }]));
    h.el.dispatchEvent(createTouchEvent("touchmove", [{ clientX: 120, clientY: 300 }]));
    expect(h.api.isSwiping.value).toBe(false);

    // В верхнем отступе (зона шторки ОС)
    h.el.dispatchEvent(createTouchEvent("touchstart", [{ clientX: 16, clientY: 20 }]));
    h.el.dispatchEvent(createTouchEvent("touchmove", [{ clientX: 16, clientY: 120 }]));
    expect(h.api.isSwiping.value).toBe(false);

    // Настройка выключена
    enabled.value = false;
    h.el.dispatchEvent(createTouchEvent("touchstart", [{ clientX: 16, clientY: 400 }]));
    h.el.dispatchEvent(createTouchEvent("touchmove", [{ clientX: 16, clientY: 300 }]));
    expect(h.api.isSwiping.value).toBe(false);
    expect(h.onBrightnessChange).not.toHaveBeenCalled();
  });

  it("корректно работает с асинхронным getInitialBrightness (как на iOS)", async () => {
    let resolveBrightness!: (val: number) => void;
    const h = mountEdgeSwipe({
      getInitialBrightness: () =>
        new Promise<number>((resolve) => {
          resolveBrightness = resolve;
        }),
    });
    unmounts.push(h.unmount);

    h.el.dispatchEvent(createTouchEvent("touchstart", [{ clientX: 16, clientY: 400 }]));
    h.el.dispatchEvent(createTouchEvent("touchmove", [{ clientX: 16, clientY: 380 }]));
    h.el.dispatchEvent(createTouchEvent("touchmove", [{ clientX: 16, clientY: 270 }]));
    expect(h.onBrightnessChange).not.toHaveBeenCalled();

    resolveBrightness(40);
    await Promise.resolve();

    // anchorY=380, latestY=270 → +110px из 440px = +25% → 65%
    expect(h.api.brightness.value).toBe(65);
    expect(h.onBrightnessChange).toHaveBeenCalledWith(65);
  });
});
