<template>
  <f7-list ref="list" :class="[
      'prayers',
      'favorites-list',
      cssClass,
      { 'is-deleting': showListAnimation },
    ]"
    :sortable="sortable" 
    :sortable-tap-hold="sortable && tutorialItemId == null"
    :sortable-enabled="isSortableMode" 
    @sortable:sort="onSortableSort" 
    @sortable:move="onSortableMove"
    @taphold.passive="onTapHold"
    @touchend.passive="onTouchEnd" 
    @touchcancel.passive="onTouchEnd"
    @dragstart.prevent
    @contextmenu="handleContextMenu">
    <TransitionGroup 
      name="favorite-item"
      tag="ul" 
      :key="isLoading ? 'loading' : 'loaded'"
      @before-leave="onBeforeLeave">
      <f7-list-item 
        :class="{
          'has-progress': !!item.progress,
          'has-book-path': !isLoading && !!item.bookPath?.length,
          'skeleton-text skeleton-effect-wave': isLoading,
        }"
        swipeout 
        v-for="item in localItems" 
        :key="item.id" 
        :title="!isLoading && item.bookPath?.length ? undefined : item.name"
        :link="isSortableMode || tutorialItemId != null || isIOSDevice ? 'javascript:void(0)' : item.url" 
        :data-id="item.id" 
        @click="onItemClick(item)"
        @contextmenu="handleContextMenu">
        <template v-if="!isLoading && item.bookPath?.length" #header>
          <span class="item-book-path">
            <span
              v-for="(segment, index) in item.bookPath"
              :key="index"
              class="item-book-path-segment"
            >{{ segment }}</span>
          </span>
        </template>
        <template v-if="!isLoading && item.bookPath?.length" #title>
          <span class="item-title-text">{{ item.name }}</span>
        </template>
        <template #root-start>
          <f7-link class="delete-handler" @click="deleteItem(item)">
            <SvgIcon icon="delete" color="primary-accent-50" />
          </f7-link>
        </template>
        <template #inner>
          <PrayersListProgress :progress="item.progress" :pages="item.pages" :loading="isLoading" />
        </template>
        <template #after>
          <LanguageBadges :languages="item.lang" />
        </template>
        <f7-swipeout-actions
          left
          v-if="!isSortableMode && !isSortingByTapHold && shouldShowResetButton(item)"
        >
          <f7-swipeout-button
            class="swipeout-btn-reset"
            data-tutorial-action="reset"
            close
            overswipe
            @click="resetItem(item)"
          >
            <SvgIcon icon="reset" :color="isDarkMode ? 'baige-90' : 'black-60'" />
          </f7-swipeout-button>
        </f7-swipeout-actions>
        <f7-swipeout-actions right v-if="!isSortableMode && !isSortingByTapHold">
          <f7-swipeout-button
            class="swipeout-btn-delete"
            data-tutorial-action="delete"
            overswipe
            @click="deleteItem(item, $event)"
          >
            <SvgIcon icon="delete" color="primary-accent-50" />
          </f7-swipeout-button>
        </f7-swipeout-actions>
      </f7-list-item>
    </TransitionGroup>
  </f7-list>
</template>

<script setup lang="ts">
import { ref, watchEffect, computed, useTemplateRef, onBeforeUpdate, onBeforeUnmount, type ComponentPublicInstance } from "vue";
import { f7 } from "framework7-vue";
import { useTheme } from "@/composables/useTheme";
import { useUndoToast } from "@/composables/useUndoToast";
import { device, isIOS } from "@/js/device";

import type { Language } from "@/types/common";

import SvgIcon from "@/components/SvgIcon.vue";
import LanguageBadges from "./LanguageBadges.vue";
import PrayersListProgress from "./PrayersListProgress.vue";
import { usePageVisiblility } from "@/composables/usePageVisiblity";
import { useSwipeoutEdgeGuard, swipeoutClearCache } from "@/composables/useSwipeout";

