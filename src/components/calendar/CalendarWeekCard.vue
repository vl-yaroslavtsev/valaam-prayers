<template>
  <f7-card
    :class="[
      'week-card',
      `is-${tint.background}`,
      {
        'is-festive-date': isFestiveDate && !isEaster,
        'is-major-feast': isMajorFeast && !isEaster,
      },
    ]"
    role="link"
    tabindex="0"
    @click="emit('select')"
    @keydown.enter="emit('select')"
  >
    <f7-card-content :padding="false">
      <div class="week-card-header">
        <div class="week-card-date">
          <p class="week-card-old-style">{{ subtitle }}</p>
          <p class="week-card-long-date">{{ header.longDate }}</p>
        </div>
        <SvgIcon icon="arrow-small" :size="24" :color="arrowColor" />
      </div>

      <div class="week-card-fasting">
        <SvgIcon :icon="fastingIcon" :size="42" :color="mutedColor" />
        <p class="week-card-fasting-text">{{ fastingText }}</p>
      </div>

      <div class="week-card-body">
        <p v-if="titleHtml" class="week-card-title" v-html="titleHtml"></p>
        <div
          v-for="(line, index) in saintLines"
          :key="index"
          class="week-card-saint"
          v-html="line.html"
        ></div>
      </div>
    </f7-card-content>
  </f7-card>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useTheme } from "@/composables/useTheme";
import SvgIcon from "@/components/SvgIcon.vue";
import type { CalendarDayApiElement } from "@/services/api/DaysApi";
import { FASTING_ICONS, getDayHeader, parseDayCode } from "./dayFormat";
import {
  buildWeekSaintsLines,
  buildWeekTitleHtml,
  isMajorFeastStyle,
  type WeekCardStyle,
} from "./weekCard";

const { day, tint } = defineProps<{
  day: CalendarDayApiElement;
  tint: WeekCardStyle;
}>();

const emit = defineEmits<{ select: [] }>();

const { isDarkMode } = useTheme();

const header = computed(() => getDayHeader(day.code));
const subtitle = computed(() =>
  day.tone ? `${header.value.oldStyle} · Глас ${day.tone}` : header.value.oldStyle
);
const isSunday = computed(() => parseDayCode(day.code).getDay() === 0);
const isEaster = computed(() => tint.background === "easter");
const isMajorFeast = computed(() => isMajorFeastStyle(tint));
const isFestiveDate = computed(() => isSunday.value || isMajorFeast.value);

const fastingIcon = computed(() => FASTING_ICONS[day.fasting.rules.monastic?.code ?? "none"]);
const fastingText = computed(() => day.fasting.rules.monastic?.title ?? day.fasting.title);

const titleHtml = computed(() => buildWeekTitleHtml(day));
const saintLines = computed(() => buildWeekSaintsLines(day));

const mutedColor = computed(() =>
  isEaster.value ? "baige-90" : isDarkMode.value ? "baige-60" : "black-60"
);
const arrowColor = computed(() =>
  isEaster.value ? "baige-90" : isDarkMode.value ? "baige-40" : "black-40"
);
</script>

<style scoped lang="less">
.week-card {
  --week-card-text: var(--content-color-black-primary);
  --week-card-date: var(--content-color-black-primary);
  --week-card-faint: var(--content-color-black-40);
  --week-card-muted: var(--content-color-black-60);
  --week-card-feast: var(--week-card-text);
  --week-card-outline: transparent;
  --week-card-bar: transparent;

  --f7-card-margin-horizontal: 0;
  --f7-card-margin-vertical: 0;
  --f7-card-bg-color: var(--content-color-white-100);
  --f7-card-text-color: var(--week-card-text);

  position: relative;
  overflow: hidden;
  box-shadow: inset 0 0 0 1px var(--week-card-outline);
  font-family: var(--font-family);
  cursor: pointer;

  p {
    margin: 0;
  }

  &.is-fast,
  &.is-holiday,
  &.is-great,
  &.is-week,
  &.is-valaam,
  &.is-memorial {
    --week-card-outline: rgba(31, 27, 26, 0.07);

    &::before {
      content: "";
      position: absolute;
      top: 0;
      bottom: 0;
      left: 0;
      width: 3px;
      background-color: var(--week-card-bar);
      pointer-events: none;
    }

    :deep(.card-content) {
      padding-left: 17px;
    }
  }

  &.is-fast {
    --week-card-bar: #8fbce0;
    background-image: linear-gradient(rgba(143, 188, 224, 0.07), rgba(143, 188, 224, 0.07));
  }

  &.is-holiday,
  &.is-great {
    --week-card-bar: #df7373;
    background-image: linear-gradient(rgba(223, 115, 115, 0.06), rgba(223, 115, 115, 0.06));
  }

  &.is-week {
    --week-card-bar: #d6b97b;
    background-image: linear-gradient(rgba(244, 230, 199, 0.24), rgba(244, 230, 199, 0.24));
  }

  &.is-valaam {
    --week-card-bar: #92be94;
    background-image: linear-gradient(rgba(146, 190, 148, 0.08), rgba(146, 190, 148, 0.08));
  }

  &.is-memorial {
    --week-card-bar: rgba(31, 27, 26, 0.45);
    background-image: linear-gradient(rgba(31, 27, 26, 0.03), rgba(31, 27, 26, 0.03));
  }

  &.is-easter {
    --f7-card-bg-color: var(--calendar-easter);
    background-image: none;
    --week-card-text: var(--content-color-white-100);
    --week-card-date: var(--content-color-white-100);
    --week-card-faint: rgba(255, 255, 255, 0.72);
    --week-card-muted: rgba(255, 255, 255, 0.88);
    --week-card-accent: #fff2c6;
    --week-card-feast: var(--content-color-white-100);
  }

  &.is-festive-date {
    --week-card-date: var(--calendar-red);
  }

  &.is-major-feast {
    --week-card-feast: var(--calendar-red);
  }
}

