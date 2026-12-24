import { describe, expect, it } from "vitest";
import { calendarDay } from "@/test/helpers";
import {
  buildWeekSaintsLines,
  buildWeekTitleHtml,
  getWeekCardStyle,
  isMajorFeastStyle,
} from "./weekCard";

describe("getWeekCardStyle", () => {
  it("день без маркеров - без акцента", () => {
    expect(getWeekCardStyle(null)).toEqual({ background: "none" });
    expect(getWeekCardStyle("")).toEqual({ background: "none" });
  });

  it.each([
    ["f", "fast"],
    ["w", "week"],
    ["l", "week"],
    ["v", "valaam"],
    ["c", "memorial"],
    ["g", "great"],
    ["h", "holiday"],
    ["e", "easter"],
  ])("маркер %s -> акцент %s", (marker, background) => {
    expect(getWeekCardStyle(marker).background).toBe(background);
  });

  it("при совмещении маркеров побеждает один главный акцент по приоритету бейджа дня", () => {
    expect(getWeekCardStyle("fw")).toEqual({ background: "fast" });
    expect(getWeekCardStyle("fwv")).toEqual({ background: "valaam" });
    expect(getWeekCardStyle("fv")).toEqual({ background: "valaam" });
    expect(getWeekCardStyle("fc")).toEqual({ background: "memorial" });
    expect(getWeekCardStyle("cv")).toEqual({ background: "memorial" });
    expect(getWeekCardStyle("fg")).toEqual({ background: "great" });
    expect(getWeekCardStyle("cg")).toEqual({ background: "great" });
    expect(getWeekCardStyle("wvg")).toEqual({ background: "great" });
    expect(getWeekCardStyle("fh")).toEqual({ background: "holiday" });
    expect(getWeekCardStyle("fwh")).toEqual({ background: "holiday" });
    expect(getWeekCardStyle("hv")).toEqual({ background: "holiday" });
    expect(getWeekCardStyle("fe")).toEqual({ background: "easter" });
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