interface FavoriteListItem {
  id: string;
  name: string;
  url: string;
  lang?: Language[];
  bookPath?: string[];
  progress?: number;
  pages?: number;
  canResetProgress?: boolean;
}
// Props
const {
  favorites: items,
  sortable = false,
  sortableEnabled = false,
  cssClass = "",
  isLoading = false,
  tutorialItemId = null,
} = defineProps<{
  favorites: FavoriteListItem[];
  sortable?: boolean;
  sortableEnabled?: boolean;
  cssClass?: string;
  isLoading?: boolean;
  // Во время тура на главной всегда показываем кнопку сброса на этой строке
  tutorialItemId?: string | null;
}>();

const shouldShowResetButton = (item: FavoriteListItem) =>
  item.canResetProgress !== false &&
  Boolean(item.progress || item.id === tutorialItemId);

// Events
const emit = defineEmits<{
  deleteItem: [id: string];
  undoDeleteItem: [];
  resetItemProgress: [id: string];
  undoResetItemProgress: [];
  sorted: [id: string, prevId: string | null];
}>();

const { isDarkMode } = useTheme();

const skeletonItems: FavoriteListItem[] = Array(5).fill(null).map((_, index) => ({
  id: `skeleton-${index}`,
  name: "________________________________",
  url: "javascript:void(0)",
  progress: 0.5,
  pages: 10,
  lang: [],
}));

const localItems = computed(() => {
  if (isLoading) {
    return skeletonItems;
  }
  return items;
});

const isSortableMode = computed(() => {
  return sortable && sortableEnabled;
});

const showListAnimation = ref(0);

/** Позиции li до патча DOM — нужны, т.к. leave идёт последовательно и absolute сбивает offsetTop. */
const itemOffsets = new Map<string, { top: number; width: number }>();

onBeforeUpdate(() => {
  const listEl = listRef.value?.$el as HTMLElement | undefined;
  const ul = listEl?.querySelector("ul");
  if (!ul) return;

  itemOffsets.clear();
  ul.querySelectorAll<HTMLElement>("li[data-id]").forEach((li) => {
    const id = li.dataset.id;
    if (!id) return;
    itemOffsets.set(id, { top: li.offsetTop, width: li.offsetWidth });
  });
});

/** Фиксирует позицию уходящего элемента, чтобы при фильтре они не схлопывались в кучу. */
const onBeforeLeave = (el: Element) => {
  //return;
  const htmlEl = el as HTMLElement;
  const id = htmlEl.dataset.id;
  const saved = id ? itemOffsets.get(id) : undefined;
  htmlEl.style.top = `${saved?.top ?? htmlEl.offsetTop}px`;
  htmlEl.style.left = "0";
  htmlEl.style.width = `${saved?.width ?? htmlEl.offsetWidth}px`;
};

const DELETE_ANIMATION_MS = 550;
let deleteAnimationTimer: ReturnType<typeof setTimeout> | null = null;

const triggerDeleteListAnimation = () => {
  if (deleteAnimationTimer) clearTimeout(deleteAnimationTimer);
  showListAnimation.value = 1;
  deleteAnimationTimer = setTimeout(() => {
    showListAnimation.value = 0;
    deleteAnimationTimer = null;
  }, DELETE_ANIMATION_MS);
};

/**
 * При overswipe F7 синхронно перед click ставит transform обратно на -actionsWidth,
 * из-за чего контент и кнопка отскакивают вправо. Перебиваем transform у обоих до
 * первого кадра на -rowWidth, чтобы они синхронно и без разрыва уехали влево.
 */
