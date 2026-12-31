<template>
  <f7-sheet 
    class="text-settings-sheet" 
    v-model:opened="isOpened"
    bottom 
    swipe-to-close
    backdrop
    backdrop-el=".text-settings-sheet-backdrop"
    swipe-handler=".swipe-handler"
  >
    <f7-page-content>
      <f7-list dividers>
        <f7-list-item
          v-if="showBrightnessSettings && !useSystemBrightness"
          class="brightness-slider-item"
          :disabled="disabled"
        >
          <template #media>
            <SvgIcon icon="sun" :color="iconColor" :size="24" />
          </template>
          <div class="brightness-slider-row">
            <f7-range
              :min="0"
              :max="100"
              :step="1"
              :value="currentBrightness"
              @range:change="onBrightnessChange"
              @pointerdown.passive="onBrightnessTouchStart"
              @pointerup.passive="onBrightnessTouchEnd"
              @pointercancel.passive="onBrightnessTouchEnd"
              @touchstart.passive="onBrightnessTouchStart"
              @touchend.passive="onBrightnessTouchEnd"
              @touchcancel.passive="onBrightnessTouchEnd"
            />
            <div class="brightness-slider-value" data-testid="ts-brightness-value">
              {{ currentBrightness }}
            </div>
          </div>
        </f7-list-item>
        <f7-list-item
          v-if="showBrightnessSettings"
          title="Яркость как в системе"
          class="brightness-system-item"
          data-testid="ts-brightness-system"
          :class="{ 'is-compact': !useSystemBrightness }"
          :disabled="disabled"
        >
          <template #after>
            <f7-toggle
              small
              data-testid="ts-brightness-system-toggle"
              v-model:checked="useSystemBrightness"
            />
          </template>
          <template #media>
            <SvgIcon v-if="useSystemBrightness" icon="sun" :color="iconColor" :size="24" />
            <div v-else class="brightness-media-spacer" aria-hidden="true" />
          </template>
        </f7-list-item>
        <f7-list-item 
          title="Тема"
          class="text-theme-select"
          :disabled="disabled"
          smart-select          
          :smart-select-params="{
            openIn: 'popover',
            closeOnSelect: true,
            cssClass: 'text-theme-smart-select',
            scrollToSelectedItem: true,
          }"
          @smartselect:open="onTextThemeSmartSelectOpen">
          <template #default>
            <select ref="textThemeSelectEl"
                    name="textTheme" 
                    v-model="currentTextTheme"
            >
              <option 
                v-for="(label, theme) in textThemeLabels" 
                :value="theme"
                :key="theme">{{ label }}</option>
            </select>
          </template>
          <template #media>
            <SvgIcon icon="color-theme" :color="iconColor" :size="24" />
          </template>
        </f7-list-item>
        <f7-list-item 
          title="Размер шрифта"
          :disabled="disabled"
        >
          <template #after>
            <f7-stepper 
              :input="false" 
              class="stepper-minimal stepper-tiny"
              :min="10"
              :max="35"
              :step="1"
              v-model:value="fontSize"
            />
          </template>
          <template #media>
            <SvgIcon icon="letter-tt" :color="iconColor" :size="24" />
          </template>
        </f7-list-item>
        <f7-list-item 
          v-if="language == 'cs'"
          title="Шрифт"
          class="font-family-select"
          :disabled="disabled"
          smart-select
          :smart-select-params="{
            openIn: 'popover',
            closeOnSelect: true,
            cssClass: 'simple-select font-family-smart-select',
          }">
          <template #default>
            <select name="fontFamily" 
                    v-model="currentFontFamilyCs">
              <option 
                v-for="label in fontFamilyCsLabels" 
                :value="label"
                :key="label">{{ label }}</option>
            </select>
          </template>
          <template #media>
            <SvgIcon icon="letter-a" :color="iconColor" :size="24" />
          </template>
        </f7-list-item>
        <f7-list-item 
          v-else
          title="Шрифт"
          class="font-family-select"
          :disabled="disabled"
          smart-select
          :smart-select-params="{
            openIn: 'popover',
            closeOnSelect: true,
            cssClass: 'simple-select font-family-smart-select',
          }">
          <template #default>
            <select name="fontFamily" 
                    v-model="currentFontFamily">
              <option 
                v-for="label in fontFamilyLabels" 
                :value="label"
                :key="label">{{ label }}</option>
            </select>
          </template>
          <template #media>
            <SvgIcon icon="letter-a" :color="iconColor" :size="24" />
          </template>
        </f7-list-item>
        <f7-list-item 
          title="Высота строки"
          :disabled="disabled"
        >
          <template #after>
            <f7-stepper 
              :input="false"
              class="stepper-minimal stepper-tiny"
              :min="0.8"
              :max="2.0"
              :step="0.05"
              :format-value="(val: number) => val.toFixed(2)"
              :value="lineHeight"
              @stepper:change="onLineHeightChange" />
          </template>
          <template #media>
            <SvgIcon icon="line-height" :color="iconColor" :size="24" />
          </template>
        </f7-list-item>
        <f7-list-item 
          v-if="language != 'cs'"
          title="Жирный"
          :disabled="disabled"
        >
          <template #after>
            <f7-toggle 
              small
              v-model:checked="isTextBold"
            />
          </template>
          <template #media>
            <SvgIcon icon="letter-b" :color="iconColor" :size="24" />
          </template>
        </f7-list-item>
        <f7-list-item 
          title="Листать стр."
          class="page-mode-select"
          :disabled="disabled"
          smart-select
          :smart-select-params="{
            openIn: 'popover',
            closeOnSelect: true,
            cssClass: 'simple-select',
          }">
          <template #default>
            <select name="textPageMode" 
                    v-model="currentTextPageMode"
                    :disabled="disabled">
              <option 
                v-for="(label, mode) in textPageModeLabels" 
                :value="mode"
                :key="mode">{{ label }}</option>
            </select>
          </template>
          <template #media>
            <SvgIcon icon="arrow-right-left" :color="iconColor" :size="24" />
          </template>
        </f7-list-item>
        <f7-list-item
          title="Дополнительные настройки"
          link="/settings/reading/?from=reader"
          view="current"
          @click="closeSheetForReadingSettings"
        >
          <template #media>
            <SvgIcon icon="settings-2" :color="iconColor" :size="24" />
          </template>
        </f7-list-item>
      </f7-list> 
    </f7-page-content>
    <div class="swipe-handler"></div>
  </f7-sheet>
