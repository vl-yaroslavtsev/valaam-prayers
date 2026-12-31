import type { ApiNav } from "@/services/api/types";
import { warmedFetch } from "@/services/api/originWarmup";
import { daysApi } from "@/services/api/DaysApi";
import type { CalendarDayApiElement } from "@/services/api/DaysApi";
import { prayersApi } from "@/services/api/PrayersApi";
import type { PrayerTextApiResponse } from "@/services/api/PrayersApi";
import { saintsApi } from "@/services/api/SaintsApi";
import type { SaintDetailApiElement } from "@/services/api/SaintsApi";
import {
  calendarDaysStorage,
  calendarIconsStorage,
  monasteryImagesStorage,
  prayerDetailsStorage,
  saintDetailsStorage,
  saintIconsStorage,
  sectionsStorage,
} from "@/services/storage";
import { CalendarDaysStorage } from "@/services/storage/CalendarDaysStorage";
import { getCalendarDownloadRange, getCalendarRetentionBoundary } from "@/services/download/calendarRange";
import { getCalendarIconSize, getSaintIconSize } from "@/services/download/device";
import {
  ABOUT_MONASTERY_SECTION_ID,
  LITURGICAL_BOOKS_SECTION_ID,
  MOLITVOSLOV_ROOT_SECTION_ID,
  SPIRITUAL_LITERATURE_SECTION_ID,
  type DownloadContext,
  type DownloadModule,
  type DownloadModuleId,
  type PrayerDownloadModuleId,
} from "@/services/download/types";

const PAGE_SIZE = 100;
const MEDIA_BASE_URL = "https://app.valaam.ru";

function toAbsoluteUrl(path: string): string {
  return path.startsWith("http") ? path : `${MEDIA_BASE_URL}${path}`;
}

const LOCAL_HOSTNAMES = ["localhost", "127.0.0.1"];

/**
 * Vite проксирует /upload на app.valaam.ru и в dev-сервере, и в `vite preview` (preview.proxy по умолчанию = server.proxy).
 * Иначе fetch с localhost режется CORS. В кэш по-прежнему пишется абсолютный URL.
 * У `vite preview` MODE = production, поэтому смотрим ещё и на хост страницы.
 */
function iconRequestUrl(absoluteUrl: string): string {
  const isLocalPage = typeof location !== "undefined" && LOCAL_HOSTNAMES.includes(location.hostname);
  if (import.meta.env.MODE !== "development" && !isLocalPage) return absoluteUrl;
  const url = new URL(absoluteUrl);
  if (url.origin !== MEDIA_BASE_URL) return absoluteUrl;
  return `${url.pathname}${url.search}`;
}

const ICON_FETCH_ATTEMPTS = 3;

function isAbortError(err: unknown): boolean {
  return err instanceof DOMException && err.name === "AbortError";
}

function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) {
      reject(new DOMException("Aborted", "AbortError"));
      return;
    }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

/** 502/503/504 и обрыв сети повторяем: прокси dev-сервера иногда рвёт одно соединение посреди очереди. */
async function fetchIcon(absoluteUrl: string, signal: AbortSignal): Promise<Response> {
  const requestUrl = iconRequestUrl(absoluteUrl);
  let lastStatus = 0;

  for (let attempt = 1; attempt <= ICON_FETCH_ATTEMPTS; attempt++) {
    if (signal.aborted) throw new DOMException("Aborted", "AbortError");
    try {
      const response = await warmedFetch(requestUrl, { signal });
      if (response.ok) return response;
      lastStatus = response.status;
      if (response.status < 500 || attempt === ICON_FETCH_ATTEMPTS) break;
    } catch (err) {
      if (isAbortError(err) || attempt === ICON_FETCH_ATTEMPTS) throw err;
    }
    await wait(200 * attempt, signal);
  }

  throw new Error(`Failed to download icon ${absoluteUrl}: HTTP ${lastStatus}`);
}

/**
 * Разделы 1-го уровня раздела 842 (Молитвослов), кроме 937 (Богослужебные книги).
 * Вычисляется динамически по данным, уже загруженным основной синхронизацией молитв
 * (usePrayersStore/sectionsStorage), а не хардкодится.
 */
