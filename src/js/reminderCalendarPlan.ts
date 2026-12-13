import type { DeepReadonly } from "vue";
import { addDays, differenceInCalendarDays, format, getDay, getYear, isBefore, parse, set, startOfDay } from "date-fns";
import {
  EASTER_ENTRY,
  GRAND_FEASTS,
  MEMORIAL_DAYS,
  MULTI_DAY_FASTS,
  ONE_DAY_FASTS,
  TWELVE_FIXED_FEASTS,
  TWELVE_MOVABLE_FEASTS,
  type HolidayTemplateEntry,
} from "@/js/churchCalendarCatalog";
import { parseDateTemplate, resolveDateRule } from "@/js/dateTemplate";
import type { CalendarRpcEvent, CalendarStoredEvent, CalendarWeekday } from "@/services/native/protocol";
import { REMINDER_OFFSET_ORDER } from "@/js/reminderDescription";
import type {
  EventReminder,
  EventReminderSectionId,
  PrayerRuleGroupId,
  ReminderOffset,
  RemindersState,
} from "@/stores/reminders";

/** Id событий страницы напоминаний. Чужие id календаря синхронизация не трогает. */
export const REMINDER_EVENT_PREFIX = "reminder:";

const DAY_URL = "https://app.valaam.ru/web/#calendar:/days/";
const MORNING_URL = "https://app.valaam.ru/web/#prayers:/prayers/text/47166";
const EVENING_URL = "https://app.valaam.ru/web/#prayers:/prayers/text/47167";
const MORNING_TITLE = "Утреннее правило";
const EVENING_TITLE = "Вечернее правило";
/** Раньше 15:00 — утреннее правило, с 15:00 — вечернее. */
const EVENING_FROM = "15:00";

const OFFSET_DAYS: Record<ReminderOffset, number> = {
  day0: 0,
  day1: 1,
  day2: 2,
  day3: 3,
  day5: 5,
  week: 7,
};

const WEEKDAY_CODE: CalendarWeekday[] = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];

const GROUP_DAYS: Record<PrayerRuleGroupId, CalendarWeekday[]> = {
  weekdays: ["MO", "TU", "WE", "TH", "FR"],
  weekends: ["SA", "SU"],
};

interface CatalogEntry {
  section: EventReminderSectionId;
  template: string;
  title: string;
}

const toCatalogEntry = (section: EventReminderSectionId, entry: HolidayTemplateEntry): CatalogEntry => ({
  section,
  template: entry.template,
  title: entry.reminderTitle ?? entry.title,
});

/**
 * Дополнительные праздники только для напоминаний (бденные памяти и иконы).
 * Они хранятся отдельно, чтобы не попадать в категории «Двунадесятые» и «Великие» на странице праздников.
 * Даты — по старому стилю.
 */
const EXTRA_REMINDER_HOLIDAYS: readonly CatalogEntry[] = [
  {
    section: "holidays",
    template: "J0130",
    title: "Собор вселенских учителей и святителей Василия Великого, Григория Богослова и Иоанна Златоуста",
  },
  { section: "holidays", template: "J0423", title: "Великомученика Георгия Победоносца" },
  { section: "holidays", template: "J0508", title: "Апостола и евангелиста Иоанна Богослова" },
  {
    section: "holidays",
    template: "J0509",
    title: "Перенесение мощей святителя и чудотворца Николая из Мир Ликийских в Бар",
  },
  {
    section: "holidays",
    template: "J0511",
    title: "Равноапостольных Мефодия и Кирилла, учителей Словенских",
  },
  { section: "holidays", template: "J0521", title: "Владимирской иконы Божией Матери" },
  { section: "holidays", template: "J0626", title: "Тихвинской иконы Божией Матери" },
  // 8 июля ст. ст. — 21 июля н. ст. Код J0721 был бы 21 июля ст. ст. (3 августа н. ст.).
  { section: "holidays", template: "J0708", title: "Казанской иконы Божией Матери" },
  { section: "holidays", template: "J0715", title: "Равноапостольного великого князя Владимира" },
  { section: "holidays", template: "J0728", title: "Смоленской иконы Божией Матери" },
  { section: "holidays", template: "J0826", title: "Владимирской иконы Божией Матери" },
  { section: "holidays", template: "J0926", title: "Преставление апостола и евангелиста Иоанна Богослова" },
  { section: "holidays", template: "J1022", title: "Казанской иконы Божией Матери" },
  {
    section: "holidays",
    template: "J1113",
    title: "Святителя Иоанна Златоуста, архиепископа Константинопольского",
  },
  {
    section: "holidays",
    template: "J1206",
    title: "Святителя Николая, архиепископа Мир Ликийских, Чудотворца",
  },
];