</template>

<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { f7 } from 'framework7-vue';
import { useSettingsStore, type AppSettings } from '@/stores/settings';
import SvgIcon from '@/components/SvgIcon.vue';
import { useTheme } from '@/composables/useTheme';
import { device, isBrowser } from '@/js/device';
import { Language } from '@/types/common';
import type { SmartSelect } from 'framework7/types';

const isOpened = defineModel<boolean>('isOpened');

const { disabled = false, language } = defineProps<{
  language: Language | null;
  disabled?: boolean;
}>();

const settingsStore = useSettingsStore();
const { isDarkMode } = useTheme();

const showBrightnessSettings = !(isBrowser && import.meta.env.PROD);

const useSystemBrightness = computed({
  get: () => settingsStore.useSystemBrightness,
  set: (value: boolean) => settingsStore.setUseSystemBrightness(value),
});

const currentBrightness = ref(
  settingsStore.readingBrightness !== -1 ? settingsStore.readingBrightness : 50
);
const isBrightnessTouching = ref(false);

const syncCurrentBrightness = async () => {
  if (settingsStore.readingBrightness !== -1) {
    currentBrightness.value = settingsStore.readingBrightness;
    return;
  }
  const brightness = await device.getBrightness();
  if (!isBrightnessTouching.value && settingsStore.readingBrightness === -1) {
    currentBrightness.value = Math.round(brightness);
  }
};

watch(
  [isOpened, () => settingsStore.useSystemBrightness, () => settingsStore.readingBrightness],
  ([opened, isSystem]) => {
    if (!showBrightnessSettings || !opened) {
      isBrightnessTouching.value = false;
      return;
    }
    if (!isSystem && !isBrightnessTouching.value) {
      void syncCurrentBrightness();
    }
  },
  { immediate: true }
);

const onBrightnessChange = (value: number) => {
  if (!isBrightnessTouching.value) {
    return;
  }
  const rounded = Math.round(value);
  currentBrightness.value = rounded;
  settingsStore.setReadingBrightness(rounded);
};

const onBrightnessTouchStart = () => {
  isBrightnessTouching.value = true;
};

const onBrightnessTouchEnd = () => {
  isBrightnessTouching.value = false;
};

const textThemeLabels: Record<AppSettings['textTheme'], string> = {
  'grey': 'Серая',
  'sepia': 'Сепия',
  'sepia-contrast': 'Сепия (контраст)',
  'cream': 'Кремовая',
  'yellow': 'Жёлтая',  
  'light': 'Светлая',
  'dark': 'Тёмная',
  'night': 'Ночная',
  'night-contrast': 'Ночная (контраст)',
};

const textPageModeLabels: Record<AppSettings['pageMode'], string> = {
  'horizontal': 'Горизонтально',
  'vertical': 'Вертикально',
};

const currentTextPageMode = computed({
  get: () => settingsStore.pageMode,
  set: (value: AppSettings['pageMode']) => settingsStore.setPageMode(value)
});

const currentTextTheme = computed({
  get: () => settingsStore.textTheme,
  set: (value: AppSettings['textTheme']) => settingsStore.setTextTheme(value)
});

const textThemeSelectEl = ref<HTMLSelectElement | null>(null);

watch(
  () => settingsStore.textTheme,
  (theme) => {
    const smartSelectEl = textThemeSelectEl.value?.closest('.smart-select') as
      | (HTMLElement & { f7SmartSelect?: SmartSelect.SmartSelect })
      | null;
    smartSelectEl?.f7SmartSelect?.setValue(theme);
  },
  { flush: 'post' }
);

