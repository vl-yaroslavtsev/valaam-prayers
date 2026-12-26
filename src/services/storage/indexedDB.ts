import { openDB, DBSchema, IDBPDatabase } from 'idb';
import defaultFavorites from './data/defaultFavorites.json';
import type { Language } from '@/types/common';
import type { PaginationCacheItemHeader } from './PaginationCacheStorage';
import type { CalendarDayApiElement, CalendarMarkersResponse } from '@/services/api/DaysApi';
import type { SaintDetailApiElement } from '@/services/api/SaintsApi';
import type { DownloadModuleId, ModuleDownloadState, PrayerDownloadModuleId } from '@/services/download/types';
import type { FavoriteType } from '@/stores/favorites';
import type { ReadingType } from '@/stores/readingHistory';

/**
 * Схема базы данных
 */
interface ValaamDB extends DBSchema {
  'prayers-index': {
    key: number;
    value: {
      id: number;
      name: string;
      code?: string | null;
      parent: number | null;
      parents: number[];
      lang: Language[];
      sort: number;
    };
    indexes: {
      'by-parent': number;
    };
  };
  'prayer-sections': {
    key: number;
    value: {
      id: number;
      name: string;
      code?: string | null;
      description?: string | null;
      parent: number | null;
      sort: number;
      book_root: boolean;
      compose: boolean;
    };
    indexes: {
      'by-parent': number;
    };
  };
  favorites: {
    key: string;
    value: {
      id: string;
      type: FavoriteType;
      sort: number;
      title?: string;
      url?: string;
    };
    indexes: {
      'by-type': string;
      'by-sort': number;
    };
  };
  'saints-index': {
    key: number;
    value: {
      id: number;
      name: string;
    };
  };
  // Наполняется только DownloadManager'ом (офлайн-загрузка "Святые"), хранит форму ответа API как есть
  'saint-details': {
    key: number;
    value: SaintDetailApiElement;
  };
  'thoughts-index': {
    key: string;
    value: {
      id: string;
      name: string;
    };
  };
  'thought-details': {
    key: string;
    value: {
      id: string;
      name: string;
      text: string;
      author?: string;
      date?: string;
    };
  };
  metadata: {
    key: string;
    value: {
      key: string;
      value: any;
      updatedAt: Date;
    };
  };
  'prayer-details': {
    key: number;
    value: {
      id: number;
      name: string;
      parent: number | null;
      text: string;
      text_cs: string;
      text_cs_cf: string;
      text_ru: string;
      modified_ts?: number;
      moduleId: PrayerDownloadModuleId;
    };
    indexes: {
      'by-module': PrayerDownloadModuleId;
    };
  };
  'reading-history': {
    key: string;
    value: {
      id: string;
      progress: number;
      pages: number;
      type: ReadingType;
      lastReadAt: Date;
      title?: string;
      url?: string;
    };
    indexes: {
      'by-last-read': Date;
    };
  };
  'pagination-cache': {
    key: string;
    value: {
      id: string;
      language: Language | 'default';
      hash: string;
      pages: string[];
      headers: PaginationCacheItemHeader[];
      accessedAt: Date;
      modifiedTs?: number;
    };
    indexes: {
      'by-accessed': Date;
    };
  };
  bookmarks: {
    key: string;
    value: {
      id: string;
      itemId: string;
      progress: number;
      name: string;
      createdAt: Date;
    };
    indexes: {
      'by-item': string;
    };
  };
  // Дни календаря, скачанные для офлайна. Наполняется только DownloadManager'ом
  'calendar-days': {
    key: string;
    value: CalendarDayApiElement;
  };
  // Раскраска дней календаря (/days/calendar). API отдаёт полный снимок, поэтому хранится одной записью
  'calendar-markers': {
    key: string;
    value: CalendarMarkersResponse & { id: string };
  };
  // Персистентный прогресс офлайн-загрузок (для докачки после потери сети/перезапуска)
  'download-progress': {
    key: DownloadModuleId;
    value: ModuleDownloadState;
  };
}

