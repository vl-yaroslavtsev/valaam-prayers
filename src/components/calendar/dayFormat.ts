import { formatDate } from "@/js/utils";
import type { ReadingsSchedule, ReadingsSection, SaintsBlock } from "@/services/api/DaysApi";
import { getNativePlatform, hasNativeCapability } from "@/services/native/nativeRpc";

/** Разница между новым и старым стилем (1900-2100 гг.) */
const OLD_STYLE_OFFSET_DAYS = 13;

/** Сколько секций расписания показываем до нажатия «Показать все» */
export const COLLAPSED_SECTIONS_COUNT = 3;

const SITE_URL = "https://app.valaam.ru";

/** Код дня (YYYYMMDD) -> локальная полночь, чтобы не зависеть от часового пояса */
export function parseDayCode(code: string): Date {
  return new Date(Number(code.slice(0, 4)), Number(code.slice(4, 6)) - 1, Number(code.slice(6, 8)));
}

/** Код дня, сдвинутый на delta дней */
export function shiftDayCode(code: string, delta: number): string {
  const date = parseDayCode(code);
  date.setDate(date.getDate() + delta);
  return formatDate(date, "yyyyMMdd");
}

const capitalize = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export interface DayHeader {
  /** «22» */
  day: string;
  /** «сентября» */
  month: string;
  /** «Среда» */
  weekday: string;
  /** «9 сентября по старому стилю» */
  oldStyle: string;
  /** «9 сентября / 22 сентября 2026 г. Среда.» - подпись к богослужебным указаниям */
  fullDate: string;
  /** «22 сентября, среда» (1 января — с годом: «1 января 2027, пятница») - заголовок карточки в виде «неделя» */
  longDate: string;
}

export function getDayHeader(code: string): DayHeader {
  const date = parseDayCode(code);
  const old = new Date(date.getFullYear(), date.getMonth(), date.getDate() - OLD_STYLE_OFFSET_DAYS);
  const weekdayLower = formatDate(date, "EEEE");
  const weekday = capitalize(weekdayLower);
  const oldShort = formatDate(old, "d MMMM");
  const isNewYearDay = date.getMonth() === 0 && date.getDate() === 1;
  const dateLabel = formatDate(date, isNewYearDay ? "d MMMM yyyy" : "d MMMM");

  return {
    day: formatDate(date, "d"),
    month: formatDate(date, "MMMM"),
    weekday,
    oldStyle: `${oldShort} по старому стилю`,
    fullDate: `${oldShort} / ${formatDate(date, "d MMMM yyyy")} г. ${weekday}.`,
    longDate: `${dateLabel}, ${weekdayLower}`,
  };
}

/** Иконка поста зависит от правила монастырского устава */
export const FASTING_ICONS = {
  none: "fasting-none",
  no_meat: "fasting-no-meat",
  oil: "fasting-oil",
  fish: "fasting-fish",
  fish_roe: "fasting-fish-roe",
  no_oil: "fasting-no-oil",
  dry: "fasting-dry",
  no_food: "fasting-no-food",
} as const;

/** «Май 2026» - заголовок вида «неделя» для дня с кодом YYYYMMDD */
export function formatMonthTitle(code: string): string {
  return capitalize(formatDate(parseDayCode(code), "LLLL yyyy"));
}

/** Дата для заголовков и названий в избранном: «13 октября 2026» */
export function formatDayTitleDate(code: string): string {
  return formatDate(parseDayCode(code), "d MMMM yyyy");
}

/** Короткая дата для заголовка навбара: «17 ноября» */
export function formatDayShortDate(code: string): string {
  return formatDate(parseDayCode(code), "d MMMM");
}

export type HolidaySign = "great" | "vigil" | "polyeleos" | "doxology" | "six";

export const HOLIDAY_SIGN_ICONS = {
  great: "holiday-great",
  vigil: "holiday-vigil",
  polyeleos: "holiday-polyeleos",
  doxology: "holiday-doxology",
  six: "holiday-six",
} as const;

const SIGN_TOKENS: Record<string, HolidaySign> = {
  "(+)": "great",
  "(+": "vigil",
  "+": "polyeleos",
  "(:.": "doxology",
  "(6": "six",
};

