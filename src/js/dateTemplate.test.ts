import { describe, expect, it } from "vitest";
import { parseDateTemplate, resolveDateRule } from "./dateTemplate";

const ymd = (date: Date) =>
  `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

const at = (template: string, year: number) => ymd(resolveDateRule(parseDateTemplate(template)!, year));

describe("parseDateTemplate", () => {
  it("разбирает все виды шаблонов", () => {
    expect(parseDateTemplate("J1002")).toEqual({ kind: "fixed", month: 10, day: 2 });
    expect(parseDateTemplate("E")).toEqual({ kind: "easter", offset: 0 });
    expect(parseDateTemplate("E+70")).toEqual({ kind: "easter", offset: 70 });
    expect(parseDateTemplate("E-9")).toEqual({ kind: "easter", offset: -9 });
    expect(parseDateTemplate("SU~J0125")).toEqual({ kind: "weekday", weekday: 0, mode: "~", month: 1, day: 25 });
    expect(parseDateTemplate("SA<J1026")).toMatchObject({ weekday: 6, mode: "<", month: 10, day: 26 });
  });

  it("неизвестный шаблон даёт null", () => {
    expect(parseDateTemplate("X123")).toBeNull();
    expect(parseDateTemplate("")).toBeNull();
  });

  it("формат по новому стилю (Y, без J) больше не поддерживается", () => {
    expect(parseDateTemplate("Y1015")).toBeNull();
    expect(parseDateTemplate("SU~0207")).toBeNull();
    expect(parseDateTemplate("SA>0830")).toBeNull();
  });
});

describe("resolveDateRule", () => {
  it("дата по старому стилю (J) переводится в новый стиль", () => {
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
    expect(at("E", 2026)).toBe("2026-04-12");
    expect(at("E+70", 2026)).toBe("2026-06-21");
    expect(at("E-9", 2026)).toBe("2026-04-03");
  });

  it("воскресенье и суббота от даты по старому стилю", () => {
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
    expect(parseDateTemplate("SU<=J0818")).toMatchObject({ weekday: 0, mode: "<", inclusive: true });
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
    // 11 февраля 2026 ст. ст. - 24 февраля н. ст., вторник: суббота после - 28 февраля
    expect(at("SA>J0211", 2026)).toBe("2026-02-28");
  });
});
