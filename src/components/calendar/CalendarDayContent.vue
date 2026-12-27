<template>
  <div class="day-content" @click="onContentClick">
    <section
      :class="[
        'day-card',
        'day-header-card',
        tintedCardClasses,
        { 'is-festive-date': isFestiveDate && !isEaster },
      ]"
    >
      <div v-if="legendBadge" class="day-legend-badges">
        <component
          :is="legendBadgeHref ? 'a' : 'span'"
          class="day-legend-badge"
          :class="{ 'is-link': Boolean(legendBadgeHref) }"
          :href="legendBadgeHref"
        >
          <span :class="['day-legend-dot', `is-${legendBadge.kind}`]" aria-hidden="true"></span>
          <span>{{ legendBadge.label }}</span>
          <SvgIcon v-if="legendBadgeHref" icon="arrow-small" :size="16" :color="arrowColor" />
        </component>
      </div>

      <div class="day-date">
        <button
          v-if="pictureSrc"
          type="button"
          class="day-image"
          :class="{ 'is-loaded': isPictureLoaded }"
          :aria-label="pictureAlt || 'Открыть икону дня'"
          :disabled="!isPictureLoaded"
          @click="openPicture"
        >
          <img
            v-if="!isPictureError"
            ref="bgImgRef"
            class="day-image-bg"
            :src="pictureSrc"
            alt=""
            aria-hidden="true"
            @load="onPictureLoad"
            @error="onPictureError"
          />
          <img v-if="isPictureLoaded" class="day-image-fg" :src="pictureSrc" :alt="pictureAlt" />
        </button>
        <div class="day-date-text">
          <p class="day-old-style">{{ header.oldStyle }}</p>
          <div class="day-number">
            <p class="day-number-date">
              <span class="day-number-day">{{ header.day }}&nbsp;</span
              ><span class="day-number-month">{{ header.month }}</span>
            </p>
            <p class="day-weekday">{{ header.weekday }}</p>
          </div>
          <p class="day-tone">{{ day.tone ? `Глас ${day.tone}.` : "" }}</p>
        </div>
      </div>

      <div class="day-nav">
        <button
          class="day-nav-button is-prev"
          type="button"
          aria-label="Предыдущий день"
          :disabled="!hasPrev"
          @click="emit('prev')"
        >
          <SvgIcon icon="arrow-circle" :size="32" :color="arrowCircleColor" />
        </button>
        <p v-if="day.week" class="day-week" v-html="`${day.week}.`"></p>
        <span v-else class="day-week"></span>
        <button
          class="day-nav-button"
          type="button"
          aria-label="Следующий день"
          :disabled="!hasNext"
          @click="emit('next')"
        >
          <SvgIcon icon="arrow-circle" :size="32" :color="arrowCircleColor" />
        </button>
      </div>
    </section>

    <section :class="['day-card', 'day-fasting-card', tintedCardClasses]">
      <SvgIcon :icon="fastingIcon" :size="42" :color="fastingIconColor" />
      <div class="day-fasting-text">
        <p class="day-fasting-title">{{ day.fasting.title }}</p>
        <p v-if="fastingRule" class="day-fasting-rule">{{ fastingRule }}</p>
      </div>
    </section>

    <section
      v-if="saintBlocks.length"
      :class="[
        'day-card',
        'day-saints-card',
        tintedCardClasses,
        { 'is-major-feast': isMajorFeast && !isEaster },
      ]"
    >
      <template v-for="(block, blockIndex) in saintBlocks" :key="blockIndex">
        <!-- Разделитель блоков: тонкая линия, как в списках тропарей и чтений -->
        <hr v-if="blockIndex > 0" class="day-line" />
        <div class="day-saints-block">
          <p v-if="block.title" class="day-saint-line">{{ block.title }}</p>
          <div v-for="(line, lineIndex) in block.lines" :key="lineIndex" class="day-saint-line">
            <SvgIcon
              v-if="line.sign"
              :class="[
                'day-saint-sign',
                { 'is-red-sign': isMajorFeast && !isEaster && line.sign !== 'six' },
              ]"
              :icon="HOLIDAY_SIGN_ICONS[line.sign]"
              :size="26"
              :color="signColor(line.sign)"
            />
            <span class="day-saint-text" v-html="line.html"></span>
          </div>
        </div>
      </template>
    </section>

    <section v-if="schedule.sections.length" class="day-section">
      <p class="day-section-title">Чтения Священного Писания</p>
      <div class="day-list">
        <div
          v-for="(section, sectionIndex) in visibleSections.sections"
          :key="sectionIndex"
          class="day-readings-section"
        >
          <p v-if="getSectionTitle(section)" class="day-readings-title">
            {{ getSectionTitle(section) }}
          </p>
          <template v-for="(item, itemIndex) in section.items" :key="itemIndex">
            <hr v-if="itemIndex > 0" class="day-line" />
            <component
              :is="item.id != null ? 'a' : 'div'"
              class="day-list-row"
              :href="item.id != null ? getReadingUrl(day.code, item.id) : undefined"
            >
              <span class="day-list-text">
                <span v-if="item.prefix" class="day-muted">{{ item.prefix }}&nbsp;</span
                >{{ item.ref }}<span v-if="item.note" class="day-muted"> ({{ item.note }})</span
                ><sup v-if="item.footnote">{{ item.footnote }}</sup>
              </span>
              <SvgIcon v-if="item.id != null" icon="arrow-small" :size="24" :color="arrowColor" />
            </component>
          </template>
        </div>
      </div>
      <button
        v-if="visibleSections.isCollapsible && !isScheduleExpanded"
        class="day-readings-more"
        type="button"
        @click="isScheduleExpanded = true"
      >
        Показать все
      </button>
      <div v-if="notesHtml" class="day-readings-notes" v-html="notesHtml"></div>
    </section>

    <a v-if="day.thought.text" class="day-section day-link" :href="getDayTextUrl(day.code, 'thought')">
      <span class="day-section-header">
        <span class="day-section-title">Мысли на каждый день года</span>
        <SvgIcon icon="arrow-small" :size="24" :color="arrowColor" />
      </span>
      <span v-if="day.thought.title" class="day-preview">{{ day.thought.title }}</span>
    </a>

    <a v-if="parabelPreview" class="day-section day-link" :href="getDayTextUrl(day.code, 'parable')">
      <span class="day-section-header">
        <span class="day-section-title">Притча дня</span>
        <SvgIcon icon="arrow-small" :size="24" :color="arrowColor" />
      </span>
      <span class="day-preview is-clamped">{{ parabelPreview }}</span>
    </a>

    <a
      v-if="day.instructions"
      class="day-section day-link"
      :href="getDayTextUrl(day.code, 'instructions')"
    >
      <span class="day-section-header">
        <span class="day-section-title">Богослужебные указания</span>
        <SvgIcon icon="arrow-small" :size="24" :color="arrowColor" />
      </span>
      <span class="day-preview is-single-line">{{ header.fullDate }}</span>
    </a>

    <section v-if="day.taks.length" class="day-section">
      <p class="day-section-title">Тропари и кондаки</p>
      <div class="day-list">
        <template v-for="(tak, index) in day.taks" :key="tak.id">
          <hr v-if="index > 0" class="day-line" />
          <a class="day-list-row" :href="`/prayers/text/${tak.id}`">
            <span class="day-list-text">{{ tak.name }}</span>
            <SvgIcon icon="arrow-small" :size="24" :color="arrowColor" />
          </a>
        </template>
      </div>
    </section>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, ref, watch } from "vue";
