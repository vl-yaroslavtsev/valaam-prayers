import { describe, expect, it } from "vitest";
import { formatSearchPath } from "./formatSearchPath";

describe("formatSearchPath", () => {
  it("пустой путь — пустой массив", () => {
    expect(formatSearchPath([])).toEqual([]);
  });

  it("один и два сегмента показывает целиком", () => {
    expect(formatSearchPath(["Евангелие"])).toEqual(["Евангелие"]);
    expect(formatSearchPath(["Евангелие", "От Марка"])).toEqual(["Евангелие", "От Марка"]);
  });

  it("больше двух сегментов: первый, «…» и последний", () => {
    expect(formatSearchPath(["Минеи", "Сентябрь", "В 8-й день"])).toEqual(["Минеи", "…", "В 8-й день"]);
    expect(formatSearchPath(["А", "Б", "В", "Г"])).toEqual(["А", "…", "Г"]);
  });
});
