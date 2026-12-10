import { nextTick } from "vue";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createPinia, setActivePinia } from "pinia";
import { useSettingsStore } from "@/stores/settings";
import * as readingAnnotations from "@/text-processing-v3/readingAnnotations";
import { buildReaderText, useReaderText } from "@/composables/useReaderText";

describe("buildReaderText", () => {
  it("выбирает поле по языку и экранирует HTML в title при вставке h1", () => {
    const res = buildReaderText(
      {
        lang: ["ru", "cs"],
        text_ru: "<p>Русский текст</p>",
        text_cs: "<p>ЦСЯ текст</p>",
      },
      "ru",
      'Слово <A> & "B"'
    );

    expect(res.html).toContain("<h1>Слово &lt;A&gt; &amp; &quot;B&quot;</h1>");
    expect(res.html).toContain("<p>Русский текст</p>");
  });

  it("повышает ведущий h2 до h1 и не добавляет дублирующий заголовок", () => {
    const res = buildReaderText(
      {
        lang: ["cs-cf"],
        text_cs_cf: '  <h2 class="lead">Заголовок</h2><p>Текст</p>',
      },
      "cs-cf",
      "Игнорируется"
    );

    expect(res.html).toBe('  <h1 class="lead">Заголовок</h1><p>Текст</p>');
  });

  it("добавляет подзаголовок с путём книги над h1 и экранирует сегменты", () => {
    const res = buildReaderText(
      {
        lang: ["ru"],
        text_ru: "<p>Текст</p>",
        bookPath: ["Октоих, гласы 1-4", "Глас 1 <тест>"],
      },
      "ru",
      "На велицей вечерни"
    );

    expect(res.html).toBe(
      '<div class="subtitle"><span class="subtitle-item">Октоих, гласы 1-4</span>' +
        '<span class="subtitle-item">Глас 1 &lt;тест&gt;</span></div>\n\n' +
        "<h1>На велицей вечерни</h1>\n\n<p>Текст</p>"
    );
  });

  it("при formatMode='bible' оформляет стихи и буквицу во всех трёх языках (cs, cs-cf, ru)", () => {
    const doc = {
      lang: ["cs", "cs-cf", "ru"] as ("cs" | "cs-cf" | "ru")[],
      text_cs: "<p><strong>а҃</strong> Въ нача́лѣ сотворѝ бг҃ъ не́бо.</p>",
      text_cs_cf: "<p>1 В начале сотворил Бог небо.</p>",
      text_ru: "<p>1 В начале сотворил Бог небо и землю.</p>",
      formatMode: "bible" as const,
    };

    const cs = buildReaderText(doc, "cs", "Глава 1").html;
    const cf = buildReaderText(doc, "cs-cf", "Глава 1").html;
    const ru = buildReaderText(doc, "ru", "Глава 1").html;

    expect(cs).toContain('<span class="verse-num">а҃</span>');
    expect(cs).toContain('<span class="dropcap">В</span>');
    expect(cf).toContain('<span class="verse-num">1</span>');
    expect(cf).toContain('<span class="dropcap">В</span>');
    expect(ru).toContain('<span class="verse-num">1</span>');
    expect(ru).toContain('<span class="dropcap">В</span>');
  });
});

