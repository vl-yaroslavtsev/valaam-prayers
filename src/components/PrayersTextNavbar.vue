<template>
  <f7-navbar 
    ref="navbar" 
    large
    :hidden="isHidden"
    class="prayers-text-navbar reading-bar navbar-large-collapsed"
    :class="[
      `reading-bar-theme-${textTheme}`,
      {
        'navbar-hidden-statusbar': isHidden,
        'navbar-transitioning': animateVisibility !== false,
        'has-book-path': !!bookPath?.length,
        'has-subtitle': subtitle.length > 0,
      },
    ]">
    <f7-nav-left :back-link="true"></f7-nav-left>
    <f7-nav-title sliding></f7-nav-title>
    <f7-nav-right>
      <f7-link ref="menuLink" icon-only @click="emit('open-content-popup')">
        <SvgIcon icon="menu" :color="navIconColor" :size="24" />
      </f7-link>
      <LanguageSelector 
        v-if="currentLanguage && availableLanguages.length > 1"
        ref="languageSelector"
        v-model="currentLanguage" 
        :available-languages="availableLanguages"
        :dark="isDarkPaper"
        :icon-color="navIconColor" />
      <f7-link
        v-if="favorite"
        ref="favoriteLink"
        icon-only
        :class="{ disabled: isFavoriteDisabled }"
      >
        <SvgIcon 
          :icon="isElementFavorite ? 'favorite-filled' : 'favorite'" 
          :color="navIconColor" 
          :size="24"
          @click="toggleFavorite" />
      </f7-link>
      <f7-link ref="settingsLink" icon-only>
        <SvgIcon 
          icon="letter-tt" 
          :color="navIconColor" 
          :size="24" 
          @click="$emit('toggle-text-settings')" />
      </f7-link>
      <f7-link ref="moreLink" icon-only aria-label="Ещё" @click="isMorePopupOpened = true">
        <SvgIcon icon="more-vertical" :color="navIconColor" :size="24" />
      </f7-link>
    </f7-nav-right>
    <f7-nav-title-large>
      <div v-if="bookPath?.length" class="book-path-large">
        <span
          v-for="(item, index) in bookPath"
          :key="index"
          class="book-path-large-item"
        >{{ item }}</span>
      </div>
      <div class="title-large-main">{{ title }}</div>
      <div v-if="subtitle.length" class="subtitle-large" :class="{ 'lang-cs': currentLanguage === 'cs' }">
        <div class="subtitle-large-item"
          v-for="(item, index) in subtitle"
          :key="index">
          {{ item }}
        </div>
      </div>
    </f7-nav-title-large>
    <div class="navbar-footer" :class="{ 'is-dark': isDarkPaper }">
      <SvgIcon
        icon="sun" 
        :color="isDarkPaper ? 'baige-30' : 'black-40'" 
        class="flex-shrink-0" 
        :size="24" />
      <f7-range
        :min="0"
        :max="100"
        :step="1"
        @range:change="onBrightnessChange"
        @touchstart.passive="onBrightnessTouchStart"
        @touchend.passive="onBrightnessTouchEnd"
        :value="currentBrightness"          
      />
      <div class="navbar-footer-text">
        {{ currentBrightness }}
      </div>
    </div>
  </f7-navbar>
  <PrayersTextMorePopup
    v-model:isOpened="isMorePopupOpened"
    :title="title"
    :item-url="itemUrl"
    :target-el="moreLinkEl"
    @open-search="emit('open-search')"
    @start-tutorial="emit('start-tutorial')"
  />
</template>

<script setup lang="ts">
import { ref, computed, watch, useTemplateRef, watchEffect, onBeforeUnmount, ComponentPublicInstance, readonly } from "vue";
import { f7 } from "framework7-vue";
import type { Router } from "framework7/types";
import { isDarkTextTheme, type Language } from "@/types/common";

import { useSettingsStore } from "@/stores/settings";
import { useFavoritesStore, type FavoriteType } from "@/stores/favorites";
import { useInfoToast } from "@/composables/useInfoToast";
import { device } from "@/js/device";

import SvgIcon from "@/components/SvgIcon.vue";
import LanguageSelector from "@/components/LanguageSelector.vue";
import PrayersTextMorePopup from "@/components/PrayersTextMorePopup.vue";

export interface NavbarFavoriteConfig {
  type: FavoriteType;
  meta?: { title: string; url: string };
}

