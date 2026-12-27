<template>
  <div class="rite-date" @click="openCalendar">
    <input
      ref="inputEl"
      class="rite-date__input"
      type="text"
      name="date"
      aria-label="Дата поминовения"
      :value="label"
      :size="Math.max(label.length, 1)"
      :disabled="disabled"
    />
    <!-- В SVG много пустых полей: 32px дают рисунок около 16px, как иконка в макете -->
    <SvgIcon class="rite-date__icon" icon="calendar" :size="32" color="primary-accent-50" />

    <Teleport v-if="calendarRootEl" :to="calendarRootEl">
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
              @click.stop="selectMonth(index)"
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
              @click.stop="selectYear(year)"
            >
              {{ year }}
            </button>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>

<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, ref, watch } from "vue";
import { f7 } from "framework7-vue";
import type { Calendar } from "framework7/types";
import chevronLeft from "@/assets/icons/chevron-left.svg?raw";
import chevronRight from "@/assets/icons/chevron-right.svg?raw";
import SvgIcon from "@/components/SvgIcon.vue";
import { clampMonthInRange } from "@/components/calendar/calendarMarkers";
import { formatPeriodLong } from "@/services/rites/ritesFormat";
import {
  dayTsToWallDate,
  getToDate,
  isValidDate,
  wallDateToDayTs,
} from "@/services/rites/ritesDates";
import type { RiteType, TypeRestriction } from "@/services/rites/ritesApi";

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

const { type, minDate, maxDate, restrictions, disabled = false } = defineProps<{
  type: RiteType | null;
  /** Ближайшая допустимая дата: начало московского дня */
  minDate: number;
  /** Верхняя граница выбора: начало последнего допустимого московского дня */
  maxDate: number;
  restrictions: TypeRestriction[];
  disabled?: boolean;
}>();

/** Начало московского дня первого дня поминовения; null, пока дата не выбрана */
const model = defineModel<number | null>({ default: null });

const inputEl = ref<HTMLInputElement | null>(null);
const calendarRootEl = ref<HTMLElement | null>(null);
const viewYear = ref(0);
const viewMonth = ref(0);
const pickerMode = ref<"month" | "year" | null>(null);
const toolbarHeight = ref(65);
let calendar: Calendar.Calendar | null = null;
let clickTargetEl: HTMLElement | null = null;

const dateRange = computed(() => {
  if (!minDate || !maxDate) return null;
  return { min: dayTsToWallDate(minDate), max: dayTsToWallDate(maxDate) };
});

const monthIndexOf = (date: Date) => date.getFullYear() * 12 + date.getMonth();
const viewIndex = computed(() => viewYear.value * 12 + viewMonth.value);
const minIndex = computed(() => (dateRange.value ? monthIndexOf(dateRange.value.min) : 0));
const maxIndex = computed(() => (dateRange.value ? monthIndexOf(dateRange.value.max) : 0));
const canPrevMonth = computed(() => !dateRange.value || viewIndex.value > minIndex.value);
const canNextMonth = computed(() => !dateRange.value || viewIndex.value < maxIndex.value);
const canPrevYear = computed(() => !dateRange.value || viewIndex.value - 12 >= minIndex.value);
const canNextYear = computed(() => !dateRange.value || viewIndex.value + 12 <= maxIndex.value);

const availableYears = computed(() => {
  if (!dateRange.value) return [];
  const years: number[] = [];
  for (let y = dateRange.value.min.getFullYear(); y <= dateRange.value.max.getFullYear(); y += 1) {
    years.push(y);
  }
  return years;
});

