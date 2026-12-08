<template>
  <f7-card
    :class="[
      'week-card',
      `is-${tint.background}`,
      tint.outline && `is-outline-${tint.outline}`,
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
        <div v-if="saintLines.length" class="week-card-saints">
          <div v-for="(line, index) in saintLines" :key="index" class="week-card-saint">
            <SvgIcon
              v-if="line.sign"
              :class="[
                'week-card-saint-sign',
                { 'is-red-sign': isMajorFeast && !isEaster && line.sign !== 'six' },
              ]"
              :icon="HOLIDAY_SIGN_ICONS[line.sign]"
              :size="26"
              :color="signColor(line.sign)"
            />
            <span v-html="line.html"></span>
          </div>
        </div>
      </div>
    </f7-card-content>
  </f7-card>
</template>

<script setup lang="ts">
import { computed } from "vue";
import { useTheme } from "@/composables/useTheme";
import SvgIcon from "@/components/SvgIcon.vue";
import type { CalendarDayApiElement } from "@/services/api/DaysApi";
import {
  FASTING_ICONS,
  HOLIDAY_SIGN_ICONS,
  getDayHeader,
  parseDayCode,
  type HolidaySign,
} from "./dayFormat";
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

// Шестеричная служба - чёрный знак, остальные - акцентным цветом; на Пасхе все знаки белые
const signColor = (sign: HolidaySign) => {
  if (isEaster.value) return "white";
  if (sign === "six") return isDarkMode.value ? "baige-90" : "black-primary";
  return isDarkMode.value ? "primary-accent-70" : "primary-accent-50";
};
</script>

<style scoped lang="less">
.week-card {
  --week-card-text: var(--content-color-black-primary);
  --week-card-date: var(--content-color-black-primary);
  --week-card-faint: var(--content-color-black-40);
  --week-card-muted: var(--content-color-black-60);
  --week-card-accent: var(--brand-color-primary-accent-50);
  --week-card-feast: var(--week-card-accent);
  --week-card-outline: transparent;

  --f7-card-margin-horizontal: 0;
  --f7-card-margin-vertical: 0;
  --f7-card-bg-color: #f1f1f1;
  --f7-card-text-color: var(--week-card-text);

  box-shadow: inset 0 0 0 1px var(--week-card-outline);
  font-family: var(--font-family);
  cursor: pointer;

  p {
    margin: 0;
  }

  &.is-fast {
    --f7-card-bg-color: rgba(204, 230, 250, 0.4);
  }

  &.is-holiday {
    --f7-card-bg-color: var(--calendar-holiday);
  }

  &.is-great {
    --f7-card-bg-color: var(--calendar-great);
  }

  &.is-week {
    --f7-card-bg-color: rgba(244, 230, 199, 0.8);
  }

  &.is-easter {
    --f7-card-bg-color: var(--calendar-easter);
    --week-card-text: var(--content-color-white-100);
    --week-card-date: var(--content-color-white-100);
    --week-card-faint: rgba(255, 255, 255, 0.72);
    --week-card-muted: rgba(255, 255, 255, 0.88);
    --week-card-accent: #fff2c6;
    --week-card-feast: var(--content-color-white-100);
  }

  &.is-outline-valaam {
    --week-card-outline: var(--calendar-outline-valaam);
  }

  &.is-outline-memorial {
    --week-card-outline: var(--content-color-black-primary);
  }

  &.is-festive-date {
    --week-card-date: var(--calendar-red);
  }

  &.is-major-feast {
    --week-card-feast: var(--calendar-red);

    .week-card-saint-sign.is-red-sign {
      color: var(--calendar-red);
    }
  }
}

.dark .week-card {
  --week-card-text: var(--content-color-white-100);
  --week-card-date: var(--content-color-white-100);
  --week-card-faint: var(--content-color-baige-40);
  --week-card-muted: var(--content-color-baige-60);
  --week-card-accent: var(--brand-color-primary-accent-70);
  --week-card-feast: var(--week-card-accent);

  --f7-card-bg-color: var(--content-color-baige-10);

  &.is-fast {
    --f7-card-bg-color: rgba(204, 230, 250, 0.2);
  }

  &.is-holiday {
    --f7-card-bg-color: rgba(235, 87, 87, 0.2);
  }

  &.is-great {
    --f7-card-bg-color: var(--calendar-great);
  }

  &.is-week {
    --f7-card-bg-color: rgba(244, 221, 171, 0.2);
  }

  &.is-easter {
    --f7-card-bg-color: var(--calendar-easter);
    --week-card-text: var(--content-color-white-100);
    --week-card-date: var(--content-color-white-100);
    --week-card-faint: rgba(255, 255, 255, 0.72);
    --week-card-muted: rgba(255, 255, 255, 0.88);
    --week-card-accent: #fff2c6;
    --week-card-feast: var(--content-color-white-100);
  }

  &.is-outline-memorial {
    --week-card-outline: var(--content-color-white-100);
  }

  &.is-festive-date {
    --week-card-date: var(--calendar-red);
  }

  &.is-major-feast {
    --week-card-feast: var(--calendar-red);

    .week-card-saint-sign.is-red-sign {
      color: var(--calendar-red);
    }
  }
}

.week-card :deep(.card-content) {
  display: flex;
  flex-direction: column;
  gap: 12px;
  padding: 12px 14px;
}

.week-card-header {
  display: flex;
  align-items: center;
  gap: 10px;
  padding: 10px 0;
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

.week-card-body {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding-bottom: 10px;
  font-size: var(--mobile-main-text-regular-b2);
  line-height: var(--mobile-main-text-regular-b2-line-height);

  // Ссылки только окрашены: нажатие по карточке открывает день
  :deep(a) {
    color: var(--week-card-accent);
    text-decoration: none;
    pointer-events: none;
  }
}

.week-card-title {
  color: var(--week-card-text);
}

// Шесть строк святых, остальное обрезается многоточием
.week-card-saints {
  display: -webkit-box;
  -webkit-box-orient: vertical;
  -webkit-line-clamp: 6;
  line-clamp: 6;
  min-height: 80px;
  overflow: hidden;
  color: var(--week-card-muted);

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

.week-card-saint + .week-card-saint {
  padding-top: 12px; //8px;
}

.week-card-saint .week-card-saint-sign {
  display: inline-flex;
  vertical-align: top;
  margin-right: 6px;
}
</style>
