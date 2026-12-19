import type { Router } from "framework7/types";

import HomePage from "../pages/home.vue";
import FormPage from "../pages/form.vue";
import PrayersPage from "../pages/prayers.vue";
import PrayersTextPage from "../pages/prayersText.vue";
import DayTextPage from "../pages/dayText.vue";
import SaintLifePage from "../pages/saintLife.vue";
import CalendarPage from "../pages/calendar.vue";
import CalendarHolidaysPage from "../pages/calendarHolidays.vue";
import DayPage from "../pages/day.vue";
import SaintPage from "../pages/saint.vue";
import SearchPage from "../pages/search.vue";
import RitesPage from "../pages/rites.vue";
import RiteDetailPage from "../pages/riteDetail.vue";
import SettingsPage from "../pages/settings.vue";
import SettingsOfflinePage from "../pages/settingsOffline.vue";
import SettingsReadingPage from "../pages/settingsReading.vue";
import RemindersPage from "../pages/reminders.vue";

import NotFoundPage from "../pages/404.vue";

const routes: Router.RouteParameters[] = [
  {
    path: "/",
    component: HomePage,
  },
  {
    path: "/form/",
    component: FormPage,
  },
  {
    path: "/prayers/:sectionId",
    component: PrayersPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    path: "/prayers/text/:elementId",
    component: PrayersTextPage,
    options: {
      // transition: "f7-dive",
    },
  },
  {
    path: "/prayers/composed-text/:sectionId",
    component: PrayersTextPage,
    options: {
      // transition: "fade-slide",
    },
  },
  {
    path: "/calendar/",
    component: CalendarPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    path: "/calendar/holidays/",
    component: CalendarHolidaysPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    path: "/calendar/holidays/:year/:category",
    component: CalendarHolidaysPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    path: "/days/:id",
    component: DayPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    // Мысль, притча, богослужебные указания дня в читалке
    path: "/days/:code/text/:kind",
    component: DayTextPage,
  },
  {
    path: "/days/:code/readings/:readingId",
    component: DayTextPage,
  },
  {
    path: "/saints/:id",
    component: SaintPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    // Житие святого в читалке
    path: "/saints/:saintId/life",
    component: SaintLifePage,
  },
  {
    path: "/search/",
    component: SearchPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    path: "/rites/",
    component: RitesPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    // Ссылка из письма: #rites:/my?EMAIL=addr|hash
    path: "/rites/my/",
    component: RitesPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    // Ссылка из письма: #/rites/my/{HASH}/ открывает одну поданную записку
    path: "/rites/my/:hash/",
    component: RiteDetailPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    path: "/settings/",
    component: SettingsPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    path: "/settings/offline/",
    component: SettingsOfflinePage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    path: "/settings/reading/",
    component: SettingsReadingPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    path: "/reminders/",
    component: RemindersPage,
    options: {
      transition: "fade-slide",
    },
  },
  {
    path: "(.*)",
    component: NotFoundPage,
  },
];

export default routes;