import type { PhotoBrowser, Router } from "framework7/types";
import { f7 } from "framework7-vue";
import { useTheme } from "@/composables/useTheme";
import SvgIcon from "@/components/SvgIcon.vue";
import type { CalendarDayApiElement } from "@/services/api/DaysApi";
import { isOnline } from "@/services/download/network";
import {
  FASTING_ICONS,
  HOLIDAY_SIGN_ICONS,
  formatPhotoCaption,
  formatSaintsBlock,
  getDayHeader,
  getDayPhotoUrls,
  getSectionTitle,
  getVisibleSections,
  htmlToText,
  parseDayCode,
  resolveImageUrl,
  rewriteReadingLinks,
  type HolidaySign,
} from "./dayFormat";
import { getDayLegendBadge, type DayLegendBadgeKind } from "./calendarMarkers";
import type { HolidayCategoryId } from "@/js/churchCalendarCatalog";
import { getDayTextUrl, getReadingUrl } from "./dayText";
import { getWeekCardStyle, isMajorFeastStyle } from "./weekCard";

const { day, rawMarkers = null, hasPrev = true, hasNext = true, f7router } = defineProps<{
  day: CalendarDayApiElement;
  rawMarkers?: string | null;
  hasPrev?: boolean;
  hasNext?: boolean;
  f7router: Router.Router;
}>();

