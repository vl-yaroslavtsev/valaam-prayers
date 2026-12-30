import { ref, computed } from 'vue'
import { f7 } from 'framework7-vue'
import { device, isBrowser } from '@/js/device'
import { appStorage } from '@/services/storage/appStorage'
import { SETTINGS_KEYS, useSettingsStore } from '@/stores/settings'
import { isDarkTextTheme } from '@/types/common'

type Theme = 'light' | 'dark' | 'auto'

// Создаем глобальное состояние для темы
const isDarkMode = ref<boolean>(false)
let mediaQuery: MediaQueryList | null = null
let isInitialized = false

export function useTheme() {
  const settingsStore = useSettingsStore()
  
  // Используем настройки из store
  const currentTheme = computed(() => settingsStore.appTheme)

  const resolveIsDark = async (theme: Theme): Promise<boolean> => {
    if (theme === 'auto') {
      const deviceTheme = await device.getTheme()
      return deviceTheme === 'dark'
    }
    return theme === 'dark'
  }

  const syncTextTheme = (shouldBeDark: boolean) => {
    const currentTextTheme = settingsStore.textTheme
    if (shouldBeDark && !isDarkTextTheme(currentTextTheme)) {
      settingsStore.setLastLightTextTheme(currentTextTheme)
      settingsStore.setTextTheme(settingsStore.lastDarkTextTheme)
    } else if (!shouldBeDark && isDarkTextTheme(currentTextTheme)) {
      settingsStore.setLastDarkTextTheme(currentTextTheme)
      settingsStore.setTextTheme(settingsStore.lastLightTextTheme)
    }
  }

  // Инициализация темы из settings store
  const initTheme = async () => {
    if (isInitialized) return;
    isInitialized = true

    console.log("initTheme", currentTheme.value);
    mediaQuery = window.matchMedia('(prefers-color-scheme: dark)')
    mediaQuery.addEventListener('change', handleMediaQueryChange)

    const shouldBeDark = await resolveIsDark(currentTheme.value)
    // На чистой установке (когда тема читалки ещё не сохранялась пользователем или миграцией)
    // подстраиваем textTheme под текущую тему приложения, не перезаписывая явный выбор.
    if (appStorage.getItem(SETTINGS_KEYS.TEXT_THEME) === null && shouldBeDark) {
      settingsStore.setTextTheme(settingsStore.lastDarkTextTheme)
    }
    applyTheme(shouldBeDark)
  }

  // Установка темы
  const setTheme = async (theme: Theme) => {
    settingsStore.setAppTheme(theme)

    const shouldBeDark = await resolveIsDark(theme)
    syncTextTheme(shouldBeDark)
    applyTheme(shouldBeDark)
  }

  // Применение темы
  const applyTheme = (dark: boolean) => {
    console.log("applyTheme", dark);
    isDarkMode.value = dark
    
    f7.setDarkMode(dark);
    
    // Настройки для мобильных устройств
    if (dark) {
      device.setStatusBarTextColor('light')
    } else {
      device.setStatusBarTextColor('dark')
    }

    // Нативный статус-бар красит оболочка. Здесь только браузер и PWA:
    // цвет совпадает с навбаром — #eae7e3 в светлой теме, #292625 в тёмной.
    if (isBrowser) {
      device.setStatusBarColor(dark ? '#292625' : '#eae7e3')
    }
  }

  // Переключение темы
  const toggleTheme = () => {
    const newTheme = currentTheme.value === 'dark' ? 'light' : 'dark'
    setTheme(newTheme)
  }

  // Обработчик изменения системной темы
  const handleMediaQueryChange = (event?: MediaQueryListEvent) => {
    if (currentTheme.value === 'auto') {
      const shouldBeDark =
        typeof event?.matches === 'boolean' ? event.matches : (mediaQuery?.matches || false)
      syncTextTheme(shouldBeDark)
      applyTheme(shouldBeDark)
    }
  }

  return {
    currentTheme,
    isDarkMode,
    initTheme,
    setTheme,
    toggleTheme,
  }
}