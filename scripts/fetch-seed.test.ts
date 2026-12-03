import { describe, expect, it } from "vitest";
import {
  calendarDownloadRange,
  collectAboutMonasteryImages,
  extractHtmlImgUrls,
  formatDateCode,
  inclusiveDayCount,
  isImageBuffer,
  isRealDateCode,
  nextDateCode,
  safeIconRelative,
  selectUpcomingIcons,
  toMediaRelativePath,
  validateWidgetItems,
} from "./fetch-seed.mjs";

function day(date: string, id: number, icon: string | null = "/upload/iblock/abc/saint.webp") {
  return {
    id,
    date,
    date_old: "20260101",
    week: "Седмица 1-я",
    tone: 1 as number | null,
    icon,
    icon_desc: icon ? "Святой" : null,
    fasting: { type: "none", title: "Поста нет", rules: { monastic: { code: "none", title: "Поста нет" }, lay: null } },
    saints_items: [{ sign: null, big: false, parts: [{ t: "Прп. ", name: false, bold: false }] }],
  };
}

describe("даты", () => {
  it("формат кода даты", () => {
    expect(formatDateCode(new Date(2026, 9, 20))).toBe("20261020");
  });

  it("считает дни диапазона, включая високосный", () => {
    expect(inclusiveDayCount("20240114", "20250113")).toBe(366);
    expect(inclusiveDayCount("20260114", "20270113")).toBe(365);
    expect(nextDateCode("20240228")).toBe("20240229");
    expect(nextDateCode("20260228")).toBe("20260301");
    expect(isRealDateCode("20260229")).toBe(false);
  });
});

describe("диапазон календаря", () => {
  it("совпадает с диапазоном загрузки нативки: с 14 января по 13 января следующего года", () => {
    expect(calendarDownloadRange(new Date(2026, 9, 27))).toEqual({ from: "20260114", to: "20270113" });
    expect(calendarDownloadRange(new Date(2026, 0, 14))).toEqual({ from: "20260114", to: "20270113" });
    expect(calendarDownloadRange(new Date(2026, 11, 31))).toEqual({ from: "20260114", to: "20270113" });
  });

  it("1–13 января захватывает два года", () => {
    expect(calendarDownloadRange(new Date(2026, 0, 1))).toEqual({ from: "20250114", to: "20270113" });
    expect(calendarDownloadRange(new Date(2026, 0, 13))).toEqual({ from: "20250114", to: "20270113" });
  });
});

describe("иконки виджета", () => {
  it("берёт пути upload/ с сегодняшнего дня вперёд и пропускает дни без файла", () => {
    const items = [
      day("20261019", 1),
      day("20261020", 2, null),
      day("20261021", 3, "/upload/webp/api/iblock/2f8/414_q75/a.webp"),
      day("20261022", 4, "/upload/../secret.webp"),
      day("20261023", 5),
    ];
    expect(selectUpcomingIcons(items, "20261020", 2)).toEqual([
      "upload/webp/api/iblock/2f8/414_q75/a.webp",
      "upload/iblock/abc/saint.webp",
    ]);
  });

  it("принимает путь /upload и отклоняет выход из каталога", () => {
    expect(safeIconRelative("/upload/webp/api/iblock/2f8/414_q75/a.webp")).toBe("upload/webp/api/iblock/2f8/414_q75/a.webp");
    expect(safeIconRelative("/upload/../etc/passwd")).toBeNull();
    expect(safeIconRelative("https://app.valaam.ru/upload/a.webp")).toBeNull();
  });

  it("узнаёт webp и отвергает html", () => {
    const webp = new Uint8Array(12);
    webp.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50]);
    expect(isImageBuffer(webp)).toBe(true);
    expect(isImageBuffer(new Uint8Array([0x3c, 0x68, 0x74, 0x6d, 0x6c, 0, 0, 0, 0, 0, 0, 0]))).toBe(false);
  });
});

describe("validateWidgetItems", () => {
  it("принимает непрерывный диапазон с числовым id", () => {
    const items = [day("20261020", 1), day("20261021", 2, null)];
    expect(validateWidgetItems(items, { from: "20261020", to: "20261021" })).toEqual([]);
  });

  it("сообщает о пропуске даты и битом посте", () => {
    const broken = day("20261022", 2);
    broken.fasting.rules.monastic = null as unknown as { code: string; title: string };
    const problems = validateWidgetItems([day("20261020", 1), broken], { from: "20261020", to: "20261021" });
    expect(problems.some((problem) => problem.includes("ожидалась 20261021"))).toBe(true);
    expect(problems.some((problem) => problem.includes("monastic"))).toBe(true);
  });
});

describe("картинки О монастыре", () => {
  it("выбирает атрибуты <img> в порядке src -> data-src -> data-srcorig и игнорирует <image>", () => {
    const html = [
      '<p>Текст</p>',
      '<img class="lazy" data-src="/upload/app/prayers/1/a.webp" data-srcorig="/upload/app/prayers/1/a-orig.webp" />',
      '<IMG SRC="" data-srcorig="/upload/app/prayers/1/b.webp">',
      "<img src='/upload/app/prayers/1/c.webp' data-src='/upload/app/prayers/1/ignored.webp'>",
      '<img alt="1 > 2" src="/upload/app/prayers/1/d.webp">',
      '<image src="/upload/app/prayers/1/not-img.webp">',
    ].join("");

    expect(extractHtmlImgUrls(html)).toEqual([
      "/upload/app/prayers/1/a.webp",
      "/upload/app/prayers/1/b.webp",
      "/upload/app/prayers/1/c.webp",
      "/upload/app/prayers/1/d.webp",
    ]);
  });

  it("принимает только /upload/... с хоста приложения и отсекает data: и чужие хосты", () => {
    expect(toMediaRelativePath("/upload/webp/cover.webp")).toBe("upload/webp/cover.webp");
    expect(toMediaRelativePath("https://app.valaam.ru/upload/app/a.webp?v=1")).toBe("upload/app/a.webp");
    expect(toMediaRelativePath("https://other.example/upload/c.webp")).toBeNull();
    expect(toMediaRelativePath("data:image/gif;base64,AAAA")).toBeNull();
    expect(toMediaRelativePath("/upload/../etc/passwd")).toBeNull();
  });

  it("собирает picture/picture_2x/picture_3x и <img> из всех текстовых полей без дублей", () => {
    const items = [
      {
        id: 65480,
        picture: "/upload/webp/api/iblock/b1e/414_q75/cover.webp",
        picture_2x: "/upload/webp/api/iblock/b1e/828_q75/cover.webp",
        picture_3x: null,
        text: '<img data-src="/upload/app/prayers/65480/a.webp" data-srcorig="/upload/app/prayers/65480/a-orig.webp" />',
        text_cs: '<img src="/upload/app/prayers/65480/a.webp" />',
        text_cs_cf: '<img src="https://app.valaam.ru/upload/app/prayers/65480/cf.webp" />',
        text_ru:
          '<img src="/upload/app/prayers/65480/b.webp" /><img src="data:image/gif;base64,AAAA" /><img src="https://other.example/c.webp" />',
      },
    ];

    expect(collectAboutMonasteryImages(items)).toEqual([
      "upload/webp/api/iblock/b1e/414_q75/cover.webp",
      "upload/webp/api/iblock/b1e/828_q75/cover.webp",
      "upload/app/prayers/65480/a.webp",
      "upload/app/prayers/65480/cf.webp",
      "upload/app/prayers/65480/b.webp",
    ]);
  });
});
