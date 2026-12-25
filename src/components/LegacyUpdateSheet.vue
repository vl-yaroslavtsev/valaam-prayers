<template>
  <f7-popup
    v-model:opened="opened"
    class="legacy-update-popup"
    @popup:closed="onPopupClosed"
  >
    <div class="legacy-update-popup__shell">
      <div class="legacy-update-popup__topbar">
        <button
          v-if="!isLastSlide"
          type="button"
          class="legacy-update-popup__skip"
          @click="close"
        >
          Пропустить
        </button>
      </div>

      <swiper-container
        ref="swiperRef"
        class="legacy-update-popup__swiper"
        :slides-per-view="1"
        :speed="320"
        :resistance-ratio="0.6"
        @swiperslidechange="onSlideChange"
      >
        <!-- Экран 1: Приветствие и перенос данных -->
        <swiper-slide class="legacy-update-popup__slide">
          <div class="legacy-update-popup__slide-inner legacy-update-popup__slide-inner--welcome">
            <div class="legacy-update-popup__hero">
              <div class="legacy-update-popup__logo-badge">
                <SvgIcon icon="valaam-logo" :size="44" color="white" />
              </div>
              <h2 class="legacy-update-popup__title">Приложение «Валаам» обновилось</h2>
              <p class="legacy-update-popup__lead">
                Мы полностью переработали приложение для ежедневной молитвы и чтения — со светлой и тёмной темой оформления.
              </p>
            </div>

            <div class="legacy-update-popup__card legacy-update-popup__migrated">
              <div class="legacy-update-popup__card-heading">Ваши данные бережно перенесены</div>
              <ul class="legacy-update-popup__checks">
                <li>
                  <span class="legacy-update-popup__check-mark" aria-hidden="true">✓</span>
                  <span>Избранные молитвы и книги</span>
                </li>
                <li>
                  <span class="legacy-update-popup__check-mark" aria-hidden="true">✓</span>
                  <span>Прогресс чтения</span>
                </li>
                <li>
                  <span class="legacy-update-popup__check-mark" aria-hidden="true">✓</span>
                  <span>Шрифты, тема и e-mail для записок</span>
                </li>
              </ul>
            </div>
          </div>
        </swiper-slide>

        <!-- Экран 2: «Сейчас читаю», умное Избранное и читалка -->
        <swiper-slide class="legacy-update-popup__slide">
          <div class="legacy-update-popup__slide-inner">
            <div class="legacy-update-popup__header">
              <h2 class="legacy-update-popup__title">«Сейчас читаю» и умное Избранное</h2>
              <p class="legacy-update-popup__lead">
                Молитвослов, Библия и книги на церковнославянском и русском — как в электронной книге: с горизонтальным листанием, закладками, поиском и настраиваемыми темами для чтения (кремовая, сепия и др.).
              </p>
            </div>

            <div class="legacy-update-popup__showcase">
              <div class="legacy-update-popup__section-label">Сейчас читаю</div>
              <div class="legacy-update-popup__history-row" aria-hidden="true">
                <div class="legacy-update-popup__history-card">
                  <div class="legacy-update-popup__history-top">
                    <div class="legacy-update-popup__history-path">
                      Молитвослов
                    </div>
                    <div class="legacy-update-popup__history-name">Молитвы утренние</div>
                    <div class="legacy-update-popup__history-info">Страница 5 из 12</div>
                  </div>
                  <div class="legacy-update-popup__history-date">Сегодня, 08:15</div>
                </div>

                <div class="legacy-update-popup__history-card legacy-update-popup__history-card--peek">
                  <div class="legacy-update-popup__history-top">
                    <div class="legacy-update-popup__history-path">
                      Библия<span class="legacy-update-popup__path-dot"></span>Новый Завет
                    </div>
                    <div class="legacy-update-popup__history-name">Евангелие от Матфея</div>
                    <div class="legacy-update-popup__history-info">Прочитано 34%</div>
                  </div>
                  <div class="legacy-update-popup__history-date">Вчера</div>
                </div>
              </div>

              <div class="legacy-update-popup__section-label">Избранное</div>
              <div class="legacy-update-popup__chips-row" aria-hidden="true">
                <span class="legacy-update-popup__chip legacy-update-popup__chip--active">Все</span>
                <span class="legacy-update-popup__chip">Молитвы</span>
                <span class="legacy-update-popup__chip">Книги</span>
                <span class="legacy-update-popup__chip">Святые</span>
                <span class="legacy-update-popup__chip">Чтения</span>
              </div>
            </div>
          </div>
        </swiper-slide>

        <!-- Экран 3: Виджет, напоминания, офлайн и записки -->
        <swiper-slide class="legacy-update-popup__slide">
          <div class="legacy-update-popup__slide-inner">
            <div class="legacy-update-popup__header legacy-update-popup__header--compact">
              <h2 class="legacy-update-popup__title">Виджет, напоминания и записки</h2>
            </div>

            <div class="legacy-update-popup__widget-block">
              <img
                class="legacy-update-popup__widget-img"
                :src="widgetPreviewSrc"
                alt="Виджет календаря «Валаам»"
              />
              <p class="legacy-update-popup__widget-caption">
                Виджет дня в трёх размерах — с иконой, постом и листанием дат прямо на экране телефона.
              </p>
            </div>

            <div class="legacy-update-popup__features">
              <div class="legacy-update-popup__feature-card">
                <div class="legacy-update-popup__feature-icon">
                  <SvgIcon icon="alarm" :size="20" :color="accentIconColor" />
                </div>
                <div class="legacy-update-popup__feature-text">
                  <div class="legacy-update-popup__feature-title">Напоминания</div>
                  <div class="legacy-update-popup__feature-desc">
                    О праздниках, постах и ежедневном молитвенном правиле.
                  </div>
                </div>
              </div>

              <div class="legacy-update-popup__feature-card">
                <div class="legacy-update-popup__feature-icon">
                  <SvgIcon icon="cloud-off" :size="20" :color="accentIconColor" />
                </div>
                <div class="legacy-update-popup__feature-text">
                  <div class="legacy-update-popup__feature-title">Доступ без интернета</div>
                  <div class="legacy-update-popup__feature-desc">
                    Молитвослов и календарь работают офлайн, остальные разделы можно загрузить в настройках.
                  </div>
                </div>
              </div>

              <div class="legacy-update-popup__feature-card">
                <div class="legacy-update-popup__feature-icon">
                  <SvgIcon icon="rites-note" :size="32" :color="accentIconColor" />
                </div>
                <div class="legacy-update-popup__feature-text">
                  <div class="legacy-update-popup__feature-title">Корзина и история записок</div>
                  <div class="legacy-update-popup__feature-desc">
                    Подавайте сразу несколько записок с помощью корзины. Поданные ранее бережно сохраняются, чтобы легко повторить их вновь.
                  </div>
                </div>
              </div>
            </div>
          </div>
        </swiper-slide>

        <!-- Экран 4: Куда делся 3D-тур? -->
        <swiper-slide class="legacy-update-popup__slide">
          <div class="legacy-update-popup__slide-inner">
            <div class="legacy-update-popup__header">
              <h2 class="legacy-update-popup__title">Куда делся 3D-тур?</h2>
            </div>

            <div class="legacy-update-popup__tour-card">
              <p class="legacy-update-popup__tour-text">
                Виртуальный 3D-тур больше не входит в приложение, но все его панорамы сохранены на
                <a
                  class="external"
                  href="https://yandex.ru/maps/-/CXsSa4~q"
                  target="_blank"
                  rel="noopener noreferrer"
                >Яндекс Картах</a>.
              </p>
              <p class="legacy-update-popup__tour-text">
                Материалы об обители доступны в разделе
                <a
                  href="#"
                  class="legacy-update-popup__inline-link"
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

            <div class="legacy-update-popup__card legacy-update-popup__more-card">
              <p class="legacy-update-popup__more-text">
                Подробнее обо всех возможностях — на странице
                <a
                  href="#"
                  class="legacy-update-popup__inline-link"
                  @click.prevent.stop="openAboutApp"
                >«О приложении»</a>.
              </p>
            </div>
          </div>
        </swiper-slide>
      </swiper-container>

      <div class="legacy-update-popup__footer">
        <div class="legacy-update-popup__dots" role="tablist" aria-label="Экраны обновления">
          <button
            v-for="idx in SLIDE_COUNT"
            :key="idx"
            type="button"
            class="legacy-update-popup__dot"
            :class="{ 'is-active': activeSlide === idx - 1 }"
            :aria-label="`Экран ${idx} из ${SLIDE_COUNT}`"
            :aria-selected="activeSlide === idx - 1"
            @click="goToSlide(idx - 1)"
          ></button>
        </div>

        <f7-button fill large class="legacy-update-popup__btn" @click="onPrimaryAction">
          {{ isLastSlide ? "Понятно" : "Далее" }}
        </f7-button>
      </div>
    </div>
  </f7-popup>