const HOLIDAY_TEMPLATES = new Set(
  [EASTER_ENTRY, ...TWELVE_MOVABLE_FEASTS, ...TWELVE_FIXED_FEASTS, ...GRAND_FEASTS].map(
    (entry) => entry.template
  )
);

const CATALOG: CatalogEntry[] = [
  toCatalogEntry("holidays", EASTER_ENTRY),
  ...TWELVE_MOVABLE_FEASTS.map((entry) => toCatalogEntry("holidays", entry)),
  ...TWELVE_FIXED_FEASTS.map((entry) => toCatalogEntry("holidays", entry)),
  ...GRAND_FEASTS.map((entry) => toCatalogEntry("holidays", entry)),
  ...EXTRA_REMINDER_HOLIDAYS,
  ...MULTI_DAY_FASTS.map((entry) => ({
    section: "fasting" as const,
    template: entry.startTemplate,
    title: entry.reminderStartTitle ?? entry.title,
  })),
  // Однодневные посты, которые уже не вошли в раздел «Праздники» (Усекновение и Воздвижение отмечены там)
  ...ONE_DAY_FASTS.filter((entry) => !HOLIDAY_TEMPLATES.has(entry.template)).map((entry) =>
    toCatalogEntry("fasting", entry)
  ),
  ...MEMORIAL_DAYS.map((entry) => toCatalogEntry("memorial", entry)),
];

export interface PlannedReminder {
  id: string;
  revision: string;
  event: CalendarRpcEvent;
}

export interface StoredReminderEvent {
  id: string;
  revision: string;
}

export interface ReminderDiff {
  deleteIds: string[];
  /** Id ещё нет в привязке. */
  add: PlannedReminder[];
  /** Тот же id, другой revision: поменять ссылку и напоминания, серию не снимать. */
  update: PlannedReminder[];
}

/** @param date — день праздника. @returns код ссылки YYYYMMDD. */
const dayCode = (date: Date) => format(date, "yyyyMMdd");

/** @param date — календарный день. @returns полночь этого дня, yyyy-MM-ddT00:00:00. */
const midnightStamp = (date: Date) => format(startOfDay(date), "yyyy-MM-dd'T'HH:mm:ss");

/** @param date — момент звонка. @returns yyyy-MM-ddTHH:mm:ss. */
const dateTimeStamp = (date: Date) => format(date, "yyyy-MM-dd'T'HH:mm:ss");

/**
 * День feast ещё не прошёл. Сегодня считается актуальным.
 * @param feast — день праздника
 * @param today — текущий момент
 */
const isCurrentOrFutureDay = (feast: Date, today: Date) => !isBefore(startOfDay(feast), startOfDay(today));

/**
 * Ставит на день часы и минуты напоминания.
 * @param date — день
 * @param time — "HH:mm"
 * @returns местный момент с секундами 0
 */
const atTime = (date: Date, time: string) => {
  const [hours, minutes] = time.split(":").map(Number);
  return set(startOfDay(date), { hours, minutes, seconds: 0, milliseconds: 0 });
};

/**
 * Дата шаблона в указанном году.
 * @param template — `J1225`, `E-7`, `SU~J0125`, `SA<J1026` или `E`
 * @param year — гражданский год
 * @returns день по новому стилю или null, если шаблон неизвестен
 */
