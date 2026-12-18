<template>
  <f7-page ref="pageRef" name="saint" class="saint-page">
    <f7-navbar large transparent>
      <f7-nav-left :back-link="true" />
      <f7-nav-title sliding>{{ title }}</f7-nav-title>
      <f7-nav-right>
        <f7-link icon-only @click="toggleFavorite">
          <SvgIcon
            :icon="isSaintFavorite ? 'favorite-filled' : 'favorite'"
            :color="navIconColor"
            :size="24"
          />
        </f7-link>
        <f7-link icon-only aria-label="Поделиться" @click="shareSaint">
          <SvgIcon icon="share" :color="navIconColor" :size="24" />
        </f7-link>
      </f7-nav-right>
      <f7-nav-title-large>{{ title }}</f7-nav-title-large>
    </f7-navbar>

    <div v-if="state === 'loading'" class="saint-state">
      <f7-preloader />
    </div>

    <LoadErrorState
      v-else-if="state === 'error' || !details"
      :kind="errorKind"
      offline-module="saints"
      @retry="load"
    />

    <div v-else class="saint-content">
      <section v-if="pictureSrc || lifePreview" class="saint-card saint-life-card">
        <div v-if="pictureSrc" class="saint-photo" :class="{ 'is-loaded': isPictureLoaded }">
          <img
            v-if="!isPictureError"
            ref="bgImgRef"
            class="saint-photo-bg"
            :src="pictureSrc"
            :srcset="pictureSrcset"
            sizes="100vw"
            alt=""
            aria-hidden="true"
            @load="onPictureLoad"
            @error="onPictureError"
          />
          <img
            v-if="loadedPictureSrc"
            class="saint-photo-fg"
            :src="loadedPictureSrc"
            :alt="details.name"
          />
        </div>

        <div v-if="lifePreview" class="saint-life">
          <h2 class="saint-section-title">Житие</h2>
          <f7-list dividers no-hairlines class="saint-list">
            <f7-list-item :title="details.name" :link="lifeUrl" />
          </f7-list>
          <a class="saint-life-preview" :href="lifeUrl">{{ lifePreview }}</a>
        </div>
      </section>

      <section v-for="section in sections" :key="section.key" class="saint-card saint-section">
        <div class="saint-section-head">
          <h2 class="saint-section-title">{{ section.title }}</h2>
          <p v-if="section.kind === 'links' && section.subtitle" class="saint-section-subtitle">
            {{ section.subtitle }}
          </p>
        </div>

        <CollapsibleList v-if="section.kind === 'memo'" class="saint-list" :items="section.days">
          <template #item="{ item: memoDay }">
            <f7-list-item
              class="saint-memo-day"
              :link="`/days/${memoDay.code}`"
              :title="memoDay.label"
              :footer="memoDay.description || undefined"
            >
              <template v-if="memoDay.isRelative" #header>
                <span class="saint-memo-tag">Переходящая</span>
              </template>
            </f7-list-item>
          </template>
        </CollapsibleList>

        <f7-list v-else dividers no-hairlines class="saint-list">
          <f7-list-item
            v-for="row in section.rows"
            :key="row.id"
            :link="row.url"
            :title="section.key === 'services' ? undefined : row.title"
            :header="row.header ?? undefined"
          >
            <template v-if="section.key === 'services'" #title>
              <span class="saint-service-title">{{ row.title }}</span>
            </template>
          </f7-list-item>
        </f7-list>
      </section>
    </div>
  </f7-page>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef, watch } from "vue";
import { f7 } from "framework7-vue";
import CollapsibleList from "@/components/CollapsibleList.vue";
import LoadErrorState from "@/components/LoadErrorState.vue";
import SvgIcon from "@/components/SvgIcon.vue";
import { buildSrcset, htmlToText, resolveImageUrl } from "@/components/calendar/dayFormat";
import { buildMemoDay, getServiceDateLabel, type SaintMemoDay } from "@/components/saint/memoDays";
import { getSaintLifeUrl } from "@/components/saint/saintText";
import { useInfoToast } from "@/composables/useInfoToast";
import { useTheme } from "@/composables/useTheme";
import { getSaintKey } from "@/js/itemKey";
import type { LoadErrorKind } from "@/services/loadError";
import { useComponentsStore } from "@/stores/components";
import { useFavoritesStore } from "@/stores/favorites";
import { usePrayersStore } from "@/stores/prayers";
import { useSaintsStore, type SaintDetails } from "@/stores/saints";