function isMonthAvailable(month: number): boolean {
  if (!dateRange.value) return true;
  const index = viewYear.value * 12 + month;
  return index >= minIndex.value && index <= maxIndex.value;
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

function syncPickerClasses(): void {
  const root = calendar?.$el?.[0];
  if (!root) return;
  root.querySelector(".current-month-value")?.classList.toggle("is-picker-open", pickerMode.value === "month");
  root.querySelector(".current-year-value")?.classList.toggle("is-picker-open", pickerMode.value === "year");
}

function syncView(instance: Calendar.Calendar): void {
  viewYear.value = instance.currentYear;
  viewMonth.value = instance.currentMonth;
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

function togglePicker(mode: "month" | "year"): void {
  if (pickerMode.value === mode) {
    pickerMode.value = null;
    return;
  }
  const toolbarEl = calendarRootEl.value?.querySelector<HTMLElement>(".toolbar");
  if (toolbarEl) toolbarHeight.value = toolbarEl.offsetTop + toolbarEl.offsetHeight;
  pickerMode.value = mode;
}

function onCalendarClick(event: MouseEvent): void {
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
  if (
    target.closest(
      ".calendar-prev-month-button, .calendar-next-month-button, .calendar-prev-year-button, .calendar-next-year-button",
    )
  ) {
    pickerMode.value = null;
  }
}

function attachCalendarClick(root: HTMLElement | null): void {
  detachCalendarClick();
  if (!root) return;
  root.addEventListener("click", onCalendarClick);
  clickTargetEl = root;
}

function detachCalendarClick(): void {
  if (!clickTargetEl) return;
  clickTargetEl.removeEventListener("click", onCalendarClick);
  clickTargetEl = null;
}

function selectMonth(month: number): void {
  if (!calendar || !isMonthAvailable(month)) return;
  if (month !== calendar.currentMonth) {
    calendar.setYearMonth(viewYear.value, month, 0);
    syncView(calendar);
  }
  pickerMode.value = null;
}

function selectYear(year: number): void {
  if (!calendar || !dateRange.value) return;
  const target = clampMonthInRange(year, viewMonth.value, dateRange.value);
  if (target.year !== calendar.currentYear || target.month !== calendar.currentMonth) {
    calendar.setYearMonth(target.year, target.month, 0);
    syncView(calendar);
  }
  pickerMode.value = null;
}

/** Календарь открывается по полю. Клик по иконке рядом тоже его открывает */
function openCalendar(event: MouseEvent): void {
  if (disabled || event.target === inputEl.value) return;
  inputEl.value?.click();
}

/** Один день или период: «27 ноября 2026» / «27 ноября - 5 января 2027» */
const label = computed(() => {
  if (!model.value) return "";
  const from = model.value;
  const to = type ? getToDate(from, type) : from;
  const period = formatPeriodLong({ from: { ts: from, value: "" }, to: { ts: to, value: "" } });
  return period ? [period.from, period.to].filter(Boolean).join(" - ") : "";
});

/** Подсветка дней поминовения: начало, середина и конец периода. Один день — и начало, и конец */
function inPeriod(date: Date, position: "start" | "middle" | "end"): boolean {
  if (!model.value || !type) return false;
  const from = model.value;
  const to = getToDate(from, type);
  const day = wallDateToDayTs(date);
  if (to <= from) return day === from && position !== "middle";
  if (position === "start") return day === from;
  if (position === "end") return day === to;
  return day > from && day < to;
}

function syncParams(instance: Calendar.Calendar): void {
  instance.params.minDate = minDate ? dayTsToWallDate(minDate) : undefined;
  instance.params.maxDate = maxDate ? dayTsToWallDate(maxDate) : undefined;
  instance.params.disabled = (date: Date) =>
    !type || !isValidDate(wallDateToDayTs(date), type, restrictions);
}

function syncValue(instance: Calendar.Calendar): void {
  const current = instance.value?.[0];
  if (model.value) {
    if (!current || wallDateToDayTs(current) !== model.value) {
      instance.setValue([dayTsToWallDate(model.value)]);
    }
  } else if (current) {
    instance.setValue([]);
  }
  // Закрытый календарь отрисуется заново при открытии, а update() без разметки падает
  if (instance.opened) instance.update();
}

onMounted(() => {
  if (!inputEl.value) return;

  const instance = f7.calendar.create({
    inputEl: inputEl.value,
    openIn: "auto",
    cssClass: "rite-calendar",
    scrollToInput: false,
    // На телефоне календарь открывается листом. Подложка как у остальных листов;
    // закрытие по ней уже включено у календаря по умолчанию
    backdrop: true,
    closeOnSelect: true,
    monthPicker: false,
    yearPicker: false,
    renderMonthSelector: () => navSelector("month"),
    renderYearSelector: () => navSelector("year"),
    firstDay: 1,
    weekendDays: [0],
    monthNames: MONTH_NAMES,
    dayNamesShort: DAY_NAMES_SHORT,
    toolbarCloseText: "Готово",
    // Надпись в поле собираем сами: период, а не один день
    formatValue: () => label.value,
    rangesClasses: [
      { cssClass: "rite-day-start", range: (date: Date) => inPeriod(date, "start") },
      { cssClass: "rite-day-middle", range: (date: Date) => inPeriod(date, "middle") },
      { cssClass: "rite-day-end", range: (date: Date) => inPeriod(date, "end") },
    ],
    on: {
      open: (cal: Calendar.Calendar) => {
        const root = cal.$el?.[0] ?? null;
        calendarRootEl.value = root;
        document.documentElement.classList.add("rite-calendar-open");
        attachCalendarClick(root);
        pickerMode.value = null;
        syncView(cal);
      },
      monthYearChangeStart: (cal: Calendar.Calendar) => syncView(cal),
      close: () => {
        pickerMode.value = null;
        detachCalendarClick();
      },
      closed: () => {
        calendarRootEl.value = null;
        document.documentElement.classList.remove("rite-calendar-open");
      },
      change: (_calendar: Calendar.Calendar, values: unknown) => {
        const picked = (values as Date[])[0];
        if (picked) model.value = wallDateToDayTs(picked);
      },
    },
  });
  calendar = instance;
  syncParams(instance);
  syncValue(instance);
});

// Тип, ограничения, границы и выбранный день влияют на допустимые и подсвеченные дни
watch([() => type, () => minDate, () => maxDate, () => restrictions, model], () => {
  if (!calendar) return;
  syncParams(calendar);
  syncValue(calendar);
  if (calendar.opened) syncView(calendar);
});

watch(pickerMode, syncPickerClasses);

onBeforeUnmount(() => {
  detachCalendarClick();
  calendarRootEl.value = null;
  document.documentElement.classList.remove("rite-calendar-open");
  calendar?.destroy();
  calendar = null;
});
</script>

<style lang="less">
// Календарь рендерится вне записки (лист или поповер), поэтому стили не привязаны к .rite-popup
.sheet-modal.calendar.calendar-sheet.rite-calendar {
  --f7-sheet-bg-color: #fff;
  --f7-toolbar-bg-color: #fff;
  height: auto;
  padding-bottom: calc(20px + var(--f7-safe-area-bottom));
  background: #fff;

  .calendar-picker-overlay {
    padding-bottom: var(--f7-safe-area-bottom);
  }
}

.popover.calendar-popover:has(.rite-calendar) {
  --f7-popover-bg-color: #fff;
  --f7-toolbar-bg-color: #fff;
  --f7-calendar-popover-width: 343px;
  background: #fff;

  .calendar.rite-calendar {
    --calendar-side-padding: 24px;
    height: auto;
    padding-bottom: 20px;
  }
}

.rite-calendar {
  // Сетка как в макете и в Календаре «Месяц»: белая, числа чёрные
  --calendar-day-size: 40px;
  --calendar-row-gap: 6px;
  --calendar-side-padding: 24px;

  --f7-calendar-day-size: var(--calendar-day-size);
  --f7-calendar-day-font-size: var(--mobile-main-text-bold-b2);
  --f7-calendar-week-header-height: 48px;
  --f7-calendar-week-header-font-size: 12px;
  --f7-calendar-sheet-bg-color: #fff;
  --f7-calendar-modal-bg-color: #fff;
  --f7-calendar-week-header-bg-color: #fff;
  --f7-calendar-week-header-text-color: var(--content-color-black-60);
  --rite-range-bg: #f4e6c7;

  color: #1f1b1a;
  background: #fff;
  font-family: var(--font-family);

  > .toolbar {
    --f7-toolbar-height: auto;
    --f7-toolbar-bg-color: #fff;
    --f7-toolbar-border-color: transparent;
    --f7-toolbar-text-color: #1f1b1a;
    --f7-bars-link-color: #1f1b1a;

    position: relative;
    top: auto;
    left: auto;
    right: auto;
    z-index: auto;
    height: auto;
    min-height: 0;
    margin: 0;
    overflow: visible;
    background: #fff;

    &::before,
    &::after {
      display: none;
    }

    .toolbar-inner {
      position: relative;
      top: auto;
      height: auto;
      min-height: 0;
      padding: 20px var(--calendar-side-padding);
      justify-content: space-between;
      overflow: visible;
      border-bottom: 1px solid var(--content-color-black-20);
    }
  }

  .calendar-month-selector,
  .calendar-year-selector {
    display: flex;
    align-items: center;
    justify-content: flex-start;
    gap: 8px;
    width: auto;
    max-width: none;
    margin: 0;
    flex-shrink: 0;
    color: #1f1b1a;

    a.link {
      min-width: 0;
      min-height: 0;
      height: auto;
      padding: 0;
      color: #1f1b1a;
    }

    a.icon-only {
      width: 24px;
      min-width: 24px;
    }

    .is-disabled {
      opacity: 0.3;
      pointer-events: none;
    }

    .current-month-value,
    .current-year-value {
      font-size: var(--mobile-main-text-bold-b3);
      font-weight: 700;
      line-height: var(--mobile-main-text-bold-b3-line-height);
      text-decoration: none;

      &.is-picker-open {
        color: var(--brand-color-primary-accent-50);
      }
    }

    svg {
      display: block;
      width: 24px;
      height: 24px;
    }
  }

  .calendar-week-header {
    padding: 0 var(--calendar-side-padding);

    .calendar-week-day {
      opacity: 0.7;
    }
  }

  // 6 строк по 40px и 5 зазоров по 6px — как в Календаре «Месяц»
  .calendar-months {
    flex-shrink: 0;
    height: calc(var(--calendar-day-size) * 6 + var(--calendar-row-gap) * 5);
  }

  .calendar-month {
    gap: var(--calendar-row-gap);
  }

  .calendar-row {
    flex-shrink: 0;
    height: var(--calendar-day-size);
    padding: 0 var(--calendar-side-padding);
  }

  .calendar-day {
    position: relative;
    height: var(--calendar-day-size);
    font-weight: 700;
    color: #1f1b1a;
  }

  .calendar-day-number {
    z-index: 1;
    font-weight: 700;
    background: none;
    color: inherit;
  }

  .calendar-day-weekend {
    color: var(--red-r-100);
  }

  // Числа соседнего месяца
  .calendar-day-prev,
  .calendar-day-next {
    color: var(--content-color-black-60);

    &.calendar-day-weekend {
      color: var(--red-r-60);
    }
  }

  // Недоступные для выбора: и этого месяца, и соседнего
  .calendar-day-disabled {
    color: var(--content-color-black-20);

    &.calendar-day-weekend {
      color: rgba(235, 87, 87, 0.2);
    }
  }

  // Выбранный день не красится кругом темы: цвет даёт полоса периода
  .calendar-day-selected .calendar-day-number {
    background: none;
    color: inherit;
  }

  // Период поминовения: плашка по геометрии как в Календаре «Месяц» (высота 40px, концы скруглены, один день — круг)
  .calendar-day.rite-day-start,
  .calendar-day.rite-day-middle,
  .calendar-day.rite-day-end {
    color: #1f1b1a;

    &.calendar-day-weekend {
      color: var(--red-r-100);
    }

    // Хвостики соседних месяцев в периоде приглушены, чтобы не сливаться с текущим месяцем
    &.calendar-day-prev,
    &.calendar-day-next {
      color: var(--content-color-black-60);

      &.calendar-day-weekend {
        color: var(--red-r-60);
      }

      &::before {
        opacity: 0.45;
      }
    }

    &::before {
      content: "";
      position: absolute;
      z-index: 0;
      top: 0;
      bottom: 0;
      left: 0;
      right: 0;
      background: var(--rite-range-bg);
      pointer-events: none;
    }

    .calendar-day-number {
      z-index: 1;
      background: none;
      color: inherit;
    }
  }

  .calendar-day.rite-day-start::before,
  .calendar-day.rite-day-middle:first-child::before,
  .calendar-day.rite-day-end:first-child::before {
    left: calc((100% - var(--calendar-day-size)) / 2);
    border-top-left-radius: calc(var(--calendar-day-size) / 2);
    border-bottom-left-radius: calc(var(--calendar-day-size) / 2);
  }

  .calendar-day.rite-day-end::before,
  .calendar-day.rite-day-middle:last-child::before,
  .calendar-day.rite-day-start:last-child::before {
    right: calc((100% - var(--calendar-day-size)) / 2);
    border-top-right-radius: calc(var(--calendar-day-size) / 2);
    border-bottom-right-radius: calc(var(--calendar-day-size) / 2);
  }

  .calendar-day-today .calendar-day-number {
    background: none;
    color: inherit;
  }

  // Оверлей выбора месяца/года — как в Календаре «Месяц» (всегда светлый, как сама шторка записки)
  .calendar-picker-overlay {
    position: absolute;
    left: 0;
    right: 0;
    bottom: 0;
    z-index: 30;
    display: flex;
    flex-direction: column;
    background: #fff;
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
    color: #1f1b1a;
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
      color: var(--content-color-black-60);
      opacity: 0.4;
      cursor: default;
      pointer-events: none;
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
}

// Лист календаря рисуется поверх попапа, поэтому подложка должна быть выше попапа (без :has() для Chrome < 105)
html.rite-calendar-open .sheet-backdrop.backdrop-in {
  z-index: 12000;
}
</style>