const SIGN_REGEXP = /^\{(\(\+\)|\(\+|\+|\(:\.|\(6)\}/;

export interface SaintLine {
  sign: HolidaySign | null;
  /** HTML строки без токена знака */
  html: string;
}

/** Вырезает токен знака праздника из начала строки */
export function parseSaintLine(line: string): SaintLine {
  const match = SIGN_REGEXP.exec(line);
  if (!match) return { sign: null, html: line };
  return { sign: SIGN_TOKENS[match[1]], html: line.slice(match[0].length) };
}

export interface FormattedSaintsBlock {
  /** Заголовок блока (для списка из нескольких икон), иначе null */
  title: string | null;
  lines: SaintLine[];
}

/** Преобразует блок святых для вывода: 1 икона — одной строкой с префиксом, несколько — с заголовком и списком */
export function formatSaintsBlock(block: SaintsBlock): FormattedSaintsBlock {
  if (block.lines.length === 0) return { title: null, lines: [] };
  const parsed = block.lines.map(parseSaintLine);
  if (block.type === "icons") {
    if (parsed.length === 1) {
      return {
        title: null,
        lines: [{ sign: parsed[0].sign, html: `Иконы Божией Матери: ${parsed[0].html}` }],
      };
    }
    return { title: "Икон Божией Матери:", lines: parsed };
  }
  return { title: null, lines: parsed };
}

/** Текст из HTML для превью (DOMParser не загружает картинки и не выполняет скрипты) */
export function htmlToText(html: string): string {
  const doc = new DOMParser().parseFromString(html, "text/html");
  doc.body.querySelectorAll("[data-footnotes], sup.fn-ref").forEach((el) => el.remove());
  const text = doc.body.textContent ?? "";
  return text.replace(/\s+/g, " ").trim();
}

/** Схема, через которую iOS отдаёт офлайн-картинки (docs/native-bridge-protocol.md, "Картинки") */
const IOS_IMAGE_CACHE_ORIGIN = "valaam-cache://app";
const IOS_APP_SCHEME = "valaam-app:";
const RESIZE_CACHE_PATH = "/upload/resize_cache/";

function isCustomSchemePage(): boolean {
  return typeof location !== "undefined" && location.protocol === IOS_APP_SCHEME;
}

/**
 * https перехватить в WKWebView нельзя, поэтому на iOS картинки ресайза идут через кастомную схему.
 * Когда сама страница открыта по кастомной схеме (локальный бандл), относительные пути обрабатывает нативка,
 * подмена не нужна.
 */
function toIosImageCacheUrl(url: string): string {
  const path = url.startsWith(SITE_URL) ? url.slice(SITE_URL.length) : url;
  return path.startsWith(RESIZE_CACHE_PATH) ? `${IOS_IMAGE_CACHE_ORIGIN}${path}` : url;
}

/**
 * Картинка из API для <img>. Путь остаётся относительным (/upload/...): на проде это тот же origin,
 * в dev его проксирует Vite, на Android его перехватывает нативка. На iOS пути ресайза уходят в нативный кэш.
 */
export function resolveImageUrl(path: string): string;
export function resolveImageUrl(path: string | null): string | null;
export function resolveImageUrl(path: string | null): string | null {
  if (!path) return null;
  if (getNativePlatform() === "ios" && hasNativeCapability("images") && !isCustomSchemePage()) {
    return toIosImageCacheUrl(path);
  }
  return path;
}

/**
 * srcset страницы святого: picture — s (414), picture2x — m (828), picture3x — l (1245).
 * Один и тот же файл (оригинал меньше следующего размера) остаётся одним кандидатом.
 */
export function buildSrcset(
  picture: string | null,
  picture2x: string | null,
  picture3x: string | null
): string | undefined {
  const byUrl = new Map<string, number>();
  const add = (path: string | null, width: number) => {
    const url = resolveImageUrl(path);
    if (!url) return;
    const prev = byUrl.get(url);
    if (prev == null || width > prev) byUrl.set(url, width);
  };

  add(picture, 414);
  add(picture2x, 828);
  add(picture3x, 1245);

  if (byUrl.size === 0) return undefined;
  return [...byUrl].map(([url, width]) => `${url} ${width}w`).join(", ");
}

export interface DayPhotoUrls {
  /** URL из офлайн-кэша / карточки дня — показываем сразу */
  previewUrl: string | null;
  /** URL лучшего качества для догрузки при наличии сети (null в офлайне или если совпадает с previewUrl) */
  hiResUrl: string | null;
}

/**
 * URL иконы дня для полноэкранного просмотра: без сети показываем как есть (picture),
 * с сетью догружаем лучшую доступную версию (3x -> 2x -> 1x).
 */
export function getDayPhotoUrls(
  picture: string | null,
  picture2x: string | null,
  picture3x: string | null,
  online: boolean
): DayPhotoUrls {
  const baseUrl = resolveImageUrl(picture);
  const bestUrl = online ? resolveImageUrl(picture3x || picture2x || picture) : baseUrl;

  if (!baseUrl) {
    return { previewUrl: bestUrl, hiResUrl: null };
  }
  return {
    previewUrl: baseUrl,
    hiResUrl: bestUrl && bestUrl !== baseUrl ? bestUrl : null,
  };
}

/**
 * Подпись иконы для PhotoBrowser (который вставляет caption как HTML):
 * декодируем HTML-сущности из API (например, &quot;) и экранируем перед вставкой.
 */
export function formatPhotoCaption(desc: string | null | undefined): string | undefined {
  if (!desc) return undefined;
  const text = htmlToText(desc);
  if (!text) return undefined;
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

export function getSectionTitle(section: ReadingsSection): string | null {
  const parts = [section.title, section.label].filter(Boolean);
  return parts.length ? parts.join(" · ") : null;
}

/** Секции расписания: до нажатия «Показать все» - только первые COLLAPSED_SECTIONS_COUNT */
export function getVisibleSections(schedule: ReadingsSchedule, expanded: boolean) {
  const { sections } = schedule;
  const isCollapsible = sections.length > COLLAPSED_SECTIONS_COUNT;
  return {
    sections: isCollapsible && !expanded ? sections.slice(0, COLLAPSED_SECTIONS_COUNT) : sections,
    isCollapsible,
  };
}

/** Ссылки `/readings/ID` в примечаниях ведут на чтение в контексте дня */
export function rewriteReadingLinks(html: string, code: string): string {
  return html.replace(/href="\/readings\/(\d+)"/g, `href="/days/${code}/readings/$1"`);
}