const prepareSwipeoutDeleteAnimation = (event?: Event) => {
  const triggerEl = event?.target as HTMLElement | null;
  const swipeoutEl = triggerEl?.closest("li.swipeout") as HTMLElement | null;
  if (!swipeoutEl || !triggerEl?.closest(".swipeout-actions-right")) return;

  const rowWidth = swipeoutEl.offsetWidth;
  const contentEl = swipeoutEl.querySelector<HTMLElement>(".swipeout-content");
  const actionsRight = swipeoutEl.querySelector<HTMLElement>(".swipeout-actions-right");
  const deleteBtn = swipeoutEl.querySelector<HTMLElement>(".swipeout-btn-delete");

  swipeoutEl.classList.add("swipeout-deleting", "swipeout-transitioning");
  if (contentEl) {
    contentEl.style.transform = `translate3d(-${rowWidth}px, 0, 0)`;
  }
  if (deleteBtn) {
    deleteBtn.style.transform = `translate3d(-${rowWidth}px, 0, 0)`;
  }
  if (actionsRight) {
    actionsRight.style.opacity = "0";
  }
};

const deleteItem = (item: FavoriteListItem, event?: Event) => {
  prepareSwipeoutDeleteAnimation(event);
  releaseTrackedSwipeout();
  triggerDeleteListAnimation();
  emit("deleteItem", item.id);
  showUndoDeleteToast();
};

const onSortableSort = ({ el }: { from: number; to: number; el: HTMLElement }) => {
  const prevEl = el.previousElementSibling;
  const prevId = prevEl ? (prevEl as HTMLElement).dataset.id ?? null : null;
  const id = el.dataset.id;
  if (!id) return;
  emit("sorted", id, prevId);
};

const listRef = useTemplateRef<ComponentPublicInstance>("list");
useSwipeoutEdgeGuard(() => listRef.value?.$el);

const IOS_TAP_HOLD_DELAY_MS = 450;
const isIOSDevice = computed(() => isIOS || Boolean(f7.device?.ios));

const onItemClick = (item: FavoriteListItem) => {
  if (!isIOSDevice.value || isSortableMode.value || tutorialItemId != null || isSortingByTapHold.value) {
    return;
  }
  if (!item.url || item.url === "javascript:void(0)") return;
  f7.views.current?.router.navigate(item.url);
};

const isSortingByTapHold = ref(false);
const onTapHold = () => {
  isSortingByTapHold.value = true;
  device.hapticFeedback("medium");
};

const onSortableMove = () => {
  device.hapticFeedback("selection");
};

const onTouchEnd = () => {
  isSortingByTapHold.value = false;
};

const { isPageVisible } = usePageVisiblility();

watchEffect(() => {
  if (!f7.params.touch) {
    return;
  }

  if (isPageVisible.value) {
    f7.params.touch.tapHold = !isSortableMode.value;
    if (isIOSDevice.value) {
      f7.params.touch.tapHoldDelay = IOS_TAP_HOLD_DELAY_MS;
    }
    device.setShouldHandleLongClick(f7.params.touch.tapHold);
  } else {
    f7.params.touch.tapHold = false;
    device.setShouldHandleLongClick(f7.params.touch.tapHold);
  }
});

const resetItem = (item: FavoriteListItem) => {
  if (!listRef.value) return;

  listRef.value.$el.addEventListener("swipeout:closed", (e: Event) => {
    const swipeoutEl = e.target as HTMLElement;
    swipeoutClearCache(swipeoutEl);
    emit("resetItemProgress", item.id);
    showUndoResetToast();
  }, { once: true });
};

const { showUndoToast: showUndoDeleteToast } = useUndoToast({
  text: "Убрано из Избранного",
  onUndo: () => {
    triggerDeleteListAnimation();
    emit("undoDeleteItem");
  },
});

const { showUndoToast: showUndoResetToast } = useUndoToast({
  text: "Чтение начнется сначала",
  onUndo: () => {
    emit("undoResetItemProgress");
  },
});

// Добавляем обработчик контекстного меню
const handleContextMenu = (e: Event) => {
  // Предотвращаем показ нативного контекстного меню на мобильных устройствах
  e.preventDefault();
  return false;
};

