import { describe, expect, it } from "vitest";
import {
  buildMemoDay,
  calculateEaster,
  formatMemoDate,
  getServiceDateLabel,
  nextMemoDate,
  parseMemoTemplate,
  resolveMemoDate,
} from "./memoDays";

const ymd = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

describe("calculateEaster", () => {
  it("совпадает с известными датами православной Пасхи", () => {
    expect(ymd(calculateEaster(2024))).toBe("2024-05-05");
    expect(ymd(calculateEaster(2025))).toBe("2025-04-20");
    expect(ymd(calculateEaster(2026))).toBe("2026-04-12");
    expect(ymd(calculateEaster(2027))).toBe("2027-05-02");
  });

  it("считает Пасху после 2030 года и на смене разницы календарей", () => {
    // Значения сверены с PHP-реализацией (Calendar\Utils::calculateEaster)
    expect(ymd(calculateEaster(2028))).toBe("2028-04-16");
    expect(ymd(calculateEaster(2030))).toBe("2030-04-28");
    expect(ymd(calculateEaster(2031))).toBe("2031-04-13");
    expect(ymd(calculateEaster(2032))).toBe("2032-05-02");
    expect(ymd(calculateEaster(2099))).toBe("2099-04-12");
    // С 29 февраля 2100 ст. ст. разница календарей 14 суток
    expect(ymd(calculateEaster(2100))).toBe("2100-05-02");
    expect(ymd(calculateEaster(2101))).toBe("2101-04-24");
    expect(ymd(calculateEaster(2200))).toBe("2200-04-06");
  });
});

describe("parseMemoTemplate", () => {
  it("разбирает все виды шаблонов", () => {
    expect(parseMemoTemplate("J1002")).toEqual({ kind: "fixed", month: 10, day: 2, oldStyle: true });
    expect(parseMemoTemplate("Y1015")).toEqual({ kind: "fixed", month: 10, day: 15, oldStyle: false });
    expect(parseMemoTemplate("E+70")).toEqual({ kind: "easter", offset: 70 });
    expect(parseMemoTemplate("E-9")).toEqual({ kind: "easter", offset: -9 });
    expect(parseMemoTemplate("SU~0207")).toEqual({
      kind: "weekday",
      weekday: 0,
      mode: "~",
      month: 2,
      day: 7,
      oldStyle: false,
    });
    expect(parseMemoTemplate("SU~J0125")).toEqual({
      kind: "weekday",
      weekday: 0,
      mode: "~",
      month: 1,
      day: 25,
      oldStyle: true,
    });
    expect(parseMemoTemplate("SA>0830")).toMatchObject({ weekday: 6, mode: ">", oldStyle: false });
    expect(parseMemoTemplate("SA<J1026")).toMatchObject({ weekday: 6, mode: "<", month: 10, day: 26, oldStyle: true });
  });

  it("неизвестный шаблон даёт null", () => {
    expect(parseMemoTemplate("X123")).toBeNull();
    expect(parseMemoTemplate("")).toBeNull();
  });
});