const emit = defineEmits<{ prev: []; next: [] }>();

const { isDarkMode } = useTheme();

const tint = computed(() => getWeekCardStyle(rawMarkers));
const isSunday = computed(() => parseDayCode(day.code).getDay() === 0);
const isEaster = computed(() => tint.value.background === "easter");
const isMajorFeast = computed(() => isMajorFeastStyle(tint.value));
const isFestiveDate = computed(() => isSunday.value || isMajorFeast.value);
const BADGE_CATEGORY_MAP: Partial<Record<DayLegendBadgeKind, HolidayCategoryId>> = {
  holiday: "twelve",
  great: "twelve",
  valaam: "valaam",
  memorial: "commemoration",
  fast: "fasting",
  week: "solid",
};

const legendBadge = computed(() => getDayLegendBadge(rawMarkers));
const legendBadgeHref = computed(() => {
  const category = legendBadge.value ? BADGE_CATEGORY_MAP[legendBadge.value.kind] : undefined;
  return category ? `/calendar/holidays/${day.code.slice(0, 4)}/${category}` : undefined;
});
const tintedCardClasses = computed(() => [`is-${tint.value.background}`]);

const fastingIcon = computed(() => FASTING_ICONS[day.fasting.rules.monastic?.code ?? "none"]);

const header = computed(() => getDayHeader(day.code));
const pictureSrc = computed(() => resolveImageUrl(day.picture));
const pictureAlt = computed(() => (day.picture_desc ? htmlToText(day.picture_desc) : ""));

const bgImgRef = ref<HTMLImageElement | null>(null);
const pictureState = ref<"loading" | "loaded" | "error">("loading");
const isPictureLoaded = computed(() => pictureState.value === "loaded");
const isPictureError = computed(() => pictureState.value === "error");

const applyLoadedImage = (img: HTMLImageElement) => {
  pictureState.value = img.naturalWidth > 0 ? "loaded" : "error";
};

const onPictureLoad = (event: Event) => {
  const img = event.target as HTMLImageElement | null;
  if (img) applyLoadedImage(img);
};

const onPictureError = () => {
  pictureState.value = "error";
};

watch(pictureSrc, () => {
  pictureState.value = "loading";
});

watch(bgImgRef, (img) => {
  if (img?.complete && img.naturalWidth > 0) {
    applyLoadedImage(img);
  }
});

// Название правила совпадает с названием поста у дней без поста («Поста нет»), второй раз не повторяем
const fastingRule = computed(() => {
  const title = day.fasting.rules.monastic?.title;
  return title && title !== day.fasting.title ? title : null;
});

const saintBlocks = computed(() =>
  day.saints_blocks
    .map(formatSaintsBlock)
    .filter((block) => block.lines.length > 0)
);

