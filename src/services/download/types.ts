/**
 * Идентификаторы модулей офлайн-скачивания (8 типов данных)
 */
export type DownloadModuleId =
  | 'calendar'
  | 'calendarIcons'
  | 'molitvoslov'
  | 'spiritualLiterature'
  | 'liturgicalBooks'
  | 'saints'
  | 'saintIcons'
  | 'aboutMonastery';

/** Модули, которые пишут тексты в prayer-details */
export type PrayerDownloadModuleId = Extract<
  DownloadModuleId,
  'molitvoslov' | 'spiritualLiterature' | 'liturgicalBooks' | 'aboutMonastery'
>;

export const ALL_MODULE_IDS: DownloadModuleId[] = [
  'calendar',
  'calendarIcons',
  'molitvoslov',
  'spiritualLiterature',
  'liturgicalBooks',
  'saints',
  'saintIcons',
  'aboutMonastery',
];

/** Корневые ID разделов молитв/книг для офлайн-модулей */
export const MOLITVOSLOV_ROOT_SECTION_ID = 842;
export const LITURGICAL_BOOKS_SECTION_ID = 937;
export const SPIRITUAL_LITERATURE_SECTION_ID = 976;
export const ABOUT_MONASTERY_SECTION_ID = 1736;

export type DownloadStatus = 'idle' | 'downloading' | 'completed' | 'error';

/**
 * Ключ, под которым время последней успешной синхронизации модуля хранится
 * в MetadataStorage (getLastSyncTime/setLastSyncTime), например "download_calendar".
 */
export function downloadSyncKey(moduleId: DownloadModuleId): string {
  return `download_${moduleId}`;
}

/**
 * Ключ, под которым полный размер скачанного модуля (в байтах) хранится
 * в MetadataStorage (getValue/setValue), например "download_size_calendar".
 */
export function downloadSizeKey(moduleId: DownloadModuleId): string {
  return `download_size_${moduleId}`;
}

/**
 * Ключ оценки размера ещё не скачанного модуля (в байтах),
 * например "download_estimate_calendar". Показывается сразу при следующем заходе,
 * пока с сервера не придёт актуальное значение.
 */
export function downloadEstimateKey(moduleId: DownloadModuleId): string {
  return `download_estimate_${moduleId}`;
}

/**
 * Публичное состояние прогресса модуля (то, что видит внешний код/будущий UI)
 */
export interface DownloadProgress {
  moduleId: DownloadModuleId;
  status: DownloadStatus;
  downloadedBytes: number;
  totalBytes: number;
  error?: string;
  updatedAt: number;
  /** Только нативный режим: идёт обновление уже скачанного модуля (в том числе автообновление) */
  isUpdate?: boolean;
  /** Только нативный режим: сеть пропала, загрузка продолжится сама */
  waitingForNetwork?: boolean;
}

/**
 * Общий интерфейс менеджера офлайн-загрузок: JS-реализация (браузер, DownloadManager)
 * и нативная (Android/iOS, NativeDownloadManager).
 */
export interface IDownloadManager {
  /** Подписка на прогресс всех модулей. Возвращает функцию отписки. */
  subscribe(listener: (progress: DownloadProgress) => void): () => void;
  getModuleSize(moduleId: DownloadModuleId, since?: Date): Promise<number>;
  getDownloadedSize(moduleId: DownloadModuleId): Promise<number | null>;
  getEstimatedSize(moduleId: DownloadModuleId): Promise<number | null>;
  saveEstimatedSize(moduleId: DownloadModuleId, size: number): Promise<void>;
  dismissError(moduleId: DownloadModuleId): Promise<void>;
  /** null - модуль не скачан, 0 - обновлений нет */
  getUpdateSize(moduleId: DownloadModuleId): Promise<number | null>;
  getProgress(moduleId: DownloadModuleId): Promise<DownloadProgress | null>;
  isDownloaded(moduleId: DownloadModuleId): Promise<boolean>;
  /** Резолвится на завершении, реджектится на ошибке загрузки */
  startDownload(moduleId: DownloadModuleId, onProgress?: (progress: DownloadProgress) => void): Promise<void>;
  checkForUpdate(
    moduleId: DownloadModuleId,
    onProgress?: (progress: DownloadProgress) => void,
    since?: Date
  ): Promise<void>;
  cancelDownload(moduleId: DownloadModuleId): Promise<void>;
  deleteDownload(moduleId: DownloadModuleId): Promise<void>;
  resumeInterrupted(): Promise<void>;
}

/**
 * Состояние постраничной загрузки одного списка
 */
export interface PagedFetchState {
  /** Номер последней успешно загруженной страницы (0 - ничего не загружено) */
  currentPage: number;
  totalPages: number | null;
}

/**
 * Состояние загрузки одного раздела молитв (для модулей на основе разделов)
 */
export interface SectionFetchState extends PagedFetchState {
  sectionId: number;
}

/**
 * Персистентное состояние загрузки модуля — хранится в IndexedDB (download-progress)
 * для докачки после потери сети / перезапуска приложения.
 */
export interface ModuleDownloadState {
  moduleId: DownloadModuleId;
  status: DownloadStatus;
  totalBytes: number;
  downloadedBytes: number;
  error?: string;
  updatedAt: number;

  /** Для одно-секционных списковых модулей (календарь, святые, богослужебные книги, духовная литература) */
  listState?: PagedFetchState;

  /** Для модулей на основе нескольких разделов молитв (молитвослов) */
  sectionStates?: SectionFetchState[];
  currentSectionIndex?: number;

  /** Для модулей-иконок: фаза A - постраничный сбор списка URL */
  iconListState?: PagedFetchState;
  iconListComplete?: boolean;
  /** Для модулей-иконок: фаза B - очередь абсолютных URL, которые ещё нужно скачать */
  pendingIconUrls?: string[];
  totalIconUrls?: number;
}

/**
 * Контекст, передаваемый модулю на время выполнения download()
 */
export interface DownloadContext {
  signal: AbortSignal;
  /** Если задан - используется как modified_since (инкрементальное автообновление) */
  since?: Date;
  /** Изменяемое состояние загрузки (мутируется напрямую, персистентность на стороне DownloadManager) */
  state: ModuleDownloadState;
  /** Вызывается на каждый полученный чанк байт (для прогресса) */
  onBytes: (bytes: number) => void;
  /** Вызывается на границах страниц/иконок для сохранения возможности докачки */
  checkpoint: (patch: Partial<ModuleDownloadState>) => Promise<void>;
}

/**
 * Описание одного модуля офлайн-скачивания
 */
export interface DownloadModule {
  id: DownloadModuleId;
  /** Размер данных к скачиванию в байтах (для показа "нужно скачать X МБ") */
  getSize: (since?: Date) => Promise<number>;
  /** Скачивает (или докачивает, если state уже содержит прогресс) данные модуля */
  download: (ctx: DownloadContext) => Promise<void>;
  /** Удаляет все скачанные данные модуля из IndexedDB */
  remove: () => Promise<void>;
}
