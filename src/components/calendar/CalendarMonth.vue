<template>
  <div class="calendar-month-view">
    <div class="calendar-month-card">
      <template v-if="range">
        <div ref="calendarEl" @click="onCalendarClick" />
        <Transition name="calendar-picker">
          <div
            v-if="pickerMode"
            class="calendar-picker-overlay"
            :style="{ top: `${toolbarHeight}px` }"
          >
            <div v-if="pickerMode === 'month'" class="calendar-picker-grid">
              <button
                v-for="(name, index) in MONTH_NAMES"
                :key="name"
                type="button"
                class="calendar-picker-tile"
                :class="{ 'is-active': index === viewMonth }"
                :disabled="!isMonthAvailable(index)"
                @click="selectMonth(index)"
              >
                {{ name }}
              </button>
            </div>
            <div v-else class="calendar-picker-grid calendar-picker-years">
              <button
                v-for="year in availableYears"
                :key="year"
                type="button"
                class="calendar-picker-tile"
                :class="{ 'is-active': year === viewYear }"
                @click="selectYear(year)"
              >
                {{ year }}
              </button>
            </div>
          </div>
        </Transition>
      </template>
      <LoadErrorState
        v-else-if="markersError"
        :kind="markersErrorKind ?? 'server'"
        offline-module="calendar"
        compact
        @retry="calendarStore.refreshMarkers()"
      />
      <div v-else class="calendar-month-state">
        <f7-preloader />
      </div>
    </div>

    <div class="calendar-month-card calendar-month-legend">
      <component
        :is="item.href ? 'a' : 'div'"
        v-for="item in legendItems"
        :key="item.title"
        class="calendar-month-legend-item"
        :class="{ 'is-clickable': Boolean(item.href) }"
        :href="item.href"
        @click.prevent.stop="item.href && emit('open-legend', item.href)"
      >
        <span :class="['calendar-month-legend-mark', item.markClass]"></span>
        <span class="calendar-month-legend-title">{{ item.title }}</span>
        <SvgIcon v-if="item.href" icon="arrow-small" :size="24" :color="arrowColor" />
      </component>
    </div>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { storeToRefs } from "pinia";
import { f7 } from "framework7-vue";
import type { Calendar } from "framework7/types";

import chevronLeft from "@/assets/icons/chevron-left.svg?raw";
import chevronRight from "@/assets/icons/chevron-right.svg?raw";
import LoadErrorState from "@/components/LoadErrorState.vue";
import SvgIcon from "@/components/SvgIcon.vue";
import { useTheme } from "@/composables/useTheme";
import {
  EASTER_ENTRY,
  HOLIDAY_CATEGORIES,
  resolveEasterItem,
  type HolidayCategoryId,
} from "@/js/churchCalendarCatalog";
import { useCalendarStore } from "@/stores/calendar";
import {
  DAY_CLASSES,
  buildDayStyles,
  clampMonthInRange,
  fromDateCode,
  getDaysRange,
  resolveMonthDate,
  toDateCode,
} from "./calendarMarkers";

const { selectedDayCode = null } = defineProps<{
  /** Код выбранного дня (YYYYMMDD), месяц которого нужно показать при открытии */
  selectedDayCode?: string | null;
}>();

const emit = defineEmits<{
  "select-day": [code: string];
  "month-change": [year: number, month: number];
  "open-legend": [url: string];
}>();

const MONTH_NAMES = [
  "Январь",
  "Февраль",
  "Март",
  "Апрель",
  "Май",
  "Июнь",
  "Июль",
  "Август",
  "Сентябрь",
  "Октябрь",
  "Ноябрь",
  "Декабрь",
];
// Индекс = Date.getDay(), неделя начинается с воскресенья
const DAY_NAMES_SHORT = ["Вс", "Пн", "Вт", "Ср", "Чт", "Пт", "Сб"];

interface LegendItem {
  title: string;
  markClass: string;
  category?: HolidayCategoryId;
  isEaster?: boolean;
}

const LEGEND: readonly LegendItem[] = [
  { title: EASTER_ENTRY.title, markClass: "is-easter", isEaster: true },
  ...HOLIDAY_CATEGORIES.map((cat) => ({
    title: cat.title,
    markClass: cat.markClass,
    category: cat.id,
  })),
];