interface LinkRow {
  id: number;
  title: string;
  url: string;
  /** Подпись над названием (например, дата службы) */
  header?: string | null;
}

type Section =
  | { kind: "memo"; key: string; title: string; days: SaintMemoDay[] }
  | { kind: "links"; key: string; title: string; subtitle?: string; rows: LinkRow[] };

const { id } = defineProps<{
  id?: string;
}>();

const saintId = Number(id);

const saintsStore = useSaintsStore();
const prayersStore = usePrayersStore();
const { addFavorite, deleteFavorite, isFavorite } = useFavoritesStore();
const { getComponent } = useComponentsStore();
const { isDarkMode } = useTheme();

const navIconColor = computed(() => (isDarkMode.value ? "baige-90" : "black-primary"));
const saintFavoriteKey = getSaintKey(saintId);
const isSaintFavorite = computed(() => isFavorite(saintFavoriteKey));

const { showInfoToast: showAddedToFavoritesToast } = useInfoToast({
  text: "Добавлено в избранное",
});
const { showInfoToast: showRemovedFromFavoritesToast } = useInfoToast({
  text: "Удалено из избранного",
});

const toggleFavorite = async () => {
  if (!Number.isFinite(saintId)) return;
  if (isFavorite(saintFavoriteKey)) {
    await deleteFavorite(saintFavoriteKey);
    showRemovedFromFavoritesToast();
  } else {
    await addFavorite(saintFavoriteKey, "saints");
    showAddedToFavoritesToast();
  }
};

const shareSaint = (event: Event) => {
  if (!Number.isFinite(saintId)) return;
  const target =
    (event.currentTarget as HTMLElement | null) ??
    (event.target as HTMLElement | null)?.closest("a");
  if (!target) return;
  getComponent("sharePopover")?.open(
    { title: title.value, url: `/saints/${saintId}` },
    target,
    false
  );
};

const state = ref<"loading" | "loaded" | "error">("loading");
const errorKind = ref<LoadErrorKind>("server");
const details = shallowRef<SaintDetails | null>(null);

// Данные читаются из БД (если святой скачан для офлайна), иначе по сети - см. getSaintDetails
const load = async () => {
  state.value = "loading";
  details.value = await saintsStore.getSaintDetails(saintId);
  if (details.value) {
    state.value = "loaded";
  } else {
    errorKind.value = saintsStore.getSaintErrorKind(saintId);
    state.value = "error";
  }
};
void load();

// Имя показываем сразу из индекса святых, пока не загрузилась карточка
const title = computed(
  () => details.value?.name ?? saintsStore.getSaintById(saintId)?.name ?? ""
);

const pageRef = ref<{ $el: HTMLElement } | null>(null);
let titleObserver: ResizeObserver | null = null;
let lastLargeTitleHeight = 0;

// Длинное имя святого переносится на несколько строк: синхронизируем высоту title-large
// с CSS-переменной и обработчиком схлопывания Framework7
const syncLargeTitleHeight = () => {
  const pageEl = pageRef.value?.$el;
  const navbarEl = pageEl?.querySelector<HTMLElement>(".navbar");
  const titleLargeEl = navbarEl?.querySelector<HTMLElement>(".title-large");
  if (!pageEl || !navbarEl || !titleLargeEl) return;

  const height = Math.ceil(titleLargeEl.offsetHeight);
  if (!height || height === lastLargeTitleHeight) return;

  lastLargeTitleHeight = height;
  pageEl.style.setProperty("--f7-navbar-large-title-height", `${height}px`);

  const f7Page = pageEl as HTMLElement & { f7DetachNavbarScrollHandlers?: () => void };
  if (f7Page.f7DetachNavbarScrollHandlers) {
    f7Page.f7DetachNavbarScrollHandlers();
    (
      f7.navbar as unknown as {
        initNavbarOnScroll?: (
          page: HTMLElement,
          navbar: HTMLElement,
          needHide: boolean,
          needCollapse: boolean,
          needTransparent: boolean
        ) => void;
      }
    ).initNavbarOnScroll?.(pageEl, navbarEl, false, true, false);
  }
};

onMounted(() => {
  syncLargeTitleHeight();
  const titleLargeEl = pageRef.value?.$el?.querySelector<HTMLElement>(".navbar .title-large");
  if (titleLargeEl && typeof ResizeObserver !== "undefined") {
    titleObserver = new ResizeObserver(syncLargeTitleHeight);
    titleObserver.observe(titleLargeEl);
  }
});

