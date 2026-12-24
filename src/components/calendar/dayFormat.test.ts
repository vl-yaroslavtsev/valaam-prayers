import { afterEach, describe, expect, it, vi } from "vitest";
import { getBridgeInfo } from "@/services/native/nativeRpc";
import { FakeNativeBackend, type FakeNativeOptions } from "@/test/fakeNativeBackend";
import type { SaintsBlock } from "@/services/api/DaysApi";
import {
  buildSrcset,
  formatDayShortDate,
  formatMonthTitle,
  formatPhotoCaption,
  formatSaintsBlock,
  getDayHeader,
  getDayPhotoUrls,
  getSectionTitle,
  getVisibleSections,
  htmlToText,
  parseDayCode,
  parseSaintLine,
  resolveImageUrl,
  rewriteReadingLinks,
  shiftDayCode,
} from "./dayFormat";

describe("shiftDayCode", () => {
  it("переходит через границы месяца и года", () => {
    expect(shiftDayCode("20261031", 1)).toBe("20261101");
    expect(shiftDayCode("20261231", 1)).toBe("20270101");
    expect(shiftDayCode("20260101", -1)).toBe("20251231");
  });

  it("учитывает високосный год", () => {
    expect(shiftDayCode("20280228", 1)).toBe("20280229");
  });
});

describe("getDayHeader", () => {
  it("возвращает число, месяц, день недели и старый стиль", () => {
    const header = getDayHeader("20261013");
    expect(header.day).toBe("13");
    expect(header.month).toBe("октября");
    expect(header.weekday).toBe("Вторник");
    expect(header.oldStyle).toBe("30 сентября по старому стилю");
    expect(header.fullDate).toBe("30 сентября / 13 октября 2026 г. Вторник.");
    expect(header.longDate).toBe("13 октября, вторник");
  });

  it("показывает год в longDate только 1 января", () => {
    expect(getDayHeader("20270101").longDate).toBe("1 января 2027, пятница");
    expect(getDayHeader("20270102").longDate).toBe("2 января, суббота");
    expect(getDayHeader("20261231").longDate).toBe("31 декабря, четверг");
  });

  it("старый стиль переходит в предыдущий месяц", () => {
    expect(getDayHeader("20260101").oldStyle).toBe("19 декабря по старому стилю");
  });
});

describe("formatMonthTitle", () => {
  it("месяц в именительном падеже с большой буквы и год", () => {
    expect(formatMonthTitle("20260513")).toBe("Май 2026");
    expect(formatMonthTitle("20261231")).toBe("Декабрь 2026");
  });
});

describe("formatDayShortDate", () => {
  it("число и месяц в родительном падеже без года", () => {
    expect(formatDayShortDate("20261117")).toBe("17 ноября");
    expect(formatDayShortDate("20260101")).toBe("1 января");
  });
});

describe("parseDayCode", () => {
  it("разбирает код в локальную дату", () => {
    const date = parseDayCode("20261013");
    expect([date.getFullYear(), date.getMonth(), date.getDate()]).toEqual([2026, 9, 13]);
  });
});

describe("parseSaintLine", () => {
  it.each([
    ["{(+)}", "great"],
    ["{(+}", "vigil"],
    ["{+}", "polyeleos"],
    ["{(:.}", "doxology"],
    ["{(6}", "six"],
  ])("токен %s -> знак %s, токен вырезается", (token, sign) => {
    expect(parseSaintLine(`${token}<strong>Текст</strong>`)).toEqual({
      sign,
      html: "<strong>Текст</strong>",
    });
  });

  it("строка без токена остаётся как есть", () => {
    expect(parseSaintLine("Прмцц. <a href=\"/saints/1\">Рипсимии</a>")).toEqual({
      sign: null,
      html: "Прмцц. <a href=\"/saints/1\">Рипсимии</a>",
    });
  });

  it("токен не в начале строки не вырезается", () => {
    expect(parseSaintLine("текст {+}")).toEqual({ sign: null, html: "текст {+}" });
  });
});

