import { parseDateTemplate, resolveDateRule } from "@/js/dateTemplate";
import { toDateCode } from "@/components/calendar/calendarMarkers";

export type HolidayCategoryId =
  | "twelve"
  | "grand"
  | "valaam"
  | "fasting"
  | "solid"
  | "commemoration";

export interface HolidayTemplateEntry {
  template: string;
  title: string;
  /** Отдельный заголовок для напоминаний, если отличается от названия в календаре */
  reminderTitle?: string;
}

export interface PeriodTemplateEntry {
  startTemplate: string;
  endTemplate: string;
  title: string;
  description?: string;
  /** Заголовок начала периода для напоминаний */
  reminderStartTitle?: string;
}

export interface MemorialTemplateEntry extends HolidayTemplateEntry {
  /** Родительская суббота Великого поста (отменяется при совпадении с Благовещением / 40 мучениками / обретением главы) */
  isLentenParentSaturday?: boolean;
  /** День поминовения погибших в ВОВ (9 мая): в Светлую седмицу переносится на Радоницу */
  isVictoryDay?: boolean;
  /** Радоница: сюда добавляется приписка о переносе 9 мая */
  isRadonitsa?: boolean;
}

export interface HolidayCategoryMeta {
  id: HolidayCategoryId;
  /** Короткое название для чипсов */
  shortTitle: string;
  /** Полное название (совпадает с легендой календаря) */
  title: string;
  /** Описание категории */
  description: string;
  /** CSS-класс маркера легенды (`is-holiday`, `is-great`, ...) */
  markClass: string;
}

export interface ResolvedHolidayItem {
  /** Код дня (YYYYMMDD) или начала периода */
  code: string;
  date: Date;
  /** Код и дата конца периода для многодневных постов и сплошных седмиц */
  endCode?: string;
  endDate?: Date;
  title: string;
  description?: string;
}

export interface ResolvedHolidayGroup {
  name?: string;
  description?: string;
  items: ResolvedHolidayItem[];
}

export interface ResolvedHolidayCategory {
  meta: HolidayCategoryMeta;
  year: number;
  groups: ResolvedHolidayGroup[];
}

export const EASTER_ENTRY: HolidayTemplateEntry = {
  template: "E",
  title: "Пасха. Воскресение Христово",
  reminderTitle: "Пасха. Светлое Христово Воскресение",
};

/** Двунадесятые переходящие праздники */
export const TWELVE_MOVABLE_FEASTS: readonly HolidayTemplateEntry[] = [
  { template: "E-7", title: "Вход Господень в Иерусалим" },
  { template: "E+39", title: "Вознесение Господне" },
  { template: "E+49", title: "День Святой Троицы. Пятидесятница" },
];

/** Двунадесятые непереходящие праздники (все даты по старому стилю) */
export const TWELVE_FIXED_FEASTS: readonly HolidayTemplateEntry[] = [
  { template: "J0106", title: "Крещение Господне. Богоявление" },
  { template: "J0202", title: "Сретение Господне" },
  { template: "J0325", title: "Благовещение Пресвятой Богородицы" },
  { template: "J0806", title: "Преображение Господне" },
  { template: "J0815", title: "Успение Пресвятой Богородицы" },
  { template: "J0908", title: "Рождество Пресвятой Богородицы" },
  {
    template: "J0914",
    title: "Воздвижение Креста Господня",
    reminderTitle: "Воздвижение Креста Господня. День постный",
  },
  { template: "J1121", title: "Введение во храм Пресвятой Богородицы" },
  { template: "J1225", title: "Рождество Христово" },
];

/** Великие недвунадесятые праздники (по старому стилю) */
export const GRAND_FEASTS: readonly HolidayTemplateEntry[] = [
  { template: "J0101", title: "Обрезание Господне и память святителя Василия Великого" },
  { template: "J0624", title: "Рождество Иоанна Предтечи" },
  { template: "J0629", title: "Святых первоверховных апостолов Петра и Павла" },
  {
    template: "J0829",
    title: "Усекновение главы Иоанна Предтечи",
    reminderTitle: "Усекновение главы Иоанна Предтечи. День постный",
  },
  { template: "J1001", title: "Покров Пресвятой Богородицы" },
];