onBeforeUnmount(() => {
  titleObserver?.disconnect();
  titleObserver = null;
});

const pictureSrc = computed(() => resolveImageUrl(details.value?.picture ?? null));
const pictureSrcset = computed(() =>
  buildSrcset(
    details.value?.picture ?? null,
    details.value?.picture2x ?? null,
    details.value?.picture3x ?? null
  )
);

const bgImgRef = ref<HTMLImageElement | null>(null);
const pictureState = ref<"loading" | "loaded" | "error">("loading");
const loadedPictureSrc = ref<string | null>(null);
const isPictureLoaded = computed(() => pictureState.value === "loaded");
const isPictureError = computed(() => pictureState.value === "error");

const applyLoadedImage = (img: HTMLImageElement) => {
  if (img.naturalWidth === 0) {
    pictureState.value = "error";
    loadedPictureSrc.value = null;
    return;
  }
  loadedPictureSrc.value = img.currentSrc || pictureSrc.value;
  pictureState.value = "loaded";
};

const onPictureLoad = (event: Event) => {
  const img = event.target as HTMLImageElement | null;
  if (img) applyLoadedImage(img);
};

const onPictureError = () => {
  pictureState.value = "error";
  loadedPictureSrc.value = null;
};

watch(pictureSrc, () => {
  pictureState.value = "loading";
  loadedPictureSrc.value = null;
});

watch(bgImgRef, (img) => {
  if (img?.complete && img.naturalWidth > 0) {
    applyLoadedImage(img);
  }
});

const lifeUrl = getSaintLifeUrl(saintId);
const lifePreview = computed(() => htmlToText(details.value?.life ?? ""));

/** Молитвы/каноны/службы - листовые элементы индекса молитв, их ссылки и названия берём оттуда */
const toRows = (ids: number[], getHeader?: (id: number) => string | null): LinkRow[] =>
  ids.flatMap((prayerId) => {
    const item = prayersStore.getItemById(prayerId);
    if (!item) return [];
    return [{ id: prayerId, title: item.name, url: item.url, header: getHeader?.(prayerId) }];
  });

// Шаблон даты службы (J0223, E+23 и т.д.) хранится на самом элементе или на его родительском разделе
const getServiceHeader = (serviceId: number, today: Date): string | null => {
  const service = prayersStore.getItemById(serviceId);
  if (!service) return null;
  const parent = service.parent != null ? prayersStore.getItemById(service.parent) : undefined;
  return getServiceDateLabel(service.code || parent?.code, today);
};

const sections = computed<Section[]>(() => {
  const saint = details.value;
  if (!saint) return [];

  const today = new Date();
  const memoDays = saint.memoDays.flatMap((memo) => buildMemoDay(memo, today) ?? []);

  const result: Section[] = [
    {
      kind: "links",
      key: "hagiography",
      title: "Четьи-Минеи",
      subtitle: "в изложении свт. Димитрия (Ростовского)",
      rows: toRows(saint.hagiographyIds),
    },
    { kind: "memo", key: "memo", title: "Дни памяти", days: memoDays },
    {
      kind: "links",
      key: "prayers",
      title: "Молитвы",
      rows:
        saint.prayerId == null
          ? []
          : toRows([saint.prayerId]).map((row) => ({
              ...row,
              title: "Тропари, кондаки, молитвы, величание",
            })),
    },
    { kind: "links", key: "akathists", title: "Акафисты", rows: toRows(saint.akathistIds) },
    { kind: "links", key: "canons", title: "Каноны", rows: toRows(saint.canonIds) },
    {
      kind: "links",
      key: "services",
      title: "Службы",
      rows: toRows(saint.mineaIds, (id) => getServiceHeader(id, today)),
    },
  ];

  return result.filter((section) =>
    section.kind === "memo" ? section.days.length > 0 : section.rows.length > 0
  );
});
</script>

<style scoped lang="less">
.saint-page {
  --saint-card-bg: var(--content-color-white-100);
  --saint-photo-bg: var(--content-color-black-5);
  --saint-section-bg: var(--content-color-black-5);
  --saint-title: var(--content-color-black-primary);
  --saint-text: var(--content-color-black-secondary);
  --saint-muted: var(--content-color-black-60);
  --saint-subtle: var(--content-color-black-40);
  --saint-line: var(--content-color-black-10);

  :deep(.navbar .title-large) {
    height: auto;
    min-height: 54px;
    white-space: normal;
  }

  :deep(.navbar .title-large-text) {
    white-space: normal;
    text-overflow: clip;
    padding-bottom: 12px;
  }
}