</template>

<script setup lang="ts">
import { computed, ref, useTemplateRef, watch } from "vue";
import { f7 } from "framework7-vue";
import type { SwiperContainer } from "swiper/element";
import SvgIcon from "@/components/SvgIcon.vue";
import widgetLightImg from "@/assets/legacy-update/widget-light.png";
import widgetDarkImg from "@/assets/legacy-update/widget-dark.png";
import { useTheme } from "@/composables/useTheme";
import { navigateWhenReady } from "@/js/viewsManager";
import { ABOUT_APP_ELEMENT_ID, VALAAM_SECTION_ID } from "@/stores/prayers";
import { useSettingsStore } from "@/stores/settings";

const SLIDE_COUNT = 4;

const props = defineProps<{
  ready: boolean;
}>();

const settingsStore = useSettingsStore();
const { isDarkMode } = useTheme();
const accentIconColor = computed(() =>
  isDarkMode.value ? "primary-accent-70" : "primary-accent-50"
);
const widgetPreviewSrc = computed(() =>
  isDarkMode.value ? widgetDarkImg : widgetLightImg
);

const opened = ref(false);
const activeSlide = ref(0);
const swiperRef = useTemplateRef<SwiperContainer>("swiperRef");

const isLastSlide = computed(() => activeSlide.value >= SLIDE_COUNT - 1);