const parabelPreview = computed(() => htmlToText(day.parabel));

const schedule = computed(() => day.readings_schedule);
const isScheduleExpanded = ref(false);
const visibleSections = computed(() => getVisibleSections(schedule.value, isScheduleExpanded.value));
const notesHtml = computed(() =>
  schedule.value.notes ? rewriteReadingLinks(schedule.value.notes, day.code) : null
);

const mutedColor = computed(() => (isDarkMode.value ? "baige-60" : "black-60"));
const fastingIconColor = computed(() => (isEaster.value ? "baige-90" : mutedColor.value));
const arrowColor = computed(() => (isDarkMode.value ? "baige-40" : "black-40"));
const arrowCircleColor = computed(() =>
  isEaster.value || isDarkMode.value ? "white" : "black-primary"
);

// Шестеричная служба - чёрный знак, остальные - акцентным цветом; на Пасхе все знаки белые
const signColor = (sign: HolidaySign) => {
  if (isEaster.value) return "white";
  if (sign === "six") return isDarkMode.value ? "baige-90" : "black-primary";
  return isDarkMode.value ? "primary-accent-70" : "primary-accent-50";
};

type PhotoBrowserInternal = PhotoBrowser.PhotoBrowser & {
  destroyed?: boolean;
  modal?: { destroyed?: boolean; destroy?: () => void };
};

let activePhotoBrowser: PhotoBrowserInternal | null = null;
let hiResPreload: HTMLImageElement | null = null;

const cancelHiResPreload = () => {
  if (!hiResPreload) return;
  hiResPreload.onload = null;
  hiResPreload.onerror = null;
  hiResPreload = null;
};

// Полноэкранный просмотр иконы дня: без сети показываем кэшированную версию как есть,
// с сетью — сразу показываем превью и бесшовно подменяем его на 3x после загрузки
const openPicture = () => {
  if (activePhotoBrowser || !isPictureLoaded.value) return;

  const { previewUrl, hiResUrl } = getDayPhotoUrls(
    day.picture,
    day.picture_2x,
    day.picture_3x,
    isOnline()
  );
  if (!previewUrl) return;

  cancelHiResPreload();

  let initialUrl = previewUrl;
  let preload: HTMLImageElement | null = null;

  if (hiResUrl) {
    preload = new Image();
    preload.src = hiResUrl;
    if (preload.complete && preload.naturalWidth > 0) {
      initialUrl = hiResUrl;
      preload = null;
    }
  }

  const caption = formatPhotoCaption(day.picture_desc);
  const instance = f7.photoBrowser.create({
    photos: [{ url: initialUrl, caption }],
    type: "standalone",
    theme: isDarkMode.value ? "dark" : "light",
    navbar: true,
    toolbar: false,
    lazy: false,
    virtualSlides: false,
    exposition: true,
    expositionHideCaptions: true,
    swipeToClose: true,
  }) as PhotoBrowserInternal;

  instance.once("closed", () => {
    cancelHiResPreload();
    if (activePhotoBrowser === instance) {
      activePhotoBrowser = null;
    }
    const modal = instance.modal;
    queueMicrotask(() => {
      if (modal && !modal.destroyed) modal.destroy?.();
      if (!instance.destroyed) instance.destroy();
    });
  });

  activePhotoBrowser = instance;
  instance.open(0);

  if (preload && hiResUrl) {
    hiResPreload = preload;
    const applyHiRes = () => {
      if (activePhotoBrowser !== instance || !instance.opened) return;
      const img = instance.$el?.find(".photo-browser-slide img")[0] as HTMLImageElement | undefined;
      if (img) img.src = hiResUrl;
    };
    preload.onload = () => {
      if (hiResPreload !== preload) return;
      if (typeof preload.decode === "function") {
        preload.decode().then(applyHiRes, applyHiRes);
      } else {
        applyHiRes();
      }
    };
    preload.onerror = () => {
      if (hiResPreload === preload) cancelHiResPreload();
    };
    if (preload.complete && preload.naturalWidth > 0) {
      applyHiRes();
    }
  }
};

