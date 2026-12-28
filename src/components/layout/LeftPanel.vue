<template>
  <f7-panel left cover floating>
    <f7-page :page-content="false">
      <f7-page-content class="page-left-panel">
        <f7-list class="list-panel">
          <f7-list-item data-testid="menu-search" title="Поиск" link="#" panel-close @click="openMenuPage('/search/')">
            <template #media>
              <SvgIcon icon="search" :color="iconColor" />
            </template>
          </f7-list-item>
          <!-- <f7-list-item title="ПОМЯННИК" link="#">
            <template #media>
              <SvgIcon icon="pray" :color="iconColor" />
            </template>
          </f7-list-item> -->
          <f7-list-item data-testid="menu-holidays" title="Праздники и посты" link="#" panel-close @click="openMenuPage('/calendar/holidays/')">
            <template #media>
              <SvgIcon icon="holiday-great" :color="iconColor" />
            </template>
          </f7-list-item>
          <f7-list-item data-testid="menu-reminders" title="Напоминания" link="#" panel-close @click="openMenuPage('/reminders/')">
            <template #media>
              <SvgIcon icon="alarm" :color="iconColor" />
            </template>
          </f7-list-item>
          <f7-list-item data-testid="menu-settings" title="Настройки" link="#" panel-close @click="openMenuPage('/settings/')">
            <template #media>
              <SvgIcon icon="settings" :color="iconColor" />
            </template>
          </f7-list-item>
          <f7-list-item data-testid="menu-about-monastery" title="О монастыре" link="#" panel-close @click="openMenuPage('/prayers/1736')">
            <template #media>
              <SvgIcon icon="about" :color="iconColor" />
            </template>
          </f7-list-item>
          <f7-list-item data-testid="menu-about-app" title="О приложении" link="#" panel-close @click="openMenuPage('/prayers/text/71195')">
            <template #media>
              <SvgIcon icon="info" :color="iconColor" />
            </template>
          </f7-list-item>
        </f7-list>
        <SeparatorLine :color="isDarkMode ? 'baige-10' : 'black-10'" />
        <!--<SeparatorLine :color="'baige-10'" />-->
        <div class="logo">
          <SvgIcon icon="valaam-logo" :size="42" :color="iconColor" />
        </div>

        <f7-block class="app-version">
          <f7-button v-if="props.needRefresh" outline @click="updateApp">
            Обновить приложение
          </f7-button>
          <p v-else>Версия {{ version }}</p>
        </f7-block>
      </f7-page-content>
    </f7-page>
  </f7-panel>
</template>

<script setup lang="ts">
import SvgIcon from "@/components/SvgIcon.vue";
import SeparatorLine from "../SeparatorLine.vue";

import { f7 } from "framework7-vue";
import { computed } from "vue";
import { useTheme } from "@/composables/useTheme";
import { useSettingsStore } from "@/stores/settings";

const props = defineProps<{
  needRefresh: boolean;
  updateSW: () => void;
}>();

const openMenuPage = (url: string): void => {
  // Страницу переключаем мгновенно под плавно уезжающей панелью, без наложения анимаций
  f7.views.current.router.navigate(url, { animate: false });
};

const updateApp = (): void => {
  f7.dialog.preloader("Обновляем приложение...");
  props.updateSW();
};

const { isDarkMode } = useTheme();
const iconColor = computed(() => {
  // return "baige-90";
  return isDarkMode.value ? "baige-90" : "black-60";
});

const { version } = useSettingsStore();
</script>

<style scoped lang="less">
.page-left-panel {
  --list-panel-padding-top: calc(30px + var(--f7-safe-area-top));
  --f7-list-item-title-text-color: var(--content-color-black-primary);

  // padding-top: var(--f7-safe-area-top);
  display: flex;
  flex-direction: column;
  justify-content: flex-start;
}

.list-panel {
  --f7-list-font-size: 18px;

  margin: 0;
  padding: var(--list-panel-padding-top) 0 0 0;
}

.logo {
  display: flex;
  justify-content: center;
  align-items: center;
  /* padding-top: 40px; */
  flex: 2 0 auto;
}

.app-version {
  text-align: center;
  font-size: 12px;
  margin-bottom: 8px;

  color: var(--content-color-black-60);
}

.dark {
  .app-version {
    color: var(--content-color-baige-60);
  }

  .page-left-panel {
    --f7-list-item-title-text-color: var(--content-color-baige-90);
  }
}
</style>
