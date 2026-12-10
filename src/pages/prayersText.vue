<template>
  <ValaamArticlePage
    v-if="isValaamArticle"
    :element-id="config.rawId"
    :initial-title="config.initialTitle"
    :offline-module="offlineModule"
  />
  <TextReaderPage
    v-else
    :item-id="config.itemId"
    :initial-title="config.initialTitle"
    :book-path="bookPath"
    :item-url="config.itemUrl"
    :load="load"
    :favorite="config.favorite"
    :history="config.history"
    :offline-module="offlineModule"
    :language-scope="config.languageScope"
    :f7router="f7router"
  />
</template>

<script setup lang="ts">
import { computed } from "vue";
import type { Router } from "framework7/types";
import TextReaderPage from "@/components/TextReaderPage.vue";
import ValaamArticlePage from "@/components/prayers/ValaamArticlePage.vue";
import type { ReaderTextDocument } from "@/components/textReader";
import { resolvePrayerTextReaderConfig } from "@/components/prayers/prayerTextConfig";
import { resolvePrayerOfflineModule } from "@/services/loadError";
import { ABOUT_APP_ELEMENT_ID, usePrayersStore } from "@/stores/prayers";

const { elementId, sectionId, f7router } = defineProps<{
  elementId?: string;
  sectionId?: string;
  f7router: Router.Router;
}>();

const prayersStore = usePrayersStore();

const config = computed(() =>
  resolvePrayerTextReaderConfig({ elementId, sectionId }, prayersStore)
);

const isValaamArticle = computed(
  () =>
    !config.value.isSection &&
    (config.value.rawId === ABOUT_APP_ELEMENT_ID ||
      prayersStore.isValaamArticle(config.value.rawId))
);

const bookPath = computed(() => prayersStore.getBookPath(config.value.rawId));
const offlineModule = computed(() =>
  resolvePrayerOfflineModule((id) => prayersStore.isItemInSection(config.value.rawId, id))
);

const load = async (): Promise<ReaderTextDocument> => {
  const { rawId, isSection, initialTitle } = config.value;
  const prayerText = isSection
    ? await prayersStore.getComposedPrayerText(rawId)
    : await prayersStore.getPrayerText(rawId);
  return {
    ...prayerText,
    title: prayerText.name || initialTitle,
    bookPath: bookPath.value,
    formatMode: prayersStore.isPsalter(rawId)
      ? "psalter"
      : prayersStore.isBible(rawId)
        ? "bible"
        : undefined,
  };
};
</script>