onBeforeUnmount(() => {
  cancelHiResPreload();
  if (!activePhotoBrowser) return;
  const pb = activePhotoBrowser;
  activePhotoBrowser = null;
  if (pb.opened) {
    pb.close();
  } else if (!pb.destroyed) {
    pb.destroy();
  }
});

// Внутренние ссылки (святые, чтения, карточки) открываем через роутер Framework7
const onContentClick = (event: MouseEvent) => {
  const link = (event.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
  const href = link?.getAttribute("href");
  if (!href?.startsWith("/")) return;

  event.preventDefault();
  event.stopPropagation();
  f7router.navigate(href);
};
</script>

<style scoped lang="less">
.day-content {
  --day-card-bg: var(--content-color-white-100);
  --day-section-bg: var(--content-color-black-5);
  --day-text: var(--content-color-black-primary);
  --day-title: var(--content-color-black-secondary);
  --day-muted: var(--content-color-black-60);
  --day-accent: var(--brand-color-primary-accent-50);
  --day-line: var(--content-color-black-10);
  --day-badge-bg: rgba(31, 27, 26, 0.06);
  --day-badge-text: rgba(31, 27, 26, 0.78);

  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px 15px;
  font-family: var(--font-family);
  color: var(--day-text);

  p {
    margin: 0;
  }

  a {
    color: inherit;
    text-decoration: none;
  }
}

.dark .day-content {
  --day-card-bg: var(--content-color-baige-10);
  --day-section-bg: var(--content-color-baige-5);
  --day-text: var(--content-color-white-100);
  --day-title: var(--content-color-white-100);
  --day-muted: var(--content-color-baige-60);
  --day-accent: var(--brand-color-primary-accent-70);
  --day-line: var(--content-color-baige-10);
  --day-badge-bg: rgba(255, 255, 255, 0.1);
  --day-badge-text: rgba(255, 255, 255, 0.86);

  .day-nav-button {
    --arrow-circle-opacity: 0.3;
  }

  .day-card {
    &.is-fast {
      --day-card-bar: #4e7391;
      background-image: linear-gradient(rgba(90, 138, 176, 0.1), rgba(90, 138, 176, 0.1));
    }

    &.is-holiday,
    &.is-great {
      --day-card-bar: #a85252;
      background-image: linear-gradient(rgba(200, 88, 88, 0.1), rgba(200, 88, 88, 0.1));
    }

    &.is-week {
      --day-card-bar: #9e8652;
      background-image: linear-gradient(rgba(214, 184, 120, 0.09), rgba(214, 184, 120, 0.09));
    }

    &.is-valaam {
      --day-card-bar: #4f7a4d;
      background-image: linear-gradient(rgba(92, 145, 89, 0.1), rgba(92, 145, 89, 0.1));
    }

    &.is-memorial {
      --day-card-bar: rgba(245, 238, 228, 0.35);
      background-image: linear-gradient(rgba(255, 255, 255, 0.04), rgba(255, 255, 255, 0.04));
    }

    &.is-easter {
      background-color: var(--calendar-easter);
      background-image: none;

      .day-nav-button {
        --arrow-circle-opacity: 0.45;
      }
    }
  }

  .day-legend-dot {
    &.is-week {
      background-color: rgba(244, 221, 171, 0.45);
    }

    &.is-fast {
      background-color: rgba(90, 138, 176, 0.65);
    }
  }
}

.day-card {
  position: relative;
  display: flex;
  flex-direction: column;
  overflow: hidden;
  border-radius: 16px;
  background-color: var(--day-card-bg);
  --day-card-bar: transparent;

  &.is-fast,
  &.is-holiday,
  &.is-great,
  &.is-week,
  &.is-valaam,
  &.is-memorial {
    box-shadow: inset 0 0 0 1px var(--day-line);
  }

  // Лёгкий тинт поверх фона карточки + цветная полоска сверху
  &.is-fast {
    --day-card-bar: #8fbce0;
    background-image: linear-gradient(rgba(143, 188, 224, 0.07), rgba(143, 188, 224, 0.07));
  }

  &.is-holiday,
  &.is-great {
    --day-card-bar: #df7373;
    background-image: linear-gradient(rgba(223, 115, 115, 0.06), rgba(223, 115, 115, 0.06));
  }

  &.is-week {
    --day-card-bar: #d6b97b;
    background-image: linear-gradient(rgba(244, 230, 199, 0.24), rgba(244, 230, 199, 0.24));
  }

  &.is-valaam {
    --day-card-bar: #92be94;
    background-image: linear-gradient(rgba(146, 190, 148, 0.08), rgba(146, 190, 148, 0.08));
  }

  &.is-memorial {
    --day-card-bar: rgba(31, 27, 26, 0.45);
    background-image: linear-gradient(rgba(31, 27, 26, 0.03), rgba(31, 27, 26, 0.03));
  }

  &.is-easter {
    background-color: var(--calendar-easter);
    background-image: none;
    --day-text: var(--content-color-white-100);
    --day-title: var(--content-color-white-100);
    --day-muted: rgba(255, 255, 255, 0.88);
    --day-accent: #fff2c6;
    --day-line: rgba(255, 255, 255, 0.28);
    --day-badge-bg: rgba(255, 255, 255, 0.22);
    --day-badge-text: var(--content-color-white-100);
    color: var(--day-text);

    .day-nav-button {
      --arrow-circle-opacity: 0.45;
    }

    .day-legend-dot {
      background-color: var(--content-color-white-100);
      border-color: var(--content-color-white-100);
    }
  }
}

.day-legend-badges {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.day-legend-badges .day-legend-badge {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 3px 10px 3px 7px;
  border-radius: 999px;
  background: var(--day-badge-bg);
  color: var(--day-badge-text);
  font-size: 13px;
  font-weight: 700;
  line-height: 18px;

  &.is-link {
    padding-right: 6px;
    cursor: pointer;
  }
}

.day-legend-dot {
  flex-shrink: 0;
  box-sizing: border-box;
  width: 10px;
  height: 10px;
  border-radius: 50%;

  &.is-easter {
    background-color: var(--calendar-easter);
  }

  &.is-holiday,
  &.is-great {
    background-color: rgba(235, 87, 87, 0.45);
  }

  &.is-valaam {
    border: 1.5px solid var(--calendar-outline-valaam);
  }

  &.is-memorial {
    border: 1.5px solid var(--calendar-outline-memorial);
  }

  &.is-week {
    background-color: var(--calendar-week-band);
  }

  &.is-fast {
    background-color: var(--calendar-fast-band);
  }
}

.day-line {
  flex-shrink: 0;
  width: 100%;
  height: 1px;
  margin: 0;
  border: 0;
  background: var(--day-line);
}

// Шапка: фото дня, дата и переключение дней
.day-header-card {
  gap: 14px;
  padding: 10px 14px;
  overflow: hidden;

  &.is-fast,
  &.is-holiday,
  &.is-great,
  &.is-week,
  &.is-valaam,
  &.is-memorial {
    padding-top: 14px;

    &::before {
      content: "";
      position: absolute;
      top: 0;
      left: 0;
      right: 0;
      height: 4px;
      background-color: var(--day-card-bar);
      pointer-events: none;
    }
  }

  &.is-festive-date {
    .day-number-date,
    .day-weekday {
      color: var(--calendar-red);
    }
  }
}

.day-date {
  display: flex;
  align-items: center;
  gap: 10px;
}

.day-image {
  position: relative;
  display: block;
  flex-shrink: 0;
  width: 117px;
  height: 156px;
  padding: 0;
  border: 0;
  overflow: hidden;
  border-radius: 10px;
  background: var(--day-badge-bg);
  cursor: pointer;

  &:disabled {
    cursor: default;
  }

  img {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
  }
}

.day-image-bg {
  object-fit: cover;
  filter: blur(12px);
  opacity: 0;
}

.day-image.is-loaded .day-image-bg {
  opacity: 1;
}

.day-image-fg {
  object-fit: contain;
}

.day-date-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  justify-content: space-between;
  align-self: stretch;
  min-width: 0;
}

.day-old-style {
  font-size: var(--mobile-main-text-bold-b3);
  font-weight: 700;
  line-height: var(--mobile-main-text-bold-b3-line-height);
  color: var(--day-muted);
}

.day-number {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 4px 0;
}

.day-number-date {
  font-weight: 700;
  line-height: 45px;
}

.day-number-day {
  font-size: 40px;
}

.day-number-month {
  font-size: 28px;
}

.day-weekday {
  font-size: var(--mobile-main-text-regular-b1);
  line-height: 28px;
}

.day-tone {
  font-size: var(--mobile-main-text-regular-b2);
  line-height: var(--mobile-main-text-regular-b2-line-height);
  color: var(--day-muted);
}

.day-nav {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
  padding-top: 10px;
  border-top: 1px solid var(--day-line);
}

.day-nav-button {
  flex-shrink: 0;
  display: flex;
  width: 32px;
  height: 32px;
  padding: 0;
  border: 0;
  background: none;
  cursor: pointer;

  &.is-prev {
    transform: rotate(180deg);
  }

  &:disabled {
    opacity: 0.3;
    pointer-events: none;
  }
}

.day-week {
  flex: 1;
  min-width: 0;
  font-size: var(--mobile-main-text-regular-b2);
  line-height: var(--mobile-main-text-regular-b2-line-height);
  text-align: center;
  color: var(--day-muted);

  :deep(a) {
    color: var(--day-accent);
    text-decoration: none;
  }
}

// Пост
.day-fasting-card {
  flex-direction: row;
  align-items: center;
  gap: 12px;
  padding: 20px 14px;
}

.day-fasting-text {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 2px;
  min-width: 0;
}

.day-fasting-title {
  font-size: var(--mobile-main-text-bold-b3);
  font-weight: 700;
  line-height: var(--mobile-main-text-bold-b3-line-height);
  color: var(--day-title);
}

.day-fasting-rule {
  font-size: 17px;
  line-height: 1.1;
  color: var(--day-muted);
}

// Святые и праздники
.day-saints-card {
  gap: 14px;
  padding: 20px 14px;
  overflow: clip;

  &.is-major-feast {
    .day-saint-sign.is-red-sign {
      color: var(--calendar-red);
    }

    .day-saint-text :deep(strong em),
    .day-saint-text :deep(strong em a) {
      color: var(--calendar-red);
    }
  }

  &.is-easter {
    .day-saint-text :deep(strong em),
    .day-saint-text :deep(strong em a) {
      color: var(--content-color-white-100);
    }
  }
}

.day-saints-block {
  display: flex;
  flex-direction: column;
  gap: 14px;
}

.day-saint-line {
  font-size: var(--mobile-main-text-regular-b2);
  line-height: var(--mobile-main-text-regular-b2-line-height);
  color: var(--day-muted);

  // Заканчивается блок после обтекания, чтобы знак не залезал на следующую строку
  &::after {
    content: "";
    display: block;
    clear: both;
  }
}

// Знак праздника обтекается текстом: первая строка рядом со знаком, остальные - под ним
.day-saint-sign {
  float: left;
  margin-right: 6px;
}

.day-saint-text {
  // Ссылка на святого жирная, только если святой обёрнут в <strong>
  :deep(a) {
    color: var(--day-accent);
  }

  :deep(strong) {
    font-weight: 700;
  }

  // Двунадесятый праздник (<strong><em>): жирный, крупный, не курсив - как заголовок праздника в макете
  :deep(strong em) {
    font-size: var(--mobile-main-text-bold-b1);
    font-style: normal;
    line-height: var(--mobile-main-text-bold-b1-line-height);
    color: var(--day-accent);
  }
}

// Карточки-ссылки и списки
.day-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 12px 14px;
  border-radius: 16px;
  background: var(--day-section-bg);
}