const DB_NAME: string = 'valaam-prayers';
const DB_VERSION: number = 10;

let db: IDBPDatabase<ValaamDB> | null = null;
let initPromise: Promise<void> | null = null;
/** Растёт при явном closeDB() (например, resetIndexedDB в тестах), чтобы старые инстансы не писали в новую БД */
let dbGeneration = 0;

async function initIndexedDB() {
  db = await openDB<ValaamDB>(DB_NAME, DB_VERSION, {
    upgrade(db, oldVersion) {
      if (oldVersion < 4) {
        const storesToRecreate = [
          'prayers-index',
          'prayer-sections',
          'prayer-details',
          'saints-index',
          'saint-details',
          'favorites',
          'reading-history',
          'bookmarks',
        ] as const;
        for (const name of storesToRecreate) {
          if (db.objectStoreNames.contains(name)) {
            db.deleteObjectStore(name);
          }
        }
      }

      if (oldVersion < 6 && oldVersion >= 4 && db.objectStoreNames.contains('prayer-details')) {
        db.deleteObjectStore('prayer-details');
      }

      // Переход пользовательских таблиц на строковые ключи (prayer:id, saint:id, ...)
      if (oldVersion < 10) {
        const userStores = ['favorites', 'reading-history', 'bookmarks'] as const;
        for (const name of userStores) {
          if (db.objectStoreNames.contains(name)) {
            db.deleteObjectStore(name);
          }
        }
      }

      // Создаем хранилище молитв
      if (!db.objectStoreNames.contains('prayers-index')) {
        const prayersStore = db.createObjectStore('prayers-index', {
          keyPath: 'id'
        });
        prayersStore.createIndex('by-parent', 'parent');
      }

      // Создаем хранилище секций
      if (!db.objectStoreNames.contains('prayer-sections')) {
        const sectionsStore = db.createObjectStore('prayer-sections', {
          keyPath: 'id'
        });
        sectionsStore.createIndex('by-parent', 'parent');
      }

      // Создаем хранилище избранного
      if (!db.objectStoreNames.contains('favorites')) {
        const favoritesStore = db.createObjectStore('favorites', {
          keyPath: 'id'
        });
        favoritesStore.createIndex('by-type', 'type');
        favoritesStore.createIndex('by-sort', 'sort');

        defaultFavorites.forEach((favorite) => {
          favoritesStore.put(favorite as ValaamDB['favorites']['value']);
        });
      }

      // Создаем хранилище метаданных
      if (!db.objectStoreNames.contains('metadata')) {
        db.createObjectStore('metadata', {
          keyPath: 'key'
        });
      }

      // Создаем хранилище текстов молитв (отдельно для оптимизации)
      if (!db.objectStoreNames.contains('prayer-details')) {
        const prayerDetailsStore = db.createObjectStore('prayer-details', {
          keyPath: 'id'
        });
        prayerDetailsStore.createIndex('by-module', 'moduleId');
      }

      // Создаем хранилище индекса святых
      if (!db.objectStoreNames.contains('saints-index')) {
        db.createObjectStore('saints-index', {
          keyPath: 'id'
        });
      }

      // Создаем хранилище полных данных святых
      if (!db.objectStoreNames.contains('saint-details')) {
        db.createObjectStore('saint-details', {
          keyPath: 'id'
        });
      }

      // Создаем хранилище индекса размышлений
      if (!db.objectStoreNames.contains('thoughts-index')) {
        db.createObjectStore('thoughts-index', {
          keyPath: 'id'
        });
      }

      // Создаем хранилище полных данных размышлений
      if (!db.objectStoreNames.contains('thought-details')) {
        db.createObjectStore('thought-details', {
          keyPath: 'id'
        });
      }

      // Создаем хранилище истории чтения
      if (!db.objectStoreNames.contains('reading-history')) {
        const historyStore = db.createObjectStore('reading-history', {
          keyPath: 'id'
        });
        historyStore.createIndex('by-last-read', 'lastReadAt');
      }

      // Создаем хранилище кэша пагинации
      if (!db.objectStoreNames.contains('pagination-cache')) {
        const cacheStore = db.createObjectStore('pagination-cache', {
          keyPath: 'id'
        });
        cacheStore.createIndex('by-accessed', 'accessedAt');
      }

      // Создаем хранилище закладок
      if (!db.objectStoreNames.contains('bookmarks')) {
        const bookmarksStore = db.createObjectStore('bookmarks', {
          keyPath: 'id'
        });
        bookmarksStore.createIndex('by-item', 'itemId');
      }

      // Создаем хранилище дней календаря (офлайн-загрузка)
      if (!db.objectStoreNames.contains('calendar-days')) {
        db.createObjectStore('calendar-days', {
          keyPath: 'code'
        });
      }

      // Создаем хранилище раскраски дней календаря
      if (!db.objectStoreNames.contains('calendar-markers')) {
        db.createObjectStore('calendar-markers', {
          keyPath: 'id'
        });
      }

      // Иконки календаря и святых лежат в Cache Storage (offline-icons-*).
      // Эти сторы уже не в схеме, поэтому проверка и удаление идут через нетипизированную БД.
      const legacyDb = db as unknown as IDBPDatabase;
      for (const name of ['calendar-icons', 'saint-icons']) {
        if (legacyDb.objectStoreNames.contains(name)) {
          legacyDb.deleteObjectStore(name);
        }
      }

      // Создаем хранилище прогресса офлайн-загрузок
      if (!db.objectStoreNames.contains('download-progress')) {
        db.createObjectStore('download-progress', {
          keyPath: 'moduleId'
        });
      }
    },
    blocked() {
    },
    blocking() {  // versionchange event
      if (!document.hasFocus()) {
        // Reloading will close the database, and also reload with the new JavaScript
        // and database definitions.
        location.reload();
      } else {
        // If the document has focus, it can be too disruptive to reload the page.
        // Maybe ask the user to do it manually:
        throw new Error("База данных устарела. Пожалуйста, обновите страницу");
      }
    },
    terminated () {
      db = null;
      initPromise = null;
    }
  });
}



