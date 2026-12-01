/**
 * Раскраска дней календаря по маркерам из API (/days/calendar).
 *
 * Маркеры в строке идут в произвольном порядке (`wvg`, `hwf`):
 * e - Пасха, h - двунадесятый праздник, g - великий праздник, v - праздник Валаамской обители,
 * f - постный день, w - сплошная седмица, l - светлая седмица, c - поминовение усопших.
 *
 * На день попадают все маркеры. При наложении побеждает тот, чьё CSS-правило ниже в calendar.less
 * (приоритет ниже — правило выше в файле).
 * Плашки поста и седмицы рисуются отдельно и не прерываются круглыми маркерами:
 * праздник в середине поста остаётся на непрерывной плашке.
 */

export type DayBackground = "easter" | "holiday" | "great" | "fast" | "week";
export type DayOutline = "memorial" | "valaam";
export type DayBand = "fast" | "week";
export type DayLegendBadgeKind =
  | "easter"
  | "holiday"
  | "great"
  | "valaam"
  | "memorial"
  | "week";

export interface DayLegendBadge {
  kind: DayLegendBadgeKind;
  label: string;
}

export interface DayMarkers {
  /** Все фоны дня, по убыванию приоритета */
  backgrounds: DayBackground[];
  /** Все контуры дня, по убыванию приоритета */
  outlines: DayOutline[];
}

/** Фоны по убыванию приоритета. `w` и `l` — одна плашка седмицы; пост выше седмицы */
const BACKGROUND_PRIORITY: ReadonlyArray<[marker: string, background: DayBackground]> = [
  ["e", "easter"],
  ["h", "holiday"],
  ["g", "great"],
  ["f", "fast"],
  ["w", "week"],
  ["l", "week"],
];

/** Контуры по убыванию приоритета: поминовение выше праздников Валаамской обители */
const OUTLINE_PRIORITY: ReadonlyArray<[marker: string, outline: DayOutline]> = [
  ["c", "memorial"],
  ["v", "valaam"],
];

/** Плашки по возрастанию приоритета: пост рисуется поверх седмицы */
const BANDS: readonly DayBand[] = ["week", "fast"];

/** Круги по возрастанию приоритета. Пасха ниже контуров в CSS, чтобы белый текст Пасхи не перебивался */
const CIRCLES: readonly DayBackground[] = ["great", "holiday"];

/** Все CSS-классы, которые могут быть у дня (для rangesClasses календаря) */
export const DAY_CLASSES = [
  "cal-band-week",
  "cal-week-start",
  "cal-week-end",
  "cal-band-fast",
  "cal-fast-start",
  "cal-fast-end",
  "cal-great",
  "cal-holiday",
  "cal-outline-valaam",
  "cal-outline-memorial",
  "cal-easter",
] as const;

/** Код дня (YYYYMMDD) -> CSS-классы. Дня нет в карте - в API его нет (неактивный) */
export type DayStylesMap = Map<string, string[]>;