describe("resolveMemoDate", () => {
  it("фиксированная дата; 29 февраля в невисокосный год переносится на 28", () => {
    expect(ymd(resolveMemoDate({ kind: "fixed", month: 10, day: 15, oldStyle: false }, 2026))).toBe("2026-10-15");
    expect(ymd(resolveMemoDate({ kind: "fixed", month: 2, day: 29, oldStyle: false }, 2027))).toBe("2027-02-28");
  });

  it("дата по старому стилю (J) переводится в новый стиль", () => {
    const at = (template: string, year: number, isRelative = false) =>
      ymd(resolveMemoDate(parseMemoTemplate(template)!, year, isRelative));

    expect(at("J0410", 2026)).toBe("2026-04-23");
    expect(at("J1219", 2026)).toBe("2026-01-01");
    // Рождество: 25 декабря ст. ст. приходится на 7 января того же года н. ст.
    expect(at("J1225", 2026)).toBe("2026-01-07");
    expect(at("J1225", 2028)).toBe("2028-01-07");
    expect(at("J1231", 2026)).toBe("2026-01-13");
    expect(at("J0101", 2026)).toBe("2026-01-14");
    // Разница календарей меняется с 1 марта 2100 года н. ст. (29 февраля 2100 ст. ст.)
    expect(at("J0101", 2100)).toBe("2100-01-14");
    expect(at("J0301", 2100)).toBe("2100-03-15");
  });

  it("февраль по старому стилю: 29 февраля есть только в високосный юлианский год", () => {
    const at = (template: string, year: number) => ymd(resolveMemoDate(parseMemoTemplate(template)!, year));

    // J0229 в обычный год - 28 февраля ст. ст. (13 марта н. ст.), в високосный - 29 февраля ст. ст. (тоже 13 марта)
    expect(at("J0229", 2026)).toBe("2026-03-13");
    expect(at("J0229", 2028)).toBe("2028-03-13");
    // 28 февраля ст. ст.: 13 марта н. ст. в обычный год, 12 марта в високосный
    expect(at("J0228", 2026)).toBe("2026-03-13");
    expect(at("J0228", 2028)).toBe("2028-03-12");
    // 16 февраля ст. ст.: 1 марта н. ст. в обычный год, 29 февраля в високосный
    expect(at("J0216", 2026)).toBe("2026-03-01");
    expect(at("J0216", 2028)).toBe("2028-02-29");
    expect(at("J0301", 2026)).toBe("2026-03-14");
    expect(at("J0301", 2028)).toBe("2028-03-14");
    expect(at("J0229", 2100)).toBe("2100-03-14");
  });

  it("относительно Пасхи", () => {
    // Пасха 2026 - 12 апреля, +70 дней - 21 июня
    expect(ymd(resolveMemoDate({ kind: "easter", offset: 70 }, 2026))).toBe("2026-06-21");
    expect(ymd(resolveMemoDate({ kind: "easter", offset: -9 }, 2026))).toBe("2026-04-03");
  });

  it("воскресенье ближайшее, после и до даты", () => {
    // 7 февраля 2026 - суббота, ближайшее воскресенье - 8 февраля
    expect(ymd(resolveMemoDate(parseMemoTemplate("SU~0207")!, 2026))).toBe("2026-02-08");
    // 7 февраля 2027 - воскресенье
    expect(ymd(resolveMemoDate(parseMemoTemplate("SU~0207")!, 2027))).toBe("2027-02-07");
    // 11 февраля 2026 - среда: воскресенье после - 15 февраля, до - 8 февраля
    expect(ymd(resolveMemoDate(parseMemoTemplate("SU>0211")!, 2026))).toBe("2026-02-15");
    expect(ymd(resolveMemoDate(parseMemoTemplate("SU<0211")!, 2026))).toBe("2026-02-08");
    // Если дата сама воскресенье - берётся соседнее воскресенье
    expect(ymd(resolveMemoDate(parseMemoTemplate("SU>0207")!, 2027))).toBe("2027-02-14");
    expect(ymd(resolveMemoDate(parseMemoTemplate("SU<0207")!, 2027))).toBe("2027-01-31");
  });

  it("воскресенье и суббота от даты по старому стилю", () => {
    const at = (template: string, year: number) => ymd(resolveMemoDate(parseMemoTemplate(template)!, year));

    // 25 января ст. ст. 2026 - 7 февраля н. ст. (суббота): ближайшее воскресенье - 8 февраля
    expect(at("SU~J0125", 2026)).toBe("2026-02-08");
    expect(at("SU>J0125", 2026)).toBe("2026-02-08");
    expect(at("SU~J0125", 2028)).toBe("2028-02-06");
    // 25 декабря ст. ст. - 7 января н. ст.: воскресенье до даты - 4 января
    expect(at("SU<J1225", 2026)).toBe("2026-01-04");
    expect(at("SA<J1026", 2026)).toBe("2026-11-07");
    expect(at("SU>J0618", 2026)).toBe("2026-07-05");
  });

  it("<= и >=: сама дата подходит, если это нужный день недели", () => {
    const at = (template: string, year: number) => ymd(resolveMemoDate(parseMemoTemplate(template)!, year));

    expect(parseMemoTemplate("SU<=J0818")).toMatchObject({ weekday: 0, mode: "<", inclusive: true, oldStyle: true });
    // 26 января ст. ст. 2026 - 8 февраля н. ст., воскресенье
    expect(at("SU<=J0126", 2026)).toBe("2026-02-08");
    expect(at("SU>=J0126", 2026)).toBe("2026-02-08");
    expect(at("SU<J0126", 2026)).toBe("2026-02-01");
    expect(at("SU>J0126", 2026)).toBe("2026-02-15");
    // 18 августа ст. ст. 2026 - 31 августа н. ст., понедельник
    expect(at("SU<=J0818", 2026)).toBe("2026-08-30");
    // 23 февраля ст. ст. 2026 - 8 марта н. ст., воскресенье; в 2027 - 8 марта, понедельник
    expect(at("SU>=J0223", 2026)).toBe("2026-03-08");
    expect(at("SU>=J0223", 2027)).toBe("2027-03-14");
    expect(at("SU>=J0223", 2028)).toBe("2028-03-12");
  });

  it("суббота после даты", () => {
    // 11 февраля 2026 - среда, суббота после - 14 февраля
    expect(ymd(resolveMemoDate(parseMemoTemplate("SA>0211")!, 2026))).toBe("2026-02-14");
  });
});