interface Props {
  title: string;
  bookPath?: string[];
  subtitle: string[];
  itemId: string;
  itemUrl: string;
  availableLanguages: Language[];
  textTheme: string;
  isHidden: boolean;
  animateVisibility?: boolean;
  /** Если null/undefined — кнопка «Избранное» скрыта (например, у жития святого) */
  favorite?: NavbarFavoriteConfig | null;
  /** Блокирует добавление в Избранное, пока текст не загружен (чтобы не сохранить пустое/временное название) */
  isFavoriteDisabled?: boolean;
}

interface Emits {
  (e: 'toggle-text-settings'): void;
  (e: 'open-content-popup'): void;
  (e: 'open-search'): void;
  (e: 'start-tutorial'): void;
}

const props = defineProps<Props>();
const emit = defineEmits<Emits>();

const navbarRef = useTemplateRef<ComponentPublicInstance>("navbar");

// Refs на иконки верхнего меню — используются обучающим режимом читалки
// для точечной подсветки (см. SpotlightHint.vue)
const menuLinkRef = useTemplateRef<ComponentPublicInstance>("menuLink");
const languageSelectorRef = useTemplateRef<ComponentPublicInstance>("languageSelector");
const favoriteLinkRef = useTemplateRef<ComponentPublicInstance>("favoriteLink");
const settingsLinkRef = useTemplateRef<ComponentPublicInstance>("settingsLink");
const moreLinkRef = useTemplateRef<ComponentPublicInstance>("moreLink");
const isMorePopupOpened = ref(false);
const moreLinkEl = computed(() => (moreLinkRef.value?.$el as HTMLElement | undefined) ?? null);

onBeforeUnmount(() => {
  isMorePopupOpened.value = false;
});

const isDarkPaper = computed(() => isDarkTextTheme(props.textTheme));
const navIconColor = computed(() => {
  if (props.textTheme === "night") return "baige-60";
  return isDarkPaper.value ? "baige-90" : "black-primary";
});

const settingsStore = useSettingsStore();
const { addFavorite, deleteFavorite, isFavorite } = useFavoritesStore();

const currentLanguage = defineModel<Language | null>('current-language');

// Управление видимостью navbar.
// flush: 'post' — после рендера, когда класс navbar-hidden уже выставлен
// пропом hidden. hide() в этом случае выходит сразу, поэтому класс
// navbar-hidden-statusbar добавляем сами: он уводит навбар вместе с safe-area.
watch(() => props.isHidden, (isHidden) => {
  if (!navbarRef.value) return;
  const navbarEl = navbarRef.value.$el;
  const animate = props.animateVisibility !== false;

  if (isHidden) {
    isMorePopupOpened.value = false;
    f7.navbar.hide(navbarEl, animate, true);
    if (!navbarEl.classList.contains("navbar-hidden-statusbar")) {
      navbarEl.classList.add("navbar-hidden-statusbar");
    }
    f7.navbar.collapseLargeTitle(navbarEl);
  } else {
    f7.navbar.show(navbarEl, animate);
    navbarEl.classList.remove("navbar-hidden-statusbar");
    f7.navbar.expandLargeTitle(navbarEl);
  }
}, { flush: "post" });

// Управление избранными
const { showInfoToast: showAddedToFavoritesToast } = useInfoToast({
  text: "Добавлено в избранное",
});

const { showInfoToast: showRemovedFromFavoritesToast } = useInfoToast({
  text: "Удалено из избранного",
});

const isElementFavorite = computed(() => isFavorite(props.itemId));

const toggleFavorite = async () => {
  if (!props.favorite || props.isFavoriteDisabled) return;
  if (isFavorite(props.itemId)) {
    await deleteFavorite(props.itemId);
    showRemovedFromFavoritesToast();
  } else {
    await addFavorite(props.itemId, props.favorite.type, props.favorite.meta);
    showAddedToFavoritesToast();
  }
};

// Управление яркостью
const currentBrightness = ref(
  settingsStore.readingBrightness !== -1 
    ? settingsStore.readingBrightness 
    : 0
);

watchEffect(async () => {
  if (settingsStore.readingBrightness !== -1) {
    return;
  }

  const brightness = await device.getBrightness();
  currentBrightness.value = brightness;
});

const isBrightnessTouching = ref(false);

const onBrightnessChange = (value: number) => {
  if (!isBrightnessTouching.value) {
    return;
  }

  settingsStore.setReadingBrightness(value);
  currentBrightness.value = value;
};

const onBrightnessTouchStart = () => {
  isBrightnessTouching.value = true;
};

const onBrightnessTouchEnd = () => {
  isBrightnessTouching.value = false;
};

// Управление классами при касании яркости
watch(isBrightnessTouching, (isTouching) => {
  const navbarEl = navbarRef.value?.$el;

  if (!navbarEl) return;

  if (isTouching) {
    navbarEl.classList.add("navbar-hidden-with-brightness");
  } else {
    navbarEl.classList.remove("navbar-hidden-with-brightness");
  }
});