const getTutorialItemEl = (): HTMLElement | null => {
  const listEl = listRef.value?.$el as HTMLElement | undefined;
  if (!listEl) return null;
  if (tutorialItemId != null) {
    return listEl.querySelector<HTMLElement>(`li[data-id="${tutorialItemId}"]`);
  }
  return listEl.querySelector<HTMLElement>("li.swipeout");
};

const getTutorialActionEl = (action: string): HTMLElement | null => {
  return (
    getTutorialItemEl()?.querySelector<HTMLElement>(
      `[data-tutorial-action="${action}"]`
    ) ?? null
  );
};

const getTutorialDeleteHandlerEl = (): HTMLElement | null => {
  return (
    getTutorialItemEl()?.querySelector<HTMLElement>(".delete-handler") ?? null
  );
};

const getTutorialSortHandlerEl = (): HTMLElement | null => {
  return (
    getTutorialItemEl()?.querySelector<HTMLElement>(".sortable-handler") ?? null
  );
};

// Тап по карточке тура F7 считает «тапом снаружи» и закрывает swipeout
// (swipeout.js: app.on('touchstart') → close). Строка схлопывается и
// на следующем шаге снова открывается — отсюда дёрганье на шагах 3–5.
type SwipeoutWithEl = { el?: HTMLElement; close: (...args: unknown[]) => void };

const resolveSwipeoutEl = (el: unknown): HTMLElement | null => {
  if (!el) return null;
  if (typeof el === "string") return document.querySelector(el);
  if (el instanceof HTMLElement) return el;
  if (typeof el === "object" && el !== null && "0" in el) {
    const first = (el as { 0: unknown })[0];
    return first instanceof HTMLElement ? first : null;
  }
  return null;
};

type SwipeoutCloseFn = (this: unknown, el: unknown, callback?: () => void) => void;

let keepTutorialSwipeoutOpen = false;
let originalSwipeoutClose: SwipeoutCloseFn | null = null;

const releaseTrackedSwipeout = () => {
  const swipeout = f7.swipeout as SwipeoutWithEl | undefined;
  if (swipeout) swipeout.el = undefined;
};

const onPointerStartCapture = () => {
  if (keepTutorialSwipeoutOpen) releaseTrackedSwipeout();
};

const installSwipeoutCloseGuard = () => {
  if (originalSwipeoutClose) return;
  originalSwipeoutClose = f7.swipeout.close as unknown as SwipeoutCloseFn;
  f7.swipeout.close = function (this: unknown, el: unknown, callback?: () => void) {
    if (keepTutorialSwipeoutOpen) {
      const tutorialEl = getTutorialItemEl();
      const targetEl = resolveSwipeoutEl(el);
      if (tutorialEl && targetEl && (targetEl === tutorialEl || tutorialEl.contains(targetEl))) {
        return;
      }
    }
    return originalSwipeoutClose?.call(this, el, callback);
  } as typeof f7.swipeout.close;
  document.addEventListener("touchstart", onPointerStartCapture, true);
  document.addEventListener("mousedown", onPointerStartCapture, true);
};

const uninstallSwipeoutCloseGuard = () => {
  document.removeEventListener("touchstart", onPointerStartCapture, true);
  document.removeEventListener("mousedown", onPointerStartCapture, true);
  if (!originalSwipeoutClose) return;
  f7.swipeout.close = originalSwipeoutClose as typeof f7.swipeout.close;
  originalSwipeoutClose = null;
};

const openTutorialSwipeout = async (
  side: "left" | "right" = "right"
): Promise<void> => {
  const el = getTutorialItemEl();
  if (!el) return;
  if (!el.querySelector(`.swipeout-actions-${side}`)) {
    await closeTutorialSwipeout();
    return;
  }
  const isTargetSideOpened =
    el.classList.contains("swipeout-opened") &&
    el.querySelector(`.swipeout-actions-${side}.swipeout-actions-opened`) != null;
  if (isTargetSideOpened) {
    keepTutorialSwipeoutOpen = true;
    installSwipeoutCloseGuard();
    releaseTrackedSwipeout();
    return;
  }
  if (el.classList.contains("swipeout-opened")) {
    await closeTutorialSwipeout();
  }
  keepTutorialSwipeoutOpen = true;
  installSwipeoutCloseGuard();
  swipeoutClearCache(el);
  await new Promise<void>((resolve) => {
    f7.swipeout.open(el, side, () => {
      releaseTrackedSwipeout();
      resolve();
    });
  });
};

