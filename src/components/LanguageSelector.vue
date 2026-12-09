<template>
  <f7-link 
    icon-only 
    smart-select 
    :aria-label="getLanguageLabel(currentLanguage)"
    :smart-select-params="{
      openIn: 'popover',
      closeOnSelect: true,
      cssClass: 'simple-select'
    }">
    <select name="language" v-model="currentLanguage">
      <option 
        v-for="lang in availableLanguages" 
        :key="lang" 
        :value="lang"
      >
        {{ getLanguageLabel(lang) }}
      </option>
    </select>
    <span :class="['icon', `color-${iconColor}`, 'lang-icon']">
      {{ getLanguageShortLabel(currentLanguage) }}
    </span>
  </f7-link>
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { Language } from "@/types/common";
import { useTheme } from "@/composables/useTheme";

interface Props {
  availableLanguages: Language[];
  dark?: boolean;
  iconColor?: "baige-60" | "baige-90" | "black-primary";
}

const props = defineProps<Props>();
const currentLanguage = defineModel<Language>({ required: true });

const { isDarkMode } = useTheme();
const iconColor = computed(
  () => props.iconColor ?? ((props.dark ?? isDarkMode.value) ? "baige-90" : "black-primary")
);

const LANGUAGE_LABELS: Record<Language, string> = {
  cs: "Церковнославянский",
  "cs-cf": "Церковнослав. (гражданский)",
  ru: "Русский",
};

const LANGUAGE_SHORT_LABELS: Record<Language, string> = {
  cs: "ЦС",
  "cs-cf": "ГР",
  ru: "РУ",
};

const getLanguageLabel = (language: Language): string => LANGUAGE_LABELS[language];
const getLanguageShortLabel = (language: Language): string => LANGUAGE_SHORT_LABELS[language];
</script>

<style scoped lang="less">
.icon.lang-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  box-sizing: border-box;
  min-width: 24px;
  height: 20px;
  padding: 0 3px;
  border: 1.5px solid currentColor;
  border-radius: 5px;
  font-family: var(--font-family);
  font-size: 10px;
  font-weight: 700;
  line-height: 1;
  letter-spacing: -0.02em;
  text-transform: uppercase;
  user-select: none;
}
</style>