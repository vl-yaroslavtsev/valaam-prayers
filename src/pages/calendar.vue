<template>
  <f7-page
    ref="pageRef"
    name="calendar"
    :page-content="false"
    @page:afterin="refreshToday"
    @page:tabshow="refreshToday"
  >
    <f7-navbar transparent>
      <f7-nav-left>
        <f7-link panel-open="left">
          <SvgIcon icon="burger" :size="32" />
        </f7-link>
      </f7-nav-left>

      <div class="calendar-navbar-center">
        <CalendarViewFilter
          v-model="calendarView"
          class="calendar-navbar-switcher"
          :class="{ 'is-hidden': showDayTitle }"
          :inert="showDayTitle"
          @reselect="scrollToTop"
        />
        <button
          type="button"
          class="calendar-navbar-day-title no-ripple"
          :class="{ 'is-visible': showDayTitle }"
          :tabindex="showDayTitle ? 0 : -1"
          :aria-hidden="!showDayTitle"
          @click="scrollToTop"
        >
          {{ dayNavTitle }}
        </button>
      </div>

      <f7-nav-right class="calendar-navbar-right">
        <Transition name="calendar-today">
          <f7-link
            v-if="showTodayButton"
            class="calendar-today-link"
            icon-only
            aria-label="Сегодня"
            @click="goToToday"
          >
            <svg
              class="calendar-today-icon"
              viewBox="0 0 24 24"
              fill="none"
              xmlns="http://www.w3.org/2000/svg"
              aria-hidden="true"
            >
              <rect
                x="4.25"
                y="6.25"
                width="15.5"
                height="13.5"
                rx="2"
                stroke="currentColor"
                stroke-width="1"
              />
              <path
                d="M8.5 4.25V7.25M15.5 4.25V7.25"
                stroke="currentColor"
                stroke-width="1"
                stroke-linecap="round"
              />
              <text
                x="12"
                y="16.6"
                text-anchor="middle"
                fill="currentColor"
                class="calendar-today-day"
              >
                {{ todayDay }}
              </text>
            </svg>
          </f7-link>
        </Transition>
      </f7-nav-right>
    </f7-navbar>

    <f7-page-content v-if="calendarView === 'month'">
      <CalendarMonth
        ref="monthRef"
        :selected-day-code="selectedDayCode"
        @select-day="openDay"
        @month-change="onMonthChange"
        @open-legend="openLegend"
      />
    </f7-page-content>
    <CalendarWeek
      v-else-if="calendarView === 'week'"
      ref="weekRef"
      v-model="selectedDayCode"
      @select-day="openDay"
    />
    <CalendarDay v-else v-model="selectedDayCode" :f7router="f7router" />
  </f7-page>
</template>
<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from "vue";
import SvgIcon from "@/components/SvgIcon.vue";
import CalendarViewFilter from "@/components/calendar/CalendarViewFilter.vue";
import CalendarMonth from "@/components/calendar/CalendarMonth.vue";
import CalendarDay from "@/components/calendar/CalendarDay.vue";
import CalendarWeek from "@/components/calendar/CalendarWeek.vue";
import { toDateCode } from "@/components/calendar/calendarMarkers";
import { formatDayShortDate } from "@/components/calendar/dayFormat";
import { useCalendarStore } from "@/stores/calendar";
import { useSettingsStore } from "@/stores/settings";

const props = defineProps({
  f7router: Object,
});

// Порог прокрутки в режиме «День» (px), после которого шапка дня уходит за край
// и переключатель в навбаре сменяется на дату дня
const DAY_TITLE_SCROLL_THRESHOLD = 120;

