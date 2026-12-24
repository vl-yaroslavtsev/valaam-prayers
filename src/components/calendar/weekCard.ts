import type { CalendarDayApiElement } from "@/services/api/DaysApi";
import { getDayLegendBadge, type DayLegendBadgeKind } from "./calendarMarkers";
import { formatSaintsBlock, type SaintLine } from "./dayFormat";

/** Акцент карточки дня в видах «неделя» и «день»: единый приоритет с бейджем дня */
export type WeekCardBackground = DayLegendBadgeKind | "none";

export interface WeekCardStyle {
  background: WeekCardBackground;
}

/**
 * Акцент карточки по маркерам дня (/days/calendar).
 * Единый приоритет с бейджем дня: Пасха > двунадесятый > великий > поминовение > Валаам > пост > седмица.
 */
export function getWeekCardStyle(rawMarkers: string | null | undefined): WeekCardStyle {
  return { background: getDayLegendBadge(rawMarkers)?.kind ?? "none" };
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
