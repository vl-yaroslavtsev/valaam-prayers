import { afterEach, describe, expect, it, vi } from "vitest";
import "@/css/reading-text.less";
import { ensureReadingFontsLoaded } from "./textPagination";

describe("ensureReadingFontsLoaded", () => {
  const originalFonts = Object.getOwnPropertyDescriptor(document, "fonts");

  afterEach(() => {
    document.body.innerHTML = "";
    if (originalFonts) {
      Object.defineProperty(document, "fonts", originalFonts);
    } else {
      delete (document as unknown as Record<string, unknown>).fonts;
    }
  });

  function mockFonts() {
    const load = vi.fn().mockResolvedValue([]);
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { load, ready: Promise.resolve() },
    });
    return load;
  }

  it("загружает шрифт буквицы Chekhovskoy и начертания заголовков/курсива для русского текста", async () => {
    const load = mockFonts();
    const html =
      '<h2>Глава 2</h2><p class="verse verse-first"><span class="dropcap">П</span>ри <em>наступлении</em></p>';

    await ensureReadingFontsLoaded(html, "text-page reading-text prayer-text lang-ru");

    const specs = load.mock.calls.map(([spec]) => String(spec));
    expect(specs.some((s) => s.includes("Chekhovskoy"))).toBe(true);
    expect(specs.some((s) => s.startsWith("normal 700 "))).toBe(true);
    expect(specs.some((s) => s.startsWith("italic "))).toBe(true);
    expect(document.body.children.length).toBe(0);
  });

  it("загружает Indiction Unicode для буквицы на церковнославянском", async () => {
    const load = mockFonts();
    const html = '<p class="verse verse-first"><span class="dropcap">Б</span>л҃гослове́нъ</p>';

    await ensureReadingFontsLoaded(html, "text-page reading-text prayer-text lang-cs");

    const specs = load.mock.calls.map(([spec]) => String(spec));
    expect(specs.some((s) => s.includes("Indiction Unicode"))).toBe(true);
    expect(specs.some((s) => s.includes("Chekhovskoy"))).toBe(false);
  });

  it("не грузит шрифт буквицы, если в HTML нет .dropcap", async () => {
    const load = mockFonts();
    await ensureReadingFontsLoaded("<p>Обычный текст</p>", "text-page reading-text prayer-text lang-ru");

    const specs = load.mock.calls.map(([spec]) => String(spec));
    expect(specs.some((s) => s.includes("Chekhovskoy"))).toBe(false);
    expect(specs.some((s) => s.startsWith("normal 700 "))).toBe(false);
    expect(specs.some((s) => s.startsWith("italic "))).toBe(false);
  });

  it("загружает полужирное и полужирное курсивное начертание для strong/em в указаниях", async () => {
    const load = mockFonts();
    const html = "<p><strong><em>Примечание.</em></strong> Текст указаний.</p>";

    await ensureReadingFontsLoaded(html, "text-page reading-text theme-grey");

    const specs = load.mock.calls.map(([spec]) => String(spec));
    expect(specs.some((s) => s.startsWith("normal 700 "))).toBe(true);
    expect(specs.some((s) => s.startsWith("italic ") && !s.startsWith("italic 700 "))).toBe(true);
    expect(specs.some((s) => s.startsWith("italic 700 "))).toBe(true);
  });
});
