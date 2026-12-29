import { defineStore } from "pinia";
import { computed, ref, shallowRef } from "vue";
import type { Language } from "@/types/common";
import { prayersApi } from "@/services/api";
import type {
  PrayerApiElement,
  PrayerApiSection,
  PrayerTextApiResponse,
} from "@/services/api";
import {
  prayersIndexStorage,
  prayerDetailsStorage,
  sectionsStorage,
  metadataStorage,
} from "@/services/storage";
import { runStartupSync } from "@/services/startupSync";
import { PrayersApiResponse } from "@/services/api/PrayersApi";
import { scopeReadingAnnotations } from "@/text-processing-v3/readingAnnotations";

export interface PrayerElement extends PrayerApiElement {
  url: string;
}

export interface PrayerSection extends PrayerApiSection {
  url: string;
}

export interface PrayerText extends PrayerTextApiResponse {
  lang: Language[];
}

export const BIBLE_SECTION_ID = 1078;
export const PSALTER_SECTION_ID = 914;
const MOLITVOSLOV_SECTION_ID = 842;
export const BOOKS_SECTION_ID = 1983;
export const VALAAM_SECTION_ID = 1736;
export const ABOUT_APP_ELEMENT_ID = 71195;

const LANGUAGE_ORDER: Language[] = ["cs", "cs-cf", "ru"];