describe("useReaderText", () => {
  beforeEach(() => {
    localStorage.clear();
    setActivePinia(createPinia());
  });

  it("готовит HTML ровно один раз, даже если язык документа отличается от сохранённого в настройках", async () => {
    const settingsStore = useSettingsStore();
    settingsStore.setLanguage("cs");

    const prepareSpy = vi.spyOn(readingAnnotations, "prepareReadingHtml");

    const reader = useReaderText({
      initialTitle: "Начальный",
      load: () =>
        Promise.resolve({
          title: "Утренние молитвы",
          lang: ["ru"],
          text_ru: "<p>Текст</p>",
        }),
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();

    expect(reader.title.value).toBe("Утренние молитвы");
    expect(reader.currentLanguage.value).toBe("ru");
    expect(reader.text.value).toContain("<p>Текст</p>");
    // Запасной язык не перезаписывает настройку пользователя
    expect(settingsStore.currentLanguage).toBe("cs");
    // prepareReadingHtml отработал ровно 1 раз (без двойного прогона)
    expect(prepareSpy).toHaveBeenCalledTimes(1);

    prepareSpy.mockRestore();
  });

  it("явная смена языка обновляет текст и сохраняет настройку", async () => {
    const settingsStore = useSettingsStore();
    settingsStore.setLanguage("ru");

    const reader = useReaderText({
      initialTitle: "Молитва",
      load: () =>
        Promise.resolve({
          lang: ["ru", "cs"],
          text_ru: "<p>По-русски</p>",
          text_cs: "<p>По-церковнославянски</p>",
        }),
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();

    reader.currentLanguage.value = "cs";
    await nextTick();

    expect(settingsStore.currentLanguage).toBe("cs");
    expect(reader.text.value).toContain("<p>По-церковнославянски</p>");
  });

  it("раздельно запоминает язык для Библии и чтений календаря, не затрагивая основной язык", async () => {
    const settingsStore = useSettingsStore();

    const bibleReader = useReaderText({
      initialTitle: "Евангелие от Матфея",
      languageScope: "bible",
      load: () =>
        Promise.resolve({
          lang: ["cs", "cs-cf", "ru"],
          text_cs: "<p>ЦСЯ</p>",
          text_cs_cf: "<p>ЦС гражданский</p>",
          text_ru: "<p>Синодальный</p>",
        }),
    });

    const calendarReader = useReaderText({
      initialTitle: "От Иоанна, 10:9–16",
      languageScope: "calendarReadings",
      load: () =>
        Promise.resolve({
          lang: ["cs", "ru"],
          text_cs: "<p>ЦСЯ чтение</p>",
          text_ru: "<p>Русское чтение</p>",
        }),
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();

    // По умолчанию Библия и чтения дня открываются на русском, основной язык — cs-cf
    expect(bibleReader.currentLanguage.value).toBe("ru");
    expect(calendarReader.currentLanguage.value).toBe("ru");
    expect(settingsStore.getLanguage("default")).toBe("cs-cf");

    // Переключаем Библию на ЦС гражданский — основной и чтения дня не меняются
    bibleReader.currentLanguage.value = "cs-cf";
    await nextTick();
    expect(settingsStore.getLanguage("bible")).toBe("cs-cf");
    expect(settingsStore.getLanguage("default")).toBe("cs-cf");
    expect(settingsStore.getLanguage("calendarReadings")).toBe("ru");

    // Переключаем чтения дня на ЦСЯ — основной и Библия не меняются
    calendarReader.currentLanguage.value = "cs";
    await nextTick();
    expect(settingsStore.getLanguage("calendarReadings")).toBe("cs");
    expect(settingsStore.getLanguage("default")).toBe("cs-cf");
    expect(settingsStore.getLanguage("bible")).toBe("cs-cf");
    expect(calendarReader.text.value).toContain("<p>ЦСЯ чтение</p>");
  });

  it("при ошибке загрузки очищает текст и сноски, классифицирует ошибку и поддерживает retry", async () => {
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const load = vi
      .fn()
      .mockRejectedValueOnce(new TypeError("Failed to fetch"))
      .mockResolvedValueOnce({
        title: "Утренние молитвы",
        lang: ["ru"],
        text_ru: "<p>Загруженный текст</p>",
      });
    const reader = useReaderText({
      initialTitle: "Молитва",
      load,
    });

    await new Promise((resolve) => setTimeout(resolve, 0));
    await nextTick();

    expect(reader.text.value).toBe("");
    expect(reader.footnotes.value).toEqual({});
    expect(reader.errorKind.value).toBe("offline");

    await reader.retry();
    await nextTick();

    expect(reader.errorKind.value).toBeNull();
    expect(reader.text.value).toContain("<p>Загруженный текст</p>");
    errorSpy.mockRestore();
  });
});