const { isDarkMode } = useTheme();
const arrowColor = computed(() => (isDarkMode.value ? "baige-40" : "black-40"));

const calendarStore = useCalendarStore();
const { markers, markersError, markersErrorKind } = storeToRefs(calendarStore);

const styles = computed(() => (markers.value ? buildDayStyles(markers.value.days) : null));
// Границы берём из самих дней: так они не зависят от часового пояса пользователя
const range = computed(() => (markers.value ? getDaysRange(markers.value.days) : null));

const calendarEl = ref<HTMLElement | null>(null);
const viewYear = ref(0);
const viewMonth = ref(0);

const activeYear = computed(() => viewYear.value || new Date().getFullYear());

const legendItems = computed(() => {
  const year = activeYear.value;
  const easterCode = resolveEasterItem(year).code;
  const isEasterAvailable = !styles.value || styles.value.has(easterCode);

  return LEGEND.map((item) => {
    if (item.isEaster) {
      return {
        ...item,
        href: isEasterAvailable ? `/days/${easterCode}` : undefined,
      };
    }
    return {
      ...item,
      href: item.category ? `/calendar/holidays/${year}/${item.category}` : undefined,
    };
  });
});
const pickerMode = ref<"month" | "year" | null>(null);
const toolbarHeight = ref(65);
let calendar: Calendar.Calendar | null = null;

const monthIndexOf = (date: Date) => date.getFullYear() * 12 + date.getMonth();
const viewIndex = computed(() => viewYear.value * 12 + viewMonth.value);
const minIndex = computed(() => (range.value ? monthIndexOf(range.value.min) : 0));
const maxIndex = computed(() => (range.value ? monthIndexOf(range.value.max) : 0));
const canPrevMonth = computed(() => viewIndex.value > minIndex.value);
const canNextMonth = computed(() => viewIndex.value < maxIndex.value);
const canPrevYear = computed(() => viewIndex.value - 12 >= minIndex.value);
const canNextYear = computed(() => viewIndex.value + 12 <= maxIndex.value);

const availableYears = computed(() => {
  if (!range.value) return [];
  const years: number[] = [];
  for (let y = range.value.min.getFullYear(); y <= range.value.max.getFullYear(); y += 1) {
    years.push(y);
  }
  return years;
});

function isMonthAvailable(month: number): boolean {
  const index = viewYear.value * 12 + month;
  return index >= minIndex.value && index <= maxIndex.value;
}

function syncPickerClasses() {
  const root = calendar?.$el?.[0];
  if (!root) return;
  root.querySelector(".current-month-value")?.classList.toggle("is-picker-open", pickerMode.value === "month");
  root.querySelector(".current-year-value")?.classList.toggle("is-picker-open", pickerMode.value === "year");
}

function syncView(instance: Calendar.Calendar) {
  viewYear.value = instance.currentYear;
  viewMonth.value = instance.currentMonth;
  emit("month-change", instance.currentYear, instance.currentMonth);
  const root = instance.$el?.[0];
  if (!root) return;
  const toggle = (selector: string, enabled: boolean) => {
    root.querySelector(selector)?.classList.toggle("is-disabled", !enabled);
  };
  toggle(".calendar-prev-month-button", canPrevMonth.value);
  toggle(".calendar-next-month-button", canNextMonth.value);
  toggle(".calendar-prev-year-button", canPrevYear.value);
  toggle(".calendar-next-year-button", canNextYear.value);
  syncPickerClasses();
}

function togglePicker(mode: "month" | "year") {
  if (pickerMode.value === mode) {
    pickerMode.value = null;
    return;
  }
  const toolbarEl = calendarEl.value?.querySelector<HTMLElement>(".toolbar");
  if (toolbarEl) toolbarHeight.value = toolbarEl.offsetHeight;
  pickerMode.value = mode;
}

function onCalendarClick(event: MouseEvent) {
  const target = event.target as HTMLElement | null;
  if (!target) return;
  if (target.closest(".current-month-value")) {
    togglePicker("month");
    return;
  }
  if (target.closest(".current-year-value")) {
    togglePicker("year");
    return;
  }
  if (target.closest(".calendar-prev-month-button, .calendar-next-month-button")) {
    pickerMode.value = null;
  }
}

function selectMonth(month: number) {
  if (!calendar || !isMonthAvailable(month)) return;
  if (month !== calendar.currentMonth) {
    calendar.setYearMonth(viewYear.value, month, 0);
    syncView(calendar);
  }
  pickerMode.value = null;
}