/** Праздники Валаамской обители (по старому стилю) */
export const VALAAM_FEASTS: readonly HolidayTemplateEntry[] = [
  // Первое воскресенье после апп. Петра и Павла (29 июня ст. ст.)
  { template: "SU>J0629", title: "Валаамской иконы Божией Матери" },
  // Первое воскресенье после Преображения (6 августа ст. ст.)
  { template: "SU>J0806", title: "Собор Всех Валаамских святых" },
  { template: "J0101", title: "Прмч. Иеремия (Леонов)" },
  { template: "J0110", title: "Прп. Антипа Валаамский, Афонский" },
  { template: "J0220", title: "34 преподобномученика Валаамских" },
  { template: "J0223", title: "Прп. Назарий Валаамский, Саровский" },
  { template: "J0311", title: "Присп. Патрикий (Петров)" },
  { template: "J0417", title: "Прп. Александр Свирский" },
  { template: "J0430", title: "Свт. Игнатий (Брянчанинов)" },
  { template: "J0515", title: "Прп. Арсений Коневский (обретение мощей)" },
  { template: "J0525", title: "Прмч. Таврион (Толоконцев)" },
  { template: "J0612", title: "Прп. Арсений Коневский" },
  { template: "J0628", title: "Прпп. Сергий и Герман Валаамские чудотворцы" },
  { template: "J0727", title: "Прп. Герман Аляскинский (прославление)" },
  { template: "J0807", title: "Прмч. Афанасий (Егоров)" },
  { template: "J0830", title: "Прп. Александр Свирский" },
  { template: "J0911", title: "Прпп. Сергий и Герман Валаамские чудотворцы (перенесение мощей)" },
  { template: "J1024", title: "Присп. Арефа (Митренин)" },
  { template: "J1029", title: "Прп. Авраамий Ростовский" },
  { template: "J1123", title: "Блгв. вел. кн. Александр Невский" },
  { template: "J1130", title: "День возрождения Валаамского монастыря" },
  { template: "J1207", title: "Прмч. Андроник (Барсуков)" },
  { template: "J1207", title: "Прмч. Сергий (Гальковский)" },
  { template: "J1207", title: "Прмч. Галактион (Урбанович – Новиков)" },
  { template: "J1213", title: "Прп. Герман Аляскинский (преставление)" },
];

/** Многодневные посты */
export const MULTI_DAY_FASTS: readonly PeriodTemplateEntry[] = [
  {
    startTemplate: "E-48",
    endTemplate: "E-1",
    title: "Великий пост",
    reminderStartTitle: "Начало Великого поста",
  },
  {
    startTemplate: "E+57",
    endTemplate: "J0628",
    title: "Петров пост",
    reminderStartTitle: "Начало Петрова поста",
  },
  {
    startTemplate: "J0801",
    endTemplate: "J0814",
    title: "Успенский пост",
    reminderStartTitle: "Начало Успенского поста",
  },
  {
    startTemplate: "J1115",
    endTemplate: "J1224",
    title: "Рождественский пост",
    reminderStartTitle: "Начало Рождественского поста",
  },
];

/** Однодневные посты (по старому стилю) */
export const ONE_DAY_FASTS: readonly HolidayTemplateEntry[] = [
  { template: "J0105", title: "Крещенский сочельник (Навечерие Богоявления)" },
  { template: "J0829", title: "Усекновение главы Иоанна Предтечи" },
  { template: "J0914", title: "Воздвижение Креста Господня" },
];

/** Сплошные седмицы */
export const SOLID_WEEKS: readonly PeriodTemplateEntry[] = [
  {
    startTemplate: "J1225",
    endTemplate: "J0104",
    title: "Святки",
    description: "Святые дни между праздниками Рождества Христова и Его Крещения",
  },
  {
    startTemplate: "E-69",
    endTemplate: "E-63",
    title: "Мытаря и фарисея",
    description: "За 2 недели до Великого поста, начальная подготовка к посту",
  },
  {
    startTemplate: "E-55",
    endTemplate: "E-49",
    title: "Сырная (масленица)",
    description: "Неделя перед Великим постом (без мяса)",
  },
  {
    startTemplate: "E+1",
    endTemplate: "E+7",
    title: "Пасхальная (Светлая)",
    description: "Неделя после Пасхи",
  },
  {
    startTemplate: "E+50",
    endTemplate: "E+56",
    title: "Троицкая",
    description: "Неделя после Троицы",
  },
];