const fontSize = computed({
  get: () => language == 'cs' ? settingsStore.fontSizeCs : settingsStore.fontSize,
  set: (value: number) => language == 'cs' ? settingsStore.setFontSizeCs(value) : settingsStore.setFontSize(value)
});

const lineHeight = ref(language == 'cs' ? settingsStore.lineHeightCs : settingsStore.lineHeight);

watch(() => language, () => {
  lineHeight.value = language == 'cs' ? settingsStore.lineHeightCs : settingsStore.lineHeight;
});

const onLineHeightChange = (value: number) => {
  language == 'cs' ? 
    settingsStore.setLineHeightCs(Number(value.toFixed(2))) :
    settingsStore.setLineHeight(Number(value.toFixed(2)));
};

const currentFontFamily = computed({
  get: () => settingsStore.fontFamily,
  set: (value: AppSettings['fontFamily']) => settingsStore.setFontFamily(value)
});

const fontFamilyLabels: AppSettings['fontFamily'][] = [
  'PT Sans',
  'PT Serif',
  'Circe',
  'Literata',
  'Noto Sans',
  'Noto Serif',
  'Roboto',
  'Системный'
];

const currentFontFamilyCs = computed({
  get: () => settingsStore.fontFamilyCs,
  set: (value: AppSettings['fontFamilyCs']) => settingsStore.setFontFamilyCs(value)
});

const fontFamilyCsLabels: AppSettings['fontFamilyCs'][] = [
  "Triodion",
  "Ponomar",
  "Acathist",
  "Fedorovsk",
  "Monomakh",
  "Pochaevsk",
  "Vilnius"
];

const isTextBold = computed({
  get: () => settingsStore.isTextBold,
  set: (value: boolean) => settingsStore.setIsTextBold(value)
});

const iconColor = computed(() => isDarkMode.value ? 'baige-60' : 'black-40');

const closeSheetForReadingSettings = (event: Event) => {
  const target = event.target;
  if (!(target instanceof Element)) return;
  const sheetEl = target.closest('.text-settings-sheet');
  if (sheetEl) {
    f7.sheet.close(sheetEl as HTMLElement, false);
  }
};

const onTextThemeSmartSelectOpen = (e: Event) => {
  const smartSelectEl = e.target as HTMLElement & { 
    f7SmartSelect: SmartSelect.SmartSelect & { 
      $containerEl: ArrayLike<HTMLElement>;
    };
  };
  const smartSelect = smartSelectEl.f7SmartSelect;
  const popoverEl = smartSelect.$containerEl[0];
 
  popoverEl.querySelectorAll('.list .item-inner').forEach((item: Element) => {
    const input = item.parentElement?.querySelector('input[type="radio"]') as HTMLInputElement;
    if (input && input.value) {
      item.classList.add('theme-' + input.value);
    }
  });
};
</script>

<style scoped lang="less">
.text-settings-sheet {
  --f7-sheet-height: auto;
  --f7-block-title-margin-bottom: 5px;
  --f7-list-item-padding-vertical: 8px;
  --f7-list-item-min-height: 50px;
  --f7-range-knob-height: 24px;

  &.sheet-modal {
    max-height: 48vh;
    max-height: 48dvh;
  }

  :deep(.sheet-modal-inner) {
    display: flex;
    flex-direction: column;
    height: auto;
    max-height: 48vh;
    max-height: 48dvh;
    min-height: 0;
  }

  :deep(.page-content) {
    flex: 0 1 auto;
    height: auto;
    min-height: 0;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    padding-top: 24px;
    padding-bottom: var(--f7-safe-area-bottom);
  }

  :deep(.list) {
    margin-top: 0;
    margin-bottom: 0;
  }

  .brightness-slider-item {
    --f7-list-item-min-height: 36px;
    --f7-list-item-padding-vertical: 4px;
    --f7-list-item-border-color: transparent;

    :deep(.item-inner) {
      padding-top: 0; //6px;
      padding-bottom: 0;
    }

    :deep(.item-inner::after) {
      display: none;
    }
  }

  .brightness-system-item.is-compact {
    --f7-list-item-min-height: 38px;

    :deep(.item-media) {
      padding-top: 2px;
      padding-bottom: 8px;
    }

    :deep(.item-inner) {
      padding-top: 2px;
      padding-bottom: 8px;
    }
  }

  .brightness-media-spacer {
    width: 24px;
    height: 24px;
  }

  .brightness-slider-row {
    display: flex;
    align-items: center;
    gap: 12px;
    width: 100%;
  }

  .brightness-slider-value {
    width: 26px;
    text-align: right;
    flex-shrink: 0;
    font-size: 14px;
    color: var(--f7-list-item-after-text-color);
  }

  .disabled {
    opacity: 1 !important;
  }

  :global(.text-theme-smart-select .item-inner) {
    --f7-list-item-title-text-color: var(--reading-text-text-color);
    --selected-item-bg-color: var(--reading-text-background-color);
  }

  :global(.md .text-theme-smart-select input[type='radio']:checked ~ .item-inner) {
    border: 3px solid var(--brand-color-primary-accent-50);
  }
}
</style>