function selectYear(year: number) {
  if (!calendar || !range.value) return;
  const target = clampMonthInRange(year, viewMonth.value, range.value);
  if (target.year !== calendar.currentYear || target.month !== calendar.currentMonth) {
    calendar.setYearMonth(target.year, target.month, 0);
    syncView(calendar);
  }
  pickerMode.value = null;
}

function navSelector(kind: "month" | "year"): string {
  const prevClass = kind === "month" ? "calendar-prev-month-button" : "calendar-prev-year-button";
  const nextClass = kind === "month" ? "calendar-next-month-button" : "calendar-next-year-button";
  const valueClass = kind === "month" ? "current-month-value" : "current-year-value";
  const prevLabel = kind === "month" ? "Предыдущий месяц" : "Предыдущий год";
  const nextLabel = kind === "month" ? "Следующий месяц" : "Следующий год";
  const valueLabel = kind === "month" ? "Выбор месяца" : "Выбор года";
  return `<div class="calendar-${kind}-selector toolbar-pane"><a class="link icon-only ${prevClass}" aria-label="${prevLabel}">${chevronLeft}</a><a class="${valueClass} link" aria-label="${valueLabel}"></a><a class="link icon-only ${nextClass}" aria-label="${nextLabel}">${chevronRight}</a></div>`;
}

function destroyCalendar() {
  calendar?.destroy();
  calendar = null;
}

function createCalendar(days: { min: Date; max: Date }) {
  if (!calendarEl.value) return;

  const instance = f7.calendar.create({
    containerEl: calendarEl.value,
    cssClass: "month-calendar",
    toolbar: true,
    monthPicker: false,
    yearPicker: false,
    renderMonthSelector: () => navSelector("month"),
    renderYearSelector: () => navSelector("year"),
    firstDay: 1,
    weekendDays: [0],
    monthNames: MONTH_NAMES,
    dayNamesShort: DAY_NAMES_SHORT,
    minDate: days.min,
    maxDate: days.max,
    // Дней, которых нет в API, нет в карте стилей: они неактивны
    disabled: (date: Date) => !styles.value?.has(toDateCode(date)),
    rangesClasses: DAY_CLASSES.map((cssClass) => ({
      cssClass,
      range: (date: Date) => styles.value?.get(toDateCode(date))?.includes(cssClass) ?? false,
    })),
    on: {
      dayClick: (_calendar: Calendar.Calendar, _dayEl: HTMLElement, year: number, month: number, day: number) => {
        emit("select-day", toDateCode(new Date(year, month, day)));
      },
      // В аргументах события приходит ещё старый месяц, поэтому читаем его из календаря
      monthYearChangeStart: (changed: Calendar.Calendar) => syncView(changed),
    },
  });
  calendar = instance;

  // Открываем месяц выбранного дня (или сегодня), зажатый в диапазон API
  const start = resolveMonthDate(selectedDayCode, days);
  if (start.getFullYear() !== instance.currentYear || start.getMonth() !== instance.currentMonth) {
    instance.setYearMonth(start.getFullYear(), start.getMonth(), 0);
  }
  syncView(instance);
}

function goToDate(date: Date) {
  pickerMode.value = null;
  if (!calendar || !range.value) return;
  const target = date < range.value.min ? range.value.min : date > range.value.max ? range.value.max : date;
  if (target.getFullYear() !== calendar.currentYear || target.getMonth() !== calendar.currentMonth) {
    calendar.setYearMonth(target.getFullYear(), target.getMonth(), 0);
    syncView(calendar);
  }
}

defineExpose({ goToDate });

function syncCalendar() {
  const days = range.value;
  if (!days) {
    destroyCalendar();
    return;
  }
  if (!calendar) {
    createCalendar(days);
    return;
  }
  calendar.params.minDate = days.min;
  calendar.params.maxDate = days.max;
  calendar.update();
  syncView(calendar);
}

onMounted(syncCalendar);
// flush: "post" - контейнер календаря появляется в DOM только после рендера
watch(markers, syncCalendar, { flush: "post" });
watch(pickerMode, syncPickerClasses);
watch(
  () => selectedDayCode,
  (code) => {
    if (code) goToDate(fromDateCode(code));
  }
);
onBeforeUnmount(destroyCalendar);
</script>

