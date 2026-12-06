import { describe, expect, it } from "vitest";
import { calculateEaster, oldStyleDate, toOldStyleMonthDay } from "./oldStyle";

const ymd = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

describe("calculateEaster", () => {
  // Эталон: PHP-реализация Calendar\Utils::calculateEaster
  const known: Record<number, string> = {
    1900: "1900-04-22",
    1901: "1901-04-14",
    2018: "2018-04-08",
    2024: "2024-05-05",
    2025: "2025-04-20",
    2026: "2026-04-12",
    2027: "2027-05-02",
    2028: "2028-04-16",
    2029: "2029-04-08",
    2030: "2030-04-28",
    2031: "2031-04-13",
    2032: "2032-05-02",
    2099: "2099-04-12",
    2100: "2100-05-02",
    2101: "2101-04-24",
    2200: "2200-04-06",
    2300: "2300-04-15",
  };

  it.each(Object.entries(known))("Пасха %s - %s", (year, expected) => {
    expect(ymd(calculateEaster(Number(year)))).toBe(expected);
  });

  it("всегда воскресенье", () => {
    for (let year = 1900; year <= 2300; year++) {
      expect(calculateEaster(year).getDay()).toBe(0);
    }
  });
});

describe("oldStyleDate", () => {
  const at = (year: number, month: number, day: number) => ymd(oldStyleDate(year, month, day));

  it("переводит месяц и день по старому стилю в новый стиль года", () => {
    expect(at(2026, 4, 10)).toBe("2026-04-23");
    expect(at(2026, 12, 25)).toBe("2026-01-07");
    expect(at(2026, 12, 19)).toBe("2026-01-01");
    expect(at(2026, 12, 31)).toBe("2026-01-13");
    expect(at(2026, 12, 18)).toBe("2026-12-31");
    expect(at(2026, 1, 1)).toBe("2026-01-14");
  });

  it("29 февраля ст. ст. в обычный юлианский год считается 28 февраля", () => {
    expect(at(2026, 2, 29)).toBe("2026-03-13");
    expect(at(2027, 2, 29)).toBe("2027-03-13");
    expect(at(2028, 2, 29)).toBe("2028-03-13");
    expect(at(2026, 2, 28)).toBe("2026-03-13");
    expect(at(2028, 2, 28)).toBe("2028-03-12");
    expect(at(2028, 2, 16)).toBe("2028-02-29");
  });

  it("разница календарей 14 суток с 29 февраля 2100 года ст. ст.", () => {
    expect(at(2100, 2, 28)).toBe("2100-03-13");
    expect(at(2100, 2, 29)).toBe("2100-03-14");
    expect(at(2100, 3, 1)).toBe("2100-03-15");
    expect(at(2101, 1, 1)).toBe("2101-01-15");
  });
});

describe("toOldStyleMonthDay", () => {
  it("переводит дату нового стиля в месяц и день старого стиля", () => {
    expect(toOldStyleMonthDay(new Date(2026, 0, 7))).toEqual({ month: 12, day: 25 });
    expect(toOldStyleMonthDay(new Date(2026, 2, 13))).toEqual({ month: 2, day: 28 });
    expect(toOldStyleMonthDay(new Date(2028, 2, 13))).toEqual({ month: 2, day: 29 });
    expect(toOldStyleMonthDay(new Date(2100, 2, 14))).toEqual({ month: 2, day: 29 });
    expect(toOldStyleMonthDay(new Date(2100, 2, 15))).toEqual({ month: 3, day: 1 });
  });

  it("обратное преобразование возвращает ту же дату для каждого дня 1950-2250", () => {
    for (let year = 1950; year <= 2250; year++) {
      for (let date = new Date(year, 0, 1); date.getFullYear() === year; date = new Date(year, date.getMonth(), date.getDate() + 1)) {
        const old = toOldStyleMonthDay(date);
        if (oldStyleDate(year, old.month, old.day).getTime() !== date.getTime()) {
          throw new Error(`${ymd(date)}: старый стиль ${old.day}.${old.month} не вернулся в ту же дату`);
        }
      }
    }
  });
});
