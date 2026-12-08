import { describe, expect, it } from "vitest";
import { calendarDay } from "@/test/helpers";
import {
  buildWeekSaintsLines,
  buildWeekTitleHtml,
  getWeekCardStyle,
  isMajorFeastStyle,
} from "./weekCard";

describe("getWeekCardStyle", () => {
  it("день без маркеров - без фона и контура", () => {
    expect(getWeekCardStyle(null)).toEqual({ background: "none", outline: null });
    expect(getWeekCardStyle("")).toEqual({ background: "none", outline: null });
  });

  it.each([
    ["f", "fast"],
    ["w", "week"],
    ["l", "week"],
    ["g", "great"],
    ["h", "holiday"],
    ["e", "easter"],
  ])("маркер %s -> фон %s", (marker, background) => {
    expect(getWeekCardStyle(marker).background).toBe(background);
  });

  it("при нескольких фонах побеждает самый приоритетный, а при сочетании поста и седмицы карточка постная", () => {
    expect(getWeekCardStyle("fw")).toEqual({ background: "fast", outline: null });
    expect(getWeekCardStyle("fwv")).toEqual({ background: "fast", outline: "valaam" });
    expect(getWeekCardStyle("fg")).toEqual({ background: "great", outline: null });
    expect(getWeekCardStyle("fh").background).toBe("holiday");
    expect(getWeekCardStyle("fwh").background).toBe("holiday");
    expect(getWeekCardStyle("fe").background).toBe("easter");
  });

  it("контур не отменяет фон; на великих и двунадесятых контур Валаама скрывается", () => {
    expect(getWeekCardStyle("fc")).toEqual({ background: "fast", outline: "memorial" });
    expect(getWeekCardStyle("fv")).toEqual({ background: "fast", outline: "valaam" });
    expect(getWeekCardStyle("cg")).toEqual({ background: "great", outline: "memorial" });
    expect(getWeekCardStyle("cv")).toEqual({ background: "none", outline: "memorial" });
    expect(getWeekCardStyle("wvg")).toEqual({ background: "great", outline: null });
    expect(getWeekCardStyle("hv")).toEqual({ background: "holiday", outline: null });
  });
});

describe("isMajorFeastStyle", () => {
  it("выделяет Пасху, двунадесятые и великие праздники", () => {
    expect(isMajorFeastStyle(getWeekCardStyle("e"))).toBe(true);
    expect(isMajorFeastStyle(getWeekCardStyle("hf"))).toBe(true);
    expect(isMajorFeastStyle(getWeekCardStyle("gf"))).toBe(true);
    expect(isMajorFeastStyle(getWeekCardStyle("vg"))).toBe(true);
  });

  it("не срабатывает на Валаам, пост, седмицу, поминовение и будни", () => {
    expect(isMajorFeastStyle(getWeekCardStyle("v"))).toBe(false);
    expect(isMajorFeastStyle(getWeekCardStyle("f"))).toBe(false);
    expect(isMajorFeastStyle(getWeekCardStyle("w"))).toBe(false);
    expect(isMajorFeastStyle(getWeekCardStyle("c"))).toBe(false);
    expect(isMajorFeastStyle(getWeekCardStyle(null))).toBe(false);
  });
});

describe("buildWeekTitleHtml", () => {
  it("выводит седмицу с точкой только если в ней есть ссылка; глас сюда не входит", () => {
    const day = { ...calendarDay("20260101"), week: 'Седмица <a href="/x">2-я</a>', tone: 4 };
    expect(buildWeekTitleHtml(day)).toBe('Седмица <a href="/x">2-я</a>.');
  });

  it("седмицу без ссылки и одиночный глас скрывает", () => {
    expect(buildWeekTitleHtml({ ...calendarDay("20260101"), week: "Сырная седмица" })).toBe("");
    expect(buildWeekTitleHtml({ ...calendarDay("20260101"), tone: 2 })).toBe("");
    expect(buildWeekTitleHtml(calendarDay("20260101"))).toBe("");
  });
});

describe("buildWeekSaintsLines", () => {
  it("возвращает каждого святого отдельной строкой со знаком праздника и собирает icons с префиксом", () => {
    const day = {
      ...calendarDay("20260101"),
      saints_blocks: [
        {
          type: "saints" as const,
          lines: ["{(6}Сщмч. <a href=\"/saints/1\">Киприана</a> (304)", "Блж. Андрея (936)"],
        },
        {
          type: "new_martyrs" as const,
          lines: ["{+}<strong>Мц. Александры</strong> (1938)"],
        },
        {
          type: "icons" as const,
          lines: [
            '<a href="/saints/2">«Зна́мение» Курская-Коренная</a> (1295)',
            '<a href="/saints/3">«Зна́мение» Абалакская</a> (1637)',
          ],
        },
      ],
    };
    expect(buildWeekSaintsLines(day)).toEqual([
      { sign: "six", html: 'Сщмч. <a href="/saints/1">Киприана</a> (304)' },
      { sign: null, html: "Блж. Андрея (936)" },
      { sign: "polyeleos", html: "<strong>Мц. Александры</strong> (1938)" },
      {
        sign: null,
        html: 'Икон Божией Матери: <a href="/saints/2">«Зна́мение» Курская-Коренная</a> (1295), <a href="/saints/3">«Зна́мение» Абалакская</a> (1637)',
      },
    ]);
  });

  it("блок icons с 1 иконой получает префикс «Иконы Божией Матери: » и сохраняет знак", () => {
    const day = {
      ...calendarDay("20260101"),
      saints_blocks: [{ type: "icons" as const, lines: ["{+}«Казанской»"] }],
    };
    expect(buildWeekSaintsLines(day)).toEqual([
      { sign: "polyeleos", html: "Иконы Божией Матери: «Казанской»" },
    ]);
  });

  it("без святых - пустой массив", () => {
    expect(buildWeekSaintsLines(calendarDay("20260101"))).toEqual([]);
  });
});