const calendarStore = useCalendarStore();
const settingsStore = useSettingsStore();
const pageRef = ref(null);
const monthRef = ref(null);
const weekRef = ref(null);
const today = ref(new Date());
const todayCode = computed(() => toDateCode(today.value));
const todayDay = computed(() => today.value.getDate());
const displayedMonth = ref(null);
const isDayScrolled = ref(false);
const refreshToday = () => {
  today.value = new Date();
};
// Вид запоминается: при следующем открытии вкладки показывается тот же
const calendarView = computed({
  get: () => settingsStore.calendarView,
  set: (view) => settingsStore.setCalendarView(view),
});
// День, с которого открываются виды «месяц», «неделя» и «день» (в последних он же обновляется
// при прокрутке и может задаваться снаружи по диплинку #calendar:/days/YYYYMMDD); null - сегодняшний
const selectedDayCode = computed({
  get: () => calendarStore.selectedDayCode,
  set: (code) => calendarStore.setSelectedDayCode(code),
});
const showTodayButton = computed(() => {
  if (calendarView.value === "month") {
    return (
      displayedMonth.value != null &&
      (displayedMonth.value.year !== today.value.getFullYear() ||
        displayedMonth.value.month !== today.value.getMonth())
    );
  }
  return selectedDayCode.value != null && selectedDayCode.value !== todayCode.value;
});
const showDayTitle = computed(() => calendarView.value === "day" && isDayScrolled.value);
const dayNavTitle = computed(() => formatDayShortDate(selectedDayCode.value ?? todayCode.value));

const onMonthChange = (year, month) => {
  displayedMonth.value = { year, month };
};

const getActiveScrollEl = () => {
  const pageEl = pageRef.value?.$el;
  if (!pageEl) return null;
  return (
    pageEl.querySelector("swiper-slide.swiper-slide-active .page-content") ??
    pageEl.querySelector(".page-content")
  );
};

const syncDayScrolled = (event) => {
  if (calendarView.value !== "day") {
    isDayScrolled.value = false;
    return;
  }
  const target = event?.target;
  if (!(target instanceof HTMLElement) || !target.classList.contains("page-content")) return;
  isDayScrolled.value = target.scrollTop >= DAY_TITLE_SCROLL_THRESHOLD;
};

const scrollToTop = () => {
  if (calendarView.value === "week") return;
  getActiveScrollEl()?.scrollTo({ top: 0, behavior: "smooth" });
};

// При смене вида синхронизируем прозрачность навбара и состояние прокрутки нового экрана
watch(calendarView, async () => {
  isDayScrolled.value = false;
  await nextTick();
  getActiveScrollEl()?.dispatchEvent(new Event("scroll"));
});

onMounted(() => {
  pageRef.value?.$el?.addEventListener("scroll", syncDayScrolled, { capture: true, passive: true });
});

onBeforeUnmount(() => {
  pageRef.value?.$el?.removeEventListener("scroll", syncDayScrolled, { capture: true });
});

const openDay = (code) => {
  selectedDayCode.value = code;
  calendarView.value = "day";
};

const openLegend = (url) => {
  props.f7router?.navigate(url);
};

const goToToday = () => {
  refreshToday();
  const code = todayCode.value;
  selectedDayCode.value = code;
  if (calendarView.value === "month") {
    monthRef.value?.goToDate(today.value);
  } else if (calendarView.value === "week") {
    weekRef.value?.scrollToDay(code);
  }
};
</script>

<style scoped lang="less">
.calendar-navbar-center {
  position: relative;
  z-index: 10;
  flex: 1;
  min-width: 0;
  height: 100%;
  display: flex;
  align-items: center;
  justify-content: center;
}

.calendar-navbar-switcher {
  transition: opacity 180ms ease, transform 180ms ease;

  &.is-hidden {
    opacity: 0;
    transform: translateY(-6px);
    pointer-events: none;
  }
}

.calendar-navbar-day-title {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 0 8px;
  border: 0;
  background: transparent;
  color: var(--f7-navbar-text-color);
  font-family: var(--font-family);
  font-size: var(--f7-navbar-title-font-size);
  line-height: var(--f7-navbar-title-line-height);
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
  cursor: pointer;
  opacity: 0;
  transform: translateY(6px);
  pointer-events: none;
  transition: opacity 180ms ease, transform 180ms ease;

  &.is-visible {
    opacity: 1;
    transform: translateY(0);
    pointer-events: auto;
  }
}

.calendar-navbar-right {
  min-width: 48px;
  margin-left: 4px;

  :deep(a.link.calendar-today-link) {
    padding: 0;
    justify-content: center;
  }
}

.calendar-today-icon {
  width: 28px;
  height: 28px;
  flex-shrink: 0;
  display: block;
}

.calendar-today-day {
  font-family: var(--font-family);
  font-size: 9.5px;
  font-weight: 400;
}

.calendar-today-enter-active,
.calendar-today-leave-active {
  transition: opacity 150ms ease, transform 150ms ease;
}

.calendar-today-enter-from,
.calendar-today-leave-to {
  opacity: 0;
  transform: scale(0.85);
}
</style>