/** Особые дни поминовения усопших (по старому стилю и от Пасхи) */
export const MEMORIAL_DAYS: readonly MemorialTemplateEntry[] = [
  {
    template: "SU~J0125",
    title: "Поминовение пострадавших в годину гонений за веру Христову",
  },
  { template: "E-57", title: "Мясопустная вселенская родительская суббота" },
  {
    template: "E-36",
    title: "Родительская суббота 2-й седмицы Великого Поста",
    isLentenParentSaturday: true,
  },
  {
    template: "E-29",
    title: "Родительская суббота 3-й седмицы Великого Поста",
    isLentenParentSaturday: true,
  },
  {
    template: "E-22",
    title: "Родительская суббота 4-й седмицы Великого Поста",
    isLentenParentSaturday: true,
  },
  {
    template: "E+9",
    title: "Радоница (во вторник второй седмицы после Пасхи)",
    isRadonitsa: true,
  },
  { template: "E+48", title: "Троицкая вселенская родительская суббота" },
  {
    template: "J0426",
    title: "День поминовения всех погибших в период Великой Отечественной войны",
    isVictoryDay: true,
  },
  {
    template: "J1017",
    title:
      "Поминовение всех православных христиан, безвинно богоборцами убиенных или безвинно пребывавших в заключении",
  },
  { template: "SA<J1026", title: "Димитриевская родительская суббота" },
];

/**
 * Праздники по старому стилю, отменяющие великопостную родительскую субботу:
 * обретение главы Иоанна Предтечи (24 фев), 40 мучеников Севастийских (9 мар),
 * предпразднство и сам праздник Благовещения (24 и 25 мар).
 */
const LENTEN_SATURDAY_EXCLUSIONS = ["J0224", "J0309", "J0324", "J0325"] as const;

export const HOLIDAY_CATEGORIES: readonly HolidayCategoryMeta[] = [
  {
    id: "twelve",
    shortTitle: "Двунадесятые",
    title: "Двунадесятые праздники",
    description:
      "Двунадесятые праздники — двенадцать важнейших после Пасхи церковных праздников. Посвящены событиям земной жизни Спасителя и Богородицы. В богослужебных книгах отмечаются знаком красного креста в круге. У каждого из них существует предпразднство, попразднство и отдание.",
    markClass: "is-holiday",
  },
  {
    id: "grand",
    shortTitle: "Великие",
    title: "Великие праздники",
    description:
      "В день великого праздника совершается Всенощное бдение. В богослужебных книгах отмечаются знаком красного креста в круге. У великих недвунадесятых праздников предпразднства, попразднства и отдания нет.",
    markClass: "is-great",
  },
  {
    id: "valaam",
    shortTitle: "Валаамские",
    title: "Праздники Валаамской обители",
    description: "Памяти икон Пресвятой Богородицы и святых, особо почитаемые на Валааме.",
    markClass: "is-valaam",
  },
  {
    id: "fasting",
    shortTitle: "Посты",
    title: "Посты",
    description:
      "В Русской Православной Церкви существует четыре многодневных поста, посты в среду и пятницу в течение всего года (за исключением сплошных седмиц) и три однодневных поста.",
    markClass: "is-fast",
  },
  {
    id: "solid",
    shortTitle: "Сплошные",
    title: "Сплошные седмицы",
    description: "Седмица — неделя с понедельника по воскресенье. В эти дни нет поста в среду и пятницу.",
    markClass: "is-week",
  },
  {
    id: "commemoration",
    shortTitle: "Поминовения",
    title: "Особые дни поминовения усопших",
    description:
      "Дни особого общего поминовения усопших называются родительскими субботами. В эти дни поминаются все от века умершие христиане.",
    markClass: "is-memorial",
  },
];

export function isHolidayCategoryId(value: string | undefined): value is HolidayCategoryId {
  return HOLIDAY_CATEGORIES.some((cat) => cat.id === value);
}

export function resolveTemplateDate(template: string, year: number): Date {
  const rule = parseDateTemplate(template);
  if (!rule) {
    throw new Error(`Unknown church calendar date template: ${template}`);
  }
  return resolveDateRule(rule, year);
}

