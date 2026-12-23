import { describe, expect, it } from "vitest";
import {
  alignSearchAnchors,
  buildPageSentenceIndex,
  highlightPageHtml,
  normalizeSearchContext,
  searchInSentenceIndex,
  searchMatchContext,
  type SearchMatch,
} from "./textSearch";

const match = (snippet: string, matchStart: number, matchLength: number): SearchMatch => ({
  id: 0,
  page: 1,
  ordinalOnPage: 0,
  snippet,
  matchStart,
  matchLength,
});

describe("normalizeSearchContext", () => {
  it("схлопывает пробелы, мягкие переносы и дефис разрыва колонки", () => {
    expect(normalizeSearchContext("Бла\u00ADгосло-вение   Господи")).toBe("благословение господи");
  });
});

describe("searchMatchContext", () => {
  it("берёт окружение совпадения без служебного многоточия", () => {
    const snippet = "…помози рабу твоему и спаси его…";
    const word = "рабу";
    const start = snippet.indexOf(word);
    expect(searchMatchContext(match(snippet, start, word.length))).toBe(
      normalizeSearchContext("помози рабу твоему и спаси его"),
    );
  });
});

describe("alignSearchAnchors", () => {
  it("связывает совпадения по окружающему тексту, даже если их поровну", () => {
    const first = "альфа господи помилуй бета";
    const second = "гамма господи помилуй дельта";
    expect(
      alignSearchAnchors(
        [first, second],
        [`xx ${first} yy`, `zz ${second} ww`],
      ),
    ).toEqual([0, 1]);
  });

  it("не цепляет чужой контекст", () => {
    expect(
      alignSearchAnchors(
        ["альфа господи помилуй бета", "гамма господи помилуй дельта"],
        ["совсем другой текст вокруг", "ещё один посторонний фрагмент"],
      ),
    ).toEqual([-1, -1]);
  });

  it("пропускает лишнюю подсветку между одинаковыми фразами", () => {
    const phrase = "господи помилуй мя раба твоего";
    expect(
      alignSearchAnchors(
        [phrase, phrase],
        [`xx ${phrase} yy`, "совсем другое слово в этом месте текста", `zz ${phrase} ww`],
      ),
    ).toEqual([0, 2]);
  });

  it("короткий контекст сдвигает курсор на одну подсветку", () => {
    expect(alignSearchAnchors(["аминь.", "аминь."], ["a", "b", "c"])).toEqual([0, 1]);
  });
});

describe("highlightPageHtml", () => {
  it("подсвечивает слово, начинающееся с буквицы (.dropcap), и помечает обе части активными", () => {
    const html =
      '<p class="verse verse-first verse-margin"><span class="verse-gutter"><span class="verse-num">1</span></span> <span class="dropcap">Н</span>адеющиеся на Господа яко гора Сион</p>';

    const index = buildPageSentenceIndex([html]);
    const matches = searchInSentenceIndex(index, "Надеющиеся");
    expect(matches).toHaveLength(1);
    expect(matches[0].ordinalOnPage).toBe(0);

    const highlighted = highlightPageHtml(html, "Надеющиеся", matches[0].ordinalOnPage);
    expect(highlighted).toBe(
      '<p class="verse verse-first verse-margin"><span class="verse-gutter"><span class="verse-num">1</span></span> <span class="dropcap"><mark class="search-highlight search-highlight-active">Н</mark></span><mark class="search-highlight search-highlight-active">адеющиеся</mark> на Господа яко гора Сион</p>',
    );
  });

  it("сохраняет нумерацию activeOrdinalOnPage, когда на странице есть совпадение с буквицей и обычное", () => {
    const html =
      '<p class="verse verse-first"><span class="dropcap">Н</span>адеющиеся на Господа</p>' +
      '<p class="verse">И надеющиеся на милость Его</p>';

    const index = buildPageSentenceIndex([html]);
    const matches = searchInSentenceIndex(index, "надеющиеся");
    expect(matches).toHaveLength(2);
    expect(matches.map((m) => m.ordinalOnPage)).toEqual([0, 1]);

    const firstActive = document.createElement("div");
    firstActive.innerHTML = highlightPageHtml(html, "надеющиеся", 0);
    expect(
      Array.from(firstActive.querySelectorAll("mark.search-highlight-active")).map((el) => el.textContent),
    ).toEqual(["Н", "адеющиеся"]);
    expect(
      Array.from(firstActive.querySelectorAll("mark.search-highlight:not(.search-highlight-active)")).map((el) => el.textContent),
    ).toEqual(["надеющиеся"]);

    const secondActive = document.createElement("div");
    secondActive.innerHTML = highlightPageHtml(html, "надеющиеся", 1);
    expect(
      Array.from(secondActive.querySelectorAll("mark.search-highlight-active")).map((el) => el.textContent),
    ).toEqual(["надеющиеся"]);
    expect(
      Array.from(secondActive.querySelectorAll("mark.search-highlight:not(.search-highlight-active)")).map((el) => el.textContent),
    ).toEqual(["Н", "адеющиеся"]);
  });

  it("подсвечивает слово с киноварной первой буквой (<strong>) и мягкими переносами", () => {
    const html = "<p><strong>Б</strong>ла\u00ADгослове\u0301нъ мужъ</p>";
    const highlighted = highlightPageHtml(html, "благословен", 0);
    expect(highlighted).toBe(
      '<p><strong><mark class="search-highlight search-highlight-active">Б</mark></strong><mark class="search-highlight search-highlight-active">ла\u00ADгослове\u0301н</mark>ъ мужъ</p>',
    );
  });

  it("не склеивает совпадения через границу разных абзацев", () => {
    const html = "<p>Слово</p><p>Божие</p>";
    expect(highlightPageHtml(html, "СловоБожие", 0)).toBe(html);
  });
});