async function getMolitvoslovSectionIds(): Promise<number[]> {
  const sections = (await sectionsStorage?.getAll()) ?? [];
  return sections
    .filter((section) => section.parent === MOLITVOSLOV_ROOT_SECTION_ID && section.id !== LITURGICAL_BOOKS_SECTION_ID)
    .map((section) => section.id);
}

type PageFetcher<T> = (
  page: number,
  pageSize: number,
  since: Date | undefined,
  signal: AbortSignal,
  onBytes: (bytes: number) => void
) => Promise<{ items: T[]; nav: ApiNav }>;

interface ListModuleConfig<T> {
  id: DownloadModuleId;
  getCount: (since?: Date) => Promise<number>;
  fetchPage: PageFetcher<T>;
  saveItems: (items: T[]) => Promise<void>;
  remove: () => Promise<void>;
  /** После последней успешно сохранённой страницы. Обрыв загрузки сюда не доходит. */
  afterDownload?: () => Promise<void>;
}

/**
 * Модуль на основе одного постраничного списка (Календарь, Святые).
 */
function createListModule<T>(config: ListModuleConfig<T>): DownloadModule {
  return {
    id: config.id,
    getSize: config.getCount,
    async download(ctx: DownloadContext) {
      let page = (ctx.state.listState?.currentPage ?? 0) + 1;
      let totalPages = ctx.state.listState?.totalPages ?? Infinity;

      while (page <= totalPages) {
        if (ctx.signal.aborted) throw new DOMException("Aborted", "AbortError");
        const { items, nav } = await config.fetchPage(page, PAGE_SIZE, ctx.since, ctx.signal, ctx.onBytes);
        totalPages = nav.page_count;
        await config.saveItems(items);
        await ctx.checkpoint({ listState: { currentPage: page, totalPages } });
        page++;
      }

      if (ctx.signal.aborted) throw new DOMException("Aborted", "AbortError");
      await config.afterDownload?.();
    },
    remove: config.remove,
  };
}

interface SectionsModuleConfig {
  id: PrayerDownloadModuleId;
  getSectionIds: () => Promise<number[]>;
  getSectionCount: (sectionId: number, since?: Date) => Promise<number>;
  fetchSectionPage: (
    sectionId: number,
    page: number,
    pageSize: number,
    since: Date | undefined,
    signal: AbortSignal,
    onBytes: (bytes: number) => void
  ) => Promise<{ items: PrayerTextApiResponse[]; nav: ApiNav }>;
}

/**
 * Модуль на основе нескольких разделов молитв (Молитвослов - динамический список разделов;
 * Богослужебные книги/Духовная литература - фиксированный один раздел).
 */
function createPrayerSectionsModule(config: SectionsModuleConfig): DownloadModule {
  return {
    id: config.id,
    async getSize(since) {
      const sectionIds = await config.getSectionIds();
      const sizes = await Promise.all(sectionIds.map((id) => config.getSectionCount(id, since)));
      return sizes.reduce((sum, size) => sum + size, 0);
    },
    async download(ctx: DownloadContext) {
      const sectionIds = await config.getSectionIds();
      let sectionStates = ctx.state.sectionStates;

      if (!sectionStates || sectionStates.length !== sectionIds.length) {
        sectionStates = sectionIds.map((sectionId) => ({ sectionId, currentPage: 0, totalPages: null }));
        await ctx.checkpoint({ sectionStates, currentSectionIndex: 0 });
      }

      for (let sectionIndex = ctx.state.currentSectionIndex ?? 0; sectionIndex < sectionStates.length; sectionIndex++) {
        const sectionState = sectionStates[sectionIndex];
        let page = sectionState.currentPage + 1;
        let totalPages = sectionState.totalPages ?? Infinity;

        while (page <= totalPages) {
          if (ctx.signal.aborted) throw new DOMException("Aborted", "AbortError");
          const { items, nav } = await config.fetchSectionPage(
            sectionState.sectionId,
            page,
            PAGE_SIZE,
            ctx.since,
            ctx.signal,
            ctx.onBytes
          );
          totalPages = nav.page_count;
          await prayerDetailsStorage?.putAll(items.map((item) => ({ ...item, moduleId: config.id })));

          sectionState.currentPage = page;
          sectionState.totalPages = totalPages;
          await ctx.checkpoint({ sectionStates: [...sectionStates], currentSectionIndex: sectionIndex });
          page++;
        }
      }
    },
    async remove() {
      await prayerDetailsStorage?.deleteByModule(config.id);
    },
  };
}

