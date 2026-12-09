import { formatDate } from "@/js/utils";
import { oldStyleDate, toOldStyleMonthDay } from "@/js/oldStyle";
import { parseDateTemplate, resolveDateRule, type DateRule } from "@/js/dateTemplate";

/** Ближайшее предстоящее (или сегодняшнее) вхождение дня памяти */
export function nextMemoDate(rule: DateRule, today = new Date()): Date {
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const thisYear = resolveDateRule(rule, start.getFullYear());
  return thisYear >= start ? thisYear : resolveDateRule(rule, start.getFullYear() + 1);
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
  /** Переходящая память: в интерфейсе помечается тегом */
  isRelative: boolean;
}

export function buildMemoDay(
  memo: { date_template: string; description: string; is_relative: boolean },
  today = new Date()
): SaintMemoDay | null {
  const rule = parseDateTemplate(memo.date_template);
  if (!rule) return null;

  const date = nextMemoDate(rule, today);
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
