<template>
  <f7-toolbar tabbar icons bottom class="bottom-menu" ref="toolbar">
    <f7-link tab-link="#view-home" tab-link-active>
      <span class="tab-icon" aria-hidden="true">
        <SvgIcon icon="home" :color="getColor('home')" :size="48" />
      </span>
      <span class="tabbar-label">Главная</span>
    </f7-link>

    <f7-link tab-link="#view-prayers">
      <span class="tab-icon" aria-hidden="true">
        <SvgIcon icon="molitvoslov" :color="getColor('prayers')" :size="48" />
      </span>
      <span class="tabbar-label">Молитвы</span>
    </f7-link>

    <f7-link tab-link="#view-calendar">
      <span class="tab-icon" aria-hidden="true">
        <SvgIcon icon="calendar" :color="getColor('calendar')" :size="48" />
      </span>
      <span class="tabbar-label">Календарь</span>
    </f7-link>

    <f7-link tab-link="#view-books">
      <span class="tab-icon" aria-hidden="true">
        <SvgIcon icon="books" :color="getColor('books')" :size="48" />
      </span>
      <span class="tabbar-label">Книги</span>
    </f7-link>

    <f7-link tab-link="#view-rites">
      <span class="tab-icon" aria-hidden="true">
        <SvgIcon icon="rites-note" :color="getColor('rites')" :size="48" />
      </span>
      <span class="tabbar-label">Записки</span>
    </f7-link>
  </f7-toolbar>
</template>

<script setup lang="ts">
// Импорт всех SVG иконок
import SvgIcon from "@/components/SvgIcon.vue";
import { setCSSVariable } from "@/js/utils";
import { useTemplateRef } from "vue";
import { useTheme } from "@/composables/useTheme";

export interface Toolbar {
  hide: (animate?: boolean) => void;
  show: (animate?: boolean) => void;
}

const { activeTab } = defineProps<{
  activeTab: string;
}>();

const toolbarRef = useTemplateRef<Toolbar>("toolbar");

const show = (animate?: boolean) => {
  toolbarRef.value?.show(animate);
  setCSSVariable("--bottom-tabbar-shown", "1");
};
const hide = (animate?: boolean) => {
  toolbarRef.value?.hide(animate);
  setCSSVariable("--bottom-tabbar-shown", "0");
};

defineExpose({
  show,
  hide,
});

const { isDarkMode } = useTheme();

const getColor = (tab: string) => {
  if (isDarkMode.value) {
    return activeTab === tab ? "white" : "baige-60";
  }
  return activeTab === tab ? "primary-accent-50" : "black-60";
};
</script>

<style scoped lang="less">
:root {
  --f7-tabbar-icons-height: 70px;
  --f7-tabbar-icons-tablet-height: 70px;
}

.bottom-menu {
  --f7-tabbar-link-active-bg-color: transparent; // var(--content-color-black-primary);
  --f7-link-touch-ripple-color: rgba(255, 255, 255, 0.15);
  --f7-tabbar-link-active-color: var(--brand-color-primary-accent-50);
  --f7-tabbar-link-inactive-color: var(--content-color-black-60);
  --f7-tabbar-label-font-size: 12px;
  --f7-tabbar-label-tablet-font-size: 14px;
  --f7-tabbar-label-font-weight: 400;
  --f7-tabbar-label-letter-spacing: 0;
  --f7-tabbar-label-text-transform: none;

  backdrop-filter: blur(50px);

  :deep(.tab-link) {
    gap: 3px;
  }

  :deep(.tab-link-active) {
    --f7-tabbar-label-font-weight: 400;// 600;
  }
}

.tab-icon {
  display: flex;
  align-items: center;
  justify-content: center;
  width: 100%;
  height: 26px;
  overflow: hidden;
  flex-shrink: 0;
}

.tabbar-label {
  padding: 0 2px;
  box-sizing: border-box;
}

.dark {
  .bottom-menu {
    --f7-tabbar-link-active-color: var(--content-color-white-100);
    --f7-tabbar-link-inactive-color: var(--content-color-baige-60);

    // Chrome < 70 не пересчитывает color: var(--f7-tabbar-link-inactive-color)
    // на потомках при динамической смене переменной через .dark на <html>.
    :deep(.tab-link),
    .tabbar-label {
      color: var(--content-color-baige-60);
    }

    :deep(.tab-link-active),
    :deep(.tab-link-active) .tabbar-label {
      color: var(--content-color-white-100);
    }
  }
}
</style>
