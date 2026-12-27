<template>
  <f7-page ref="pageRef" name="valaam-article" class="valaam-article-page">
    <f7-navbar large transparent>
      <f7-nav-left :back-link="true" />
      <f7-nav-title sliding>{{ title }}</f7-nav-title>
      <f7-nav-title-large>{{ title }}</f7-nav-title-large>
    </f7-navbar>

    <div v-if="state === 'loading'" class="article-state">
      <f7-preloader />
    </div>

    <LoadErrorState
      v-else-if="state === 'error' || !article"
      :kind="errorKind"
      :offline-module="offlineModule"
      @retry="load"
    />

    <article v-else class="article-body">
      <div v-if="pictureSrc" class="article-cover">
        <img
          :src="pictureSrc"
          :srcset="pictureSrcset"
          sizes="100vw"
          :alt="title"
          decoding="async"
        />
      </div>
      <div class="article-content" v-html="articleHtml"></div>
    </article>
  </f7-page>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, shallowRef } from "vue";
import { f7 } from "framework7-vue";
import LoadErrorState from "@/components/LoadErrorState.vue";
import { buildSrcset, resolveImageUrl } from "@/components/calendar/dayFormat";
import { prepareArticleHtml } from "@/components/prayers/prepareArticleHtml";
import type { DownloadModuleId } from "@/services/download/types";
import { classifyLoadError, type LoadErrorKind } from "@/services/loadError";
import { usePrayersStore, type PrayerText } from "@/stores/prayers";

const { elementId, initialTitle, offlineModule } = defineProps<{
  elementId: number;
  initialTitle?: string;
  offlineModule?: DownloadModuleId | null;
}>();

const prayersStore = usePrayersStore();

const state = ref<"loading" | "loaded" | "error">("loading");
const errorKind = ref<LoadErrorKind>("server");
const article = shallowRef<PrayerText | null>(null);

const load = async () => {
  state.value = "loading";
  try {
    article.value = await prayersStore.getPrayerText(elementId);
    if (article.value) {
      state.value = "loaded";
    } else {
      errorKind.value = "server";
      state.value = "error";
    }
  } catch (err) {
    article.value = null;
    errorKind.value = classifyLoadError(err);
    state.value = "error";
  }
};
void load();

const title = computed(() => article.value?.name || initialTitle || "");

const pictureSrc = computed(() => resolveImageUrl(article.value?.picture ?? null));
const pictureSrcset = computed(() =>
  buildSrcset(
    article.value?.picture ?? null,
    article.value?.picture_2x ?? null,
    article.value?.picture_3x ?? null
  )
);

const articleHtml = computed(() => prepareArticleHtml(article.value?.text ?? ""));

const pageRef = ref<{ $el: HTMLElement } | null>(null);
let titleObserver: ResizeObserver | null = null;
let lastLargeTitleHeight = 0;

// Длинный заголовок переносится на несколько строк: синхронизируем высоту title-large
// с CSS-переменной и обработчиком схлопывания Framework7 (как на странице святого)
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
</script>

<style scoped lang="less">
.valaam-article-page {
  --article-text: var(--content-color-black-secondary);
  --article-heading: var(--content-color-black-primary);
  --article-accent: var(--brand-color-primary-accent-50);
  --article-divider: var(--content-color-black-20);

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

.dark .valaam-article-page {
  --article-text: var(--content-color-baige-90);
  --article-heading: var(--content-color-white-100);
  --article-accent: var(--brand-color-primary-accent-70);
  --article-divider: var(--content-color-baige-20);
}

.article-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 40px 24px;
  font-size: var(--mobile-main-text-regular-b3);
  text-align: center;
  color: var(--article-text);

  p {
    margin: 0;
  }
}

.article-body {
  padding: 12px 16px calc(32px + var(--f7-safe-area-bottom));
  font-family: var(--font-family);
  color: var(--article-text);
}

.article-cover {
  margin-bottom: 16px;
  border-radius: 12px;
  overflow: hidden;

  img {
    display: block;
    width: 100%;
    height: auto;
  }
}

.article-content {
  font-size: 17px;
  line-height: 1.45;
  overflow-wrap: break-word;
  hyphens: none;

  :deep(p) {
    margin: 0 0 14px 0;
  }

  :deep(p:last-child) {
    margin-bottom: 0;
  }

  :deep(img) {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 10px;
  }

  :deep(img:first-child + p) {
    margin-top: 0;
  }

  :deep(h2) {
    font-weight: 700;
    font-size: 1.2em;
    line-height: 1.33;
    color: var(--article-heading);
    margin: 22px 0 10px;
  }

  :deep(h2:first-child) {
    margin-top: 0;
  }

  :deep(h3) {
    font-weight: 700;
    font-size: 1.05em;
    line-height: 1.35;
    color: var(--article-heading);
    margin: 18px 0 8px;
  }

  :deep(a) {
    color: var(--article-accent);
    text-indent: 0;
    overflow-wrap: break-word;
  }

  :deep(.nowrap) {
    white-space: nowrap;
  }

  :deep(a > .icon) {
    color: var(--article-accent);
    margin-right: 7px;
    vertical-align: middle;
  }

  :deep(a > .icon.margin-left) {
    margin-right: 0;
    margin-left: 7px;
  }

  :deep(a.ext-border) {
    border-bottom: 1px solid rgba(161, 109, 79, 0.45); // Safari < 16.2 без color-mix
    @supports (color: color-mix(in srgb, red 50%, blue)) {
      border-bottom: 1px solid color-mix(in srgb, var(--article-accent) 45%, transparent);
    }
    position: relative;
    padding-bottom: 1px;
  }

  :deep(a.ext-border > .icon) {
    color: rgba(161, 109, 79, 0.75);
    @supports (color: color-mix(in srgb, red 50%, blue)) {
      color: color-mix(in srgb, var(--article-accent) 75%, transparent);
    }
    margin-left: 7px;
    margin-right: 0;
  }

  :deep(a.social) {
    display: inline-flex;
    align-items: center;
    justify-content: center;
    border: 1px solid var(--article-accent);
    color: var(--article-accent);
    width: 36px;
    height: 36px;
    vertical-align: middle;
    font-size: 18px;
    border-radius: 50%;
    text-decoration: none;
  }

  :deep(ul) {
    list-style: none;
    padding: 0;
    margin: 0 0 14px;
  }

  :deep(ul li) {
    padding-left: 21px;
    text-indent: -21px;
    padding-bottom: 0.75em;
  }

  :deep(ul li::before) {
    content: "•";
    font-size: 24px;
    padding-right: 12px;
    line-height: 10px;
    vertical-align: middle;
    color: var(--article-text);
  }

  :deep(ol) {
    list-style: none;
    counter-reset: article-counter;
    padding-left: 0;
    margin: 0 0 14px;
  }

  :deep(ol li) {
    counter-increment: article-counter;
    padding-bottom: 0.5em;
  }

  :deep(ol li::before) {
    content: counter(article-counter) ". ";
    float: left;
    margin-right: 5px;
  }

  :deep(hr) {
    margin: 1rem 0;
    border: 0;
    border-top: 1px solid var(--article-divider);
  }
}
</style>
