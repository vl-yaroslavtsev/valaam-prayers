import { defineStore } from "pinia";
import { ref, shallowRef } from "vue";
import { saintsIndexStorage, saintDetailsStorage, metadataStorage } from "@/services/storage";
import { saintsApi } from "@/services/api/SaintsApi";
import { runStartupSync } from "@/services/startupSync";
import type { SaintDetailApiElement } from "@/services/api/SaintsApi";
import { classifyLoadError, type LoadErrorKind } from "@/services/loadError";

export interface SaintIndex {
  id: number;
  name: string;
}

export interface SaintMemoDayInfo {
  date_template: string;
  description: string;
  is_relative: boolean;
}

export interface SaintDetails {
  id: number;
  name: string;
  /** Житие (HTML) */
  life: string;
  picture: string | null;
  picture2x: string | null;
  picture3x: string | null;
  /** Тропари, кондаки, молитвы */
  prayerId: number | null;
  akathistIds: number[];
  canonIds: number[];
  /** Службы (Минея) */
  mineaIds: number[];
  /** Четьи-Минеи */
  hagiographyIds: number[];
  memoDays: SaintMemoDayInfo[];
}

/**
 * Преобразует форму ответа API (/saints/list, /saints/:id) в форму, ожидаемую UI
 */
const transformApiSaintDetail = (e: SaintDetailApiElement): SaintDetails => ({
  id: e.id,
  name: e.name,
  life: e.text,
  picture: e.picture || null,
  picture2x: e.picture_2x || null,
  picture3x: e.picture_3x || null,
  prayerId: e.prayers_id ?? null,
  akathistIds: e.akathist_id ?? [],
  canonIds: e.canon_id ?? [],
  mineaIds: e.minea_id ?? [],
  hagiographyIds: e.hagiography_id ?? [],
  memoDays: (e.memo_days ?? []).map(({ date_template, description, is_relative }) => ({
    date_template,
    description,
    is_relative,
  })),
});

export const useSaintsStore = defineStore("saints", () => {
  // State
  const saints = shallowRef<SaintIndex[]>([]);
  const isInitialized = ref<boolean>(false);
  const isInitializing = ref<boolean>(false);
  const isLoading = shallowRef(false);
  const error = shallowRef<string | null>(null);

  /**
   * Инициализация store с загрузкой индекса святых
   */
  const initStore = async () => {
    if (isInitialized.value || isInitializing.value) return;
    isInitializing.value = true;

    try {
      console.time("Saints initStore");
      const cachedSaints = await saintsIndexStorage?.getAll();
      
      if (cachedSaints) {
        saints.value = cachedSaints as SaintIndex[];
        console.log('Loaded saints index from cache');
      } 
      console.timeEnd("Saints initStore");
      
    } catch (err) {
      console.error('Failed to load saints index:', err);
    } finally {
      isInitialized.value = true;
      isInitializing.value = false;
    }

    runStartupSync(() => {
      void fetchSaintIndex()
        .then(saveSaintIndexToCache)
        .catch(() => {
          // Ошибка фонового обновления уже залогирована и записана в error внутри fetchSaintIndex
        });
    });
  };

  const fetchSaintIndex = async () => {
    if (saints.value.length === 0) {
      isLoading.value = true;
    }
    try {
      error.value = null;
      console.time("Saints fetchSaintIndex");

      const lastSyncTime = await metadataStorage?.getLastSyncTime('saints');
      console.log('Last saints sync time:', lastSyncTime);

      const saintsIndex = await saintsApi.getSaintsIndex(lastSyncTime || undefined);

      if (saints.value.length === 0) {
        saints.value = saintsIndex;
      }

      console.timeEnd("Saints fetchSaintIndex");
      console.log("Saints index loaded successfully");
      return saintsIndex;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      error.value = errorMessage;
      console.error('Failed to load saints index:', err);
      throw err;
    } finally {
      isLoading.value = false;
    }
  }

  const saveSaintIndexToCache = async (saintsIndex: SaintIndex[]) => {
    try {
      console.time("Saints saveSaintIndexToCache");
      const lastSyncTime = await metadataStorage?.getLastSyncTime('saints');
      const isFullSync = lastSyncTime === null;

      if (isFullSync) {
        await saintsIndexStorage?.clear();
        await saintsIndexStorage?.putAll(saintsIndex);
      } else {
        for (const saint of saintsIndex) {
          await saintsIndexStorage?.put(saint);
        }
      }

      await metadataStorage?.setLastSyncTime('saints');
      console.log("Saints sync time saved");

      console.timeEnd("Saints saveSaintIndexToCache");
      console.log("Saints index saved to cache");
    } catch (err) { 
      console.error('Failed to save saints index to cache:', err);
    }
  }

  /**
   * Получает святого по ID из индекса
   */
  const getSaintById = (id: number): SaintIndex | undefined => {
    return saints.value.find((saint) => saint.id === id);
  };

  const detailErrorKinds = new Map<number, LoadErrorKind>();

  const getSaintErrorKind = (id: number): LoadErrorKind =>
    detailErrorKinds.get(id) ?? "server";

  /**
   * Получает полные данные святого
   */
  const getSaintDetails = async (id: number): Promise<SaintDetails | null> => {
    try {
      // saint-details наполняется только DownloadManager'ом (офлайн-загрузка "Святые").
      // Разовое чтение карточки святого не из скачанного набора идёт по сети;
      // HTTP-кэширование для него обеспечивает Service Worker (см. src/service-worker.js).
      const cached = await saintDetailsStorage?.get(id);
      if (cached) {
        detailErrorKinds.delete(id);
        return transformApiSaintDetail(cached);
      }

      const detail = await saintsApi.getSaintDetail(id);
      detailErrorKinds.delete(id);
      return transformApiSaintDetail(detail);
    } catch (err) {
      console.error(`Failed to get saint details for ID ${id}:`, err);
      detailErrorKinds.set(id, classifyLoadError(err));
      return null;
    }
  };

  return {
    // State
    saints,
    isInitialized,
    isLoading,
    error,
    // Actions
    initStore,
    getSaintById,
    getSaintDetails,
    getSaintErrorKind,
  };
}); 