function resolveTemplate(template: string, year: number): Date | null {
  const rule = parseDateTemplate(template);
  return rule ? resolveDateRule(rule, year) : null;
}

/**
 * @param reminder — раздел праздников, постов или поминовений
 * @returns включённые смещения в порядке страницы: день события, за 1 день, …
 */
function enabledOffsets(reminder: DeepReadonly<EventReminder>): ReminderOffset[] {
  return REMINDER_OFFSET_ORDER.filter((offset) => reminder.offsets[offset]);
}

/**
 * Одиночное событие на весь день. Смещения становятся alarmDates в выбранное время.
 * Год входит в id: серия на праздник не заводится.
 * @param entry — шаблон и название из каталога
 * @param feast — день праздника
 * @param reminder — время и смещения раздела
 * @param offsets — уже отфильтрованные включённые смещения
 * @param year — год дня, он же суффикс id
 * @returns id, revision и тело для calendar.addEvents
 */
function feastEvent(
  entry: CatalogEntry,
  feast: Date,
  reminder: DeepReadonly<EventReminder>,
  offsets: ReminderOffset[],
  year: number
): PlannedReminder {
  const code = dayCode(feast);
  const id = `${REMINDER_EVENT_PREFIX}${entry.section}:${entry.template}:${year}`;
  const revision = `${reminder.time}|${entry.title}|${offsets.join(",")}|${code}`;
  const event: CalendarRpcEvent = {
    id,
    title: entry.title,
    date: midnightStamp(feast),
    url: `${DAY_URL}${code}`,
    allDay: true,
    alarmDates: offsets.map((offset) => dateTimeStamp(atTime(addDays(feast, -OFFSET_DAYS[offset]), reminder.time))),
  };
  return { id, revision, event };
}

/**
 * Повторяющееся событие молитвенного правила на один час. Раньше 15:00 — утреннее, с 15:00 — вечернее.
 * @param group — будни или выходные
 * @param index — номер времени в списке группы
 * @param time — "HH:mm"
 * @param now — от него считается ближайший подходящий день
 * @returns id, revision и еженедельное событие
 */
function prayerEvent(
  group: PrayerRuleGroupId,
  index: number,
  time: string,
  now: Date
): PlannedReminder {
  const evening = time >= EVENING_FROM;
  const title = evening ? EVENING_TITLE : MORNING_TITLE;
  const url = evening ? EVENING_URL : MORNING_URL;
  const byDay = GROUP_DAYS[group];
  const id = `${REMINDER_EVENT_PREFIX}prayer:${group}:${index}`;
  return {
    id,
    revision: `${time}|${title}|${url}`,
    event: {
      id,
      title,
      date: dateTimeStamp(nextWeeklyStart(byDay, time, now)),
      url,
      recurrence: { frequency: "weekly", byDay: [...byDay] },
    },
  };
}

/**
 * Ближайший день из byDay, у которого это время ещё не прошло. Сегодня подходит, если время впереди.
 * @param byDay — дни недели серии
 * @param time — "HH:mm"
 * @param now — текущий момент
 * @returns местные дата и время начала серии
 */
function nextWeeklyStart(byDay: readonly CalendarWeekday[], time: string, now: Date): Date {
  const [hours, minutes] = time.split(":").map(Number);
  for (let shift = 0; shift < 8; shift++) {
    const candidate = set(addDays(startOfDay(now), shift), { hours, minutes, seconds: 0, milliseconds: 0 });
    if (!byDay.includes(WEEKDAY_CODE[getDay(candidate)])) continue;
    if (!isBefore(candidate, now)) return candidate;
  }
  return set(addDays(startOfDay(now), 7), { hours, minutes, seconds: 0, milliseconds: 0 });
}

const parseStamp = (value: string) => parse(value, "yyyy-MM-dd'T'HH:mm:ss", new Date());

const offsetByDays = new Map<number, ReminderOffset>(
  (Object.entries(OFFSET_DAYS) as [ReminderOffset, number][]).map(([offset, days]) => [days, offset])
);

