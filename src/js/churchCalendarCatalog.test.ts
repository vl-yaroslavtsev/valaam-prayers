import { describe, expect, it } from "vitest";
import {
  HOLIDAY_CATEGORIES,
  getHolidayCategoryData,
  isHolidayCategoryId,
  resolveEasterItem,
} from "@/js/churchCalendarCatalog";

describe("churchCalendarCatalog", () => {
  it("вычисляет дату Пасхи для выбранного года", () => {
    expect(resolveEasterItem(2024).code).toBe("20240505");
    expect(resolveEasterItem(2025).code).toBe("20250420");
    expect(resolveEasterItem(2026).code).toBe("20260412");
    expect(resolveEasterItem(2027).code).toBe("20270502");
  });

  it("вычисляет двунадесятые праздники по старому стилю и от Пасхи в хронологическом порядке", () => {
    const data = getHolidayCategoryData("twelve", 2026);
    expect(data.groups).toHaveLength(2);
    expect(data.groups[0].items.map((item) => item.code)).toEqual([
      "20260405", // Вход Господень в Иерусалим
      "20260521", // Вознесение Господне
      "20260531", // Троица
    ]);
    expect(data.groups[1].items.map((item) => item.code)).toEqual([
      "20260107", // Рождество Христово (J1225)
      "20260119", // Крещение Господне (J0106)
      "20260215", // Сретение (J0202)
      "20260407", // Благовещение (J0325)
      "20260819", // Преображение (J0806)
      "20260828", // Успение (J0815)
      "20260921", // Рождество Богородицы (J0908)
      "20260927", // Воздвижение (J0914)
      "20261204", // Введение во храм (J1121)
    ]);
  });

  it("вычисляет великие праздники (5 штук)", () => {
    const data = getHolidayCategoryData("grand", 2026);
    expect(data.groups[0].items.map((item) => item.code)).toEqual([
      "20260114",
      "20260707",
      "20260712",
      "20260911",
      "20261014",
    ]);
  });

  it("вычисляет праздники Валаама с учётом високосного года, переходящих воскресений и нескольких памятей в один день", () => {
    const items2024 = getHolidayCategoryData("valaam", 2024).groups[0].items;
    const items2025 = getHolidayCategoryData("valaam", 2025).groups[0].items;
    const items2026 = getHolidayCategoryData("valaam", 2026).groups[0].items;

    // 34 прмчч. Валаамских (J0220): 4 марта в високосный 2024 и 5 марта в 2026
    expect(items2024.find((i) => i.title.includes("34 преподобномученика"))?.code).toBe("20240304");
    expect(items2026.find((i) => i.title.includes("34 преподобномученика"))?.code).toBe("20260305");

    // Валаамская икона (SU>J0629) и Собор Валаамских святых (SU>J0806)
    expect(items2024.find((i) => i.title.includes("Валаамской иконы"))?.code).toBe("20240714");
    expect(items2025.find((i) => i.title.includes("Валаамской иконы"))?.code).toBe("20250713");
    expect(items2026.find((i) => i.title.includes("Валаамской иконы"))?.code).toBe("20260719");
    expect(items2024.find((i) => i.title.includes("Собор Всех Валаамских"))?.code).toBe("20240825");
    expect(items2026.find((i) => i.title.includes("Собор Всех Валаамских"))?.code).toBe("20260823");

    // Три прмч. 20 декабря (J1207) не перезаписывают друг друга
    const dec20 = items2026.filter((i) => i.code === "20261220");
    expect(dec20).toHaveLength(3);
  });

  it("переносит конец Рождественского поста на следующий гражданский год", () => {
    const fasts = getHolidayCategoryData("fasting", 2026);
    const multiDay = fasts.groups[0].items;
    expect(multiDay.map((i) => [i.title, i.code, i.endCode])).toEqual([
      ["Великий пост", "20260223", "20260411"],
      ["Петров пост", "20260608", "20260711"],
      ["Успенский пост", "20260814", "20260827"],
      ["Рождественский пост", "20261128", "20270106"],
    ]);

    const oneDay = fasts.groups[1].items;
    expect(oneDay.map((i) => i.code)).toEqual(["20260118", "20260911", "20260927"]);
  });

  it("вычисляет все 5 сплошных седмиц в 2026 году", () => {
    const solid = getHolidayCategoryData("solid", 2026).groups[0].items;
    expect(solid.map((i) => [i.title, i.code, i.endCode])).toEqual([
      ["Святки", "20260107", "20260117"],
      ["Мытаря и фарисея", "20260202", "20260208"],
      ["Сырная (масленица)", "20260216", "20260222"],
      ["Пасхальная (Светлая)", "20260413", "20260419"],
      ["Троицкая", "20260601", "20260607"],
    ]);
  });

  it("учитывает отмену великопостных родительских суббот и перенос 9 мая на Радоницу", () => {
    // 2026: все 10 дней на месте
    const mem2026 = getHolidayCategoryData("commemoration", 2026).groups[0].items;
    expect(mem2026.map((i) => i.code)).toEqual([
      "20260208",
      "20260214",
      "20260307",
      "20260314",
      "20260321",
      "20260421",
      "20260509",
      "20260530",
      "20261030",
      "20261107",
    ]);

    // 2024: 6 апреля (предпразднство Благовещения) отменяется, 9 мая в Светлую переносится на Радоницу 14 мая
    const mem2024 = getHolidayCategoryData("commemoration", 2024).groups[0].items;
    expect(mem2024.some((i) => i.code === "20240406")).toBe(false);
    expect(mem2024.some((i) => i.code === "20240509")).toBe(false);
    expect(mem2024.find((i) => i.code === "20240514")?.title).toContain("перенесено с 9 мая");

    // 2025: 22 марта (40 мучеников) отменяется
    const mem2025 = getHolidayCategoryData("commemoration", 2025).groups[0].items;
    expect(mem2025.some((i) => i.code === "20250322")).toBe(false);

    // 2027: 9 мая — последний день Светлой седмицы (Пасха 2 мая + 7), переносится на Радоницу 11 мая
    const mem2027 = getHolidayCategoryData("commemoration", 2027).groups[0].items;
    expect(mem2027.some((i) => i.code === "20270509")).toBe(false);
    expect(mem2027.find((i) => i.code === "20270511")?.title).toContain("перенесено с 9 мая");
  });

  it("валидирует идентификаторы категорий", () => {
    for (const cat of HOLIDAY_CATEGORIES) {
      expect(isHolidayCategoryId(cat.id)).toBe(true);
    }
    expect(isHolidayCategoryId("unknown")).toBe(false);
    expect(isHolidayCategoryId(undefined)).toBe(false);
  });
});