.dark .saint-page {
  --saint-card-bg: var(--content-color-baige-10);
  --saint-photo-bg: var(--content-color-baige-5);
  --saint-section-bg: var(--content-color-baige-5);
  --saint-title: var(--content-color-baige-90);
  --saint-text: var(--content-color-baige-90);
  --saint-muted: var(--content-color-baige-60);
  --saint-subtle: var(--content-color-baige-40);
  --saint-line: var(--content-color-baige-10);
}

.saint-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 40px 24px;
  font-family: var(--font-family);
  font-size: var(--mobile-main-text-regular-b3);
  text-align: center;
  color: var(--saint-text);

  p {
    margin: 0;
  }
}

.saint-content {
  display: flex;
  flex-direction: column;
  gap: 20px;
  padding: 15px 15px 40px;
  font-family: var(--font-family);
}

.saint-card {
  border-radius: 16px;
  background: var(--saint-section-bg);
  overflow: hidden;
}

.saint-life-card {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding-bottom: 12px;
  background: var(--saint-card-bg);
}

.saint-photo {
  position: relative;
  flex-shrink: 0;
  aspect-ratio: 327 / 465;
  overflow: hidden;
  border-radius: 16px;
  background: var(--saint-photo-bg);

  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
}

.saint-photo-bg {
  object-fit: cover;
  filter: blur(38px);
  opacity: 0;
}

.saint-photo.is-loaded .saint-photo-bg {
  opacity: 1;
}

.saint-photo-fg {
  object-fit: scale-down;
}

.saint-life {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 12px 14px;
}

.saint-life-preview {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
  font-size: var(--mobile-main-text-regular-b3);
  line-height: var(--mobile-main-text-regular-b3-line-height);
  color: var(--saint-muted);
  text-decoration: none;
}

.saint-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
}

.saint-section-head {
  display: flex;
  flex-direction: column;
  gap: 2px;
}

.saint-section-title {
  margin: 0;
  font-size: var(--mobile-main-text-bold-b1);
  font-weight: 700;
  line-height: var(--mobile-main-text-bold-b1-line-height);
  color: var(--saint-title);
}

.saint-section-subtitle {
  margin: 0;
  font-size: var(--mobile-main-text-regular-b3);
  line-height: var(--mobile-main-text-regular-b3-line-height);
  color: var(--saint-subtle);
}

// Строки списков - f7-list-item, настраиваем их переменными Framework7
.saint-list {
  --f7-list-margin-vertical: 0;
  --f7-list-bg-color: transparent;
  // С единицей измерения: значение используется внутри calc()
  --f7-list-item-padding-horizontal: 0px;
  --f7-list-item-padding-vertical: 6px;
  --f7-list-item-min-height: 36px;
  --f7-list-item-border-color: var(--saint-line);
  --f7-list-chevron-icon-color: var(--saint-subtle);
  --f7-list-item-title-font-size: var(--mobile-main-text-regular-b2);
  --f7-list-item-title-line-height: var(--mobile-main-text-regular-b2-line-height);
  --f7-list-item-title-text-color: var(--saint-text);
  --f7-list-item-header-text-color: var(--saint-muted);
  --f7-list-item-header-font-size: var(--mobile-main-text-regular-b3);
  --f7-list-item-header-line-height: var(--mobile-main-text-regular-b3-line-height);
  --f7-list-item-footer-text-color: var(--saint-text);
  --f7-list-item-footer-font-size: var(--mobile-main-text-regular-b3);
  --f7-list-item-footer-line-height: var(--mobile-main-text-regular-b3-line-height);

  --collapsible-list-toggle-color: var(--saint-text);

  // Названия и описания длинные: переносим строки, а не обрезаем
  :deep(.item-title),
  :deep(.item-header),
  :deep(.item-footer) {
    white-space: normal;
  }
}

.saint-service-title {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 3;
  line-clamp: 3;
  overflow: hidden;
}

.saint-memo-tag {
  display: inline-block;
  margin-bottom: 4px;
  padding: 3px 6px 2px;
  border: 1px solid var(--saint-subtle);
  border-radius: 4px;
  color: var(--saint-muted);
}
</style>