describe("nextMemoDate", () => {
  const rule = parseMemoTemplate("Y1015")!;

  it("в этом году, если дата ещё впереди или сегодня", () => {
    expect(ymd(nextMemoDate(rule, new Date(2026, 9, 14)))).toBe("2026-10-15");
    expect(ymd(nextMemoDate(rule, new Date(2026, 9, 15, 18, 30)))).toBe("2026-10-15");
  });

  it("в следующем году, если дата прошла", () => {
    expect(ymd(nextMemoDate(rule, new Date(2026, 9, 16)))).toBe("2027-10-15");
  });
});

describe("переходящая память 1–13 марта", () => {
  const pad = (day: number) => String(day).padStart(2, "0");

  it("в високосный год сдвигается на день раньше, старый стиль 16–28 февраля сохраняется", () => {
    for (let day = 1; day <= 13; day++) {
      const template = `Y03${pad(day)}`;
      const leap = buildMemoDay(
        { date_template: template, description: "", is_relative: true },
        new Date(2024, 0, 1)
      );
      const common = buildMemoDay(
        { date_template: template, description: "", is_relative: true },
        new Date(2025, 0, 1)
      );
      const leapNew = day === 1 ? "20240229" : `202403${pad(day - 1)}`;
      const leapLabel = day === 1 ? "29 февраля" : `${day - 1} марта`;

      expect(leap).toMatchObject({
        code: leapNew,
        label: `${day + 15} февраля / ${leapLabel}`,
      });
      expect(common).toMatchObject({
        code: `202503${pad(day)}`,
        label: `${day + 15} февраля / ${day} марта`,
      });
    }
  });

  it("без переноса дата 1–13 марта одна и та же в оба года", () => {
    for (let day = 1; day <= 13; day++) {
      const template = `Y03${pad(day)}`;
      const leap = buildMemoDay(
        { date_template: template, description: "", is_relative: false },
        new Date(2024, 0, 1)
      );
      const common = buildMemoDay(
        { date_template: template, description: "", is_relative: false },
        new Date(2025, 0, 1)
      );

      expect(leap?.code).toBe(`202403${pad(day)}`);
      expect(common?.code).toBe(`202503${pad(day)}`);
    }
  });

  it("соседние дни и прошедшая память високосного года не сдвигаются лишний раз", () => {
    const relative = { description: "", is_relative: true } as const;

    expect(buildMemoDay({ ...relative, date_template: "Y0228" }, new Date(2024, 0, 1))?.code).toBe("20240228");
    expect(buildMemoDay({ ...relative, date_template: "Y0314" }, new Date(2024, 0, 1))?.code).toBe("20240314");
    // 1 марта 2024 память Y0301 уже была 29 февраля
    expect(buildMemoDay({ ...relative, date_template: "Y0301" }, new Date(2024, 2, 1))?.code).toBe("20250301");
    // 29 февраля — сам день памяти
    expect(buildMemoDay({ ...relative, date_template: "Y0301" }, new Date(2024, 1, 29))?.code).toBe("20240229");
    // 13 марта 2024 память Y0313 уже была 12 марта
    expect(buildMemoDay({ ...relative, date_template: "Y0313" }, new Date(2024, 2, 13))?.code).toBe("20250313");
    expect(buildMemoDay({ ...relative, date_template: "Y0313" }, new Date(2024, 2, 12))?.code).toBe("20240312");
  });
});

