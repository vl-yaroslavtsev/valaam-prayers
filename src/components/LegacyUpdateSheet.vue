<template>
  <f7-sheet
    v-model:opened="opened"
    class="legacy-update-sheet"
    bottom
    backdrop
    close-by-backdrop-click
    swipe-to-close
    swipe-handler=".swipe-handler"
    @sheet:closed="onSheetClosed"
  >
    <div class="swipe-handler"></div>
    <div class="legacy-update-sheet__body">
      <h2 class="legacy-update-sheet__title">Приложение «Валаам» обновилось</h2>
      <p class="legacy-update-sheet__lead">
        Мы полностью переработали приложение для ежедневной молитвы и чтения. Ваши избранные тексты, прогресс чтения и настройки бережно перенесены.
      </p>

      <ul class="legacy-update-sheet__list">
        <li>
          <strong>«Сейчас читаю» и умное Избранное</strong> — недочитанные тексты всегда сверху на главном экране, а в избранное теперь можно добавлять молитвы, книги, святых, чтения дня, притчи и указания с фильтрами по категориям.
        </li>
        <li>
          <strong>Молитвослов, Библия и книги</strong> — тексты на церковнославянском и русском языках, богослужебные книги и духовная литература в удобном режиме электронной книги с закладками и поиском.
        </li>
        <li>
          <strong>Православный календарь</strong> — праздники, посты, жития святых, Евангельские чтения, богослужебные указания и душеполезное слово на каждый день.
        </li>
        <li>
          <strong>Виджеты и напоминания</strong> — виджет календаря на экран телефона и напоминания о праздниках, постах и молитвенном правиле.
        </li>
        <li>
          <strong>Доступ без интернета</strong> — основной молитвослов и календарь работают сразу офлайн, остальные разделы можно скачать в настройках.
        </li>
        <li>
          <strong>Записки в монастырь</strong> — подача поминовений о здравии и об упокоении с историей поданных записок.
        </li>
      </ul>

      <div class="legacy-update-sheet__tour-card">
        <h3 class="legacy-update-sheet__tour-title">Куда делся 3D-тур?</h3>
        <p class="legacy-update-sheet__tour-text">
          Виртуальный 3D-тур больше не входит в приложение, но все его панорамы сохранены на
          <a
            class="external"
            href="https://yandex.ru/maps/-/CXsSa4~q"
            target="_blank"
            rel="noopener noreferrer"
          >Яндекс Картах</a>. Материалы об обители доступны в разделе
          <a
            href="#"
            class="legacy-update-sheet__inline-link"
            @click.prevent.stop="openAboutMonastery"
          >«О монастыре»</a>
          и на сайте
          <a
            class="external"
            href="https://valaam.ru/"
            target="_blank"
            rel="noopener noreferrer"
          >valaam.ru</a>.
        </p>
      </div>

      <p class="legacy-update-sheet__more">
        Подробнее обо всех возможностях — на странице
        <a
          href="#"
          class="legacy-update-sheet__inline-link"
          @click.prevent.stop="openAboutApp"
        >«О приложении»</a>.
      </p>
    </div>

    <div class="legacy-update-sheet__footer">
      <f7-button fill large class="legacy-update-sheet__btn" @click="close">
        Понятно
      </f7-button>
    </div>
  </f7-sheet>
</template>

<script setup lang="ts">
import { ref, watch } from "vue";
import { f7 } from "framework7-vue";
import { navigateWhenReady } from "@/js/viewsManager";
import { ABOUT_APP_ELEMENT_ID, VALAAM_SECTION_ID } from "@/stores/prayers";
import { useSettingsStore } from "@/stores/settings";

const props = defineProps<{
  ready: boolean;
}>();

const settingsStore = useSettingsStore();
const opened = ref(false);

watch(
  [() => props.ready, () => settingsStore.shouldShowLegacyUpdateNotice],
  ([isReady, shouldShow]) => {
    if (isReady && shouldShow && !opened.value) {
      opened.value = true;
    }
  },
  { immediate: true }
);

