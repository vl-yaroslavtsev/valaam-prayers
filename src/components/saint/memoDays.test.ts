import { describe, expect, it } from "vitest";
import { parseDateTemplate } from "@/js/dateTemplate";
import { buildMemoDay, formatMemoDate, getServiceDateLabel, nextMemoDate } from "./memoDays";

const ymd = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

describe("nextMemoDate", () => {
  const rule = parseDateTemplate("J1002")!;

  it("в этом году, если дата ещё впереди или сегодня", () => {
    expect(ymd(nextMemoDate(rule, new Date(2026, 9, 14)))).toBe("2026-10-15");
    expect(ymd(nextMemoDate(rule, new Date(2026, 9, 15, 18, 30)))).toBe("2026-10-15");
  });

  it("в следующем году, если дата прошла", () => {
    expect(ymd(nextMemoDate(rule, new Date(2026, 9, 16)))).toBe("2027-10-15");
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

  it("флаг переходящей памяти передаётся в интерфейс как есть", () => {
    expect(
      buildMemoDay({ date_template: "J1002", description: "", is_relative: true }, new Date(2026, 9, 1))?.isRelative
    ).toBe(true);
  });

  it("пропускает неизвестный шаблон", () => {
    expect(buildMemoDay({ date_template: "?", description: "", is_relative: false })).toBeNull();
  });
});

describe("getServiceDateLabel", () => {
  const jan2026 = new Date(2026, 0, 1);
  const jan2028 = new Date(2028, 0, 1);

  it("внутри одного месяца опускает месяц у старого стиля", () => {
    expect(getServiceDateLabel("J0102", jan2026)).toBe("2 / 15 января");
    expect(getServiceDateLabel("J0118", jan2026)).toBe("18 / 31 января");
    expect(getServiceDateLabel("J1002", jan2026)).toBe("2 / 15 октября");
    expect(getServiceDateLabel("J0301", jan2026)).toBe("1 / 14 марта");
  });

  it("на границе месяцев выводит оба месяца", () => {
    expect(getServiceDateLabel("J0127", jan2026)).toBe("27 января / 9 февраля");
    expect(getServiceDateLabel("J0223", jan2026)).toBe("23 февраля / 8 марта");
    expect(getServiceDateLabel("J0223", jan2028)).toBe("23 февраля / 7 марта");
    expect(getServiceDateLabel("J1219", jan2026)).toBe("19 декабря / 1 января");
    expect(getServiceDateLabel("J0229", jan2026)).toBe("28 февраля / 13 марта");
    expect(getServiceDateLabel("J0229", jan2028)).toBe("29 февраля / 13 марта");
  });

  it("рассчитывает переходящие службы от Пасхи и дня недели", () => {
    // Пасха 2026 — 12 апреля
    expect(getServiceDateLabel("E+0", jan2026)).toBe("30 марта / 12 апреля");
    expect(getServiceDateLabel("E+5", jan2026)).toBe("4 / 17 апреля");
    expect(getServiceDateLabel("E+23", jan2026)).toBe("22 апреля / 5 мая");
    // После 5 мая 2026 берётся Пасха 2027 (2 мая): +23 дня — 25 мая (12 мая ст. ст.)
    expect(getServiceDateLabel("E+23", new Date(2026, 5, 1))).toBe("12 / 25 мая");
    expect(getServiceDateLabel("E-70", jan2026)).toBe("19 января / 1 февраля");
    expect(getServiceDateLabel("SU~J0125", jan2026)).toBe("26 января / 8 февраля");
  });

  it("возвращает null для пустого или неизвестного шаблона", () => {
    expect(getServiceDateLabel("", jan2026)).toBeNull();
    expect(getServiceDateLabel(null, jan2026)).toBeNull();
    expect(getServiceDateLabel(undefined, jan2026)).toBeNull();
    expect(getServiceDateLabel("unknown", jan2026)).toBeNull();
  });
});