// Ключи иконок верхнего меню в порядке их отображения в navbar
export type NavbarIconKey =
  | "menu"
  | "language"
  | "favorite"
  | "settings"
  | "more";

// Возвращает DOM-элементы иконок верхнего меню для точечной подсветки в обучающем режиме
const getIconTargets = (): { key: NavbarIconKey; el: HTMLElement | null }[] => [
  { key: "menu", el: menuLinkRef.value?.$el ?? null },
  { key: "language", el: languageSelectorRef.value?.$el ?? null },
  { key: "favorite", el: favoriteLinkRef.value?.$el ?? null },
  { key: "settings", el: settingsLinkRef.value?.$el ?? null },
  { key: "more", el: moreLinkRef.value?.$el ?? null },
];

// Экспортируем ref для внешнего доступа
defineExpose({
  isBrightnessTouching: readonly(isBrightnessTouching),
  getIconTargets,
  closeMorePopup: () => {
    isMorePopupOpened.value = false;
  },
});
</script>

<style scoped lang="less">
.prayers-text-navbar {
  --f7-navbar-large-title-height: 80px;
  --f7-navbar-border-color: transparent;
  --f7-range-knob-height: 24px;

  &.reading-bar {
    --f7-navbar-border-color: transparent;
  }

  &.has-book-path.has-subtitle {
    --f7-navbar-large-title-height: 96px;
  }
}

.title-large-main {
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.book-path-large {
  font-family: var(--font-family);
  font-size: 14px;
  line-height: 18px;
  font-weight: 400;
  color: var(--f7-navbar-subtitle-text-color);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
  margin-bottom: 2px;
}

.book-path-large-item:not(:first-child)::before {
  content: "";
  display: inline-block;
  width: 5px;
  height: 5px;
  margin: 0 7.5px;
  border-radius: 50%;
  background-color: var(--f7-navbar-subtitle-text-color);
  vertical-align: middle;
}

.navbar-hidden-with-brightness {
  :deep(.navbar-bg), 
  :deep(.navbar-inner > *) {
    opacity: 0;
  }

  .navbar-footer {
    opacity: 1;
  }
}

.subtitle-large {
  display: flex;

  flex-direction: row;
  gap: 20px;
  justify-content: left;
  align-items: center;

  font-size: 16px;
  font-weight: 400;
  color: var(--f7-navbar-subtitle-text-color);

  &.lang-cs {
    font-family: 'Triodion Unicode';
  }
}

.subtitle-large-item {
  position: relative;

  &:after {
    content: "";
    position: absolute;
    top: 50%;
    transform: translateY(-50%);
    right: -12.5px;
    width: 5px;
    height: 5px;
    border-radius: 50%;
    background-color: var(--f7-navbar-subtitle-text-color);
  }

  &:last-child:after {
    background-color: transparent;
  }
}

.navbar-footer {
  --f7-range-bar-bg-color: var(--content-color-black-20);
  --f7-range-bar-active-bg-color: var(--brand-color-primary-accent-70);
  --f7-range-knob-color: var(--brand-color-primary-accent-70);

  position: absolute;
  top: calc(100% + var(--f7-navbar-large-title-height));
  left: 0;
  right: 0;
  height: 30px;
  background-color: var(--reading-bar-bg-color);
  color: var(--reading-bar-muted-color);
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 0 16px;
  font-size: 14px;
  // transition-duration: var(--f7-page-swipeback-transition-duration) !important;
  transform: translate3d(
    0px,
    calc(-1 * var(--f7-navbar-large-collapse-progress) * var(--f7-navbar-large-title-height)),
    0
  );  

  &::after {
    content: "";
    position: absolute;
    left: 0;
    bottom: 0;
    right: auto;
    top: auto;
    height: 1px;
    width: 100%;
    background-color: var(--reading-bar-border-color);
    display: block;
    z-index: 15;
    transform-origin: 50% 100%;
    transform: scaleY(calc(1 / var(--f7-device-pixel-ratio)));
  }

  .navbar-footer-text {
    width: 24px;
    text-align: right;
    flex-shrink: 0;
  }

  &.is-dark {
    --f7-range-bar-bg-color: var(--content-color-baige-10);
    --f7-range-bar-active-bg-color: var(--brand-color-primary-accent-30);
    --f7-range-knob-color: var(--brand-color-primary-accent-30);
  }
}

.navbar-transitioning {
  .navbar-footer {
    transition-duration: var(--f7-navbar-hide-show-transition-duration);
  }
}
</style>