function close(): void {
  opened.value = false;
}

function navigateInternal(path: string): void {
  opened.value = false;
  const router = f7.views?.current?.router;
  if (router) {
    navigateWhenReady(router, path);
  }
}

function openAboutMonastery(): void {
  navigateInternal(`/prayers/${VALAAM_SECTION_ID}`);
}

function openAboutApp(): void {
  navigateInternal(`/prayers/text/${ABOUT_APP_ELEMENT_ID}`);
}

function onSheetClosed(): void {
  settingsStore.markLegacyUpdateNoticeSeen();
}
</script>

<style lang="less">
.legacy-update-sheet {
  --f7-sheet-height: auto;
  --legacy-sheet-bg: var(--content-color-baige-100);
  --legacy-sheet-text: var(--content-color-black-primary);
  --legacy-sheet-muted: var(--content-color-black-secondary);
  --legacy-sheet-card-bg: var(--brand-color-secondary-accent);
  --legacy-sheet-link: var(--brand-color-primary-accent-50);
  --legacy-sheet-divider: var(--content-color-black-10);
  --f7-sheet-bg-color: var(--legacy-sheet-bg);

  background: var(--legacy-sheet-bg);
  color: var(--legacy-sheet-text);
  border-radius: 16px 16px 0 0;
  overflow: hidden;

  &.sheet-modal {
    max-height: 85%;
  }

  .sheet-modal-inner {
    display: flex;
    flex-direction: column;
    height: auto;
    max-height: inherit;
    min-height: 0;
  }

  &__body {
    box-sizing: border-box;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    padding: 32px 20px 16px;
    font-size: 15px;
    line-height: 1.4;
  }

  &__title {
    margin: 0 0 10px;
    font-family: var(--font3), serif;
    font-size: 24px;
    line-height: 28px;
    font-weight: 400;
    color: var(--legacy-sheet-text);
  }

  &__lead {
    margin: 0 0 14px;
    color: var(--legacy-sheet-muted);
  }

  &__list {
    margin: 0 0 16px;
    padding-left: 18px;
    color: var(--legacy-sheet-muted);

    li {
      margin-bottom: 8px;

      &:last-child {
        margin-bottom: 0;
      }

      strong {
        color: var(--legacy-sheet-text);
      }
    }
  }

  &__tour-card {
    padding: 12px 14px;
    border-radius: 12px;
    background: var(--legacy-sheet-card-bg);
  }

  &__tour-title {
    margin: 0 0 6px;
    font-size: 16px;
    line-height: 20px;
    font-weight: 700;
    color: var(--legacy-sheet-text);
  }

  &__tour-text {
    margin: 0;
    font-size: 14px;
    line-height: 1.4;
    color: var(--legacy-sheet-muted);

    a {
      color: var(--legacy-sheet-link);
      text-decoration: underline;
      text-underline-offset: 0.15em;
    }
  }

  &__more {
    margin: 14px 0 0;
    font-size: 14px;
    line-height: 1.4;
    color: var(--legacy-sheet-muted);
  }

  &__inline-link {
    color: var(--legacy-sheet-link);
    text-decoration: underline;
    text-underline-offset: 0.15em;
  }

  &__footer {
    display: flex;
    flex-direction: column;
    padding: 12px 20px calc(16px + var(--f7-safe-area-bottom));
    border-top: 1px solid var(--legacy-sheet-divider);
    background: var(--legacy-sheet-bg);
  }

  &__btn {
    width: 100%;
  }
}

.dark .legacy-update-sheet {
  --legacy-sheet-bg: var(--content-color-black-primary);
  --legacy-sheet-text: var(--content-color-baige-90);
  --legacy-sheet-muted: var(--content-color-baige-60);
  --legacy-sheet-card-bg: var(--content-color-baige-5-no-opacity);
  --legacy-sheet-link: var(--brand-color-primary-accent-70);
  --legacy-sheet-divider: var(--content-color-baige-10);
}
</style>
