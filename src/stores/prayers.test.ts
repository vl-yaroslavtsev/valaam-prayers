import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { prayersApi } from "@/services/api";
import {
  metadataStorage,
  prayerDetailsStorage,
  prayersIndexStorage,
  sectionsStorage,
} from "@/services/storage";
import {
  ABOUT_APP_ELEMENT_ID,
  BIBLE_SECTION_ID,
  BOOKS_SECTION_ID,
  VALAAM_SECTION_ID,
  usePrayersStore,
} from "@/stores/prayers";
import { prayerDetail, prayerElement, prayerSection, prayerText } from "@/test/helpers";

vi.mock("@/services/storage", () => ({
  prayersIndexStorage: {
    getAll: vi.fn(),
    clear: vi.fn(),
    putAll: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
  sectionsStorage: {
    getAll: vi.fn(),
    clear: vi.fn(),
    putAll: vi.fn(),
    put: vi.fn(),
    delete: vi.fn(),
  },
  prayerDetailsStorage: {
    get: vi.fn(),
    getMany: vi.fn(),
    put: vi.fn(),
  },
  metadataStorage: {
    getLastSyncTime: vi.fn(),
    setLastSyncTime: vi.fn(),
  },
}));

vi.mock("@/services/api", () => ({
  prayersApi: {
    getPrayers: vi.fn(),
    getPrayerText: vi.fn(),
    getPrayerTextsBySection: vi.fn(),
  },
}));

describe("usePrayersStore", () => {
  beforeEach(() => {
    setActivePinia(createPinia());
    vi.mocked(prayersIndexStorage!.getAll).mockResolvedValue([]);
    vi.mocked(sectionsStorage!.getAll).mockResolvedValue([]);
    vi.mocked(prayersIndexStorage!.clear).mockResolvedValue(undefined);
    vi.mocked(sectionsStorage!.clear).mockResolvedValue(undefined);
    vi.mocked(prayersIndexStorage!.putAll).mockResolvedValue([]);
    vi.mocked(sectionsStorage!.putAll).mockResolvedValue([]);
    vi.mocked(prayersIndexStorage!.put).mockResolvedValue(0);
    vi.mocked(sectionsStorage!.put).mockResolvedValue(0);
    vi.mocked(prayersIndexStorage!.delete).mockResolvedValue(undefined);
    vi.mocked(sectionsStorage!.delete).mockResolvedValue(undefined);
    vi.mocked(prayerDetailsStorage!.get).mockResolvedValue(undefined);
    vi.mocked(prayerDetailsStorage!.getMany).mockResolvedValue([]);
    vi.mocked(prayerDetailsStorage!.put).mockResolvedValue(0);
    vi.mocked(prayersApi.getPrayerTextsBySection).mockResolvedValue([]);
    vi.mocked(metadataStorage!.getLastSyncTime).mockResolvedValue(null);
    vi.mocked(metadataStorage!.setLastSyncTime).mockResolvedValue(undefined);
    vi.mocked(prayersApi.getPrayers).mockResolvedValue({
      elements: [],
      sections: [],
      all_element_ids: [],
      all_section_ids: [],
    });
  });

  it("getPrayerText при наличии кэша не вызывает сеть", async () => {
    vi.mocked(prayerDetailsStorage!.get).mockResolvedValue({
      id: 10,
      name: "Cached",
      parent: null,
      text: "",
      text_cs: "",
      text_cs_cf: "",
      text_ru: "cached",
      modified_ts: 1,
      moduleId: "molitvoslov",
    });

    const result = await usePrayersStore().getPrayerText(10);

    expect(result.text_ru).toBe("cached");
    expect(prayersApi.getPrayerText).not.toHaveBeenCalled();
  });

  it("getPrayerText при отсутствии кэша идёт в сеть и не пишет в IndexedDB", async () => {
    vi.mocked(prayersApi.getPrayerText).mockResolvedValue(prayerText(10));

    const result = await usePrayersStore().getPrayerText(10);

    expect(result.id).toBe(10);
    expect(prayersApi.getPrayerText).toHaveBeenCalledWith(10);
    expect(prayerDetailsStorage!.put).not.toHaveBeenCalled();
  });

  it("savePrayersToCache при отсутствии lastSyncTime делает full sync (clear+putAll)", async () => {
    const elements = [prayerElement(1)];
    const sections = [prayerSection(842)];
    vi.mocked(metadataStorage!.getLastSyncTime).mockResolvedValue(null);
    vi.mocked(prayersApi.getPrayers).mockResolvedValue({
      elements,
      sections,
      all_element_ids: [1],
      all_section_ids: [842],
    });

    await usePrayersStore().initStore();
    await vi.waitFor(() => expect(metadataStorage!.setLastSyncTime).toHaveBeenCalledWith("prayers"));

    expect(prayersIndexStorage!.clear).toHaveBeenCalled();
    expect(sectionsStorage!.clear).toHaveBeenCalled();
    expect(prayersIndexStorage!.putAll).toHaveBeenCalledWith(elements);
    expect(sectionsStorage!.putAll).toHaveBeenCalledWith(sections);
  });

  it("savePrayersToCache при наличии lastSyncTime делает incremental put и точечный delete", async () => {
    const cached = [prayerElement(1), prayerElement(2)];
    vi.mocked(prayersIndexStorage!.getAll).mockResolvedValue(cached);
    vi.mocked(sectionsStorage!.getAll).mockResolvedValue([]);
    vi.mocked(metadataStorage!.getLastSyncTime).mockResolvedValue(new Date("2026-01-01"));
    vi.mocked(prayersApi.getPrayers).mockResolvedValue({
      elements: [prayerElement(1)],
      sections: [],
      all_element_ids: [1],
      all_section_ids: [],
    });

    await usePrayersStore().initStore();
    await vi.waitFor(() => expect(prayersIndexStorage!.delete).toHaveBeenCalledWith(2));

    expect(prayersIndexStorage!.clear).not.toHaveBeenCalled();
    expect(prayersIndexStorage!.put).toHaveBeenCalled();
    expect(prayersIndexStorage!.putAll).not.toHaveBeenCalled();
  });

  async function initComposedTree() {
    vi.mocked(prayersIndexStorage!.getAll).mockResolvedValue([
      prayerElement(1, [11]),
      prayerElement(2, [11]),
    ]);
    vi.mocked(sectionsStorage!.getAll).mockResolvedValue([
      prayerSection(10),
      prayerSection(11, 10),
    ]);
    await usePrayersStore().initStore();
  }

  it("getItemLanguages у составного раздела собирает языки вложенных молитв", async () => {
    vi.mocked(prayersIndexStorage!.getAll).mockResolvedValue([
      { ...prayerElement(1, [11]), lang: ["ru"] },
      { ...prayerElement(2, [10]), lang: ["cs-cf", "cs"] },
      { ...prayerElement(3, [99]), lang: ["ru"] },
    ]);
    vi.mocked(sectionsStorage!.getAll).mockResolvedValue([
      { ...prayerSection(10), compose: true },
      { ...prayerSection(11, 10), compose: true },
      prayerSection(12),
    ]);

    const store = usePrayersStore();
    await store.initStore();

    expect(store.getItemLanguages(store.getItemById(10)!)).toEqual(["cs", "cs-cf", "ru"]);
    expect(store.getItemLanguages(store.getItemById(11)!)).toEqual(["ru"]);
    expect(store.getItemLanguages(store.getItemById(12)!)).toEqual([]);
    expect(store.getItemLanguages(store.getItemById(2)!)).toEqual(["cs-cf", "cs"]);
  });

  it("getComposedPrayerText при полном кэше не вызывает сеть", async () => {
    await initComposedTree();
    vi.mocked(prayerDetailsStorage!.getMany).mockImplementation(async (ids) =>
      ids.map((id) => ({ ...prayerDetail(id, "liturgicalBooks"), text_ru: `cached-${id}` }))
    );

    const result = await usePrayersStore().getComposedPrayerText(10);

    expect(result.text_ru).toContain("cached-1");
    expect(result.text_ru).toContain("cached-2");
    expect(prayersApi.getPrayerTextsBySection).not.toHaveBeenCalled();
  });

  it("getComposedPrayerText при частичном кэше идёт в сеть и не пишет в IndexedDB", async () => {
    await initComposedTree();
    vi.mocked(prayerDetailsStorage!.getMany).mockImplementation(async (ids) =>
      ids.map((id) => (id === 1 ? prayerDetail(1, "liturgicalBooks") : undefined))
    );
    vi.mocked(prayersApi.getPrayerTextsBySection).mockResolvedValue([
      { ...prayerText(1), text_ru: "network-1" },
      { ...prayerText(2), text_ru: "network-2" },
    ]);

    const result = await usePrayersStore().getComposedPrayerText(10);

    expect(result.text_ru).toContain("network-1");
    expect(result.text_ru).toContain("network-2");
    expect(prayersApi.getPrayerTextsBySection).toHaveBeenCalledWith(10);
    expect(prayerDetailsStorage!.put).not.toHaveBeenCalled();
  });

  it("getComposedPrayerText при пустом кэше идёт в сеть и не пишет в IndexedDB", async () => {
    await initComposedTree();
    vi.mocked(prayerDetailsStorage!.getMany).mockResolvedValue([undefined, undefined]);
    vi.mocked(prayersApi.getPrayerTextsBySection).mockResolvedValue([
      { ...prayerText(1), text_ru: "network-1" },
      { ...prayerText(2), text_ru: "network-2" },
    ]);

    const result = await usePrayersStore().getComposedPrayerText(10);

    expect(result.text_ru).toContain("network-1");
    expect(prayersApi.getPrayerTextsBySection).toHaveBeenCalledWith(10);
    expect(prayerDetailsStorage!.put).not.toHaveBeenCalled();
  });

  it("getComposedPrayerText изолирует локальные сноски и якоря между главами", async () => {
    await initComposedTree();
    vi.mocked(prayerDetailsStorage!.getMany).mockResolvedValue([undefined, undefined]);
    const makeChapter = (body: string, note: string) =>
      `<p>${body}<sup class="fn-ref" data-fn="1"><a href="#fn-1">1</a></sup> <a href="#v-a">(А)</a></p>` +
      `<p><a id="v-a"></a>${body}</p>` +
      `<section data-footnotes><ol><li data-fn="1" id="fn-1" value="1"><p>${note} <a class="footnote-backref" href="#fnref-1">↩︎</a></p></li></ol></section>`;

    vi.mocked(prayersApi.getPrayerTextsBySection).mockResolvedValue([
      { ...prayerText(1), text_ru: makeChapter("Первая", "Сноска первой") },
      { ...prayerText(2), text_ru: makeChapter("Вторая", "Сноска второй") },
    ]);

    const composed = await usePrayersStore().getComposedPrayerText(10);
    const { prepareReadingHtml } = await import("@/text-processing-v3/readingAnnotations");
    const prepared = prepareReadingHtml(composed.text_ru);

    expect(prepared.footnotes).toEqual({
      "b1:1": "<p>Сноска первой</p>",
      "b2:1": "<p>Сноска второй</p>",
    });
    expect(prepared.html).toContain('href="#b1--v-a"');
    expect(prepared.html).toContain('href="#b2--v-a"');
    expect(prepared.html).toContain('id="b1--v-a"');
    expect(prepared.html).toContain('id="b2--v-a"');
  });

  it("getFavoriteType различает Библию, книги и молитвы", async () => {
    vi.mocked(sectionsStorage!.getAll).mockResolvedValue([
      prayerSection(BIBLE_SECTION_ID),
      prayerSection(2001, BIBLE_SECTION_ID),
      prayerSection(BOOKS_SECTION_ID),
      prayerSection(2002, BOOKS_SECTION_ID),
      prayerSection(842),
    ]);
    vi.mocked(prayersIndexStorage!.getAll).mockResolvedValue([
      prayerElement(3001, [2001]),
      prayerElement(3002, [2002]),
      prayerElement(3003, [842]),
    ]);

    const store = usePrayersStore();
    await store.initStore();

    expect(store.isBible(3001)).toBe(true);
    expect(store.isBook(3001)).toBe(true);
    expect(store.getFavoriteType(3001)).toBe("bible");

    expect(store.isBible(3002)).toBe(false);
    expect(store.isBook(3002)).toBe(true);
    expect(store.getFavoriteType(3002)).toBe("books");

    expect(store.isBible(3003)).toBe(false);
    expect(store.isBook(3003)).toBe(false);
    expect(store.getFavoriteType(3003)).toBe("prayers");
  });

  it("getBookPath возвращает цепочку от book_root = true до родителя элемента и пустой массив вне книги", async () => {
    vi.mocked(sectionsStorage!.getAll).mockResolvedValue([
      { ...prayerSection(842, null), name: "Молитвослов" },
      { ...prayerSection(937, 842), name: "Богослужебные книги" },
      { ...prayerSection(947, 937), name: "Служебник", book_root: true },
      { ...prayerSection(948, 947), name: "Божественная литургия" },
      { ...prayerSection(843, 842), name: "Молитвы утренние и вечерние" },
      { ...prayerSection(914, 842), name: "Псалтирь", book_root: true, compose: true },
    ]);
    vi.mocked(prayersIndexStorage!.getAll).mockResolvedValue([
      { ...prayerElement(100, [948]), name: "Литургия свт. Иоанна Златоуста" },
      { ...prayerElement(101, [947]), name: "Последование вечерни" },
      { ...prayerElement(102, [843]), name: "Молитвы утренние" },
    ]);

    const store = usePrayersStore();
    await store.initStore();

    expect(store.getBookPath(100)).toEqual(["Служебник", "Божественная литургия"]);
    expect(store.getBookPath(101)).toEqual(["Служебник"]);
    expect(store.getBookPath(102)).toEqual([]);
    // Составная книга (сама book_root) не дублирует собственное название в подзаголовке
    expect(store.getBookPath(914)).toEqual([]);
  });

  it("isBookSection возвращает true для раздела с book_root = true и его подразделов", async () => {
    vi.mocked(sectionsStorage!.getAll).mockResolvedValue([
      { ...prayerSection(842, null), name: "Молитвослов" },
      { ...prayerSection(937, 842), name: "Богослужебные книги" },
      { ...prayerSection(947, 937), name: "Служебник", book_root: true },
      { ...prayerSection(948, 947), name: "Божественная литургия" },
      { ...prayerSection(949, 948), name: "Проскомидия" },
      { ...prayerSection(843, 842), name: "Молитвы утренние и вечерние" },
      { ...prayerSection(914, 842), name: "Псалтирь", book_root: true, compose: true },
    ]);
    vi.mocked(prayersIndexStorage!.getAll).mockResolvedValue([
      { ...prayerElement(100, [948]), name: "Литургия свт. Иоанна Златоуста" },
    ]);

    const store = usePrayersStore();
    await store.initStore();

    expect(store.isBookSection(947)).toBe(true);
    expect(store.isBookSection(948)).toBe(true);
    expect(store.isBookSection(949)).toBe(true);
    expect(store.isBookSection(914)).toBe(true);
    expect(store.isBookSection(937)).toBe(false);
    expect(store.isBookSection(842)).toBe(false);
    expect(store.isBookSection(843)).toBe(false);
    expect(store.isBookSection(100)).toBe(false);
  });

  it("в разделе 1736 скрывает элемент 71195 и распознаёт статьи раздела через isValaamArticle", async () => {
    vi.mocked(sectionsStorage!.getAll).mockResolvedValue([
      { ...prayerSection(VALAAM_SECTION_ID, null), name: "Валаам" },
      { ...prayerSection(1858, VALAAM_SECTION_ID), name: "О монастыре" },
      { ...prayerSection(842, null), name: "Молитвослов" },
    ]);
    vi.mocked(prayersIndexStorage!.getAll).mockResolvedValue([
      { ...prayerElement(ABOUT_APP_ELEMENT_ID, [VALAAM_SECTION_ID]), name: "О приложении" },
      { ...prayerElement(65480, [1858]), name: "Святыни" },
      { ...prayerElement(500, [842]), name: "Молитвы утренние" },
    ]);

    const store = usePrayersStore();
    await store.initStore();

    const valaamItems = store.getItemsBySection(VALAAM_SECTION_ID);
    expect(valaamItems.map((item) => item.id)).toEqual([1858]);
    expect(store.isValaamArticle(ABOUT_APP_ELEMENT_ID)).toBe(true);
    expect(store.isValaamArticle(65480)).toBe(true);
    expect(store.isValaamArticle(500)).toBe(false);
  });
});