interface IconModuleConfig {
  id: DownloadModuleId;
  getCount: (since?: Date) => Promise<number>;
  fetchIconListPage: (
    page: number,
    pageSize: number,
    since: Date | undefined,
    signal: AbortSignal,
    onBytes: (bytes: number) => void
  ) => Promise<{ urls: string[]; nav: ApiNav }>;
  getStorage: () => { putIcon: (url: string, blob: Blob) => Promise<void>; hasIcon: (url: string) => Promise<boolean>; clear: () => Promise<void> };
}

/**
 * Двухфазный модуль скачивания иконок (Иконы календаря, Иконы святых):
 * фаза A - постранично собираем список URL, фаза B - скачиваем сами файлы.
 */
function createIconModule(config: IconModuleConfig): DownloadModule {
  return {
    id: config.id,
    getSize: config.getCount,
    async download(ctx: DownloadContext) {
      if (!ctx.state.iconListComplete) {
        let page = (ctx.state.iconListState?.currentPage ?? 0) + 1;
        let totalPages = ctx.state.iconListState?.totalPages ?? Infinity;
        const collected = new Set(ctx.state.pendingIconUrls ?? []);

        while (page <= totalPages) {
          if (ctx.signal.aborted) throw new DOMException("Aborted", "AbortError");
          const { urls, nav } = await config.fetchIconListPage(page, PAGE_SIZE, ctx.since, ctx.signal, ctx.onBytes);
          totalPages = nav.page_count;
          for (const url of urls) collected.add(url);

          await ctx.checkpoint({
            iconListState: { currentPage: page, totalPages },
            pendingIconUrls: Array.from(collected),
            totalIconUrls: collected.size,
          });
          page++;
        }

        await ctx.checkpoint({ iconListComplete: true });
      }

      await downloadPendingIcons(ctx, config.getStorage());
    },
    async remove() {
      await config.getStorage().clear();
    },
  };
}

type IconStorage = ReturnType<IconModuleConfig["getStorage"]>;

/** Фаза B: скачивает файлы из очереди pendingIconUrls, чекпоинт после каждого файла. */
async function downloadPendingIcons(ctx: DownloadContext, storage: IconStorage): Promise<void> {
  const pending = [...(ctx.state.pendingIconUrls ?? [])];

  while (pending.length > 0) {
    if (ctx.signal.aborted) throw new DOMException("Aborted", "AbortError");
    const url = pending[0];

    const alreadyDownloaded = await storage.hasIcon(url);
    if (!alreadyDownloaded) {
      const response = await fetchIcon(url, ctx.signal);
      const blob = await response.blob();
      await storage.putIcon(url, blob);
      ctx.onBytes(blob.size);
    }

    pending.shift();
    await ctx.checkpoint({ pendingIconUrls: [...pending] });
  }
}

const IMAGE_SRC_ATTRS = ["src", "data-src", "data-srcorig"] as const;
const HEAD_BATCH_SIZE = 6;

