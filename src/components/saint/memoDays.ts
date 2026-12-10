import { formatDate } from "@/js/utils";
import { toOldStyleMonthDay } from "@/js/oldStyle";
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

/** «2 / 15 января» (один месяц) или «27 января / 9 февраля» (разные месяцы): старый стиль / новый стиль */
export function formatServiceDate(date: Date): string {
  const old = toOldStyleMonthDay(date);
  const newFormatted = formatDate(date, "d MMMM");
  if (old.month === date.getMonth() + 1) {
    return `${old.day} / ${newFormatted}`;
  }
  // 2000 - високосный год: подходит любая дата старого стиля, включая 29 февраля
  return `${formatDate(new Date(2000, old.month - 1, old.day), "d MMMM")} / ${newFormatted}`;
}

/**
 * Подпись даты службы по шаблону (`J0223`, `E+23`, `SU~J0125` и т.д.).
 * Если шаблон пустой или не распознан - null.
 */
export function getServiceDateLabel(code?: string | null, today = new Date()): string | null {
  if (!code) return null;
  const rule = parseDateTemplate(code);
  if (!rule) return null;
  return formatServiceDate(nextMemoDate(rule, today));
}
