<template>
  <f7-page name="settings-reading" :no-toolbar="fromReader">
    <f7-navbar large transparent title="Настройки чтения" back-link></f7-navbar>

    <template v-if="showScreenSettings">
      <f7-block-title class="settings-group-title">Экран</f7-block-title>
      <f7-list dividers class="settings-list">
        <f7-list-item
          title="Яркость свайпом по краю"
          data-testid="sr-edge-brightness"
          footer="Менять яркость свайпом вверх и вниз по левому краю экрана"
        >
          <template #after>
            <f7-toggle small v-model:checked="edgeBrightnessSwipe" />
          </template>
          <template #media>
            <SvgIcon icon="sun" :color="iconColor" :size="24" />
          </template>
        </f7-list-item>

        <f7-list-item
          title="Не гасить экран"
          footer="Оставлять экран включенным на 10 минут дольше"
        >
          <template #after>
            <f7-toggle small v-model:checked="keepScreenOn" />
          </template>
          <template #media>
            <SvgIcon icon="sun" :color="iconColor" :size="24" />
          </template>
        </f7-list-item>

        <f7-list-item
          title="Системные панели"
          data-testid="sr-system-bars"
          class="system-bars-select"
          smart-select
          :smart-select-params="{
            openIn: 'popover',
            closeOnSelect: true,
            cssClass: 'simple-select',
          }"
        >
          <template #default>
            <select name="readingSystemBars" v-model="currentReadingSystemBars">
              <option
                v-for="(label, mode) in readingSystemBarsLabels"
                :value="mode"
                :key="mode"
              >
                {{ label }}
              </option>
            </select>
          </template>
          <template #media>
            <SvgIcon icon="fullscreen" :color="iconColor" :size="24" />
          </template>
        </f7-list-item>
      </f7-list>
    </template>

    <f7-block-title class="settings-group-title">Листание</f7-block-title>
    <f7-list dividers class="settings-list">
      <f7-list-item
        title="Анимация листания"
        footer="Показывать анимацию при листании касанием и кнопками громкости"
      >
        <template #after>
          <f7-toggle small v-model:checked="pageTurnAnimation" />
        </template>
        <template #media>
          <SvgIcon icon="arrow-right-left" :color="iconColor" :size="24" />
        </template>
      </f7-list-item>

      <f7-list-item
        v-if="showVolumeButtons"
        title="Кнопки громкости"
        data-testid="sr-volume-buttons"
        footer="Использовать кнопки громкости для листания страниц"
      >
        <template #after>
          <f7-toggle small v-model:checked="volumeButtonsScroll" />
        </template>
        <template #media>
          <SvgIcon icon="arrow-up-down" :color="iconColor" :size="24" />
        </template>
      </f7-list-item>

      <f7-list-item
        title="Листание по главам"
        footer="Показывать нижнее меню при переходе к главе из содержания"
      >
        <template #after>
          <f7-toggle small v-model:checked="chapterNavToolbar" />
        </template>
        <template #media>
          <SvgIcon icon="menu" :color="iconColor" :size="24" />
        </template>
      </f7-list-item>

      <f7-list-item
        title="Листание по закладкам"
        footer="Показывать нижнее меню при переходе к закладке"
      >
        <template #after>
          <f7-toggle small v-model:checked="bookmarkNavToolbar" />
        </template>
        <template #media>
          <SvgIcon icon="bookmark" :color="iconColor" :size="24" />
        </template>
      </f7-list-item>
    </f7-list>

    <f7-block-title class="settings-group-title">Оформление текста</f7-block-title>
    <f7-list dividers class="settings-list">
      <f7-list-item title="Выравнивание по ширине">
        <template #after>
          <f7-toggle small v-model:checked="isTextAlignJustified" />
        </template>
        <template #media>
          <SvgIcon icon="align-center" :color="iconColor" :size="24" />
        </template>
      </f7-list-item>

      <f7-list-item title="Переносы слов">
        <template #after>
          <f7-toggle small v-model:checked="isTextWordsBreak" />
        </template>
        <template #media>
          <SvgIcon icon="wrap-text" :color="iconColor" :size="24" />
        </template>
      </f7-list-item>

      <f7-list-item title="Поля страницы">
        <template #after>
          <f7-toggle small v-model:checked="isTextPagePadding" />
        </template>
        <template #media>
          <SvgIcon icon="double-arrow" :color="iconColor" :size="24" />
        </template>
      </f7-list-item>
    </f7-list>
  </f7-page>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { Router } from "framework7/types";
