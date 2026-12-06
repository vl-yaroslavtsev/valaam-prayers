import { formatDate } from "@/js/utils";
import { calculateEaster, oldStyleDate, toOldStyleMonthDay } from "@/js/oldStyle";

export { calculateEaster };

/**
 * Правило дня памяти из `date_template` API:
 * - `J1002` - ежегодно 2 октября по старому стилю (как в Минее);
 * - `E+70`, `E-9` - через N дней после/до Пасхи;
 * - `SU~J0125`, `SU>J0125`, `SU<J0125`, `SA>J0910` - воскресенье (суббота) ближайшее к дате по старому стилю, после неё или до неё;
 * - `SU<=J0818`, `SU>=J0818` - то же, но если сама дата - воскресенье, берётся она.
 *
 * Устаревший формат (его до сих пор отдаёт старый API): `Y1015`, `SU~0207`, `SA>0830` - дата по новому стилю
 * в невисокосный год. Приложение его понимает, пока в кэше устройств остаются такие шаблоны.
 */
export type MemoRule =
  | { kind: "fixed"; month: number; day: number; oldStyle: boolean }
  | { kind: "easter"; offset: number }
  | {
      kind: "weekday";
      weekday: number;
      mode: "~" | ">" | "<";
      month: number;
      day: number;
      oldStyle: boolean;
      /** `<=` / `>=`: сама дата подходит, если она нужный день недели */
      inclusive?: boolean;
    };

const WEEKDAYS: Record<string, number> = { SU: 0, SA: 6 };

export function parseMemoTemplate(template: string): MemoRule | null {
  let match = /^([JY])(\d{2})(\d{2})$/.exec(template);
  if (match) return { kind: "fixed", month: Number(match[2]), day: Number(match[3]), oldStyle: match[1] === "J" };

  match = /^E([+-]\d+)$/.exec(template);
  if (match) return { kind: "easter", offset: Number(match[1]) };

  match = /^(SU|SA)([~<>])(=?)(J?)(\d{2})(\d{2})$/.exec(template);
  if (match) {
    return {
      kind: "weekday",
      weekday: WEEKDAYS[match[1]],
      mode: match[2] as "~" | "<" | ">",
      month: Number(match[5]),
      day: Number(match[6]),
      oldStyle: match[4] === "J",
      ...(match[3] ? { inclusive: true } : {}),
    };
  }

  return null;
}

/** Дата месяца/числа в году; 29 февраля в невисокосный год сдвигается на 28 февраля */
function dateInYear(year: number, month: number, day: number): Date {
  const lastDay = new Date(year, month, 0).getDate();
  return new Date(year, month - 1, Math.min(day, lastDay));
}

const addDays = (date: Date, delta: number): Date =>
  new Date(date.getFullYear(), date.getMonth(), date.getDate() + delta);

const isLeapYear = (year: number) => new Date(year, 1, 29).getMonth() === 1;

/**
 * Фиксированная дата по новому стилю (устаревший `Y`).
 * `Y0301`–`Y0313` при переходящей памяти (`is_relative`) записаны новым стилем
 * невисокосного года — это старый стиль 16–28 февраля. В високосный год та же
 * память на день раньше: 29 февраля … 12 марта. `Y0229` в шаблонах не бывает.
 */
function fixedMemoDate(year: number, month: number, day: number, isRelative: boolean): Date {
  const date = dateInYear(year, month, day);
  const shiftsInLeapYear = isRelative && month === 3 && day >= 1 && day <= 13 && isLeapYear(year);
  return shiftsInLeapYear ? addDays(date, -1) : date;
}

/** Дата по новому стилю для месяца и числа правила: по старому стилю (`J`) или по новому (`Y`). */
function ruleBaseDate(
  rule: { month: number; day: number; oldStyle: boolean },
  year: number,
  isRelative: boolean
): Date {
  return rule.oldStyle
    ? oldStyleDate(year, rule.month, rule.day)
    : fixedMemoDate(year, rule.month, rule.day, isRelative);
}

/** Дата дня памяти в указанном году (новый стиль) */
export function resolveMemoDate(rule: MemoRule, year: number, isRelative = false): Date {
  if (rule.kind === "fixed") return ruleBaseDate(rule, year, isRelative);
  if (rule.kind === "easter") return addDays(calculateEaster(year), rule.offset);

  // Для дня недели устаревший `SU~0207` берётся как есть, без сдвига високосного года
  const base = rule.oldStyle ? oldStyleDate(year, rule.month, rule.day) : dateInYear(year, rule.month, rule.day);
  const current = base.getDay();
  // Сколько дней вперёд до нужного дня недели (0 - в тот же день)
  const forward = (rule.weekday - current + 7) % 7;

  const back = (7 - forward) % 7;
  if (rule.mode === ">") return addDays(base, forward || (rule.inclusive ? 0 : 7));
  if (rule.mode === "<") return addDays(base, -(back || (rule.inclusive ? 0 : 7)));
  // Ближайший: не дальше трёх дней назад или четырёх вперёд
  return addDays(base, forward <= 3 ? forward : forward - 7);
}

/** Ближайшее предстоящее (или сегодняшнее) вхождение дня памяти */
export function nextMemoDate(rule: MemoRule, today = new Date(), isRelative = false): Date {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const thisYear = resolveMemoDate(rule, start.getFullYear(), isRelative);
  return thisYear >= start ? thisYear : resolveMemoDate(rule, start.getFullYear() + 1, isRelative);
}

/** «25 января / 7 февраля»: старый стиль / новый стиль */
export function formatMemoDate(date: Date): string {
  const old = toOldStyleMonthDay(date);
  // 2000 - високосный год: подходит любая дата старого стиля, включая 29 февраля
  return `${formatDate(new Date(2000, old.month - 1, old.day), "d MMMM")} / ${formatDate(date, "d MMMM")}`;
}

export interface SaintMemoDay {
  /** Код дня календаря (YYYYMMDD) для перехода */
  code: string;
  /** «25 января / 7 февраля» */
  label: string;
  description: string;
  isRelative: boolean;
}

export function buildMemoDay(
  memo: { date_template: string; description: string; is_relative: boolean },
  today = new Date()
): SaintMemoDay | null {
  const rule = parseMemoTemplate(memo.date_template);
  if (!rule) return null;

  const date = nextMemoDate(rule, today, memo.is_relative);
  return {
    code: formatDate(date, "yyyyMMdd"),
    label: formatMemoDate(date),
    description: memo.description,
    isRelative: memo.is_relative,
  };
}

const MONTHS = [
  "январь",
  "февраль",
  "март",
  "апрель",
  "май",
  "июнь",
  "июль",
  "август",
  "сентябрь",
  "октябрь",
  "ноябрь",
  "декабрь",
];

/**
 * Подпись службы по разделам Минеи: «Октябрь» -> «Во 2-й день» даёт «2 октября / 15 октября».
 * Разделы Минеи названы по старому стилю. Если названия не распознаны - null.
 */
export function getServiceDateLabel(dayName?: string, monthName?: string): string | null {
  const day = /^Во (\d+)-й день/.exec(dayName ?? "")?.[1];
  const month = MONTHS.indexOf((monthName ?? "").trim().toLowerCase());
  if (!day || month < 0) return null;

  // 2000 - високосный и по старому стилю: проверка отсекает несуществующие даты, 29 февраля допустимо
  const old = new Date(2000, month, Number(day));
  if (old.getMonth() !== month) return null;
  return formatMemoDate(oldStyleDate(2000, month + 1, Number(day)));
}