.day-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 10px;
}

.day-section-title {
  font-size: var(--mobile-main-text-bold-b1);
  font-weight: 700;
  line-height: var(--mobile-main-text-bold-b1-line-height);
  color: var(--day-title);
}

.day-preview {
  font-size: var(--mobile-main-text-regular-b2);
  line-height: var(--mobile-main-text-regular-b2-line-height);
  color: var(--day-muted);

  &.is-clamped {
    display: -webkit-box;
    -webkit-box-orient: vertical;
    -webkit-line-clamp: 2;
    line-clamp: 2;
    overflow: hidden;
  }

  &.is-single-line {
    overflow: hidden;
    white-space: nowrap;
    text-overflow: ellipsis;
  }
}

.day-list {
  display: flex;
  flex-direction: column;
  gap: 10px;
}

.day-list-row {
  display: flex;
  align-items: center;
  gap: 20px;
}

.day-list-text {
  flex: 1;
  min-width: 0;
  font-size: var(--mobile-main-text-regular-b2);
  line-height: var(--mobile-main-text-regular-b2-line-height);
  color: var(--day-text);
}

.day-muted {
  color: var(--day-muted);
}

// Чтения
.day-readings-section {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 6px 0;
}

.day-readings-title {
  font-size: var(--mobile-main-text-regular-b2);
  line-height: var(--mobile-main-text-regular-b2-line-height);
  color: var(--day-muted);
}

