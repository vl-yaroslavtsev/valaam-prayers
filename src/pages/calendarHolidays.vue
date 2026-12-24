<template>
  <f7-page name="calendar-holidays">
    <f7-navbar large transparent title="Праздники и посты" back-link />

    <div class="holidays-content">
      <section class="holidays-card holidays-year-card">
        <div class="holidays-year-bar">
          <button
            type="button"
            class="holidays-year-btn"
            aria-label="Предыдущий год"
            :disabled="selectedYear <= MIN_YEAR"
            @click="changeYear(-1)"
          >
            <SvgIcon icon="chevron-left" :size="24" :color="navIconColor" />
          </button>
          <span class="holidays-year-title">{{ selectedYear }} год</span>
          <button
            type="button"
            class="holidays-year-btn"
            aria-label="Следующий год"
            :disabled="selectedYear >= MAX_YEAR"
            @click="changeYear(1)"
          >
            <SvgIcon icon="chevron-right" :size="24" :color="navIconColor" />
          </button>
        </div>

        <hr class="holidays-line" />

        <component
          :is="isDayAvailable(easter.code) ? 'a' : 'div'"
          class="holidays-easter-row"
          :class="{ 'is-clickable': isDayAvailable(easter.code) }"
          :href="isDayAvailable(easter.code) ? `/days/${easter.code}` : undefined"
          @click.prevent.stop="openDay(easter.code)"
        >
          <span class="holidays-dot is-easter" aria-hidden="true"></span>
          <span class="holidays-row-text">
            <span class="holidays-row-date">{{ formatItemDate(easter) }}</span>
            <span class="holidays-row-title">{{ easter.title }}</span>
          </span>
          <SvgIcon
            v-if="isDayAvailable(easter.code)"
            icon="arrow-small"
            :size="24"
            :color="arrowColor"
          />
        </component>
      </section>

      <div ref="chipsRef" class="holidays-chips" role="tablist" aria-label="Категории календаря">
        <f7-chip
          v-for="cat in HOLIDAY_CATEGORIES"
          :key="cat.id"
          :data-category="cat.id"
          :text="cat.shortTitle"
          :class="{ 'chip-selected': selectedCategory === cat.id }"
          role="tab"
          :aria-selected="selectedCategory === cat.id"
          @click="selectCategory(cat.id)"
        >
          <template #media>
            <span :class="['holidays-chip-dot', cat.markClass]" aria-hidden="true"></span>
          </template>
        </f7-chip>
      </div>

      <section class="holidays-intro">
        <h2 class="holidays-category-title">{{ categoryData.meta.title }}</h2>
        <p class="holidays-category-desc">{{ categoryData.meta.description }}</p>
      </section>

      <section
        v-for="(group, groupIndex) in categoryData.groups"
        :key="group.name ?? groupIndex"
        class="holidays-group"
      >
        <div v-if="group.name || group.description" class="holidays-group-header">
          <h3 v-if="group.name" class="holidays-group-title">{{ group.name }}</h3>
          <p v-if="group.description" class="holidays-group-desc">{{ group.description }}</p>
        </div>

        <div class="holidays-card holidays-list">
          <template v-for="(item, itemIndex) in group.items" :key="`${item.code}-${itemIndex}`">
            <hr v-if="itemIndex > 0" class="holidays-line" />
            <component
              :is="isDayAvailable(item.code) ? 'a' : 'div'"
              class="holidays-list-row"
              :class="{ 'is-clickable': isDayAvailable(item.code) }"
              :href="isDayAvailable(item.code) ? `/days/${item.code}` : undefined"
              @click.prevent.stop="openDay(item.code)"
            >
              <span class="holidays-row-text">
                <span class="holidays-row-date">{{ formatItemDate(item) }}</span>
                <span class="holidays-row-title">{{ item.title }}</span>
                <span v-if="item.description" class="holidays-row-desc">{{ item.description }}</span>
              </span>
              <SvgIcon
                v-if="isDayAvailable(item.code)"
                icon="arrow-small"
                :size="24"
                :color="arrowColor"
              />
            </component>
          </template>
        </div>
      </section>
    </div>
  </f7-page>
</template>

