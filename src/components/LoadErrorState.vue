<template>
  <div
    ref="rootRef"
    class="load-error"
    :class="{
      'load-error--compact': compact,
      'load-error--dark': effectiveDark,
      'load-error--light': !effectiveDark,
    }"
    role="alert"
  >
    <SvgIcon
      class="load-error__icon"
      :icon="iconName"
      :size="compact ? 28 : 40"
      :color="iconColor"
    />

    <div class="load-error__copy">
      <p class="load-error__title">{{ title }}</p>
      <p class="load-error__description">{{ description }}</p>
    </div>

    <f7-button
      outline
      :small="compact"
      class="load-error__retry"
      :preloader="loading"
      :loading="loading"
      :disabled="loading"
      @click="emit('retry')"
    >
      Повторить
    </f7-button>

    <p v-if="showOfflineHint" class="load-error__hint">
      Чтобы открывать раздел «{{ moduleLabel }}» без сети, скачайте его при подключении к интернету
      в разделе
      <a class="load-error__link link" :href="offlineSettingsHref"
        >Настройки → Доступ без интернета</a
      >
    </p>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import SvgIcon from "@/components/SvgIcon.vue";
import { useTheme } from "@/composables/useTheme";
import { onNetworkChange } from "@/services/download/network";
import type { DownloadModuleId } from "@/services/download/types";
import { getOfflineModuleLabel, type LoadErrorKind } from "@/services/loadError";
import { useDownloadsStore } from "@/stores/downloads";
import type { IconName } from "@/types/icon-name";

const props = withDefaults(
  defineProps<{
    kind: LoadErrorKind;
    offlineModule?: DownloadModuleId | null;
    loading?: boolean;
    compact?: boolean;
    autoRetry?: boolean;
    /** Переопределение светлой/тёмной поверхности (например, для тем читалки или светлого бланка записки) */
    dark?: boolean;
  }>(),
  {
    offlineModule: null,
    loading: false,
    compact: false,
    autoRetry: true,
    dark: undefined,
  }
);

const emit = defineEmits<{
  retry: [];
}>();

const { isDarkMode } = useTheme();
const downloadsStore = useDownloadsStore();

const rootRef = ref<HTMLElement | null>(null);
const effectiveDark = computed(() => props.dark ?? isDarkMode.value);

const iconName = computed<IconName>(() => (props.kind === "offline" ? "cloud-off" : "info"));
const iconColor = computed(() => (effectiveDark.value ? "baige-60" : "black-40"));

const title = computed(() =>
  props.kind === "offline" ? "Нет подключения к интернету" : "Не удалось загрузить данные"
);

const description = computed(() =>
  props.kind === "offline"
    ? "Проверьте подключение к сети и попробуйте снова"
    : "Произошла ошибка сервера. Попробуйте ещё раз позже"
);

// null — статус ещё не проверен (не мигаем подсказкой, если модуль уже скачан)
const moduleDownloaded = ref<boolean | null>(null);
let checkToken = 0;

watch(
  [() => props.kind, () => props.offlineModule],
  async ([kind, moduleId]) => {
    const token = ++checkToken;
    if (kind !== "offline" || !moduleId) {
      moduleDownloaded.value = null;
      return;
    }
    try {
      const downloaded = await downloadsStore.isDownloaded(moduleId);
      if (token === checkToken) {
        moduleDownloaded.value = downloaded;
      }
    } catch {
      if (token === checkToken) {
        moduleDownloaded.value = false;
      }
    }
  },
  { immediate: true }
);

const showOfflineHint = computed(
  () => props.kind === "offline" && props.offlineModule != null && moduleDownloaded.value === false
);

const moduleLabel = computed(() =>
  props.offlineModule ? getOfflineModuleLabel(props.offlineModule) : ""
);

const offlineSettingsHref = computed(() =>
  props.offlineModule
    ? `/settings/offline/?highlight=${encodeURIComponent(props.offlineModule)}`
    : "/settings/offline/"
);

let stopNetworkWatch: (() => void) | null = null;

const isVisible = () => {
  const el = rootRef.value;
  if (!el || !el.isConnected || el.getClientRects().length === 0) return false;
  return !el.closest(".page-previous, .page-next");
};

onMounted(() => {
  stopNetworkWatch = onNetworkChange((online) => {
    if (!online || props.kind !== "offline" || !props.autoRetry || props.loading) return;
    if (!isVisible()) return;
    emit("retry");
  });
});

onBeforeUnmount(() => {
  stopNetworkWatch?.();
  stopNetworkWatch = null;
});
</script>

<style scoped lang="less">
.load-error {
  --load-error-title: var(--content-color-black-primary);
  --load-error-text: var(--content-color-black-60);
  --load-error-hint-bg: var(--content-color-black-5);
  --load-error-accent: var(--brand-color-primary-accent-50);
  --load-error-btn-color: var(--content-color-black-primary);

  box-sizing: border-box;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 14px;
  width: 100%;
  max-width: 360px;
  margin: 0 auto;
  padding: 40px 24px;
  font-family: var(--font-family);
  text-align: center;

  &--dark {
    --load-error-title: var(--content-color-baige-90);
    --load-error-text: var(--content-color-baige-60);
    --load-error-hint-bg: var(--content-color-baige-5);
    --load-error-accent: var(--brand-color-primary-accent-70);
    --load-error-btn-color: var(--content-color-baige-90);
  }

  &--compact {
    gap: 10px;
    padding: 20px 16px;
  }

  &__icon {
    flex-shrink: 0;
  }

  &__copy {
    display: flex;
    flex-direction: column;
    gap: 6px;
  }

  &__title {
    margin: 0;
    font-size: var(--mobile-main-text-bold-b2);
    font-weight: 700;
    line-height: var(--mobile-main-text-bold-b2-line-height);
    color: var(--load-error-title);
  }

  &__description {
    margin: 0;
    font-size: var(--mobile-main-text-regular-b3);
    line-height: var(--mobile-main-text-regular-b3-line-height);
    color: var(--load-error-text);
  }

  &__retry {
    --f7-button-border-color: var(--load-error-btn-color);
    --f7-button-text-color: var(--load-error-btn-color);

    min-width: 148px;
    margin-top: 2px;
  }

  &__hint {
    margin: 6px 0 0;
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--load-error-hint-bg);
    font-size: var(--mobile-main-text-regular-b3);
    line-height: var(--mobile-main-text-regular-b3-line-height);
    color: var(--load-error-text);
  }

  &__link.link {
    display: inline;
    height: auto;
    padding: 0;
    line-height: inherit;
    font-weight: 500;
    color: var(--load-error-accent);
    text-decoration: underline;
    text-underline-offset: 2px;
  }
}
</style>