describe("formatSaintsBlock", () => {
  it("обычный блок saints и new_martyrs разбирает построчно без заголовка", () => {
    expect(
      formatSaintsBlock({
        type: "saints",
        lines: ["{(6}Вмч. Иакова", "Блж. Андрея"],
      })
    ).toEqual({
      title: null,
      lines: [
        { sign: "six", html: "Вмч. Иакова" },
        { sign: null, html: "Блж. Андрея" },
      ],
    });

    expect(
      formatSaintsBlock({
        type: "new_martyrs",
        lines: ["Сщмч. Николая (1937)"],
      })
    ).toEqual({
      title: null,
      lines: [{ sign: null, html: "Сщмч. Николая (1937)" }],
    });
  });

  it("неизвестный тип блока показывает как saints", () => {
    const unknownBlock = {
      type: "other",
      lines: ["{+}Прп. Сергия"],
    } as unknown as SaintsBlock;

    expect(formatSaintsBlock(unknownBlock)).toEqual({
      title: null,
      lines: [{ sign: "polyeleos", html: "Прп. Сергия" }],
    });
  });

  it("блок icons с 1 иконой выводит одной строкой с префиксом «Иконы Божией Матери: »", () => {
    expect(
      formatSaintsBlock({
        type: "icons",
        lines: ['{+}«Зна́мение» Курская-Коренная (1295)'],
      })
    ).toEqual({
      title: null,
      lines: [
        {
          sign: "polyeleos",
          html: "Иконы Божией Матери: «Зна́мение» Курская-Коренная (1295)",
        },
      ],
    });
  });

  it("блок icons с несколькими иконами возвращает заголовок «Икон Божией Матери:» и список строк", () => {
    expect(
      formatSaintsBlock({
        type: "icons",
        lines: [
          '{+}<a href="/saints/85405">«Зна́мение» Курская-Коренная</a> (1295)',
          '<a href="/saints/82860">«Зна́мение» Абалакская</a> (1637)',
        ],
      })
    ).toEqual({
      title: "Икон Божией Матери:",
      lines: [
        {
          sign: "polyeleos",
          html: '<a href="/saints/85405">«Зна́мение» Курская-Коренная</a> (1295)',
        },
        {
          sign: null,
          html: '<a href="/saints/82860">«Зна́мение» Абалакская</a> (1637)',
        },
      ],
    });
  });

  it("пустой блок возвращает пустой список без заголовка", () => {
    expect(formatSaintsBlock({ type: "icons", lines: [] })).toEqual({ title: null, lines: [] });
    expect(formatSaintsBlock({ type: "saints", lines: [] })).toEqual({ title: null, lines: [] });
  });
});

describe("htmlToText", () => {
  it("убирает теги и схлопывает пробелы", () => {
    expect(htmlToText("<p>Один<br />\nдва</p>\n<p>три</p>")).toBe("Один два три");
  });

  it("вырезает метки сносок и блок data-footnotes из превью", () => {
    const html = [
      '<p>Служба<sup class="fn-ref" data-fn="1"><a href="#fn-1">1</a></sup> продолжается.</p>',
      '<section class="footnotes" data-footnotes><ol><li data-fn="1"><p>Текст сноски</p></li></ol></section>',
    ].join("");
    expect(htmlToText(html)).toBe("Служба продолжается.");
  });
});