const closeTutorialSwipeout = (): Promise<void> => {
  keepTutorialSwipeoutOpen = false;
  const el = getTutorialItemEl();
  if (!el || !el.classList.contains("swipeout-opened")) {
    return Promise.resolve();
  }
  return new Promise((resolve) => {
    f7.swipeout.close(el, () => resolve());
  });
};

onBeforeUnmount(() => {
  if (deleteAnimationTimer) {
    clearTimeout(deleteAnimationTimer);
    deleteAnimationTimer = null;
  }
  keepTutorialSwipeoutOpen = false;
  uninstallSwipeoutCloseGuard();
});

defineExpose({
  getTutorialItemEl,
  getTutorialActionEl,
  getTutorialDeleteHandlerEl,
  getTutorialSortHandlerEl,
  openTutorialSwipeout,
  closeTutorialSwipeout,
});

</script>

<style scoped>
/* Якорь для absolute leave при фильтрации / удалении */
.favorites-list :deep(ul) {
  position: relative;
}

/* Плавная перестройка при смене фильтра */
.favorite-item-move,
.favorite-item-enter-active,
.favorite-item-leave-active {
  transition:
    opacity 0.3s ease,
    transform 0.3s ease;
}

.favorite-item-enter-from {
  opacity: 0;
  transform: translateY(-12px);
}

.favorite-item-leave-to {
  opacity: 0;
  transform: translateY(8px);
}

.favorite-item-leave-active {
  position: absolute;
  width: 100%;
  pointer-events: none;
  z-index: 0;
}

/*
  Фон строки совпадает со страницей, но при opacity < 1 край слоя
  рисуется швом. На фильтре это выглядит как границы элементов.
  Удаление (is-deleting) фон сохраняет.
*/
.favorites-list:not(.is-deleting) :deep(li.favorite-item-move),
.favorites-list:not(.is-deleting) :deep(li.favorite-item-enter-active),
.favorites-list:not(.is-deleting) :deep(li.favorite-item-leave-active),
.favorites-list:not(.is-deleting) :deep(li.favorite-item-move .swipeout-content),
.favorites-list:not(.is-deleting) :deep(li.favorite-item-enter-active .swipeout-content),
.favorites-list:not(.is-deleting) :deep(li.favorite-item-leave-active .swipeout-content) {
  transform-style: flat;
  background-color: transparent !important;
}

/* Плавная анимация удаления / undo без диагонального рывка */
.favorites-list.is-deleting .favorite-item-move,
.favorites-list.is-deleting .favorite-item-enter-active,
.favorites-list.is-deleting .favorite-item-leave-active {
  transition-duration: 0.5s;
}

.favorites-list.is-deleting :deep(li:not(.favorite-item-leave-active)) {
  position: relative;
  z-index: 1;
}

.favorites-list.is-deleting .favorite-item-leave-active {
  z-index: 0;
}

.favorites-list.is-deleting .favorite-item-leave-to:not(.swipeout-deleting) {
  transform: translateX(-24px);
}

.favorites-list.is-deleting .favorite-item-leave-active.swipeout-deleting {
  transition: opacity 0.4s ease 0.1s;
}

.favorites-list.is-deleting .favorite-item-leave-to.swipeout-deleting {
  transform: none;
}

.favorites-list :deep(.item-link) {
  --f7-touch-ripple-color: transparent;
}

.favorites-list,
.favorites-list :deep(li),
.favorites-list :deep(a) {
  -webkit-touch-callout: none;
  -webkit-user-select: none;
  user-select: none;
  -webkit-user-drag: none;
}
</style>