/** Только картинки с сервера приложения: чужие хосты без CORS не скачать, а ошибка остановила бы весь модуль. */
function toMediaUrl(path: string | null | undefined): string | null {
  const raw = path?.trim();
  if (!raw || raw.startsWith("data:")) return null;
  try {
    const url = new URL(raw, MEDIA_BASE_URL);
    return url.origin === MEDIA_BASE_URL ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * Картинки элемента: picture/picture_2x/picture_3x и <img> внутри текстов.
 * Для <img> берётся тот же атрибут, что показывает статья (prepareArticleHtml): src, затем data-src, затем data-srcorig.
 */
function collectPrayerImageUrls(item: PrayerTextApiResponse): string[] {
  const urls = new Set<string>();
  const add = (path: string | null | undefined) => {
    const url = toMediaUrl(path);
    if (url) urls.add(url);
  };

  add(item.picture);
  add(item.picture_2x);
  add(item.picture_3x);

  for (const html of [item.text, item.text_cs, item.text_cs_cf, item.text_ru]) {
    if (!html) continue;
    const doc = new DOMParser().parseFromString(html, "text/html");
    doc.body.querySelectorAll("img").forEach((img) => {
      const attr = IMAGE_SRC_ATTRS.find((name) => img.getAttribute(name)?.trim());
      if (attr) add(img.getAttribute(attr));
    });
  }

  return [...urls];
}

/** Размер картинок по Content-Length. Если сервер не отдал размер или запрос не удался, считаем 0. */
async function sumImageSizes(urls: string[]): Promise<number> {
  let total = 0;
  for (let i = 0; i < urls.length; i += HEAD_BATCH_SIZE) {
    const sizes = await Promise.all(
      urls.slice(i, i + HEAD_BATCH_SIZE).map(async (url) => {
        try {
          const response = await warmedFetch(iconRequestUrl(url), { method: "HEAD" });
          return Number(response.headers.get("Content-Length")) || 0;
        } catch {
          return 0;
        }
      })
    );
    total += sizes.reduce((sum, size) => sum + size, 0);
  }
  return total;
}

/**
 * «О монастыре»: все элементы раздела 1736 (в prayer-details) и их картинки (в Cache Storage).
 * Фаза A - постранично тексты и сбор URL картинок, фаза B - сами файлы (как в иконках).
 */
const aboutMonasteryModule: DownloadModule = {
  id: "aboutMonastery",
  /** API не отдаёт размер картинок: размер текстов + Content-Length каждой картинки. */
  async getSize(since) {
    let total = 0;
    const urls = new Set<string>();
    let page = 1;
    let totalPages = 1;

    while (page <= totalPages) {
      const { items, nav, byteSize } = await prayersApi.getPrayersPage(ABOUT_MONASTERY_SECTION_ID, page, PAGE_SIZE, {
        since,
      });
      totalPages = nav.page_count;
      total += byteSize;
      for (const item of items) collectPrayerImageUrls(item).forEach((url) => urls.add(url));
      page++;
    }

    return total + (await sumImageSizes([...urls]));
  },
  async download(ctx: DownloadContext) {
    if (!ctx.state.iconListComplete) {
      const collected = new Set(ctx.state.pendingIconUrls ?? []);
      let page = (ctx.state.listState?.currentPage ?? 0) + 1;
      let totalPages = ctx.state.listState?.totalPages ?? Infinity;

      while (page <= totalPages) {
        if (ctx.signal.aborted) throw new DOMException("Aborted", "AbortError");
        const { items, nav } = await prayersApi.getPrayersPage(ABOUT_MONASTERY_SECTION_ID, page, PAGE_SIZE, {
          since: ctx.since,
          signal: ctx.signal,
          onBytes: ctx.onBytes,
        });
        totalPages = nav.page_count;
        await prayerDetailsStorage?.putAll(items.map((item) => ({ ...item, moduleId: "aboutMonastery" as const })));
        for (const item of items) collectPrayerImageUrls(item).forEach((url) => collected.add(url));

        await ctx.checkpoint({
          listState: { currentPage: page, totalPages },
          pendingIconUrls: Array.from(collected),
        });
        page++;
      }

      await ctx.checkpoint({ iconListComplete: true });
    }

    await downloadPendingIcons(ctx, monasteryImagesStorage!);
  },
  async remove() {
    await prayerDetailsStorage?.deleteByModule("aboutMonastery");
    await monasteryImagesStorage?.clear();
  },
};

const calendarModule = createListModule<CalendarDayApiElement>({
  id: "calendar",
  getCount: async (since) => {
    const { fromDate, toDate } = getCalendarDownloadRange();
    const { size } = await daysApi.getDaysCount(fromDate, toDate, since);
    return size;
  },
  fetchPage: async (page, pageSize, since, signal, onBytes) => {
    const { fromDate, toDate } = getCalendarDownloadRange();
    return daysApi.getDaysPage(fromDate, toDate, page, pageSize, { since, signal, onBytes });
  },
  saveItems: async (items) => {
    await calendarDaysStorage?.putAll(items);
  },
  afterDownload: async () => {
    if (calendarDaysStorage instanceof CalendarDaysStorage) {
      await calendarDaysStorage.deleteBefore(getCalendarRetentionBoundary());
    }
  },
  remove: async () => {
    await calendarDaysStorage?.clear();
  },
});

const calendarIconsModule = createIconModule({
  id: "calendarIcons",
  getCount: async (since) => {
    const { fromDate, toDate } = getCalendarDownloadRange();
    const { size } = await daysApi.getDaysIconsCount(fromDate, toDate, getCalendarIconSize(), since);
    return size;
  },
  fetchIconListPage: async (page, pageSize, since, signal, onBytes) => {
    const { fromDate, toDate } = getCalendarDownloadRange();
    const { items, nav } = await daysApi.getDaysIconsPage(fromDate, toDate, getCalendarIconSize(), page, pageSize, {
      since,
      signal,
      onBytes,
    });
    const urls: string[] = [];
    for (const item of items) {
      if (item.url) urls.push(toAbsoluteUrl(item.url));
      if (item.prayers_url) urls.push(toAbsoluteUrl(item.prayers_url));
    }
    return { urls, nav };
  },
  getStorage: () => calendarIconsStorage!,
});

const saintsModule = createListModule<SaintDetailApiElement>({
  id: "saints",
  getCount: async (since) => (await saintsApi.getSaintsCount(since)).size,
  fetchPage: (page, pageSize, since, signal, onBytes) => saintsApi.getSaintsPage(page, pageSize, { since, signal, onBytes }),
  saveItems: async (items) => {
    await saintDetailsStorage?.putAll(items);
  },
  remove: async () => {
    await saintDetailsStorage?.clear();
  },
});

const saintIconsModule = createIconModule({
  id: "saintIcons",
  getCount: async (since) => (await saintsApi.getSaintsIconsCount(getSaintIconSize(), since)).size,
  fetchIconListPage: async (page, pageSize, since, signal, onBytes) => {
    const { items, nav } = await saintsApi.getSaintsIconsPage(getSaintIconSize(), page, pageSize, { since, signal, onBytes });
    const urls = items.filter((item) => item.url).map((item) => toAbsoluteUrl(item.url));
    return { urls, nav };
  },
  getStorage: () => saintIconsStorage!,
});

const liturgicalBooksModule = createPrayerSectionsModule({
  id: "liturgicalBooks",
  getSectionIds: async () => [LITURGICAL_BOOKS_SECTION_ID],
  getSectionCount: async (sectionId, since) => (await prayersApi.getPrayersCount(sectionId, since)).size,
  fetchSectionPage: (sectionId, page, pageSize, since, signal, onBytes) =>
    prayersApi.getPrayersPage(sectionId, page, pageSize, { since, signal, onBytes }),
});

const spiritualLiteratureModule = createPrayerSectionsModule({
  id: "spiritualLiterature",
  getSectionIds: async () => [SPIRITUAL_LITERATURE_SECTION_ID],
  getSectionCount: async (sectionId, since) => (await prayersApi.getPrayersCount(sectionId, since)).size,
  fetchSectionPage: (sectionId, page, pageSize, since, signal, onBytes) =>
    prayersApi.getPrayersPage(sectionId, page, pageSize, { since, signal, onBytes }),
});

const molitvoslovModule = createPrayerSectionsModule({
  id: "molitvoslov",
  getSectionIds: getMolitvoslovSectionIds,
  getSectionCount: async (sectionId, since) => (await prayersApi.getPrayersCount(sectionId, since)).size,
  fetchSectionPage: (sectionId, page, pageSize, since, signal, onBytes) =>
    prayersApi.getPrayersPage(sectionId, page, pageSize, { since, signal, onBytes }),
});

const MODULES: Record<DownloadModuleId, DownloadModule> = {
  calendar: calendarModule,
  calendarIcons: calendarIconsModule,
  molitvoslov: molitvoslovModule,
  spiritualLiterature: spiritualLiteratureModule,
  liturgicalBooks: liturgicalBooksModule,
  saints: saintsModule,
  saintIcons: saintIconsModule,
  aboutMonastery: aboutMonasteryModule,
};

export function getModule(moduleId: DownloadModuleId): DownloadModule {
  return MODULES[moduleId];
}