async function initDB() {
  if (db) {
    return;
  }
  
  if (!initPromise) {
    initPromise = initIndexedDB();
  }

  await initPromise;
}

/**
 * Получить базу данных
 */
function getDB(): IDBPDatabase<ValaamDB> {
  if (!db) {
    throw new Error('Need to initialize database first');
  }

  return db;
}

function getDBGeneration(): number {
  return dbGeneration;
}

/**
 * Гарантирует открытое соединение с БД (переоткрывает, если соединение было разорвано извне)
 */
async function ensureDB(expectedGeneration?: number): Promise<IDBPDatabase<ValaamDB>> {
  if (expectedGeneration !== undefined && expectedGeneration !== dbGeneration) {
    throw new DOMException("Database connection was closed", "InvalidStateError");
  }
  await initDB();
  return getDB();
}

/**
 * Закрыть соединение с базой данных
 */
function closeDB(): void {
  dbGeneration++;
  if (db) {
    try {
      db.close();
    } catch {
      // Соединение могло быть уже закрыто системой
    }
    db = null;
  }
  initPromise = null;
}

/**
 * Принудительно переоткрывает БД после внешнего сброса WebStorage (без смены поколения)
 */
async function reopenDB(expectedGeneration?: number): Promise<IDBPDatabase<ValaamDB>> {
  if (expectedGeneration !== undefined && expectedGeneration !== dbGeneration) {
    throw new DOMException("Database connection was closed", "InvalidStateError");
  }
  if (db) {
    try {
      db.close();
    } catch {
      // Соединение могло быть уже закрыто системой
    }
    db = null;
  }
  initPromise = null;
  await initDB();
  return getDB();
}


export { initDB, getDB, getDBGeneration, ensureDB, closeDB, reopenDB }

// Экспортируем тип схемы для использования в других модулях
export type { ValaamDB }; 