.day-readings-more {
  align-self: flex-start;
  padding: 0;
  border: 0;
  background: none;
  font-family: inherit;
  font-size: var(--mobile-main-text-bold-b2);
  font-weight: 700;
  line-height: var(--mobile-main-text-bold-b2-line-height);
  color: var(--day-accent);
  cursor: pointer;
}

.day-readings-notes {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding-top: 10px;
  border-top: 1px solid var(--day-line);
  font-size: var(--mobile-main-text-regular-b3);
  line-height: var(--mobile-main-text-regular-b3-line-height);
  color: var(--day-muted);

  :deep(p) {
    margin: 0;
  }

  :deep(a) {
    font-weight: 700;
    color: var(--day-accent);
  }
}
</style>

<style lang="less">
// Fallback для старых WebView (Chrome < 84) без поддержки flexbox gap.
// Вынесен из scoped: вложенные селекторы внутри :global(...) в @vue/compiler-sfc
// компилируются в голый `html.no-flex-gap { ... }` и сдвигают всю страницу.
html.no-flex-gap {
  .day-content > :not(:first-child),
  .day-header-card > :not(:first-child),
  .day-saints-card > :not(:first-child),
  .day-saints-block > :not(:first-child) {
    margin-top: 14px;
  }

  .day-number > :not(:first-child),
  .day-section > :not(:first-child),
  .day-list > :not(:first-child),
  .day-readings-section > :not(:first-child) {
    margin-top: 10px;
  }

  .day-readings-notes > :not(:first-child) {
    margin-top: 6px;
  }

  .day-fasting-text > :not(:first-child) {
    margin-top: 2px;
  }

  .day-legend-badges .day-legend-badge > :not(:first-child) {
    margin-left: 6px;
  }

  .day-date > :not(:first-child),
  .day-nav > :not(:first-child),
  .day-section-header > :not(:first-child) {
    margin-left: 10px;
  }

  .day-fasting-card > :not(:first-child) {
    margin-left: 12px;
  }

  .day-list-row > :not(:first-child) {
    margin-left: 20px;
  }
}
</style>
