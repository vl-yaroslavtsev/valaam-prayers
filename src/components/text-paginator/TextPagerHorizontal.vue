<template>
  <div
    ref="containerRef"
    :class="`swiper text-paginator mode-horizontal reading-text ${lang ? 'prayer-text lang-' + lang : ''} theme-${theme}`"
    @pointerdown.passive="handlePointerDown"
    @pointerup.passive="handlePointerUp"
    @pointercancel.passive="handlePointerCancel"
    @click="handleTextClick"
  >
    <div class="swiper-wrapper"></div>
  </div>
</template>
<script setup lang="ts">
import { useTemplateRef, computed, ref, onMounted, onBeforeUnmount } from "vue";
import Swiper from "swiper";
import { Virtual } from "swiper/modules";
import { useTextSelection } from "@/composables/useTextSelection";
import { SCREEN_EDGE_WIDTH } from "@/composables/useSwipeout";
import { useSettingsStore } from "@/stores/settings";
import type { TextTheme, Language } from "@/types/common";
import { detectTapZone } from "./tapZone";
import { useTextTap } from "./useTextTap";
import type { TextAction } from "@/text-processing-v3/readingAnnotations";

const { isLoading = false, isCalculating = false } = defineProps<{
  theme: TextTheme;
  lang?: Language | null;
  isLoading?: boolean;
  isCalculating?: boolean;
}>();

const settingsStore = useSettingsStore();
// Свайп всегда с анимацией. Настройка отключает её только у касания и кнопок громкости.
const SWIPE_SPEED = 300;
const programmaticTurnSpeed = computed(() =>
  settingsStore.isPageTurnAnimationEnabled ? SWIPE_SPEED : 0
);

const emit = defineEmits<{
  tap: [payload: { type: "center" | "left" | "right" | "top" | "bottom" | "bookmark"; x: number; y: number; page?: number }];
  action: [action: TextAction];
  touchstart: [payload: { swiper: Swiper; event: Event }];
  touchend: [event: Event];
  "update:progress": [progress: number];
  "update:transitioning": [value: boolean];
}>();

const containerRef = useTemplateRef<HTMLDivElement>("containerRef");
let swiperInstance: Swiper | null = null;
const { clearSelection, isSelected } = useTextSelection();

const updateSlides = (slides: string[]) => {
  const template = `<div class="text-page">$content</div>`;

  const swiper = swiperInstance;
  if (!swiper?.virtual) {
    return;
  }

  // removeAllSlides() вызывает slideTo(0) и сбрасывает текущую страницу.
  // Кеш virtual нужно очистить, иначе renderSlide вернёт старый DOM без новой подсветки.
  const activeIndex = swiper.activeIndex;
  swiper.virtual.slides = slides.map((slide) =>
    template.replace("$content", slide)
  );
  swiper.virtual.cache = {};
  swiper.virtual.update(true);
  // После force-update без slideTo активный слайд может остаться за экраном.
  swiper.slideTo(activeIndex, 0);
  syncPage();
};

const emitTap = (clientX: number, clientY: number) => {
  const el = containerRef.value;
  if (!el) {
    return;
  }

  const rect = el.getBoundingClientRect();
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  const type = detectTapZone(x, y, rect.width, rect.height, "horizontal");
  emit("tap", { type, x, y });
};

const { handlePointerDown: handleTextPointerDown, handleClick: handleTextClick } = useTextTap({
  isBlocked: () => isLoading || isCalculating,
  clearSelection,
  onAction: (action) => emit("action", action),
  onTap: emitTap,
});

// Номер страницы — активный слайд, а не swiper.progress. Прогресс на границе
// слайда из‑за округления translate чуть меньше целого шага, и progressToPage
// отдаёт одну и ту же страницу двум соседним слайдам.
const page = ref(1);

const syncPage = () => {
  const swiper = swiperInstance;
  if (!swiper || swiper.destroyed) return;
  const count = swiper.virtual?.slides?.length || swiper.slides?.length || 0;
  const maxIndex = Math.max(count - 1, 0);
  const index = Math.min(Math.max(swiper.activeIndex ?? 0, 0), maxIndex);
  page.value = index + 1;
};

