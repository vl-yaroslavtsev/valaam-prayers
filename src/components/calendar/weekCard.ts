import type { CalendarDayApiElement } from "@/services/api/DaysApi";
import { parseMarkers, type DayBackground, type DayOutline } from "./calendarMarkers";
import { formatSaintsBlock, type SaintLine } from "./dayFormat";

/** Фон карточки дня в видах «неделя» и «день»: тот же набор цветов, что у раскраски месяца */
export type WeekCardBackground = DayBackground | "none";

export interface WeekCardStyle {
  background: WeekCardBackground;
  outline: DayOutline | null;
}

/**
 * Раскраска карточки по маркерам дня (/days/calendar). Фон - самый приоритетный маркер,
 * как у круга в месяце; контур - поминовение усопших или праздник Валаама
 * (на Пасхе, двунадесятых и великих праздниках контур Валаама не рисуем).
 */
export function getWeekCardStyle(rawMarkers: string | null | undefined): WeekCardStyle {
  const { backgrounds, outlines } = parseMarkers(rawMarkers);
  const background = backgrounds[0] ?? "none";
  const isMajor =
    background === "easter" || background === "holiday" || background === "great";
  const outline = outlines.find((item) => !(isMajor && item === "valaam")) ?? null;
  return { background, outline };
}

/** Пасха, двунадесятый или великий праздник: дата и заголовок праздника выделяются красным */
export function isMajorFeastStyle(style: WeekCardStyle): boolean {
  return (
    style.background === "easter" ||
    style.background === "holiday" ||
    style.background === "great"
  );
}

const WEEK_LINK_REGEXP = /<a\b/i;

/** Особая седмица/неделя (только если в HTML есть ссылка), с точкой в конце */
export function buildWeekTitleHtml(day: CalendarDayApiElement): string {
  return day.week && WEEK_LINK_REGEXP.test(day.week) ? `${day.week}.` : "";
}

/** Строки святых дня со знаками праздников: выводятся отдельными абзацами с обрезкой по строкам */
export function buildWeekSaintsLines(day: CalendarDayApiElement): SaintLine[] {
  return day.saints_blocks.flatMap((block) => {
    const formatted = formatSaintsBlock(block);
    if (formatted.lines.length === 0) return [];
    if (formatted.title) {
      const sign = formatted.lines.find((line) => line.sign)?.sign ?? null;
      return [{ sign, html: `${formatted.title} ${formatted.lines.map((line) => line.html).join(", ")}` }];
    }
    return formatted.lines;
  });
}
