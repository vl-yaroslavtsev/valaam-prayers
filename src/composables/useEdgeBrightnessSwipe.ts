import { onBeforeUnmount, readonly, ref, watch, type Ref } from "vue";
import { device } from "@/js/device";

export const EDGE_SWIPE_WIDTH_HORIZONTAL = 40;
export const EDGE_SWIPE_WIDTH_VERTICAL = 32;
export const EDGE_SWIPE_VERTICAL_MARGIN = 64;
export const EDGE_SWIPE_ACTIVATE_THRESHOLD = 14;
export const EDGE_SWIPE_DIRECTION_RATIO = 1.5;
export const BRIGHTNESS_HUD_HIDE_DELAY_MS = 800;

export interface UseEdgeBrightnessSwipeOptions {
  target: Readonly<Ref<HTMLElement | null>>;
  isEnabled: () => boolean;
  getPageMode?: () => "horizontal" | "vertical";
  getInitialBrightness?: () => number | Promise<number>;
  onBrightnessChange: (value: number) => void;
}

const clampBrightness = (value: number): number =>
  Math.min(100, Math.max(0, Math.round(value)));

/**
 * Регулировка яркости вертикальным свайпом по левому краю экрана в режиме чтения.
 *
 * Активируется только при старте касания в узкой полосе у левого края и преимущественно
 * вертикальном движении — обычные тапы (листание назад) и горизонтальные свайпы
 * (листание / системный жест «Назад») проходят без вмешательства.
 */