.dark .week-card {
  --week-card-text: var(--content-color-white-100);
  --week-card-date: var(--content-color-white-100);
  --week-card-faint: var(--content-color-baige-40);
  --week-card-muted: var(--content-color-baige-60);
  --week-card-feast: var(--week-card-text);

  --f7-card-bg-color: var(--content-color-baige-10);

  &.is-fast,
  &.is-holiday,
  &.is-great,
  &.is-week,
  &.is-valaam,
  &.is-memorial {
    --f7-card-bg-color: var(--content-color-baige-10);
    --week-card-outline: rgba(255, 255, 255, 0.07);
  }

  &.is-fast {
    --week-card-bar: #4e7391;
    background-image: linear-gradient(rgba(90, 138, 176, 0.1), rgba(90, 138, 176, 0.1));
  }

  &.is-holiday,
  &.is-great {
    --week-card-bar: #a85252;
    background-image: linear-gradient(rgba(200, 88, 88, 0.1), rgba(200, 88, 88, 0.1));
  }

  &.is-week {
    --week-card-bar: #9e8652;
    background-image: linear-gradient(rgba(214, 184, 120, 0.09), rgba(214, 184, 120, 0.09));
  }

  &.is-valaam {
    --week-card-bar: #4f7a4d;
    background-image: linear-gradient(rgba(92, 145, 89, 0.1), rgba(92, 145, 89, 0.1));
  }

  &.is-memorial {
    --week-card-bar: rgba(245, 238, 228, 0.35);
    background-image: linear-gradient(rgba(255, 255, 255, 0.04), rgba(255, 255, 255, 0.04));
  }

  &.is-easter {
    --f7-card-bg-color: var(--calendar-easter);
    background-image: none;
    --week-card-text: var(--content-color-white-100);
    --week-card-date: var(--content-color-white-100);
    --week-card-faint: rgba(255, 255, 255, 0.72);
    --week-card-muted: rgba(255, 255, 255, 0.88);
    --week-card-accent: #fff2c6;
    --week-card-feast: var(--content-color-white-100);
  }

  &.is-festive-date {
    --week-card-date: var(--calendar-red);
  }

  &.is-major-feast {
    --week-card-feast: var(--calendar-red);
  }
}

.week-card :deep(.card-content) {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 16px 14px;
}

.week-card-header {
  display: flex;
  align-items: center;
  gap: 10px;
}

.week-card-date {
  display: flex;
  flex: 1;
  flex-direction: column;
  gap: 4px;
  min-width: 0;
}

.week-card-old-style {
  font-size: var(--mobile-main-text-bold-b3);
  font-weight: 700;
  line-height: var(--mobile-main-text-bold-b3-line-height);
  color: var(--week-card-faint);
}

.week-card-long-date {
  font-size: var(--mobile-main-text-bold-b1);
  font-weight: 700;
  line-height: var(--mobile-main-text-bold-b1-line-height);
  color: var(--week-card-date);
}

.week-card-fasting {
  display: flex;
  align-items: center;
  gap: 12px;
}

.week-card-fasting-text {
  flex: 1;
  min-width: 0;
  font-size: 17px;
  line-height: 1.1;
  color: var(--week-card-muted);
}

// Пять строк суммарно (седмица + святые), остальное обрезается многоточием
.week-card-body {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 5;
  line-clamp: 5;
  overflow: hidden;
  font-size: var(--mobile-main-text-regular-b2);
  line-height: var(--mobile-main-text-regular-b2-line-height);
  color: var(--week-card-muted);

  // В неделе кликается вся карточка, поэтому имена святых — спокойным основным цветом текста
  :deep(a) {
    color: var(--week-card-text);
    text-decoration: none;
    pointer-events: none;
  }

  :deep(strong),
  :deep(b) {
    font-weight: 700;
  }

  // Двунадесятый праздник (<strong><em>): жирный, крупный, не курсив - как в режиме дня
  :deep(strong em),
  :deep(strong em a) {
    font-size: var(--mobile-main-text-bold-b1);
    font-weight: 700;
    font-style: normal;
    line-height: var(--mobile-main-text-bold-b1-line-height);
    color: var(--week-card-feast);
  }
}

.week-card-title {
  color: var(--week-card-text);
}

.week-card-title + .week-card-saint {
  padding-top: 14px;
}

.week-card-saint + .week-card-saint {
  padding-top: 12px; //8px;
}
</style>