export function toDateCode(date: Date): string {
  const year = String(date.getFullYear()).padStart(4, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}${month}${day}`;
}

export function fromDateCode(code: string): Date {
  return new Date(Number(code.slice(0, 4)), Number(code.slice(4, 6)) - 1, Number(code.slice(6, 8)));
}

/**
 * Дата, месяц которой должен открыться в виде «Месяц»: выбранный день или сегодня,
 * зажатые в доступный диапазон API.
 */
export function resolveMonthDate(
  selectedDayCode: string | null,
  range: { min: Date; max: Date },
  today: Date = new Date()
): Date {
  const target = selectedDayCode ? fromDateCode(selectedDayCode) : today;
  if (target < range.min) return range.min;
  if (target > range.max) return range.max;
  return target;
}

/** Зажимает пару (год, месяц) в границы доступных месяцев из API */
export function clampMonthInRange(
  year: number,
  month: number,
  range: { min: Date; max: Date }
): { year: number; month: number } {
  const minIndex = range.min.getFullYear() * 12 + range.min.getMonth();
  const maxIndex = range.max.getFullYear() * 12 + range.max.getMonth();
  const clamped = Math.min(Math.max(year * 12 + month, minIndex), maxIndex);
  return { year: Math.floor(clamped / 12), month: clamped % 12 };
}

function addDays(date: Date, amount: number): Date {
  return new Date(date.getFullYear(), date.getMonth(), date.getDate() + amount);
}

/** Первый и последний день из API (локальная полночь), null - если дней нет */
export function getDaysRange(days: Record<string, string | null>): { min: Date; max: Date } | null {
  const codes = Object.keys(days).sort();
  if (codes.length === 0) return null;
  return { min: fromDateCode(codes[0]), max: fromDateCode(codes[codes.length - 1]) };
}

export function parseMarkers(raw: string | null | undefined): DayMarkers {
  const value = raw ?? "";
  const backgrounds: DayBackground[] = [];
  for (const [marker, background] of BACKGROUND_PRIORITY) {
    if (value.includes(marker) && !backgrounds.includes(background)) backgrounds.push(background);
  }
  const outlines: DayOutline[] = [];
  for (const [marker, outline] of OUTLINE_PRIORITY) {
    if (value.includes(marker) && !outlines.includes(outline)) outlines.push(outline);
  }
  return { backgrounds, outlines };
}

/**
 * Строит CSS-классы для каждого дня из API.
 *
 * Пост (`f`) и седмица (`w`/`l`) — плашки. Подряд идущие дни с одним маркером
 * в пределах недельной строки (Пн–Вс) сливаются, края скруглены, один день — круг.
 * Одиночный пост использует ту же плашку, что и многодневный.
 * Круг (Пасха, двунадесятый, Валаам) и контур не убирают плашку.
 */
export function buildDayStyles(days: Record<string, string | null>): DayStylesMap {
  const markersByCode = new Map<string, DayMarkers>();
  for (const [code, raw] of Object.entries(days)) {
    markersByCode.set(code, parseMarkers(raw));
  }

  const hasBand = (date: Date, band: DayBand) =>
    markersByCode.get(toDateCode(date))?.backgrounds.includes(band) ?? false;

  const styles: DayStylesMap = new Map();
  for (const [code, { backgrounds, outlines }] of markersByCode) {
    const classes: string[] = [];
    const date = fromDateCode(code);
    const weekDay = date.getDay();
    const isFirstOfMonth = date.getDate() === 1;
    const isLastOfMonth = addDays(date, 1).getDate() === 1;

    for (const band of BANDS) {
      if (!backgrounds.includes(band)) continue;
      // Дни соседних месяцев в календаре не раскрашиваются, поэтому на границе месяца плашка обрывается
      const continuesBefore = weekDay !== 1 && !isFirstOfMonth && hasBand(addDays(date, -1), band);
      const continuesAfter = weekDay !== 0 && !isLastOfMonth && hasBand(addDays(date, 1), band);
      classes.push(`cal-band-${band}`);
      if (!continuesBefore) classes.push(`cal-${band}-start`);
      if (!continuesAfter) classes.push(`cal-${band}-end`);
    }

    for (const circle of CIRCLES) {
      if (backgrounds.includes(circle)) classes.push(`cal-${circle}`);
    }
    const isMajorFeast =
      backgrounds.includes("easter") ||
      backgrounds.includes("holiday") ||
      backgrounds.includes("great");
    if (outlines.includes("valaam") && !isMajorFeast) classes.push("cal-outline-valaam");
    if (outlines.includes("memorial")) classes.push("cal-outline-memorial");
    if (backgrounds.includes("easter")) classes.push("cal-easter");

    styles.set(code, classes);
  }

  return styles;
}

/**
 * Главный бейдж легенды для шапки режима «День» (не более одного на карточку).
 * Пост не выводим (он показан в отдельной плашке ниже), сплошную седмицу скрываем
 * при сочетании с постом (`fw`), где маркер седмицы нужен лишь для полосы в месяце.
 */
export function getDayLegendBadge(raw: string | null | undefined): DayLegendBadge | null {
  const { backgrounds, outlines } = parseMarkers(raw);
  if (backgrounds.includes("easter")) return { kind: "easter", label: "Пасха" };
  if (backgrounds.includes("holiday")) return { kind: "holiday", label: "Двунадесятый праздник" };
  if (backgrounds.includes("great")) return { kind: "great", label: "Великий праздник" };
  if (outlines.includes("memorial")) return { kind: "memorial", label: "Поминовение усопших" };
  if (outlines.includes("valaam")) return { kind: "valaam", label: "Праздник Валаама" };
  if (backgrounds.includes("week") && !backgrounds.includes("fast")) {
    return { kind: "week", label: "Сплошная седмица" };
  }
  return null;
}