const TEMP_FORCE_SHOW_FOR_TEST = true; // TODO: убрать после теста
if (TEMP_FORCE_SHOW_FOR_TEST) {
  settingsStore.setSetting("legacyUpdateNotice", "pending");
}

watch(
  [() => props.ready, () => settingsStore.shouldShowLegacyUpdateNotice],
  ([isReady, shouldShow]) => {
    if (isReady && shouldShow && !opened.value) {
      activeSlide.value = 0;
      opened.value = true;
    }
  },
  { immediate: true }
);

function onSlideChange(): void {
  const swiper = swiperRef.value?.swiper;
  if (swiper) {
    activeSlide.value = swiper.activeIndex;
  }
}

function goToSlide(index: number): void {
  activeSlide.value = index;
  swiperRef.value?.swiper?.slideTo(index);
}

function onPrimaryAction(): void {
  if (isLastSlide.value) {
    close();
  } else {
    goToSlide(activeSlide.value + 1);
  }
}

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

function onPopupClosed(): void {
  settingsStore.markLegacyUpdateNoticeSeen();
}
</script>

<style lang="less">
.legacy-update-popup {
  --lu-bg: var(--content-color-baige-100);
  --lu-card: var(--content-color-white-100);
  --lu-warm: var(--brand-color-secondary-accent);
  --lu-accent: var(--brand-color-primary-accent-50);
  --lu-accent-soft: rgba(161, 109, 79, 0.14);
  --lu-text: var(--content-color-black-primary);
  --lu-muted: var(--content-color-black-60);
  --lu-subtle: var(--content-color-black-40);
  --lu-divider: var(--content-color-black-10);
  --lu-link: var(--brand-color-primary-accent-50);
  --lu-btn-text: var(--content-color-white-100);
  --lu-dot: var(--content-color-black-20);
  --lu-shadow: 0 4px 20px rgba(31, 27, 26, 0.08);
  --lu-history-card: var(--content-color-white-100);

  background: var(--lu-bg);
  color: var(--lu-text);

  &__shell {
    display: flex;
    flex-direction: column;
    height: 100%;
    padding-top: var(--f7-safe-area-top);
    box-sizing: border-box;
    background: var(--lu-bg);
  }

  &__topbar {
    flex-shrink: 0;
    display: flex;
    justify-content: flex-end;
    align-items: center;
    min-height: 44px;
    padding: 4px 16px 0;
  }

  &__skip {
    appearance: none;
    border: 0;
    background: transparent;
    width: auto;
    padding: 8px 4px;
    font: inherit;
    font-size: 15px;
    color: var(--lu-muted);
    cursor: pointer;
  }

  &__swiper {
    flex: 1 1 auto;
    min-height: 0;
    width: 100%;
  }

  &__slide {
    height: 100%;
    overflow-y: auto;
    -webkit-overflow-scrolling: touch;
    overscroll-behavior: contain;
    box-sizing: border-box;
  }

  &__slide-inner {
    display: flex;
    flex-direction: column;
    justify-content: flex-start;
    gap: 24px;
    min-height: 100%;
    max-width: 440px;
    margin: 0 auto;
    padding: 12px 20px 24px;
    box-sizing: border-box;

    &--welcome {
      justify-content: center;
      gap: 28px;
    }
  }

  &__hero {
    display: flex;
    flex-direction: column;
    align-items: center;
    text-align: center;
  }

  &__logo-badge {
    width: 72px;
    height: 72px;
    border-radius: 18px;
    background: var(--content-color-black-primary);
    box-shadow: var(--lu-shadow);
    display: flex;
    align-items: center;
    justify-content: center;
    margin-bottom: 18px;
  }

  &__header {
    text-align: center;

    &--compact {
      margin-bottom: -4px;
    }
  }

  &__title {
    margin: 0 0 10px;
    font-family: var(--font3), serif;
    font-size: 28px;
    line-height: 33px;
    font-weight: 400;
    color: var(--lu-text);
  }

  &__lead {
    margin: 0;
    font-size: 16px;
    line-height: 1.45;
    color: var(--lu-muted);
  }

  &__card {
    padding: 18px;
    border-radius: 16px;
    background: var(--lu-card);
    box-shadow: var(--lu-shadow);
  }

  &__card-heading {
    margin-bottom: 14px;
    font-size: 17px;
    font-weight: 700;
    color: var(--lu-text);
  }

  &__checks {
    margin: 0;
    padding: 0;
    list-style: none;
    display: flex;
    flex-direction: column;
    gap: 12px;

    li {
      display: flex;
      align-items: center;
      gap: 10px;
      font-size: 16px;
      line-height: 1.35;
      color: var(--lu-muted);
    }
  }

  &__check-mark {
    width: 24px;
    height: 24px;
    border-radius: 50%;
    flex-shrink: 0;
    display: inline-flex;
    align-items: center;
    justify-content: center;
    font-size: 13px;
    font-weight: 700;
    background: var(--lu-accent-soft);
    color: var(--lu-accent);
  }

  // Экран 2: миниатюра «Сейчас читаю» и «Избранное»
  &__showcase {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  &__section-label {
    font-size: 15px;
    font-weight: 700;
    color: var(--lu-muted);
  }

  &__history-row {
    display: flex;
    gap: 10px;
    margin: 0 -20px 6px;
    padding: 4px 20px 10px;
    overflow: hidden;
  }

  &__history-card {
    flex: 0 0 224px;
    height: 144px;
    padding: 14px 16px;
    border-radius: 10px;
    box-sizing: border-box;
    background: var(--lu-history-card);
    box-shadow: var(--lu-shadow);
    display: flex;
    flex-direction: column;
    justify-content: space-between;

    &--peek {
      opacity: 0.9;
    }
  }

  &__history-top {
    display: flex;
    flex-direction: column;
    gap: 4px;
    min-width: 0;
  }

  &__history-path {
    font-size: 13px;
    line-height: 16px;
    color: var(--lu-subtle);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }

  &__path-dot {
    display: inline-block;
    width: 4px;
    height: 4px;
    margin: 0 6px;
    border-radius: 50%;
    background: currentColor;
    vertical-align: middle;
  }

  &__history-name {
    font-size: 18px;
    line-height: 22px;
    font-weight: 700;
    color: var(--lu-text);
  }

  &__history-info {
    font-size: 14px;
    line-height: 18px;
    color: var(--lu-subtle);
  }

  &__history-date {
    font-size: 14px;
    line-height: 18px;
    color: var(--lu-muted);
  }

  &__chips-row {
    display: flex;
    flex-wrap: nowrap;
    gap: 6px;
    overflow: hidden;
  }

  &__chip {
    flex-shrink: 0;
    padding: 6px 12px;
    border-radius: 999px;
    font-size: 14px;
    line-height: 18px;
    background: var(--lu-card);
    color: var(--lu-muted);
    white-space: nowrap;

    &--active {
      background: var(--lu-accent);
      color: var(--lu-btn-text);
      font-weight: 600;
    }
  }

  // Экран 3: реальный виджет + 3 карточки
  &__widget-block {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  &__widget-img {
    display: block;
    width: 100%;
    height: auto;
    border-radius: 18px;
    box-shadow: var(--lu-shadow);
  }

  &__widget-caption {
    margin: 0;
    text-align: center;
    font-size: 15px;
    line-height: 1.4;
    color: var(--lu-muted);
  }

  &__features {
    display: flex;
    flex-direction: column;
    gap: 10px;
  }

  &__feature-card {
    display: flex;
    align-items: flex-start;
    gap: 12px;
    padding: 12px 14px;
    border-radius: 14px;
    background: var(--lu-warm);
  }

  &__feature-icon {
    flex-shrink: 0;
    width: 34px;
    height: 34px;
    border-radius: 9px;
    background: var(--lu-card);
    display: flex;
    align-items: center;
    justify-content: center;
    margin-top: 1px;
  }

  &__feature-text {
    flex: 1 1 auto;
    min-width: 0;
  }

  &__feature-title {
    margin-bottom: 3px;
    font-size: 16px;
    line-height: 20px;
    font-weight: 700;
    color: var(--lu-text);
  }

  &__feature-desc {
    font-size: 15px;
    line-height: 1.38;
    color: var(--lu-muted);
  }

  // Экран 4: 3D-тур
  &__tour-card {
    display: flex;
    flex-direction: column;
    gap: 14px;
    padding: 18px;
    border-radius: 16px;
    background: var(--lu-warm);
  }

  &__tour-text {
    margin: 0;
    font-size: 16px;
    line-height: 1.45;
    color: var(--lu-muted);

    a {
      color: var(--lu-link);
      text-decoration: underline;
      text-underline-offset: 0.15em;
    }
  }

  &__more-card {
    text-align: center;
  }

  &__more-text {
    margin: 0;
    font-size: 16px;
    line-height: 1.45;
    color: var(--lu-muted);
  }

  &__inline-link {
    color: var(--lu-link);
    text-decoration: underline;
    text-underline-offset: 0.15em;
    font-weight: 600;
  }

  // Нижняя панель
  &__footer {
    flex-shrink: 0;
    display: flex;
    flex-direction: column;
    gap: 14px;
    max-width: 440px;
    width: 100%;
    margin: 0 auto;
    padding: 12px 20px calc(16px + var(--f7-safe-area-bottom));
    box-sizing: border-box;
    border-top: 1px solid var(--lu-divider);
    background: var(--lu-bg);
  }

  &__dots {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 6px;
  }

  &__dot {
    appearance: none;
    border: 0;
    padding: 0;
    width: 6px;
    height: 6px;
    border-radius: 999px;
    background: var(--lu-dot);
    transition: width 200ms ease, background-color 200ms ease;
    cursor: pointer;

    &.is-active {
      width: 20px;
      background: var(--lu-accent);
    }
  }

  &__btn {
    width: 100%;
  }
}

.dark .legacy-update-popup {
  --lu-bg: var(--content-color-black-primary);
  --lu-card: var(--content-color-baige-5-no-opacity);
  --lu-warm: var(--content-color-baige-10-no-opacity);
  --lu-accent: var(--brand-color-primary-accent-70);
  --lu-accent-soft: rgba(208, 174, 155, 0.16);
  --lu-text: var(--content-color-baige-90);
  --lu-muted: var(--content-color-baige-60);
  --lu-subtle: var(--content-color-baige-40);
  --lu-divider: var(--content-color-baige-10);
  --lu-link: var(--brand-color-primary-accent-70);
  --lu-btn-text: var(--content-color-black-primary);
  --lu-dot: var(--content-color-baige-20);
  --lu-shadow: 0 4px 20px rgba(0, 0, 0, 0.35);
  --lu-history-card: var(--content-color-black-secondary);

  .legacy-update-popup__logo-badge {
    border: 1px solid var(--content-color-baige-20);
  }
}
</style>