function resolveEntries(entries: readonly HolidayTemplateEntry[], year: number): ResolvedHolidayItem[] {
  return entries
    .map((entry) => {
      const date = resolveTemplateDate(entry.template, year);
      return { code: toDateCode(date), date, title: entry.title };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
}

function resolvePeriods(entries: readonly PeriodTemplateEntry[], year: number): ResolvedHolidayItem[] {
  return entries
    .map((entry) => {
      const date = resolveTemplateDate(entry.startTemplate, year);
      let endDate = resolveTemplateDate(entry.endTemplate, year);
      // Рождественский пост начинается в конце года и заканчивается 6 января следующего
      if (endDate < date) {
        endDate = resolveTemplateDate(entry.endTemplate, year + 1);
      }
      return {
        code: toDateCode(date),
        date,
        endCode: toDateCode(endDate),
        endDate,
        title: entry.title,
        description: entry.description,
      };
    })
    .sort((a, b) => a.code.localeCompare(b.code));
}

function resolveMemorialDays(year: number): ResolvedHolidayItem[] {
  const excludedCodes = new Set(
    LENTEN_SATURDAY_EXCLUSIONS.map((tpl) => toDateCode(resolveTemplateDate(tpl, year)))
  );
  const brightStart = toDateCode(resolveTemplateDate("E+1", year));
  const brightEnd = toDateCode(resolveTemplateDate("E+7", year));
  const victoryCode = toDateCode(resolveTemplateDate("J0426", year));
  const moveVictoryToRadonitsa = victoryCode >= brightStart && victoryCode <= brightEnd;

  const items: ResolvedHolidayItem[] = [];
  for (const entry of MEMORIAL_DAYS) {
    const date = resolveTemplateDate(entry.template, year);
    const code = toDateCode(date);

    if (entry.isLentenParentSaturday && excludedCodes.has(code)) continue;
    if (entry.isVictoryDay && moveVictoryToRadonitsa) continue;

    const title =
      entry.isRadonitsa && moveVictoryToRadonitsa
        ? `${entry.title}, поминовение всех погибших в период ВОВ (перенесено с 9 мая)`
        : entry.title;

    items.push({ code, date, title });
  }

  return items.sort((a, b) => a.code.localeCompare(b.code));
}

/** Дата Пасхи в указанном году */
export function resolveEasterItem(year: number): ResolvedHolidayItem {
  const date = resolveTemplateDate(EASTER_ENTRY.template, year);
  return { code: toDateCode(date), date, title: EASTER_ENTRY.title };
}

/** Собирает описание и отсортированные группы событий для категории и года */
export function getHolidayCategoryData(
  category: HolidayCategoryId,
  year: number
): ResolvedHolidayCategory {
  const meta = HOLIDAY_CATEGORIES.find((item) => item.id === category) ?? HOLIDAY_CATEGORIES[0];

  switch (category) {
    case "twelve":
      return {
        meta,
        year,
        groups: [
          {
            name: "Двунадесятые переходящие праздники",
            description:
              "Отсчитываются от Пасхи и перемещаются в светском календаре вместе с ней.",
            items: resolveEntries(TWELVE_MOVABLE_FEASTS, year),
          },
          {
            name: "Двунадесятые непереходящие праздники",
            description:
              "Всегда приходятся на строго определённое число месяца вне зависимости от дня недели.",
            items: resolveEntries(TWELVE_FIXED_FEASTS, year),
          },
        ],
      };

    case "grand":
      return {
        meta,
        year,
        groups: [{ items: resolveEntries(GRAND_FEASTS, year) }],
      };

    case "valaam":
      return {
        meta,
        year,
        groups: [{ items: resolveEntries(VALAAM_FEASTS, year) }],
      };

    case "fasting":
      return {
        meta,
        year,
        groups: [
          {
            name: "Многодневные посты",
            items: resolvePeriods(MULTI_DAY_FASTS, year),
          },
          {
            name: "Однодневные посты",
            description:
              "Среда и пятница в течение всего года, за исключением сплошных седмиц и Святок, а также особые постные дни:",
            items: resolveEntries(ONE_DAY_FASTS, year),
          },
        ],
      };

    case "solid":
      return {
        meta,
        year,
        groups: [{ items: resolvePeriods(SOLID_WEEKS, year) }],
      };

    case "commemoration":
      return {
        meta,
        year,
        groups: [{ items: resolveMemorialDays(year) }],
      };
  }
}
