import { isOnline } from "@/services/download/network";
import {
  ABOUT_MONASTERY_SECTION_ID,
  LITURGICAL_BOOKS_SECTION_ID,
  MOLITVOSLOV_ROOT_SECTION_ID,
  SPIRITUAL_LITERATURE_SECTION_ID,
  type DownloadModuleId,
} from "@/services/download/types";

export type LoadErrorKind = "offline" | "server";

/**
 * Ошибка сетевого уровня: fetch не получил ответа от сервера (нет сети, обрыв, таймаут).
 */
export class NetworkError extends Error {
  readonly isTimeout: boolean;

  constructor(
    message = "Network error",
    options?: { cause?: unknown; isTimeout?: boolean }
  ) {
    super(message, options?.cause !== undefined ? { cause: options.cause } : undefined);
    this.name = "NetworkError";
    this.isTimeout = options?.isTimeout ?? false;
  }
}

/**
 * Ошибка уровня HTTP / протокола: сервер ответил неуспешным статусом или некорректным телом.
 */
export class HttpError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = "HttpError";
    this.status = status;
  }
}

/**
 * Ошибка загрузки с уже известной причиной (например, когда стор не пробрасывает
 * исходное исключение, а страница читалки формирует ошибку поверх null-результата).
 */
export class LoadError extends Error {
  readonly kind: LoadErrorKind;

  constructor(kind: LoadErrorKind, message?: string) {
    super(message ?? (kind === "offline" ? "Нет подключения к интернету" : "Ошибка сервера"));
    this.name = "LoadError";
    this.kind = kind;
  }
}

const NETWORK_ERROR_PATTERN =
  /failed to fetch|load failed|network ?error|err_internet_disconnected|err_network|err_name_not_resolved|offline/i;

/**
 * Разделяет ошибку загрузки на «нет интернета» (включая сетевой обрыв и таймаут)
 * и «другая ошибка сервера».
 */
export function classifyLoadError(error: unknown, online: boolean = isOnline()): LoadErrorKind {
  if (error instanceof LoadError) {
    return error.kind;
  }

  if (error instanceof NetworkError) {
    return "offline";
  }

  if (error instanceof HttpError) {
    return "server";
  }

  if (!online) {
    return "offline";
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "name" in error &&
    (error.name === "AbortError" || error.name === "TimeoutError")
  ) {
    return "offline";
  }

  // Фолбэк для нетипизированных сетевых ошибок (сырой fetch вне обёрток или моки в тестах)
  if (error instanceof Error) {
    if (NETWORK_ERROR_PATTERN.test(error.message)) {
      return "offline";
    }
    if (error instanceof TypeError && /cancelled/i.test(error.message)) {
      return "offline";
    }
  }

  return "server";
}

const OFFLINE_MODULE_LABELS: Record<DownloadModuleId, string> = {
  molitvoslov: "Молитвослов",
  liturgicalBooks: "Богослужебные книги",
  spiritualLiterature: "Духовная литература",
  calendar: "Календарь",
  calendarIcons: "Иконы календаря",
  saints: "Жития святых",
  saintIcons: "Иконы святых",
  aboutMonastery: "О монастыре",
};

export function getOfflineModuleLabel(moduleId: DownloadModuleId): string {
  return OFFLINE_MODULE_LABELS[moduleId];
}

/**
 * Определяет модуль офлайн-скачивания для элемента/раздела из prayersStore.
 * Важен порядок: «Богослужебные книги» (937) лежат внутри «Молитвослова» (842),
 * поэтому 937 проверяется раньше 842. «О монастыре» (1736) - отдельный модуль,
 * в него входит и «О приложении» (71195).
 */
export function resolvePrayerOfflineModule(
  isInSection: (sectionId: number) => boolean
): DownloadModuleId | null {
  if (isInSection(LITURGICAL_BOOKS_SECTION_ID)) {
    return "liturgicalBooks";
  }
  if (isInSection(SPIRITUAL_LITERATURE_SECTION_ID)) {
    return "spiritualLiterature";
  }
  if (isInSection(MOLITVOSLOV_ROOT_SECTION_ID)) {
    return "molitvoslov";
  }
  if (isInSection(ABOUT_MONASTERY_SECTION_ID)) {
    return "aboutMonastery";
  }
  return null;
}