<script setup lang="ts">
import { computed, nextTick, onMounted, ref } from "vue";
import { storeToRefs } from "pinia";
import type { Router } from "framework7/types";
import SvgIcon from "@/components/SvgIcon.vue";
import { useTheme } from "@/composables/useTheme";
import {
  HOLIDAY_CATEGORIES,
  getHolidayCategoryData,
  isHolidayCategoryId,
  resolveEasterItem,
  type HolidayCategoryId,
  type ResolvedHolidayItem,
} from "@/js/churchCalendarCatalog";
import { formatDate } from "@/js/utils";
import { useCalendarStore } from "@/stores/calendar";

const MIN_YEAR = 1900;
const MAX_YEAR = 2199;

const { year, category, f7router } = defineProps<{
  year?: string;
  category?: string;
  f7router: Router.Router;
}>();

const parseInitialYear = (raw?: string): number => {
  const parsed = Number(raw);
  if (Number.isInteger(parsed) && parsed >= MIN_YEAR && parsed <= MAX_YEAR) {
    return parsed;
  }
  return new Date().getFullYear();
};

const selectedYear = ref<number>(parseInitialYear(year));
const selectedCategory = ref<HolidayCategoryId>(isHolidayCategoryId(category) ? category : "twelve");
const chipsRef = ref<HTMLElement | null>(null);

const { isDarkMode } = useTheme();
const calendarStore = useCalendarStore();
const { markers } = storeToRefs(calendarStore);

const arrowColor = computed(() => (isDarkMode.value ? "baige-40" : "black-40"));
const navIconColor = computed(() => (isDarkMode.value ? "white" : "black-primary"));

const easter = computed(() => resolveEasterItem(selectedYear.value));
const categoryData = computed(() => getHolidayCategoryData(selectedCategory.value, selectedYear.value));

const isDayAvailable = (code: string): boolean => {
  if (!markers.value) return true;
  return Object.prototype.hasOwnProperty.call(markers.value.days, code);
};

const formatItemDate = (item: ResolvedHolidayItem): string => {
  if (item.endDate) {
    const startStr = formatDate(item.date, "d MMMM");
    const endStr =
      item.endDate.getFullYear() !== item.date.getFullYear()
        ? formatDate(item.endDate, "d MMMM yyyy")
        : formatDate(item.endDate, "d MMMM");
    return `${startStr} – ${endStr}`;
  }
  return formatDate(item.date, "d MMMM, EEEE");
};

const changeYear = (delta: number) => {
  const next = selectedYear.value + delta;
  if (next >= MIN_YEAR && next <= MAX_YEAR) {
    selectedYear.value = next;
  }
};

const scrollActiveChipIntoView = (behavior: ScrollBehavior = "auto") => {
  const el = chipsRef.value?.querySelector<HTMLElement>(
    `[data-category="${selectedCategory.value}"]`
  );
  el?.scrollIntoView({ inline: "nearest", block: "nearest", behavior });
};

const selectCategory = (id: HolidayCategoryId) => {
  if (selectedCategory.value === id) return;
  selectedCategory.value = id;
  void nextTick(() => scrollActiveChipIntoView("smooth"));
};

const openDay = (code: string) => {
  if (!isDayAvailable(code)) return;
  f7router.navigate(`/days/${code}`);
};

onMounted(() => {
  void nextTick(() => scrollActiveChipIntoView("auto"));
});
</script>

<style scoped lang="less">
.holidays-content {
  --holidays-card-bg: var(--calendar-card-bg);
  --holidays-text: var(--calendar-text);
  --holidays-muted: var(--calendar-text-muted);
  --holidays-line: var(--content-color-black-10);

  display: flex;
  flex-direction: column;
  gap: 24px;
  padding: 16px var(--f7-block-padding-horizontal) 40px;
  font-family: var(--font-family);
  color: var(--holidays-text);
}

.dark .holidays-content {
  --holidays-line: var(--content-color-baige-10);

  .holidays-year-btn {
    --f7-touch-ripple-color: var(--f7-touch-ripple-white);
  }
}

.holidays-card {
  border-radius: 16px;
  background: var(--holidays-card-bg);
  overflow: hidden;
}

.holidays-year-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  padding: 14px 16px;
}

.holidays-year-btn {
  position: relative;
  z-index: 0;
  overflow: hidden;
  display: flex;
  align-items: center;
  justify-content: center;
  width: 40px;
  height: 40px;
  padding: 0;
  border: 0;
  border-radius: 50%;
  background: transparent;
  --f7-touch-ripple-color: var(--f7-touch-ripple-black);
  cursor: pointer;

  &:disabled {
    opacity: 0.3;
    cursor: default;
  }
}

