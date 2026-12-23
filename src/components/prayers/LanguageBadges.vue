<template>
  <div class="lang-badges">
    <div class="lang-badges-item" v-for="lang in languages" :key="lang">
      {{ translateLang(lang) }}
    </div>
  </div>
</template>

<script setup lang="ts">
import type { Language } from "@/types/common"; 

const translateLang = (lang: Language): string => {
  switch (lang) {
    case "cs":
      return "цс";
    case "cs-cf":
      return "гр";
    case "ru":
      return "ру";
    default:
      return lang;
  }
};

defineProps<{
  languages?: Array<Language>;
}>();
</script>

<style scoped>
.lang-badges {
  --list-item-lang-color: var(--content-color-black-60);

  display: flex;
  gap: 6px;
}

.lang-badges-item {
  display: flex;
  align-items: center;
  justify-content: center;
  flex-shrink: 0;
  box-sizing: border-box;

  border: 1px solid var(--list-item-lang-color);
  border-radius: 50%;
  width: 22px;
  height: 22px;
  color: var(--list-item-lang-color);
  font-weight: 700;
  font-size: 10px;
  line-height: 1;
  text-align: center;
  text-transform: uppercase;
}

.dark {
  .lang-badges {
    --list-item-lang-color: var(--content-color-baige-90);
  }
}
</style>