<style scoped lang="less">
.calendar-month-view {
  display: flex;
  flex-direction: column;
  gap: 14px;
  padding: 20px var(--f7-block-padding-horizontal) 20px;
  font-family: var(--font-family);
}

.calendar-month-card {
  position: relative;
  overflow: hidden;
  border-radius: 16px;
  background: var(--calendar-card-bg);
  color: var(--calendar-text);
}

.calendar-picker-overlay {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 30;
  display: flex;
  flex-direction: column;
  background: var(--calendar-card-bg);
  overflow-y: auto;
  -webkit-overflow-scrolling: touch;
}

.calendar-picker-grid {
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  grid-auto-rows: 1fr;
  gap: 8px;
  flex: 1;
  padding: 16px 20px 20px;
  box-sizing: border-box;
}

.calendar-picker-years {
  grid-auto-rows: minmax(52px, 1fr);
}

.calendar-picker-tile {
  position: relative;
  isolation: isolate;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 8px 4px;
  border: 0;
  border-radius: 12px;
  background: var(--content-color-black-5);
  color: var(--calendar-text);
  --f7-touch-ripple-color: var(--f7-touch-ripple-black);
  font-family: var(--font-family);
  font-size: var(--mobile-main-text-bold-b3);
  font-weight: 700;
  line-height: 1.2;
  cursor: pointer;

  &.is-active {
    background: var(--brand-color-primary-accent-50);
    color: var(--content-color-white-100);
    --f7-touch-ripple-color: var(--f7-touch-ripple-white);
  }

  &:disabled {
    background: transparent;
    color: var(--calendar-text-muted);
    opacity: 0.4;
    cursor: default;
    pointer-events: none;
  }
}

.dark .calendar-picker-tile {
  background: var(--content-color-baige-5);
  --f7-touch-ripple-color: var(--f7-touch-ripple-white);

  &.is-active {
    background: var(--brand-color-primary-accent-70);
    color: var(--content-color-black-primary);
    --f7-touch-ripple-color: var(--f7-touch-ripple-black);
  }

  &:disabled {
    background: transparent;
  }
}

.calendar-picker-enter-active,
.calendar-picker-leave-active {
  transition: opacity 150ms ease;
}

.calendar-picker-enter-from,
.calendar-picker-leave-to {
  opacity: 0;
}

.calendar-month-state {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 16px;
  padding: 40px 24px;
  font-size: var(--mobile-main-text-regular-b3);
  text-align: center;

  p {
    margin: 0;
  }
}

.calendar-month-legend {
  display: flex;
  flex-direction: column;
  padding: 6px 0;
  font-size: var(--mobile-main-text-regular-b3);
  line-height: var(--mobile-main-text-regular-b3-line-height);
}

.calendar-month-legend-item {
  display: flex;
  align-items: center;
  gap: 14px;
  padding: 13px 16px 13px 20px;
  color: inherit;
  text-decoration: none;

  &.is-clickable {
    cursor: pointer;
  }
}

.calendar-month-legend-title {
  flex: 1;
  min-width: 0;
}

.calendar-month-legend-mark {
  flex-shrink: 0;
  box-sizing: border-box;
  width: 22px;
  height: 22px;
  border-radius: 50%;

  &.is-easter {
    background-color: var(--calendar-easter);
  }

  &.is-holiday {
    background-color: var(--calendar-holiday);
  }

  &.is-valaam {
    border: 1.5px solid var(--calendar-outline-valaam);
  }

  &.is-fast {
    background-color: var(--calendar-fast-band);
  }

  &.is-week {
    background-color: var(--calendar-week-band);
  }

  &.is-memorial {
    border: 1px solid var(--calendar-outline-memorial);
  }
}
</style>

<style lang="less">
// Fallback для старых WebView (Chrome < 84) без поддержки flexbox gap.
// Вынесен из scoped: вложенные селекторы внутри :global(...) в @vue/compiler-sfc
// компилируются в голый `html.no-flex-gap { ... }` и сдвигают всю страницу.
html.no-flex-gap {
  .calendar-month-view > :not(:first-child) {
    margin-top: 14px;
  }

  .calendar-month-state > :not(:first-child) {
    margin-top: 16px;
  }

  .calendar-month-legend-item > :not(:first-child) {
    margin-left: 14px;
  }
}
</style>
