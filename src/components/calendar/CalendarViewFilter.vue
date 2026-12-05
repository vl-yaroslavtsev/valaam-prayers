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

  --f7-button-small-height: 30px;
  --f7-button-small-font-size: 14px;
  --f7-button-padding-horizontal: 6px;
}
</style>
