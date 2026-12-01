<template>
  <f7-segmented
    strong
    round
    class="calendar-view-switcher"
    role="tablist"
    aria-label="Вид календаря"
  >
    <f7-button
      v-for="option in options"
      :key="option.value"
      small
      round
      role="tab"
      :active="model === option.value"
      :aria-selected="model === option.value"
      @click="onSelect(option.value)"
    >
      {{ option.label }}
    </f7-button>
  </f7-segmented>
</template>

<script setup lang="ts">
export type CalendarViewMode = "month" | "week" | "day";

const model = defineModel<CalendarViewMode>({ default: "month" });
const emit = defineEmits<{ reselect: [mode: CalendarViewMode] }>();

const options: ReadonlyArray<{ value: CalendarViewMode; label: string }> = [
  { value: "month", label: "Месяц" },
  { value: "week", label: "Неделя" },
  { value: "day", label: "День" },
];

const onSelect = (value: CalendarViewMode) => {
  if (model.value === value) emit("reselect", value);
  else model.value = value;
};
</script>

<style scoped lang="less">
.calendar-view-switcher {
  width: 100%;
  max-width: 240px;
  font-family: var(--font-family);

  --f7-segmented-strong-padding: 3px;
  --f7-segmented-strong-between-buttons: 0px;
  --f7-segmented-strong-bg-color: var(--content-color-black-10);
  --f7-segmented-strong-button-text-color: var(--content-color-black-60);
  --f7-segmented-strong-button-active-text-color: var(--content-color-black-primary);
  --f7-segmented-strong-button-active-bg-color: var(--content-color-white-100);
  --f7-segmented-strong-button-active-box-shadow: 0 1px 3px rgba(31, 27, 26, 0.12);
  --f7-segmented-strong-button-font-weight: 400;
  // --f7-segmented-strong-button-active-font-weight: 700;
  --f7-button-small-height: 30px;
  --f7-button-small-font-size: 14px;
  --f7-button-padding-horizontal: 6px;
  --f7-touch-ripple-color: var(--f7-touch-ripple-black);
}

.dark .calendar-view-switcher {
  --f7-segmented-strong-bg-color: var(--content-color-baige-10);
  --f7-segmented-strong-button-text-color: var(--content-color-baige-60);
  --f7-segmented-strong-button-active-text-color: var(--content-color-white-100);
  --f7-segmented-strong-button-active-bg-color: var(--content-color-baige-20);
  --f7-segmented-strong-button-active-box-shadow: none;
  --f7-touch-ripple-color: var(--f7-touch-ripple-white);
}
</style>
