<template>
  <f7-page @page:beforein="onPageBeforeIn">
    <f7-navbar large transparent>
      <f7-nav-left :back-link="!isFirstPage">
        <f7-link
          v-if="isFirstPage"
          panel-open="left"
          v-html="BurgerIcon"
        ></f7-link>
      </f7-nav-left>
      <f7-nav-title sliding>{{ title }}</f7-nav-title>
      <f7-nav-right>
        <f7-link
          v-if="canFavorite"
          icon-only
          :class="{ disabled: !section }"
          aria-label="Избранное"
          @click="toggleFavorite"
        >
          <SvgIcon
            :icon="isSectionFavorite ? 'favorite-filled' : 'favorite'"
            :color="navIconColor"
            :size="24"
          />
        </f7-link>
        <f7-link
          v-if="canFavorite"
          icon-only
          :class="{ disabled: !section }"
          aria-label="Поделиться"
          @click="shareSection"
        >
          <SvgIcon icon="share" :color="navIconColor" :size="24" />
        </f7-link>
        <f7-link v-if="!isFirstPage" @click="toggleSearch" icon-md="f7:search" />
      </f7-nav-right>
      <f7-nav-title-large>{{ title }}</f7-nav-title-large>
      <f7-searchbar
        ref="searchbar"
        class="searchbar-prayers"
        expandable
        custom-search
        disable-button-text=""
        placeholder="Поиск по списку"
        v-model:value="searchQuery"
      >
        <template #input-wrap-end>
          <span class="input-clear-button custom-button">
            <SvgIcon icon="cancel" :color="isDarkMode ? 'baige-30' : 'black-40'" :size="20" />
          </span>
        </template>
      </f7-searchbar>
    </f7-navbar>
    <f7-block v-if="description" class="section-description">
      {{ description }}
    </f7-block>
    <PrayersList
      :isLoading="isLoading"
      :prayers="prayers"
      :query="searchQuery"
      @reset-item-progress="onResetItemProgress"
      @undo-reset-item-progress="onUndoResetItemProgress"
    />
    <SeparatorLine
      class="separator"
      :color="isDarkMode ? 'baige-10' : 'black-10'"
    />
  </f7-page>
</template>

<script setup lang="ts">
import { ref, computed, useTemplateRef } from "vue";
import type { Router, Searchbar } from "framework7/types";

import BurgerIcon from "@/assets/icons/burger.svg?raw";
import { PrayersList } from "@/components/prayers";
import SvgIcon from "@/components/SvgIcon.vue";
import SeparatorLine from "@/components/SeparatorLine.vue";

import { useInfoToast } from "@/composables/useInfoToast";
import { useTheme } from "@/composables/useTheme";
import { getPrayerItemKey } from "@/js/itemKey";
import { useComponentsStore } from "@/stores/components";
import { useFavoritesStore } from "@/stores/favorites";
import { usePrayersStore } from "@/stores/prayers";
import { useReadingHistoryStore } from "@/stores/readingHistory";

const { sectionId: sectionIdParam, f7router } = defineProps<{
  sectionId: string;
  f7router: Router.Router;
}>();

const sectionId = Number(sectionIdParam);

const isFirstPage = ref<boolean>(true);

const { isDarkMode } = useTheme();
const navIconColor = computed(() => (isDarkMode.value ? "baige-90" : "black-primary"));

const prayersStore = usePrayersStore();
const historyStore = useReadingHistoryStore();
const { addFavorite, deleteFavorite, isFavorite } = useFavoritesStore();
const { getComponent } = useComponentsStore();
const isLoading = computed(() => prayersStore.isLoading);

const section = computed(() => prayersStore.getItemById(sectionId));
const title = computed(() => section.value?.name);
const description = computed(() =>
  section.value && "description" in section.value
    ? section.value.description?.trim() || ""
    : ""
);

const sectionFavoriteKey = getPrayerItemKey(sectionId);
const canFavorite = computed(() => prayersStore.isBookSection(sectionId));
const isSectionFavorite = computed(() => isFavorite(sectionFavoriteKey));

const { showInfoToast: showAddedToFavoritesToast } = useInfoToast({
  text: "Добавлено в избранное",
});
const { showInfoToast: showRemovedFromFavoritesToast } = useInfoToast({
  text: "Удалено из избранного",
});

const toggleFavorite = async () => {
  if (!section.value || !canFavorite.value) return;
  if (isFavorite(sectionFavoriteKey)) {
    await deleteFavorite(sectionFavoriteKey);
    showRemovedFromFavoritesToast();
  } else {
    await addFavorite(sectionFavoriteKey, prayersStore.getFavoriteType(sectionId));
    showAddedToFavoritesToast();
  }
};

const shareSection = (event: Event) => {
  if (!section.value || !canFavorite.value) return;
  const target =
    (event.currentTarget as HTMLElement | null) ??
    (event.target as HTMLElement | null)?.closest("a");
  if (!target) return;
  getComponent("sharePopover")?.open(
    { title: section.value.name, url: section.value.url },
    target,
    false
  );
};

const prayers = computed(() =>
  prayersStore.getItemsBySection(sectionId).map((p) => {
    const history = historyStore.getItem(getPrayerItemKey(p.id)) ?? {
      progress: 0,
      pages: 0,
    };
    return {
      progress: history.progress,
      pages: history.pages,
      ...p,
      lang: prayersStore.getItemLanguages(p),
    };
  })
);

const onPageBeforeIn = () => {
  isFirstPage.value = f7router.history.length <= 1;
};

const onResetItemProgress = (id: number) => {
  console.log("prayers page onResetItemProgress ", id);
  historyStore.resetProgress(getPrayerItemKey(id));
};

const onUndoResetItemProgress = () => {
  historyStore.undoResetProgress();
};

const f7SearchbarRef = useTemplateRef<Searchbar.Searchbar>("searchbar");

const toggleSearch = () => {
  if (f7SearchbarRef.value) {
    f7SearchbarRef.value.toggle();
  }
};

const searchQuery = ref("");

</script>
<style scoped lang="less">
.section-description {
  margin: 12px 0 0;
  font-size: var(--mobile-main-text-regular-b3);
  line-height: var(--mobile-main-text-regular-b3-line-height);
  color: var(--content-color-black-60);
}

:global(.dark) .section-description {
  color: var(--content-color-baige-60);
}
</style>
