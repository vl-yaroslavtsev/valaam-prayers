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