const handleSlideChange = () => {
  syncPage();
  if (isSelected.value) {
    clearSelection();
  }
};

const handlePointerDown = (event: PointerEvent) => {
  handleTextPointerDown(event);

  if (isLoading || isCalculating) {
    return;
  }

  if (!event.isPrimary || event.button !== 0) {
    return;
  }

  const swiper = swiperInstance;
  if (!swiper) {
    return;
  }
  emit("touchstart", { swiper, event });
};

const handlePointerUp = (event: PointerEvent) => {
  if (isLoading || isCalculating) {
    return;
  }

  if (!event.isPrimary) {
    return;
  }

  emit("touchend", event);
};

const handlePointerCancel = (event: PointerEvent) => {
  emit("touchend", event);
};

const handleProgress = (_swiper: Swiper, progress: number) => {
  if (isLoading || isCalculating) {
    return;
  }

  if (typeof progress !== "number") {
    return;
  }

  emit("update:progress", progress);
  syncPage();
};

let transitionTimeout: ReturnType<typeof setTimeout> | null = null;

const handleSetTransition = (_swiper: Swiper, transition: number) => {
  if (typeof transition !== "number") {
    return;
  }

  if (transitionTimeout) {
    clearTimeout(transitionTimeout);
    transitionTimeout = null;
  }

  if (transition === 0) {
    transitionTimeout = setTimeout(() => {
      emit("update:transitioning", false);
    }, 0);
    return;
  }

  emit("update:transitioning", true);

  transitionTimeout = setTimeout(() => {
    transitionTimeout = null;
    emit("update:transitioning", false);
  }, transition);
};

onMounted(() => {
  const el = containerRef.value;
  if (!el) return;

  // Используем core Swiper без Web Component (Shadow DOM): в iOS WKWebView
  // у <swiper-container> с virtual-слайдами синхронный virtual.update() в setTranslate
  // срывает CSS-transition (Swiper включает фикс только для browser.isSafari, без isWebView).
  swiperInstance = new Swiper(el, {
    modules: [Virtual],
    virtual: {
      slides: [],
      addSlidesAfter: 1,
      addSlidesBefore: 1,
    },
    direction: "horizontal",
    freeMode: false,
    speed: SWIPE_SPEED,
    spaceBetween: 20,
    touchRatio: 1,
    threshold: 5,
    edgeSwipeDetection: true,
    edgeSwipeThreshold: SCREEN_EDGE_WIDTH,
    on: {
      slideChange: handleSlideChange,
      progress: handleProgress,
      setTransition: handleSetTransition,
    },
  });
});

onBeforeUnmount(() => {
  if (transitionTimeout) {
    clearTimeout(transitionTimeout);
    transitionTimeout = null;
  }
  swiperInstance?.destroy(true, true);
  swiperInstance = null;
});

defineExpose({
  containerEl: computed(() => containerRef.value ?? undefined),
  applyPages: (pages: string[]) => updateSlides(pages),
  restoreProgress: (progress: number) => {
    const swiper = swiperInstance;
    if (!swiper) {
      return;
    }
    swiper.slideTo(Math.floor(progress * swiper.virtual.slides.length), 0);
    syncPage();
  },
  goToPage: (page: number, animate: boolean = true) => {
    const swiper = swiperInstance;
    if (!swiper) {
      return;
    }
    const index = page - 1;
    if (swiper.activeIndex === index) {
      syncPage();
      return;
    }
    swiper.slideTo(index, animate ? programmaticTurnSpeed.value : 0);
    syncPage();
  },
  setProgress: (progress: number) => {
    swiperInstance?.setProgress(progress);
    syncPage();
  },
  slidePrev: () => {
    swiperInstance?.slidePrev(programmaticTurnSpeed.value);
    syncPage();
  },
  slideNext: () => {
    swiperInstance?.slideNext(programmaticTurnSpeed.value);
    syncPage();
  },
  page,
});
</script>
