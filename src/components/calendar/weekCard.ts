import type { CalendarDayApiElement } from "@/services/api/DaysApi";
import { parseMarkers, type DayBackground, type DayOutline } from "./calendarMarkers";
import { formatSaintsBlock } from "./dayFormat";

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

/** «Седмица 2-я по Пасхе. Глас 1.» - неделя дня (HTML, в ней бывают ссылки) и глас */
export function buildWeekTitleHtml(day: CalendarDayApiElement): string {
  return [day.week ? `${day.week}.` : null, day.tone ? `Глас ${day.tone}.` : null]
    .filter(Boolean)
    .join(" ");
}

/** Святые дня одним абзацем (HTML) без знаков праздников: обрезается по строкам стилем */
export function buildWeekSaintsHtml(day: CalendarDayApiElement): string {
  return day.saints_blocks
    .map(formatSaintsBlock)
    .filter((block) => block.lines.length > 0)
    .map((block) =>
      block.title
        ? `${block.title} ${block.lines.map((line) => line.html).join(", ")}`
        : block.lines.map((line) => line.html).join(" ")
    )
    .join(" ");
}