/**
 * Отпечаток, собранный из полей события в календаре. Совпадает с revision плана,
 * если название, день, время и смещения те же.
 * @param event — ответ calendar.listEventIds
 * @returns строка для сравнения с планом
 */
export function revisionFromListed(event: CalendarStoredEvent): string {
  if (event.allDay) {
    const code = event.date.slice(0, 10).replace(/-/g, "");
    const feast = parseStamp(event.date);
    const alarms = event.alarmDates ?? [];
    const time = alarms[0]?.slice(11, 16) ?? "";
    const found = new Set<ReminderOffset>();
    for (const alarm of alarms) {
      const offset = offsetByDays.get(differenceInCalendarDays(feast, parseStamp(alarm)));
      if (offset) found.add(offset);
    }
    const offsets = REMINDER_OFFSET_ORDER.filter((offset) => found.has(offset));
    return `${time}|${event.title}|${offsets.join(",")}|${code}`;
  }
  return `${event.date.slice(11, 16)}|${event.title}|${event.url ?? ""}`;
}

/**
 * События, которые должны быть в календаре при текущих галочках.
 * Праздник, поминовение и пост — одиночные события на этот год, если день не прошёл, и на следующий.
 * Выключенный раздел и раздел без смещений не дают событий.
 * @param state — галочки страницы напоминаний
 * @param now — «сегодня», от него отсекаются прошедшие дни
 * @returns полный список событий, которые должны лежать в календаре
 */
export function planReminderEvents(state: DeepReadonly<RemindersState>, now: Date): PlannedReminder[] {
  const planned: PlannedReminder[] = [];
  const year = getYear(now);

  for (const entry of CATALOG) {
    const reminder = state[entry.section];
    if (!reminder.enabled) continue;
    const offsets = enabledOffsets(reminder);
    if (!offsets.length) continue;

    for (const candidate of [year, year + 1]) {
      const feast = resolveTemplate(entry.template, candidate);
      if (feast && isCurrentOrFutureDay(feast, now)) {
        planned.push(feastEvent(entry, feast, reminder, offsets, candidate));
      }
    }
  }

  if (state.prayerRule.enabled) {
    (["weekdays", "weekends"] as const).forEach((group) => {
      const rule = state.prayerRule[group];
      if (!rule.enabled) return;
      rule.times.forEach((time, index) => {
        planned.push(prayerEvent(group, index, time, now));
      });
    });
  }

  return planned;
}

/**
 * Сравнивает желаемый список и события календаря.
 * Совпавший revision не пишется заново.
 * Другой revision того же id обновляет событие. Нет в календаре — создать. Нет в галочках — удалить.
 * Чужие id пропускаются.
 * @param stored — события calendar.listEventIds с префиксом напоминаний и отпечатком, собранным из полей
 * @param desired — что следует из текущих галочек
 * @param nativeReminderIds — те же id, плюс чужие, если они попали в список
 * @returns deleteIds — снять, add — создать, update — изменить ссылку и напоминания
 */
export function diffReminderEvents(
  stored: StoredReminderEvent[],
  desired: PlannedReminder[],
  nativeReminderIds: string[]
): ReminderDiff {
  const storedById = new Map(stored.map((item) => [item.id, item]));
  const desiredById = new Map(desired.map((item) => [item.id, item]));
  const deleteIds = new Set<string>();

  for (const id of nativeReminderIds) {
    if (!id.startsWith(REMINDER_EVENT_PREFIX)) continue;
    if (!storedById.has(id)) deleteIds.add(id);
  }

  for (const item of stored) {
    if (!desiredById.has(item.id)) deleteIds.add(item.id);
  }

  const add: PlannedReminder[] = [];
  const update: PlannedReminder[] = [];
  for (const item of desired) {
    const previous = storedById.get(item.id);
    if (!previous) add.push(item);
    else if (previous.revision !== item.revision) update.push(item);
  }
  return { deleteIds: [...deleteIds], add, update };
}