.holidays-year-title {
  font-size: var(--mobile-main-text-bold-b2);
  font-weight: 700;
  line-height: var(--mobile-main-text-bold-b2-line-height);
}

.holidays-line {
  width: 100%;
  height: 1px;
  margin: 0;
  border: 0;
  background: var(--holidays-line);
}

.holidays-easter-row {
  display: flex;
  align-items: center;
  gap: 16px;
  padding: 18px 16px 18px 20px;
  color: inherit;
  text-decoration: none;

  &.is-clickable {
    cursor: pointer;
  }
}

.holidays-chips {
  --f7-chip-height: 38px;
  --f7-chip-font-size: var(--mobile-main-text-regular-b3);
  --f7-chip-padding-horizontal: 14px;

  display: flex;
  flex-wrap: nowrap;
  overflow-x: auto;
  -webkit-overflow-scrolling: touch;
  scrollbar-width: none;
  gap: 10px;
  margin: 0 calc(-1 * var(--f7-block-padding-horizontal));
  padding: 4px var(--f7-block-padding-horizontal);

  &::-webkit-scrollbar {
    display: none;
  }

  :deep(.chip) {
    flex-shrink: 0;
    cursor: pointer;
  }

  :deep(.chip-media) {
    width: auto;
    height: auto;
    margin-left: 0;
    margin-right: 6px;
    background: transparent;
  }
}

.holidays-dot,
.holidays-chip-dot {
  flex-shrink: 0;
  box-sizing: border-box;
  border-radius: 50%;

  &.is-easter {
    background-color: var(--calendar-easter);
  }

  &.is-holiday {
    background-color: var(--calendar-holiday);
  }

  &.is-great {
    background-color: var(--calendar-great);
    box-shadow: inset 0 0 0 1px rgba(235, 87, 87, 0.45);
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

.holidays-dot {
  width: 20px;
  height: 20px;
}

.holidays-chip-dot {
  width: 12px;
  height: 12px;
}

.holidays-chips :deep(.chip-selected) .holidays-chip-dot {
  &.is-memorial {
    border-color: currentColor;
  }

  &.is-valaam {
    border-color: currentColor;
  }

  &.is-great {
    box-shadow: inset 0 0 0 1px currentColor;
  }
}

.holidays-intro {
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 4px 4px 0;
}

.holidays-category-title {
  margin: 0;
  font-size: var(--mobile-main-text-bold-b1);
  font-weight: 700;
  line-height: var(--mobile-main-text-bold-b1-line-height);
}

.holidays-category-desc {
  margin: 0;
  font-size: var(--mobile-main-text-regular-b3);
  line-height: 1.45;
  color: var(--holidays-muted);
}

.holidays-group {
  display: flex;
  flex-direction: column;
  gap: 12px;

  & + & {
    margin-top: 8px;
  }
}

.holidays-group-header {
  display: flex;
  flex-direction: column;
  gap: 6px;
  padding: 0 4px;
}

.holidays-group-title {
  margin: 0;
  font-size: var(--mobile-main-text-bold-b2);
  font-weight: 700;
  line-height: var(--mobile-main-text-bold-b2-line-height);
}

.holidays-group-desc {
  margin: 0;
  font-size: var(--mobile-main-text-regular-b3);
  line-height: 1.45;
  color: var(--holidays-muted);
}

.holidays-list {
  display: flex;
  flex-direction: column;
}

.holidays-list-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 14px;
  padding: 16px 16px 16px 20px;
  color: inherit;
  text-decoration: none;

  &.is-clickable {
    cursor: pointer;
  }
}

.holidays-row-text {
  display: flex;
  flex-direction: column;
  gap: 5px;
  min-width: 0;
  flex: 1;
}

.holidays-row-date {
  font-size: 15px;
  line-height: 1.35;
  color: var(--holidays-muted);
  font-weight: 700;
}

.holidays-row-title {
  font-size: var(--mobile-main-text-regular-b2);
  line-height: var(--mobile-main-text-regular-b2-line-height);
}

.holidays-row-desc {
  font-size: var(--mobile-main-text-regular-b3);
  line-height: 1.4;
  color: var(--holidays-muted);
  margin-top: 4px;
}
</style>