describe("картинки", () => {
  it("resolveImageUrl оставляет путь относительным", () => {
    expect(resolveImageUrl("/upload/a.jpg")).toBe("/upload/a.jpg");
    expect(resolveImageUrl("https://example.com/a.jpg")).toBe("https://example.com/a.jpg");
    expect(resolveImageUrl(null)).toBeNull();
  });

  it("buildSrcset ставит ширину s/m/l и не дублирует один файл", () => {
    expect(buildSrcset("/a.jpg", "/b.jpg", "/c.jpg")).toBe("/a.jpg 414w, /b.jpg 828w, /c.jpg 1245w");
    expect(buildSrcset("/a.jpg", null, "/c.jpg")).toBe("/a.jpg 414w, /c.jpg 1245w");
    expect(buildSrcset("/a.jpg", "/a.jpg", "/a.jpg")).toBe("/a.jpg 1245w");
    expect(buildSrcset(null, null, null)).toBeUndefined();
  });

  it("getDayPhotoUrls без интернета возвращает только picture, с интернетом — 3x (или 2x)", () => {
    expect(getDayPhotoUrls("/1x.webp", "/2x.webp", "/3x.webp", false)).toEqual({
      previewUrl: "/1x.webp",
      hiResUrl: null,
    });
    expect(getDayPhotoUrls("/1x.webp", "/2x.webp", "/3x.webp", true)).toEqual({
      previewUrl: "/1x.webp",
      hiResUrl: "/3x.webp",
    });
    expect(getDayPhotoUrls("/1x.webp", "/2x.webp", null, true)).toEqual({
      previewUrl: "/1x.webp",
      hiResUrl: "/2x.webp",
    });
    expect(getDayPhotoUrls("/1x.webp", "/1x.webp", "/1x.webp", true)).toEqual({
      previewUrl: "/1x.webp",
      hiResUrl: null,
    });
    expect(getDayPhotoUrls(null, null, "/3x.webp", true)).toEqual({
      previewUrl: "/3x.webp",
      hiResUrl: null,
    });
    expect(getDayPhotoUrls(null, null, null, true)).toEqual({
      previewUrl: null,
      hiResUrl: null,
    });
  });

  it("formatPhotoCaption декодирует сущности, убирает лишние пробелы и экранирует спецсимволы", () => {
    expect(formatPhotoCaption('Образ Божией Матери &quot;Светописанный&quot; ')).toBe(
      'Образ Божией Матери "Светописанный"'
    );
    expect(formatPhotoCaption("Икона  св.  Феклы")).toBe("Икона св. Феклы");
    expect(formatPhotoCaption("А &amp; Б <1>")).toBe("А &amp; Б &lt;1&gt;");
    expect(formatPhotoCaption("   ")).toBeUndefined();
    expect(formatPhotoCaption(null)).toBeUndefined();
  });

  describe("нативный мост", () => {
    const RESIZED = "/upload/resize_cache/iblock/359/414_999999_1/a.jpg";
    let uninstall: (() => void) | null = null;

    async function installBridge(options: FakeNativeOptions) {
      uninstall = new FakeNativeBackend().install(options);
      await getBridgeInfo();
    }

    afterEach(() => {
      uninstall?.();
      uninstall = null;
    });

    it("iOS с capability images отправляет картинки ресайза в нативный кэш", async () => {
      await installBridge({ platform: "ios" });

      expect(resolveImageUrl(RESIZED)).toBe(`valaam-cache://app${RESIZED}`);
      expect(resolveImageUrl(`https://app.valaam.ru${RESIZED}`)).toBe(`valaam-cache://app${RESIZED}`);
      expect(buildSrcset(RESIZED, null, null)).toBe(`valaam-cache://app${RESIZED} 414w`);
    });

    it("iOS не трогает остальные пути и чужие хосты", async () => {
      await installBridge({ platform: "ios" });

      expect(resolveImageUrl("/upload/iblock/a.jpg")).toBe("/upload/iblock/a.jpg");
      expect(resolveImageUrl(`https://example.com${RESIZED}`)).toBe(`https://example.com${RESIZED}`);
    });

    it("iOS со страницей на кастомной схеме оставляет путь относительным: его обрабатывает нативка", async () => {
      await installBridge({ platform: "ios" });
      vi.stubGlobal("location", { ...window.location, protocol: "valaam-app:" });

      expect(resolveImageUrl(RESIZED)).toBe(RESIZED);
      expect(buildSrcset(RESIZED, null, null)).toBe(`${RESIZED} 414w`);
    });

    it("iOS без capability images ничего не подменяет", async () => {
      await installBridge({ platform: "ios", capabilities: ["db", "download"] });

      expect(resolveImageUrl(RESIZED)).toBe(RESIZED);
    });

    it("Android оставляет относительный путь: картинки перехватывает нативка", async () => {
      await installBridge({ platform: "android" });

      expect(resolveImageUrl(RESIZED)).toBe(RESIZED);
    });
  });
});

describe("расписание чтений", () => {
  const section = (title: string | null, label: string | null = null) => ({
    title,
    label,
    items: [],
  });

  it("getSectionTitle соединяет title и label через « · »", () => {
    expect(getSectionTitle(section("Литургия", "Прп."))).toBe("Литургия · Прп.");
    expect(getSectionTitle(section(null, "Прп."))).toBe("Прп.");
    expect(getSectionTitle(section("Утреня"))).toBe("Утреня");
    expect(getSectionTitle(section(null))).toBeNull();
  });

  it("короткое расписание не сворачивается", () => {
    const schedule = { sections: [section("А"), section("Б"), section("В")], notes: null };
    const result = getVisibleSections(schedule, false);
    expect(result.isCollapsible).toBe(false);
    expect(result.sections).toHaveLength(3);
  });

  it("длинное расписание показывает первые три секции, а после «Показать все» - все", () => {
    const schedule = {
      sections: ["А", "Б", "В", "Г", "Д"].map((title) => section(title)),
      notes: null,
    };
    expect(getVisibleSections(schedule, false).sections).toHaveLength(3);
    expect(getVisibleSections(schedule, true).sections).toHaveLength(5);
    expect(getVisibleSections(schedule, false).isCollapsible).toBe(true);
  });

  it("rewriteReadingLinks добавляет код дня в ссылки на чтения", () => {
    expect(
      rewriteReadingLinks('<p><a href="/readings/105194">1 Кор. 16:13–24</a></p>', "20261013")
    ).toBe('<p><a href="/days/20261013/readings/105194">1 Кор. 16:13–24</a></p>');
  });
});
