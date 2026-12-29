<template>
  <!-- Класс rites-page даёт переменные и стили карточки истории, общие со списком записок -->
  <f7-page
    ref="pageRef"
    name="rite-detail"
    class="rites-page"
    @page:afterin="onPageShown"
    @page:beforeout="isActive = false"
  >
    <f7-navbar no-hairline>
      <f7-nav-left back-link></f7-nav-left>
      <f7-nav-title>{{ title }}</f7-nav-title>
    </f7-navbar>

    <div class="history">
      <div v-if="isLoading" class="history-state" aria-busy="true">
        <f7-skeleton-block class="history-skeleton history-skeleton--card" effect="wave" />
      </div>

      <div v-else-if="notFound" class="history-state history-state--center">
        <p class="history-state__text">Записка не найдена</p>
      </div>

      <LoadErrorState
        v-else-if="errorKind"
        :kind="errorKind"
        :loading="isLoading"
        :auto-retry="isActive"
        @retry="load()"
      />

      <f7-list v-else-if="rite" class="history-list" no-hairlines no-hairlines-between>
        <template #list>
          <RitesHistoryItem :item="rite" @edit="openPopup('edit')" @copy="openPopup('copy')" />
        </template>
      </f7-list>
    </div>

    <RitePopup
      v-model:opened="popupOpened"
      :mode="popupMode"
      :item="rite"
      :resolve-source-el="findRiteCard"
      @saved="onRiteSaved"
    />
  </f7-page>
</template>

<script setup lang="ts">
import type { Router } from "framework7/types";
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import LoadErrorState from "@/components/LoadErrorState.vue";
import RitePopup, { type RitePopupMode } from "@/components/rites/RitePopup.vue";
import RitesHistoryItem from "@/components/rites/RitesHistoryItem.vue";
import { classifyLoadError, HttpError, type LoadErrorKind } from "@/services/loadError";
import { loadRiteByHash, type Rite } from "@/services/rites/ritesApi";
import { releaseStartupSync } from "@/services/startupSync";
import { useRitesCartStore } from "@/stores/ritesCart";

const { f7router, f7route } = defineProps<{
  f7router: Router.Router;
  f7route: Router.Route;
}>();

const store = useRitesCartStore();

const pageRef = ref<{ $el?: HTMLElement } | null>(null);
const rite = ref<Rite | null>(null);
const isLoading = ref(true);
const notFound = ref(false);
const errorKind = ref<LoadErrorKind | null>(null);
const isActive = ref(false);

const title = computed(() => (rite.value ? `Записка №${rite.value.number}` : "Записка"));

async function load(): Promise<void> {
  const hash = f7route.params.hash;
  if (!hash) {
    notFound.value = true;
    isLoading.value = false;
    return;
  }

  isLoading.value = true;
  notFound.value = false;
  errorKind.value = null;
  try {
    rite.value = await loadRiteByHash(hash);
  } catch (ex) {
    console.error("Не удалось загрузить записку по ссылке:", ex);
    if (ex instanceof HttpError && ex.status === 404) {
      notFound.value = true;
    } else {
      errorKind.value = classifyLoadError(ex);
    }
  } finally {
    isLoading.value = false;
  }
}

// Записка на экране: теперь грузим то, что отложили на старте
onMounted(() => void load().finally(releaseStartupSync));

// Страница показана: дальше список под ней загружается как обычно
function onPageShown(): void {
  isActive.value = true;
  store.detailOpening = false;
}

onBeforeUnmount(() => (store.detailOpening = false));

const popupOpened = ref(false);
const popupMode = ref<RitePopupMode>("edit");
/** Копия попала в корзину: после закрытия попапа возвращаемся к списку записок на вкладку «Корзина» */
let backAfterPopup = false;

function openPopup(mode: RitePopupMode): void {
  popupMode.value = mode;
  popupOpened.value = true;
}

function findRiteCard(): HTMLElement | null {
  const root = pageRef.value?.$el ?? document;
  return root.querySelector<HTMLElement>(".history-list [data-rite-id]");
}

function onRiteSaved(saved: Rite): void {
  if (popupMode.value === "edit") {
    rite.value = saved;
    return;
  }
  store.addItem(saved);
  store.setActiveTab("cart");
  backAfterPopup = true;
}

watch(popupOpened, (opened) => {
  if (opened || !backAfterPopup) return;
  backAfterPopup = false;
  f7router.back();
});
</script>