describe("formatMemoDate / buildMemoDay", () => {
  it("подпись «старый стиль / новый стиль»", () => {
    expect(formatMemoDate(new Date(2026, 1, 7))).toBe("25 января / 7 февраля");
    expect(formatMemoDate(new Date(2026, 0, 1))).toBe("19 декабря / 1 января");
    expect(formatMemoDate(new Date(2026, 2, 13))).toBe("28 февраля / 13 марта");
    expect(formatMemoDate(new Date(2028, 2, 13))).toBe("29 февраля / 13 марта");
    // С 1 марта 2100 года н. ст. разница календарей 14 суток
    expect(formatMemoDate(new Date(2100, 2, 14))).toBe("29 февраля / 14 марта");
  });

  it("собирает день памяти по старому стилю", () => {
    expect(
      buildMemoDay({ date_template: "J1002", description: "", is_relative: false }, new Date(2026, 9, 1))
    ).toEqual({ code: "20261015", label: "2 октября / 15 октября", description: "", isRelative: false });
    expect(
      buildMemoDay({ date_template: "J0229", description: "", is_relative: false }, new Date(2028, 0, 1))
    ).toMatchObject({ code: "20280313", label: "29 февраля / 13 марта" });
    expect(
      buildMemoDay({ date_template: "J0229", description: "", is_relative: false }, new Date(2026, 0, 1))
    ).toMatchObject({ code: "20260313", label: "28 февраля / 13 марта" });
  });

  it("собирает день памяти с кодом дня календаря", () => {
    expect(
      buildMemoDay(
        { date_template: "Y1015", description: "", is_relative: false },
        new Date(2026, 9, 1)
      )
    ).toEqual({ code: "20261015", label: "2 октября / 15 октября", description: "", isRelative: false });
  });

  it("пропускает неизвестный шаблон", () => {
    expect(buildMemoDay({ date_template: "?", description: "", is_relative: false })).toBeNull();
  });
});

describe("getServiceDateLabel", () => {
  it("строит подпись по разделам Минеи", () => {
    expect(getServiceDateLabel("Во 2-й день", "Октябрь")).toBe("2 октября / 15 октября");
    expect(getServiceDateLabel("Во 25-й день", "Январь")).toBe("25 января / 7 февраля");
    expect(getServiceDateLabel("Во 19-й день", "Декабрь")).toBe("19 декабря / 1 января");
    expect(getServiceDateLabel("Во 29-й день", "Февраль")).toBe("29 февраля / 13 марта");
    expect(getServiceDateLabel("Во 1-й день", "Март")).toBe("1 марта / 14 марта");
  });

  it("возвращает null, если разделы не распознаны", () => {
    expect(getServiceDateLabel("Общие службы", "Октябрь")).toBeNull();
    expect(getServiceDateLabel("Во 2-й день", undefined)).toBeNull();
    expect(getServiceDateLabel("Во 30-й день", "Февраль")).toBeNull();
  });
});
