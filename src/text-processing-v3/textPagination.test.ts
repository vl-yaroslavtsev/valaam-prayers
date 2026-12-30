import { afterEach, describe, expect, it, vi } from "vitest";
import "@/css/reading-text.less";
import { ensureReadingFontsLoaded, paginateText } from "./textPagination";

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

describe("paginateText — церковнославянская диакритика", () => {
  const PAGE_WIDTH = 360;
  const PAGE_HEIGHT = 640;
  const CONTENT_LEFT = -100000;

  const makeRect = (left: number, width: number, height = 24): DOMRect =>
    ({
      x: left,
      y: 0,
      left,
      top: 0,
      right: left + width,
      bottom: height,
      width,
      height,
      toJSON: () => ({}),
    }) as DOMRect;

  const makeContainer = (): HTMLElement => {
    const el = document.createElement("div");
    Object.defineProperty(el, "clientWidth", { configurable: true, value: PAGE_WIDTH });
    Object.defineProperty(el, "clientHeight", { configurable: true, value: PAGE_HEIGHT });
    return el;
  };

  const originalGetClientRects = Object.getOwnPropertyDescriptor(
    Range.prototype,
    "getClientRects"
  );

  const mockRangeClientRects = (fn: (this: Range) => DOMRect[]): void => {
    Object.defineProperty(Range.prototype, "getClientRects", {
      configurable: true,
      writable: true,
      value: fn,
    });
  };

  afterEach(() => {
    vi.restoreAllMocks();
    if (originalGetClientRects) {
      Object.defineProperty(Range.prototype, "getClientRects", originalGetClientRects);
    } else {
      delete (Range.prototype as unknown as Record<string, unknown>).getClientRects;
    }
    document.body.innerHTML = "";
  });

  const getColumnGeometry = (): { contentLeft: number; stride: number } => {
    const probe = document.createElement("div");
    document.body.appendChild(probe);
    const style = window.getComputedStyle(probe);
    const borderL = parseFloat(style.borderLeftWidth) || 0;
    const borderR = parseFloat(style.borderRightWidth) || 0;
    const padL = parseFloat(style.paddingLeft) || 0;
    const padR = parseFloat(style.paddingRight) || 0;
    probe.remove();
    return {
      contentLeft: CONTENT_LEFT + borderL + padL,
      stride: PAGE_WIDTH - borderL - borderR - padL - padR,
    };
  };

  it("не отрывает ударение на правом краю строки перед сноской и не рвёт страницу", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() =>
      makeRect(CONTENT_LEFT, PAGE_WIDTH, PAGE_HEIGHT)
    );
    const { contentLeft, stride } = getColumnGeometry();
    let rectCalls = 0;
    // Имитация WebKit: одиночный combining mark на правом краю выровненной строки
    // получает zero-width rect ровно на границе следующей колонки (contentLeft + stride).
    mockRangeClientRects(function (this: Range) {
      rectCalls += 1;
      const text = this.toString();
      if (text.length === 1 && /\p{M}/u.test(text)) {
        return [makeRect(contentLeft + stride, 0)];
      }
      return [makeRect(contentLeft + stride - 14, 14)];
    });

    const html =
      '<p>сꙋ́щꙋю бц\u2DE3ꙋ тѧ\u0300 <span class="fn-word">ве\u00ADли\u00ADча́емъ<span class="badge fn-badge">2</span></span>.</p><p>Сла́ва ѻц҃ꙋ̀.</p>';
    const result = await paginateText(html, makeContainer());

    expect(rectCalls).toBeGreaterThan(0);
    expect(result.pages).toHaveLength(1);
    expect(result.pages[0]).toContain("тѧ\u0300");
    expect(result.pages[0]).not.toContain("тѧ-");
  });

  it("не переносит придыхание на следующую страницу, отрывая его от буквы «и»", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() =>
      makeRect(CONTENT_LEFT, PAGE_WIDTH, PAGE_HEIGHT)
    );
    const { contentLeft, stride } = getColumnGeometry();
    mockRangeClientRects(function (this: Range) {
      const text = this.toString();
      if (text.length === 1 && /\p{M}/u.test(text)) {
        return [makeRect(contentLeft + stride, 0)];
      }
      const nodeText = this.startContainer.textContent || "";
      const splitAt = nodeText.indexOf("всѧ");
      const inNextColumn = splitAt !== -1 && this.startOffset >= splitAt;
      const left = inNextColumn
        ? contentLeft + stride + 10
        : contentLeft + stride - 12;
      return [makeRect(left, 12)];
    });

    const html = "<p>сотвори́тель, и\u0486 всѧ́комꙋ бл҃гꙋ</p>";
    const result = await paginateText(html, makeContainer());

    expect(result.pages).toHaveLength(2);
    expect(result.pages[0]).toContain("и\u0486");
    expect(result.pages[0]).not.toContain("и-");
    expect(result.pages[1]).not.toMatch(/^<p[^>]*>\s*\u0486/);
    expect(result.pages[1]).toContain("всѧ́комꙋ");
  });

  it("сохраняет ударную букву целиком после мягкого переноса на границе колонок", async () => {
    vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(() =>
      makeRect(CONTENT_LEFT, PAGE_WIDTH, PAGE_HEIGHT)
    );
    const { contentLeft, stride } = getColumnGeometry();
    mockRangeClientRects(function (this: Range) {
      const nodeText = this.startContainer.textContent || "";
      const shyIdx = nodeText.indexOf("\u00AD");
      // Буква сразу после мягкого переноса (и\u0301) в WebKit часто даёт rect в первой колонке,
      // а следующая за ней буква (м) — уже во второй.
      const afterClusterStart = shyIdx + 3; // после \u00AD + и + \u0301
      const inNextColumn = shyIdx !== -1 && this.startOffset >= afterClusterStart;
      const left = inNextColumn
        ? contentLeft + stride + 10
        : contentLeft + stride - 12;
      return [makeRect(left, 12)];
    });

    const html = "<p>по\u00ADи\u0301мъ</p>";
    const result = await paginateText(html, makeContainer());

    expect(result.pages).toHaveLength(2);
    expect(result.pages[0]).toContain("по-");
    expect(result.pages[1]).toContain("и\u0301мъ");
    expect(result.pages[1]).not.toMatch(/^<p[^>]*>\s*\u0301/);
  });
});