export function useEdgeBrightnessSwipe(options: UseEdgeBrightnessSwipeOptions) {
  const isSwiping = ref(false);
  const isHudVisible = ref(false);
  const brightness = ref(50);

  let phase: "idle" | "candidate" | "active" = "idle";
  let activeTouchId: number | null = null;
  let startX = 0;
  let startY = 0;
  let anchorY = 0;
  let latestClientY = 0;
  let containerHeight = 600;
  let baseBrightness: number | null = null;
  let lastApplied: number | null = null;
  let gestureToken = 0;
  let swipedRecently = false;
  let hudHideTimer: ReturnType<typeof setTimeout> | null = null;
  let recentSwipeTimer: ReturnType<typeof setTimeout> | null = null;

  const clearHudHideTimer = () => {
    if (hudHideTimer !== null) {
      clearTimeout(hudHideTimer);
      hudHideTimer = null;
    }
  };

  const clearRecentSwipeTimer = () => {
    if (recentSwipeTimer !== null) {
      clearTimeout(recentSwipeTimer);
      recentSwipeTimer = null;
    }
  };

  const resetGesture = () => {
    phase = "idle";
    activeTouchId = null;
    baseBrightness = null;
    lastApplied = null;
    gestureToken += 1;
    isSwiping.value = false;
  };

  const applyFromClientY = (clientY: number) => {
    if (baseBrightness === null) return;
    const rangePx = Math.max(200, containerHeight * 0.55);
    const delta = ((anchorY - clientY) / rangePx) * 100;
    const nextValue = clampBrightness(baseBrightness + delta);
    brightness.value = nextValue;
    if (nextValue !== lastApplied) {
      lastApplied = nextValue;
      options.onBrightnessChange(nextValue);
    }
  };

  const findTrackedTouch = (touches: TouchList): Touch | null => {
    if (activeTouchId === null) return touches[0] ?? null;
    for (let i = 0; i < touches.length; i += 1) {
      if (touches[i].identifier === activeTouchId) {
        return touches[i];
      }
    }
    return null;
  };

  const onTouchStart = (event: TouchEvent) => {
    if (!options.isEnabled() || event.touches.length !== 1) {
      resetGesture();
      return;
    }

    const el = options.target.value;
    if (!el) return;

    const touch = event.touches[0];
    const rect = el.getBoundingClientRect();
    const width = rect.width || window.innerWidth;
    const height = rect.height || window.innerHeight;
    if (width <= 0 || height <= 0) return;

    const edgeWidth =
      options.getPageMode?.() === "vertical"
        ? EDGE_SWIPE_WIDTH_VERTICAL
        : EDGE_SWIPE_WIDTH_HORIZONTAL;
    const verticalMargin = Math.min(EDGE_SWIPE_VERTICAL_MARGIN, height * 0.15);

    const relX = touch.clientX - rect.left;
    const relY = touch.clientY - rect.top;
    if (
      relX < 0 ||
      relX > edgeWidth ||
      relY < verticalMargin ||
      relY > height - verticalMargin
    ) {
      resetGesture();
      return;
    }

    phase = "candidate";
    activeTouchId = touch.identifier;
    startX = touch.clientX;
    startY = touch.clientY;
    latestClientY = touch.clientY;
    containerHeight = height;
    lastApplied = null;
    baseBrightness = null;

    const token = ++gestureToken;
    const initial = options.getInitialBrightness
      ? options.getInitialBrightness()
      : device.getBrightness();

    if (typeof initial === "number") {
      baseBrightness = clampBrightness(initial);
    } else {
      void initial.then((value) => {
        if (token !== gestureToken) return;
        baseBrightness = clampBrightness(value);
        if (phase === "active") {
          applyFromClientY(latestClientY);
        }
      });
    }
  };

  const onTouchMove = (event: TouchEvent) => {
    if (phase === "idle") return;
    if (event.touches.length !== 1) {
      resetGesture();
      return;
    }

    const touch = findTrackedTouch(event.touches);
    if (!touch) {
      resetGesture();
      return;
    }

    latestClientY = touch.clientY;

    if (phase === "candidate") {
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;
      // На Chrome < 80 (Android 8 WebView) Swiper держит touch-action: pan-y и браузер
      // успевает перехватить вертикальный жест в touchcancel до порога 14px, если не
      // гасить вертикальное движение в зоне левого края заранее.
      if (Math.abs(dy) > Math.abs(dx) * EDGE_SWIPE_DIRECTION_RATIO && event.cancelable) {
        event.preventDefault();
      }
      if (Math.hypot(dx, dy) < EDGE_SWIPE_ACTIVATE_THRESHOLD) {
        return;
      }

      if (Math.abs(dy) <= Math.abs(dx) * EDGE_SWIPE_DIRECTION_RATIO) {
        resetGesture();
        return;
      }

      phase = "active";
      isSwiping.value = true;
      anchorY = touch.clientY;
      clearHudHideTimer();
      isHudVisible.value = true;
      if (baseBrightness !== null) {
        brightness.value = baseBrightness;
        lastApplied = baseBrightness;
      }
    }

    if (phase === "active") {
      if (event.cancelable) {
        event.preventDefault();
      }
      event.stopPropagation();
      applyFromClientY(touch.clientY);
    }
  };

  const onPointerMove = (event: PointerEvent) => {
    if (phase === "active") {
      event.stopPropagation();
    }
  };

  const onTouchEnd = () => {
    if (phase === "active") {
      swipedRecently = true;
      clearRecentSwipeTimer();
      recentSwipeTimer = setTimeout(() => {
        swipedRecently = false;
        recentSwipeTimer = null;
      }, 300);

      clearHudHideTimer();
      hudHideTimer = setTimeout(() => {
        isHudVisible.value = false;
        hudHideTimer = null;
      }, BRIGHTNESS_HUD_HIDE_DELAY_MS);
    }
    resetGesture();
  };

  const consumeEdgeSwipe = (): boolean => {
    if (!swipedRecently) return false;
    swipedRecently = false;
    clearRecentSwipeTimer();
    return true;
  };

  const hideHudInstant = () => {
    clearHudHideTimer();
    isHudVisible.value = false;
    resetGesture();
  };

  const attach = (el: HTMLElement) => {
    el.addEventListener("touchstart", onTouchStart, { capture: true, passive: true });
    el.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
    el.addEventListener("touchend", onTouchEnd, { capture: true, passive: true });
    el.addEventListener("touchcancel", onTouchEnd, { capture: true, passive: true });
    el.addEventListener("pointermove", onPointerMove, { capture: true, passive: true });
  };

  const detach = (el: HTMLElement) => {
    el.removeEventListener("touchstart", onTouchStart, { capture: true });
    el.removeEventListener("touchmove", onTouchMove, { capture: true });
    el.removeEventListener("touchend", onTouchEnd, { capture: true });
    el.removeEventListener("touchcancel", onTouchEnd, { capture: true });
    el.removeEventListener("pointermove", onPointerMove, { capture: true });
  };

  watch(
    options.target,
    (nextEl, prevEl) => {
      if (prevEl) detach(prevEl);
      if (nextEl) attach(nextEl);
    },
    { immediate: true }
  );

  onBeforeUnmount(() => {
    if (options.target.value) {
      detach(options.target.value);
    }
    clearHudHideTimer();
    clearRecentSwipeTimer();
    resetGesture();
  });

  return {
    isSwiping: readonly(isSwiping),
    isHudVisible: readonly(isHudVisible),
    brightness: readonly(brightness),
    consumeEdgeSwipe,
    hideHudInstant,
  };
}