export const usePrayersStore = defineStore("prayers", () => {
  // State
  const elements = shallowRef<PrayerElement[]>([]);
  const sections = shallowRef<PrayerSection[]>([]);

  const isInitialized = shallowRef<boolean>(false);
  const isInitializing = shallowRef<boolean>(false);

  const isLoading = shallowRef(false);
  const error = shallowRef<string | null>(null);

  const transformApiPrayerText = (e: PrayerTextApiResponse): PrayerText => {
    const lang: Language[] = [];

    if (e.text_cs) {
      lang.push("cs");
    }
    if (e.text_cs_cf) {
      lang.push("cs-cf");
    }
    if (e.text_ru) {
      lang.push("ru");
    }

    return {
      ...e,
      lang
    };
  };

  /**
   * Преобразует API элемент в локальный формат
   */
  const transformApiElement = (e: PrayerApiElement): PrayerElement => {
    return {
      ...e,
      url: "/prayers/text/" + e.id,
    };
  };

  /**
   * Преобразует API секцию в локальный формат
   */
  const transformApiSection = (s: PrayerApiSection): PrayerSection => {
    if (s.compose) {
      return {
        ...s,
        url: "/prayers/composed-text/" + s.id,
      };
    }
    return {
      ...s,
      url: "/prayers/" + s.id,
    };
  };

  /**
   * Инициализация store с загрузкой из кэша
   */
  const initStore = async () => {
    if (isInitialized.value || isInitializing.value) return;
    isInitializing.value = true;

    try {
      // Пытаемся загрузить данные из кэша
      console.time("Prayers initStore");
      const [cachedPrayers, cachedSections] = await Promise.all([
        prayersIndexStorage?.getAll(),
        sectionsStorage?.getAll(),
      ]);

      if (cachedPrayers && cachedSections) {
        elements.value = cachedPrayers.map(transformApiElement);
        sections.value = cachedSections.map(transformApiSection);
        console.log("Loaded prayers from cache");
      }
      console.timeEnd("Prayers initStore");
    } catch (err) {
      console.warn("Failed to load from cache, will fetch from API");
    }

    isInitialized.value = true;
    isInitializing.value = false;

    runStartupSync(() => {
      void fetchPrayers()
        .then(savePrayersToCache)
        .catch(() => {
          // Ошибка фонового обновления уже обработана внутри fetchPrayers
        });
    });
  };

  /**
   * Загружает данные с сервера и сохраняет в кэш
   */
  const fetchPrayers = async () => {
    if (elements.value.length === 0) {
      isLoading.value = true;
    }
    try {
      error.value = null;
      console.time("Prayers fetchPrayers");
      
      // Получаем время последней синхронизации
      const lastSyncTime = await metadataStorage?.getLastSyncTime('prayers');
      console.log('Last prayers sync time:', lastSyncTime);
      
      const response = await prayersApi.getPrayers(lastSyncTime || undefined);

      if (elements.value.length === 0) {
        elements.value = response.elements.map(transformApiElement);
        sections.value = response.sections.map(transformApiSection);
      }

      console.timeEnd("Prayers fetchPrayers");
      console.log("Prayers data loaded successfully");
      return response;
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      error.value = errorMessage;
      console.error("Failed to load prayers data:", errorMessage);
      throw err;
    } finally {
      isLoading.value = false;
    }

  };

  const savePrayersToCache = async (response: PrayersApiResponse) => {
    try {
      console.time("Prayers cache elements and sections");
      const lastSyncTime = await metadataStorage?.getLastSyncTime('prayers');
      const isFullSync = lastSyncTime === null;
      // Сохраняем в кэш
      if (isFullSync) {
        await Promise.all([
          prayersIndexStorage?.clear(),
          sectionsStorage?.clear(),
        ]);
        await Promise.all([
          prayersIndexStorage?.putAll(response.elements),
          sectionsStorage?.putAll(response.sections),
        ]);
      } else {
        await performIncrementalSync(response);
      }
      
      // Сохраняем время последней синхронизации
      await metadataStorage?.setLastSyncTime('prayers');
      console.log("Prayers sync time saved");
      
      console.log("Prayers data cached successfully");
      console.timeEnd("Prayers cache elements and sections");
    } catch (err) {
      console.error("Failed to save prayers to cache:", err);
    }
  };

   /**
   * Выполняет инкрементальную синхронизацию
   */
   const performIncrementalSync = async (response: PrayersApiResponse): Promise<void> => {
    // Обновляем измененные элементы и секции
    for (const element of response.elements) {
      // Обновляем в кэше
      await prayersIndexStorage?.put(element);
    }

    for (const section of response.sections) {
      // Обновляем в кэше
      await sectionsStorage?.put(section);
    }

    // Удаляем элементы, которых больше нет на сервере
    const elementsToDelete = elements.value.filter(e => !response.all_element_ids.includes(e.id));
    const sectionsToDelete = sections.value.filter(s => !response.all_section_ids.includes(s.id));

    // Удаляем из кэша
    for (const element of elementsToDelete) {
      await prayersIndexStorage?.delete(element.id);
    }
    for (const section of sectionsToDelete) {
      await sectionsStorage?.delete(section.id);
    }

    if (elementsToDelete.length > 0 || sectionsToDelete.length > 0) {
      console.log(`Deleted ${elementsToDelete.length} elements and ${sectionsToDelete.length} sections`);
    }
  };

  /**
   * Получает текст молитвы (сначала из кэша, потом с сервера)
   */
  const getPrayerText = async (id: number): Promise<PrayerText> => {
    try {
      // Сначала проверяем кэш
      const cached = await prayerDetailsStorage?.get(id);
      if (cached) {
        return transformApiPrayerText({
          ...cached,
          modified_ts: cached.modified_ts ?? 0,
        });
      }

      // Загружаем с сервера
      const response = await prayersApi.getPrayerText(id);
      // prayer-details наполняется только DownloadManager'ом (офлайн-загрузка молитв).
      // Разовое чтение не из скачанного набора в IndexedDB не пишем; HTTP-кэширование
      // для него обеспечивает Service Worker (route /api/prayers/:id, см. src/service-worker.js).
      //prayerDetailsStorage?.put(response);

      return transformApiPrayerText(response);
    } catch (err) {
      console.error(`Failed to get prayer text for ID ${id}:`, err);
      throw err;
    }
  };

  /**
   * Id листовых молитв в разделе (любая вложенность), тем же обходом что buildSectionText.
   */
  const collectDescendantPrayerIds = (sectionId: number): number[] => {
    const ids: number[] = [];
    const walk = (id: number) => {
      for (const item of getItemsBySection(id)) {
        if ("parents" in item) {
          ids.push(item.id);
        } else {
          walk(item.id);
        }
      }
    };
    walk(sectionId);
    return ids;
  };

  /**
   * Собирает составной текст раздела из уже полученных текстов молитв
   */
  const composeFromPrayerTexts = (
    sectionId: number,
    prayerTexts: PrayerTextApiResponse[]
  ): PrayerText => {
    const section = getItemById(sectionId) as PrayerSection;
    const sectionName = section?.name || "";
    const header = `<h1>${sectionName}</h1>\n\n`;

    const allLanguages = new Set<Language>();
    let hasCommonText = false;
    prayerTexts.forEach((prayer) => {
      if (prayer.text && !hasCommonText) hasCommonText = true;
      if (prayer.text_cs) allLanguages.add("cs");
      if (prayer.text_cs_cf) allLanguages.add("cs-cf");
      if (prayer.text_ru) allLanguages.add("ru");
    });

    const text = hasCommonText
      ? header + buildSectionText(sectionId, prayerTexts, 2, "")
      : "";

    const text_cs_cf = allLanguages.has("cs-cf")
      ? header + buildSectionText(sectionId, prayerTexts, 2, "cs-cf")
      : "";
    const text_cs = allLanguages.has("cs")
      ? header + buildSectionText(sectionId, prayerTexts, 2, "cs")
      : "";
    const text_ru = allLanguages.has("ru")
      ? header + buildSectionText(sectionId, prayerTexts, 2, "ru")
      : "";

    const modified_ts = prayerTexts.reduce(
      (max, prayer) => Math.max(max, prayer.modified_ts || 0),
      0
    );

    return {
      id: sectionId,
      name: sectionName,
      parent: section?.parent ?? null,
      text,
      text_cs,
      text_cs_cf,
      text_ru,
      modified_ts,
      lang: Array.from(allLanguages),
    };
  };

  /**
   * Получает тексты всех элементов в разделе (рекурсивно).
   * Сначала полный офлайн-набор из IndexedDB, иначе сеть.
   */
  const getComposedPrayerText = async (sectionId: number): Promise<PrayerText> => {
    try {
      const ids = collectDescendantPrayerIds(sectionId);

      if (ids.length > 0) {
        const cached = await prayerDetailsStorage?.getMany(ids);
        if (cached) {
          const prayerTexts: PrayerTextApiResponse[] = [];
          let complete = true;
          for (const item of cached) {
            if (!item) {
              complete = false;
              break;
            }
            prayerTexts.push({
              ...item,
              modified_ts: item.modified_ts ?? 0,
            });
          }
          if (complete) {
            return composeFromPrayerTexts(sectionId, prayerTexts);
          }
        }
      }

      const prayerTexts = await prayersApi.getPrayerTextsBySection(sectionId);
      return composeFromPrayerTexts(sectionId, prayerTexts);
    } catch (err) {
      console.error(`Failed to get prayer texts for section ${sectionId}:`, err);
      throw err;
    }
  };

  /**
   * Строит текст для раздела на основе уже полученных данных
   */
  const buildSectionText = (
    sectionId: number, 
    prayerTexts: PrayerTextApiResponse[], 
    headerLevel: number = 2,
    language: Language | '' = 'cs-cf',
    state: { blockIndex: number } = { blockIndex: 0 }
  ): string => {
    let result = '';
    const maxHeaderLevel = 6;
    
    const items = getItemsBySection(sectionId);
    
    for (const item of items) {
      if ('parent' in item && 'parents' in item) {
        const prayerText = prayerTexts.find(p => p.id === item.id);
        if (prayerText) {
          const currentHeaderLevel = Math.min(headerLevel, maxHeaderLevel);
          const headerTag = `h${currentHeaderLevel}`;
          result += `<${headerTag}>${item.name}</${headerTag}>\n\n`;
          
          let text = '';
          switch (language) {
            case '':
              text = prayerText.text || '';
              break;
            case 'cs-cf':
              text = prayerText.text_cs_cf || '';
              break;
            case 'cs':
              text = prayerText.text_cs || '';
              break;
            case 'ru':
              text = prayerText.text_ru || '';
              break;
            default:
              text = prayerText.text_cs_cf || '';
          }

          text = text.replace(/<h([1-6])([^>]*>.*?<\/h)[1-6]>/g, (match, level, content) => {
            const currentLevel = parseInt(level);
            if (currentLevel >= currentHeaderLevel) {
              const newLevel = Math.min(currentLevel + 1, 6);
              return `<h${newLevel}${content}${newLevel}>`;
            }
            return match;
          });

          text = scopeReadingAnnotations(text, `b${++state.blockIndex}`);

          result += text + '\n\n';
        }
      } else {
        const currentHeaderLevel = Math.min(headerLevel, maxHeaderLevel);
        const headerTag = `h${currentHeaderLevel}`;
        result += `<${headerTag}>${item.name}</${headerTag}>\n\n`;
        result += buildSectionText(item.id, prayerTexts, headerLevel + 1, language, state);
      }
    }
    
    return result;
  };

  /**
   * Языки составного раздела: объединение языков всех вложенных молитв.
   * Считается один раз на текущий индекс, чтобы списки книг не обходили дерево заново.
   */
  const composedSectionLanguages = computed(() => {
    const childSectionIds = new Map<number, number[]>();
    for (const section of sections.value) {
      if (section.parent == null) continue;
      const siblings = childSectionIds.get(section.parent);
      if (siblings) {
        siblings.push(section.id);
      } else {
        childSectionIds.set(section.parent, [section.id]);
      }
    }

    const elementLangsBySection = new Map<number, Language[][]>();
    for (const element of elements.value) {
      for (const parentId of element.parents) {
        const lists = elementLangsBySection.get(parentId);
        if (lists) {
          lists.push(element.lang);
        } else {
          elementLangsBySection.set(parentId, [element.lang]);
        }
      }
    }

    const result = new Map<number, Language[]>();

    const collect = (sectionId: number, visiting: Set<number>): Language[] => {
      const cached = result.get(sectionId);
      if (cached) return cached;
      if (visiting.has(sectionId)) return [];

      visiting.add(sectionId);
      const langs = new Set<Language>();
      for (const langList of elementLangsBySection.get(sectionId) ?? []) {
        for (const lang of langList) langs.add(lang);
      }
      for (const childId of childSectionIds.get(sectionId) ?? []) {
        for (const lang of collect(childId, visiting)) langs.add(lang);
      }
      visiting.delete(sectionId);

      const ordered = LANGUAGE_ORDER.filter((lang) => langs.has(lang));
      result.set(sectionId, ordered);
      return ordered;
    };

    for (const section of sections.value) {
      if (section.compose) collect(section.id, new Set());
    }

    return result;
  });

  const getItemLanguages = (item: PrayerElement | PrayerSection): Language[] => {
    if ("lang" in item) return item.lang;
    if (!item.compose) return [];
    return composedSectionLanguages.value.get(item.id) ?? [];
  };

  const getItemsBySection = (sectionId: number) => {
    let items: Array<PrayerElement | PrayerSection> = [];

    const isMolitvoslov = sectionId === MOLITVOSLOV_SECTION_ID;
    const isBooks = sectionId === BOOKS_SECTION_ID;
    const isValaam = sectionId === VALAAM_SECTION_ID;

    items = sections.value.filter((s) => {
      // В полном молитвослове Библию не выводим.
      if (isMolitvoslov && s.id === BIBLE_SECTION_ID) {
        return false;
      }

      return s.parent === sectionId;
    });

    items = items.concat(
      elements.value.filter(({ id, parents }) => {
        // В разделе «О монастыре» (1736) элемент «О приложении» (71195) скрыт:
        // на него ведёт отдельный пункт левого меню.
        if (isValaam && id === ABOUT_APP_ELEMENT_ID) {
          return false;
        }
        return parents.includes(sectionId);
      })
    );

    items.sort((a, b) => {
      if (a.sort === b.sort) {
        return a.name.localeCompare(b.name);
      }
      return a.sort - b.sort;
    });

    // В книгах выводим в начале Библию
    if (isBooks) {
      const itemsBible = getItemsBySection(BIBLE_SECTION_ID);
      items.unshift(...itemsBible);
    }

    return items;
  };

  const sectionsById = computed(
    () => new Map(sections.value.map((section) => [section.id, section]))
  );

  /**
   * Возвращает true, если раздел сам помечен `book_root = true`
   * или является подразделом такого раздела.
   */
  const isBookSection = (sectionId: number): boolean => {
    const visited = new Set<number>();
    let id: number | null = sectionId;

    while (id != null && !visited.has(id)) {
      visited.add(id);
      const section = sectionsById.value.get(id);
      if (!section) return false;
      if (section.book_root) return true;
      id = section.parent;
    }

    return false;
  };

  /**
   * Возвращает цепочку названий разделов от ближайшего предка с `book_root = true`
   * до непосредственного родителя элемента (не включая сам элемент).
   * Если элемент не входит в раздел с `book_root = true`, возвращает пустой массив.
   */
  const getBookPath = (itemId: number): string[] => {
    const item = getItemById(itemId);
    if (!item || item.parent == null) return [];

    const chain: string[] = [];
    const visited = new Set<number>();
    let id: number | null = item.parent;

    while (id != null && !visited.has(id)) {
      visited.add(id);
      const section = sectionsById.value.get(id);
      if (!section) break;
      chain.push(section.name);
      if (section.book_root) {
        return chain.reverse();
      }
      id = section.parent;
    }

    return [];
  };

  const isValaamArticle = (itemId: number) => {
    return isItemInSection(itemId, VALAAM_SECTION_ID);
  };

  const isBible = (itemId: number) => {
    return isItemInSection(itemId, BIBLE_SECTION_ID);
  };

  const isPsalter = (itemId: number) => {
    return isItemInSection(itemId, PSALTER_SECTION_ID);
  };

  const isBook = (itemId: number) => {
    return isItemInSection(itemId, BOOKS_SECTION_ID) || isBible(itemId);
  };

  const getFavoriteType = (itemId: number): "bible" | "books" | "prayers" => {
    if (isBible(itemId)) return "bible";
    if (isBook(itemId)) return "books";
    return "prayers";
  };

  const isItemInSection = (itemId: number, sectionId: number) => {
    const isBooks = sectionId === BOOKS_SECTION_ID;

    let item = getItemById(itemId);
    while (item) {
      if (item.id === sectionId || item.parent === sectionId) {
        return true;
      }

      // В книгах выводим в начале Библию
      if (isBooks && item.id === BIBLE_SECTION_ID) {
        return true;
      }
      
      item = item.parent == null ? undefined : getItemById(item.parent);
    }

    return false;
  };

  const getItemById = (
    id: number
  ): PrayerElement | PrayerSection | undefined => {
    let item: PrayerElement | PrayerSection | undefined;

    item = sections.value.find((s) => s.id === id);

    if (item) {
      return item;
    }

    item = elements.value.find((e) => e.id === id);
    return item;
  };

  // Проверяем, является ли элемент секцией
  const isSection = (id: number, url: string = "") => {
    if (url) {
      return url.match(/\/prayers\/\d+/);
    }
    return !!sections.value.find((s) => s.id === id);
  };


  /**
   * Принудительно обновляет данные с сервера (игнорирует время последней синхронизации)
   */
  const forceRefresh = async () => {
    try {
      console.log("Force refreshing prayers data...");
      const response = await prayersApi.getPrayers(); // Без параметра since
      
      // Полная замена данных
      elements.value = response.elements.map(transformApiElement);
      sections.value = response.sections.map(transformApiSection);
      
      await savePrayersToCache(response);
      console.log("Force refresh completed successfully");
    } catch (err) {
      const errorMessage = err instanceof Error ? err.message : "Unknown error";
      error.value = errorMessage;
      console.error("Failed to force refresh prayers data:", errorMessage);
      throw err;
    }
  };

  /**
   * Получает время последней синхронизации
   */
  const getLastSyncTime = async (): Promise<Date | null> => {
    return await metadataStorage?.getLastSyncTime('prayers') || null;
  };

  return {
    // State
    elements,
    sections,
    isInitialized,
    isLoading,
    error,
    // Getters
    getItemsBySection,
    getItemLanguages,
    getItemById,
    getBookPath,
    isBookSection,
    isSection,
    isItemInSection,
    isValaamArticle,
    isBible,
    isPsalter,
    isBook,
    getFavoriteType,
    // Actions
    initStore,
    fetchPrayers,
    getPrayerText,
    getComposedPrayerText,
    forceRefresh,
    getLastSyncTime,
  };
});