import SvgIcon from "@/components/SvgIcon.vue";
import { useTheme } from "@/composables/useTheme";
import { isBrowser, isIOS } from "@/js/device";
import { useSettingsStore, type AppSettings } from "@/stores/settings";

const props = defineProps<{
  f7route?: Router.Route;
}>();

const fromReader = computed(() => props.f7route?.query?.from === "reader");

const isProdWeb = isBrowser && import.meta.env.PROD;
const showScreenSettings = !isProdWeb;
const showFullscreenOption = !isIOS;
const showVolumeButtons = !isIOS && !isProdWeb;

const { isDarkMode } = useTheme();
const settingsStore = useSettingsStore();

const edgeBrightnessSwipe = computed({
  get: () => settingsStore.isEdgeBrightnessSwipeEnabled,
  set: (value: boolean) => settingsStore.setIsEdgeBrightnessSwipeEnabled(value),
});

const keepScreenOn = computed({
  get: () => settingsStore.keepScreenOn,
  set: (value: boolean) => settingsStore.setKeepScreenOn(value),
});

const readingSystemBarsLabels: Partial<Record<AppSettings["readingSystemBars"], string>> =
  showFullscreenOption
    ? {
        normal: "Показаны",
        "hide-status-bar": "Скрыть статус-бар",
        fullscreen: "Полный экран",
      }
    : {
        normal: "Показаны",
        "hide-status-bar": "Скрыть статус-бар",
      };

const currentReadingSystemBars = computed({
  get: () => {
    const mode = settingsStore.readingSystemBars;
    return !showFullscreenOption && mode === "fullscreen" ? "hide-status-bar" : mode;
  },
  set: (value: AppSettings["readingSystemBars"]) => settingsStore.setReadingSystemBars(value),
});

const pageTurnAnimation = computed({
  get: () => settingsStore.isPageTurnAnimationEnabled,
  set: (value: boolean) => settingsStore.setIsPageTurnAnimationEnabled(value),
});

const volumeButtonsScroll = computed({
  get: () => settingsStore.isVolumeButtonsScrollEnabled,
  set: (value: boolean) => settingsStore.setIsVolumeButtonsScrollEnabled(value),
});

const chapterNavToolbar = computed({
  get: () => settingsStore.isChapterNavToolbarEnabled,
  set: (value: boolean) => settingsStore.setIsChapterNavToolbarEnabled(value),
});

const bookmarkNavToolbar = computed({
  get: () => settingsStore.isBookmarkNavToolbarEnabled,
  set: (value: boolean) => settingsStore.setIsBookmarkNavToolbarEnabled(value),
});

const isTextAlignJustified = computed({
  get: () => settingsStore.isTextAlignJustified,
  set: (value: boolean) => settingsStore.setIsTextAlignJustified(value),
});

const isTextWordsBreak = computed({
  get: () => settingsStore.isTextWordsBreak,
  set: (value: boolean) => settingsStore.setIsTextWordsBreak(value),
});

const isTextPagePadding = computed({
  get: () => settingsStore.isTextPagePadding,
  set: (value: boolean) => settingsStore.setIsTextPagePadding(value),
});

const iconColor = computed(() => (isDarkMode.value ? "baige-60" : "black-40"));
</script>

<style scoped lang="less">
.settings-group-title {
  margin-top: 24px;
  margin-bottom: 8px;

  &:first-of-type {
    margin-top: 16px;
  }
}

.settings-list {
  --f7-list-item-padding-vertical: 12px;
  --f7-list-item-min-height: 56px;
  margin-top: 0;
  margin-bottom: 8px;
}
</style>
