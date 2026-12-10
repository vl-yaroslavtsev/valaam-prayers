/**
 * Оформление стихов Священного Писания и Псалтири:
 * - вынос номеров стихов на левое поле (.verse-gutter / .verse-num);
 * - буквица на 2 строки (.dropcap) для первого стиха чтения или каждого псалма;
 * - зачало ([Зач. 43] / [Заⷱ҇ 43]): рядом с буквицей выносится 2-строчной пилюлей
 *   на поле под номером стиха, а в остальных местах отображается пилюлей в тексте.
 */

const SOFT_HYPHEN_RE = /\u00AD/g;
const COMBINING_MARKS_RE = /\p{Mn}/gu;

const LEADING_ZACHALO_RE = /^\s*\[((?:Зач\.|Заⷱ[\p{Mn}]*\.?))\s*([^\]]+)\]\s*/iu;
const INLINE_ZACHALO_RE = /\[((?:Зач\.|Заⷱ[\p{Mn}]*\.?))\s*([^\]]+)\]/giu;
// Зачало в текстах Библии: `(Заⷱ҇̾а҃.)`, `(Заⷱ҇ п҃и.)`, `(Заⷱ҇.)`, `[Зач. 43]`, `(Зач. 43)`.
const BIBLE_LEADING_ZACHALO_RE =
  /^\s*[\[(]((?:Зач\.|Заⷱ[\p{Mn}]*))(?:\s*([^\]()]*?))?\.?[\])][\s\u00A0]*/iu;
const BIBLE_INLINE_ZACHALO_RE =
  /[\[(]((?:Зач\.|Заⷱ[\p{Mn}]*))(?:\s*([^\]()]*?))?\.?[\])]/giu;
// Арабские номера стихов («1», «10», «12а») и церковнославянские буквенные числа 1–199 («а҃», «а҃і», «к҃а», «рѻ҃ѕ»).
// Используется именно ЦСЯ «є» (5) и сотня «р» (100), чтобы титлованные слова (Дв҃дꙋ, Мл҃тва, Сн҃е, Ѻ҆́ч҃е) не совпадали.
const CS_UNITS = "[авгдєѕзиѳ]";
const CS_TEN = "[ії]";
const CS_TENS = "[клмнопчѯѻо]";
const CS_VERSE_NUM = `(?:р(?:${CS_UNITS}\u0483${CS_TEN}|${CS_TENS}\u0483${CS_UNITS}|\u0483(?:${CS_TENS}|${CS_TEN}|${CS_UNITS}))|${CS_UNITS}\u0483${CS_TEN}|${CS_TENS}\u0483${CS_UNITS}|(?:р|${CS_TENS}|${CS_TEN}|${CS_UNITS})\u0483)`;
const VERSE_NUM_TOKEN = `(?:\\d+[а-яА-Яa-zA-Z]?|${CS_VERSE_NUM})`;
const LEADING_VERSE_RE = new RegExp(`^\\s*(${VERSE_NUM_TOKEN})(?:[\\s\\u00A0]+)(.+)$`, "su");
const BARE_VERSE_RE = new RegExp(`^\\s*(${VERSE_NUM_TOKEN})\\s*$`, "u");
const HEADING_TAG_RE = /^H[1-6]$/;

const NON_PSALM_HEADING_RE =
  /(?:тропар|трист|окончан|ѡкончан|посемъ|после\s+ка[фѳ][иі][зс]м|по\s+\S+\s+ка[фѳ][иі][зс]м|ка[фѳ][иі][зс]м|молитвы\s+(?:перед|после)|псалтирь\s+на\s+всякую|чин\s+чтения)/iu;
const BARE_PRAYER_HEADING_RE =
  /^(?:молитва|млтва)(?:\s+(?:ко\s+.*|гднѧ|господн.*|стѣй.*|свят.*|прест.*|пресвят.*))?[.:]?$/iu;
const KATHISMA_PRAYER_HEADING_RE = /^(?:молитва|млтва)[.:]?$/iu;
const KATHISMA_PRAYER_INTRO_RE = /и\s+молитва[.:]?$/iu;
const AFTER_KATHISMA_RE = /(?:после|по\s+\S+)\s+ка[фѳ][иі][зс]м/iu;

const escapeHtml = (value: string): string =>
  value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

/**
 * Выделяет первую базовую букву для буквицы.
 * В NFC «Й» и «Ё» остаются едиными символами, а прилипшие ударения/придыхания (\p{Mn})
 * снимаются с самой буквицы, чтобы декоративные ЦСЯ-шрифты не рисовали смещённую диакритику.
 */
const extractLeadingDropcapFromText = (
  text: string
): { letter: string; rest: string } | null => {
  const leading = text.match(/^([\s\u00AD]*)([\p{L}])([\p{Mn}]*)/u);
  if (!leading) return null;

  const [fullMatch, prefix, baseChar, marks] = leading;
  const normalized = (baseChar + marks).normalize("NFC");
  const chars = Array.from(normalized);
  const letter = chars[0];
  if (!letter || !/\p{L}/u.test(letter)) return null;

  const rest = text.slice(fullMatch.length);
  return { letter, rest: prefix ? `${prefix.replace(/^\s+/, "")}${rest}` : rest };
};

/**
 * Оборачивает первую букву HTML-строки стиха (поддерживает ведущий <em>) в <span class="dropcap">.
 * Если стих начинается с вводной скобки («(И)», «[Когда…]»), буквица не ставится.
 */
const applyDropcapToVerseHtml = (html: string): { html: string; applied: boolean } => {
  const emMatch = html.match(/^(\s*)<em>([\s\S]*?)<\/em>([\s\S]*)$/i);
  if (emMatch) {
    const [, , emInner, afterEm] = emMatch;
    const extracted = extractLeadingDropcapFromText(emInner);
    if (!extracted) return { html, applied: false };
    const emTail = extracted.rest ? `<em>${extracted.rest}</em>` : "";
    return {
      html: `<span class="dropcap">${extracted.letter}</span>${emTail}${afterEm}`,
      applied: true,
    };
  }

  const extracted = extractLeadingDropcapFromText(html);
  if (!extracted) return { html, applied: false };
  return {
    html: `<span class="dropcap">${extracted.letter}</span>${extracted.rest}`,
    applied: true,
  };
};

const replaceInlineZachalo = (html: string): string =>
  html.replace(INLINE_ZACHALO_RE, (_match, label: string, num: string) => {
    const cleanLabel = label.trim();
    const cleanNum = num.trim();
    return `<span class="verse-zachalo-pill">${cleanLabel} ${cleanNum}</span>`;
  });

export interface CalendarVerseInput {
  chapter?: string;
  verse: string;
  rawText: string;
}

/**
 * Форматирует список стихов календарного чтения Священного Писания.
 * Первый стих получает буквицу и (если начинается с зачала) 2-строчную пилюлю на поле;
 * остальные стихи получают вынесенный на поле номер и инлайн-пилюлю для зачал в тексте.
 * Если чтение охватывает несколько глав, на первом стихе каждой главы пишется `глава:стих`
 * и расширяется левое поле (.verse-has-chapter).
 */
export function formatCalendarReadingVerses(verses: readonly CalendarVerseInput[]): string {
  if (verses.length === 0) return "";

  const firstRaw = verses[0].rawText;
  const leadingZachaloMatch = LEADING_ZACHALO_RE.exec(firstRaw);
  const leadingZachalo = leadingZachaloMatch
    ? {
        label: leadingZachaloMatch[1].trim(),
        num: leadingZachaloMatch[2].trim(),
      }
    : null;

  const distinctChapters = new Set(verses.map((v) => v.chapter).filter(Boolean));
  const hasMultipleChapters = distinctChapters.size > 1;
  const gutterModifiers = [
    leadingZachalo !== null ? "verse-has-zachalo" : "",
    hasMultipleChapters ? "verse-has-chapter" : "",
  ]
    .filter(Boolean)
    .join(" ");
  const gutterClassSuffix = gutterModifiers ? ` ${gutterModifiers}` : "";

  const rendered: string[] = [];
  let prevChapter: string | undefined;

  for (let index = 0; index < verses.length; index += 1) {
    const { chapter, verse, rawText } = verses[index];
    const isFirst = index === 0;
    const showChapter = hasMultipleChapters && !!chapter && chapter !== prevChapter;
    if (chapter) {
      prevChapter = chapter;
    }
    const verseLabel = showChapter ? `${chapter}:${verse}` : verse;

    let bodyRaw = rawText;
    if (isFirst && leadingZachaloMatch) {
      bodyRaw = bodyRaw.slice(leadingZachaloMatch[0].length);
    }

    let bodyHtml = escapeHtml(bodyRaw).replace(/_([^_]+)_/g, "<em>$1</em>");
    bodyHtml = replaceInlineZachalo(bodyHtml);

    let firstModifier = "";
    if (isFirst) {
      const dropcapResult = applyDropcapToVerseHtml(bodyHtml);
      bodyHtml = dropcapResult.html;
      if (dropcapResult.applied) {
        firstModifier = " verse-first";
      }
    }

    const zachaloStack =
      isFirst && leadingZachalo
        ? `<span class="verse-zachalo-stack"><span>${escapeHtml(leadingZachalo.label)} </span><span>${escapeHtml(leadingZachalo.num)}</span></span>`
        : "";

    rendered.push(
      `<p class="verse${firstModifier}${gutterClassSuffix}"><span class="verse-gutter"><span class="verse-num">${escapeHtml(verseLabel)}</span>${zachaloStack}</span> ${bodyHtml}</p>`
    );
  }

  return rendered.join("\n");
}

const normalizeHeadingText = (el: Element): string =>
  (el.textContent || "")
    .replace(SOFT_HYPHEN_RE, "")
    .replace(COMBINING_MARKS_RE, "")
    .replace(/\s+/g, " ")
    .trim();

const isPsalmHeading = (el: Element): boolean => {
  const text = normalizeHeadingText(el);
  if (!text) return false;
  if (NON_PSALM_HEADING_RE.test(text)) return false;
  if (BARE_PRAYER_HEADING_RE.test(text)) return false;
  return true;
};

/**
 * Проверяет, состоит ли абзац целиком из киновари (<strong> / <b>), например
 * надписание псалма `<p><strong>1 Псалом Давида...</strong></p>`.
 * Абзац вида `<p><strong>Б</strong>л҃гослове́нъ...</p>` киноварным не считается.
 */
const isKinovarOnlyParagraph = (paragraph: Element): boolean => {
  let hasContent = false;

  const walk = (node: Node, insideKinovar: boolean): boolean => {
    if (node.nodeType === Node.TEXT_NODE) {
      const text = (node.textContent || "").replace(SOFT_HYPHEN_RE, "").trim();
      if (!text) return true;
      hasContent = true;
      return insideKinovar;
    }
    if (node.nodeType !== Node.ELEMENT_NODE) return true;

    const el = node as Element;
    const tag = el.tagName;
    const nextInside = insideKinovar || tag === "STRONG" || tag === "B";
    for (const child of Array.from(el.childNodes)) {
      if (!walk(child, nextInside)) return false;
    }
    return true;
  };

  return walk(paragraph, false) && hasContent;
};

const findFirstNonEmptyTextNode = (root: Node): Text | null => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  while (node) {
    if (node.data.replace(SOFT_HYPHEN_RE, "").trim().length > 0) {
      return node;
    }
    node = walker.nextNode() as Text | null;
  }
  return null;
};

const isInsideInlineTag = (node: Node, stopAt: Element, tags: Set<string>): Element | null => {
  let current: Element | null = node.parentElement;
  while (current && current !== stopAt) {
    if (tags.has(current.tagName)) return current;
    current = current.parentElement;
  }
  return null;
};

const findNextNonEmptyTextNode = (root: Node, afterNode: Node): Text | null => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  let passedAfter = false;

  while (node) {
    if (!passedAfter) {
      if (node === afterNode || afterNode.contains(node)) {
        node = walker.nextNode() as Text | null;
        continue;
      }
      if ((afterNode.compareDocumentPosition(node) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0) {
        passedAfter = true;
      } else {
        node = walker.nextNode() as Text | null;
        continue;
      }
    }
    if (node.data.replace(SOFT_HYPHEN_RE, "").trim().length > 0) {
      return node;
    }
    node = walker.nextNode() as Text | null;
  }
  return null;
};

/**
 * Извлекает ведущий номер стиха (арабский или церковнославянский) из абзаца или примечания Псалтири.
 * Поддерживает три формата:
 * 1) `<p>9 Текст…</p>` / `<h3>а҃ Въ коне́цъ…</h3>` (обычный текст);
 * 2) `<p><strong>10</strong> Текст…</p>` / `<p><strong>а҃</strong> <strong>Б</strong>л҃же́нъ…</p>` (отдельный тег <strong> вокруг номера);
 * 3) `<p><strong>1 Псалом Давида…</strong></p>` (примечание-киноварь с номером, при allowInsideKinovar).
 */
const extractLeadingVerse = (
  block: Element,
  allowInsideKinovar: boolean = false
): string | null => {
  const firstText = findFirstNonEmptyTextNode(block);
  if (!firstText) return null;

  const kinovarParent = isInsideInlineTag(firstText, block, new Set(["STRONG", "B"]));
  if (kinovarParent) {
    // Отдельный `<strong>10</strong> Текст…` или `<strong>а҃</strong> <strong>Б</strong>л҃же́нъ…` — номер стиха вынесен в тег целиком
    const bareInTag = BARE_VERSE_RE.exec(kinovarParent.textContent || "");
    if (bareInTag) {
      const nextText = findNextNonEmptyTextNode(block, kinovarParent);
      if (!nextText) return null;
      let trailing = kinovarParent.nextSibling;
      while (
        trailing &&
        trailing.nodeType === Node.TEXT_NODE &&
        /^[\s\u00A0]+$/.test(trailing.textContent || "")
      ) {
        const toRemove = trailing;
        trailing = trailing.nextSibling;
        toRemove.remove();
      }
      kinovarParent.remove();
      nextText.data = nextText.data.replace(/^[\s\u00A0]+/, "");
      return bareInTag[1];
    }

    if (!allowInsideKinovar) return null;

    const matchInTag = LEADING_VERSE_RE.exec(firstText.data);
    if (!matchInTag) return null;
    firstText.data = matchInTag[2];
    return matchInTag[1];
  }

  const match = LEADING_VERSE_RE.exec(firstText.data);
  if (match) {
    firstText.data = match[2];
    return match[1];
  }

  // Случай `<p>10 <em>Слово</em>…</p>`, когда после номера сразу идёт инлайн-тег
  const bareMatch = BARE_VERSE_RE.exec(firstText.data);
  if (bareMatch && /[\s\u00A0]$/.test(firstText.data)) {
    const nextText = findNextNonEmptyTextNode(block, firstText);
    if (nextText) {
      firstText.data = "";
      return bareMatch[1];
    }
  }

  return null;
};

const attachVerseGutter = (block: Element, verseNum: string): HTMLSpanElement => {
  block.classList.add("verse");
  const gutter = document.createElement("span");
  gutter.className = "verse-gutter";
  const numEl = document.createElement("span");
  numEl.className = "verse-num";
  numEl.textContent = verseNum;
  gutter.appendChild(numEl);

  block.insertBefore(document.createTextNode(" "), block.firstChild);
  block.insertBefore(gutter, block.firstChild);
  return gutter;
};

const insertDropcapInParagraph = (paragraph: Element, afterNode: Node | null): boolean => {
  let textNode: Text | null = null;
  const walker = document.createTreeWalker(paragraph, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  let passedAfter = afterNode === null;

  while (node) {
    if (!passedAfter) {
      if (afterNode && (node === afterNode || afterNode.contains(node))) {
        node = walker.nextNode() as Text | null;
        continue;
      }
      passedAfter = true;
    }
    if (node.data.replace(SOFT_HYPHEN_RE, "").trim().length > 0) {
      textNode = node;
      break;
    }
    node = walker.nextNode() as Text | null;
  }

  if (!textNode) return false;

  const extracted = extractLeadingDropcapFromText(textNode.data);
  if (!extracted) return false;

  const dropcap = document.createElement("span");
  dropcap.className = "dropcap";
  dropcap.textContent = extracted.letter;

  // В ЦСЯ Псалтири первая буква стиха часто обёрнута в `<strong>Б</strong>л҃гослове́нъ`:
  // заменяем этот <strong> на <span class="dropcap">, чтобы не плодить лишний тег.
  const kinovarParent = isInsideInlineTag(textNode, paragraph, new Set(["STRONG", "B"]));
  if (kinovarParent && kinovarParent.parentNode) {
    textNode.data = extracted.rest;
    kinovarParent.parentNode.insertBefore(dropcap, kinovarParent);
    if (!kinovarParent.textContent) {
      kinovarParent.remove();
    }
    return true;
  }

  const emParent = isInsideInlineTag(textNode, paragraph, new Set(["EM", "I"]));
  if (emParent && emParent.parentNode) {
    textNode.data = extracted.rest;
    emParent.parentNode.insertBefore(dropcap, emParent);
    if (!emParent.textContent) {
      emParent.remove();
    }
    return true;
  }

  textNode.data = extracted.rest;
  textNode.parentNode?.insertBefore(dropcap, textNode);
  return true;
};

/**
 * Форматирует HTML текстов Псалтири (раздел 914):
 * - после каждого заголовка псалма пропускает заголовки и абзацы целиком в киновари (<strong>),
 *   вынося их номер стиха на поле, если он есть;
 * - выносит номера стихов на поле (.verse-gutter / .verse-num);
 * - первому обычному стиху каждого псалма и молитве в конце кафизмы ставит буквицу (.dropcap);
 * - если в тексте есть пронумерованные стихи, выравнивает все абзацы по одной левой оси (.verse-margin).
 */
export function formatPsalterHtml(html: string): string {
  if (!html || typeof document === "undefined") return html;

  const root = document.createElement("div");
  root.innerHTML = html;

  let inPsalm = false;
  let waitingFirstVerse = false;
  let waitingPrayerDropcap = false;
  let hasNumberedVerses = false;

  for (const child of Array.from(root.children)) {
    if (HEADING_TAG_RE.test(child.tagName)) {
      // Подзаголовок-примечание после названия псалма с ведущим номером стиха (например, `<h3>1 Псалом Давида…</h3>` или `<h3>а҃ Въ коне́цъ…</h3>`)
      if (waitingFirstVerse && child.tagName !== "H1") {
        const headingVerseNum = extractLeadingVerse(child, true);
        if (headingVerseNum !== null) {
          attachVerseGutter(child, headingVerseNum);
          child.classList.add("verse-rubric");
          hasNumberedVerses = true;
          continue;
        }
      }

      const normalizedHeading = normalizeHeadingText(child);
      if (KATHISMA_PRAYER_HEADING_RE.test(normalizedHeading)) {
        // Заголовок `<h2>Мл҃тва</h2>` в конце ЦСЯ-кафизмы → следующий абзац получает буквицу
        inPsalm = false;
        waitingFirstVerse = false;
        waitingPrayerDropcap = true;
        continue;
      }

      waitingPrayerDropcap = false;
      if (isPsalmHeading(child)) {
        inPsalm = true;
        waitingFirstVerse = true;
      } else {
        inPsalm = false;
        waitingFirstVerse = false;
      }
      continue;
    }

    if (child.tagName !== "P") continue;

    if (waitingPrayerDropcap) {
      if (isKinovarOnlyParagraph(child)) continue;
      if (insertDropcapInParagraph(child, null)) {
        child.classList.add("psalm-first");
      }
      waitingPrayerDropcap = false;
      continue;
    }

    if (!inPsalm) {
      // В русском и гражданском ЦСЯ перед молитвой в конце кафизмы идёт `<p>Господи, помилуй (40) и молитва:</p>`
      if (KATHISMA_PRAYER_INTRO_RE.test(normalizeHeadingText(child))) {
        waitingPrayerDropcap = true;
      }
      continue;
    }

    if (isKinovarOnlyParagraph(child)) {
      if (AFTER_KATHISMA_RE.test(normalizeHeadingText(child))) {
        inPsalm = false;
        waitingFirstVerse = false;
        continue;
      }
      // Надписание псалма в киновари тоже может начинаться с номера стиха (`<p><strong>1 Псалом Давида…</strong></p>`):
      // выносим номер на поля, а буквицу оставляем на первый стих без разметки.
      const rubricVerseNum = extractLeadingVerse(child, true);
      if (rubricVerseNum !== null) {
        attachVerseGutter(child, rubricVerseNum);
        child.classList.add("verse-rubric");
        hasNumberedVerses = true;
      }
      continue;
    }

    const verseNum = extractLeadingVerse(child);

    if (verseNum !== null) {
      hasNumberedVerses = true;
      const gutter = attachVerseGutter(child, verseNum);

      if (waitingFirstVerse) {
        if (insertDropcapInParagraph(child, gutter)) {
          child.classList.add("verse-first");
          waitingFirstVerse = false;
        }
      }
      continue;
    }

    // Псалмы без цифр стихов (например, 151-й в ЦСЯ): ставим буквицу на первый стих без выносного поля.
    if (waitingFirstVerse) {
      if (insertDropcapInParagraph(child, null)) {
        child.classList.add("psalm-first");
        waitingFirstVerse = false;
      }
    }
  }

  // Выравниваем все абзацы Псалтири (включая «Слава», тропари и молитву) по одной левой оси со стихами
  if (hasNumberedVerses) {
    for (const child of Array.from(root.children)) {
      if (child.tagName === "P") {
        child.classList.add("verse-margin");
      }
    }
  }

  return root.innerHTML;
}

const normalizeBibleZachalo = (
  rawLabel: string,
  rawNum: string | undefined
): { label: string; num: string } => {
  // В ЦСЯ Библии после «Заⷱ҇» часто стоит вертикальная тильда U+033E («̾») прямо перед числом: `(Заⷱ҇̾а҃.)`.
  const label = rawLabel.replace(/\u033E+$/, "").trim();
  const num = (rawNum || "").replace(/\.+$/, "").trim();
  return { label, num };
};

const extractLeadingBibleZachalo = (
  block: Element,
  afterNode: Node | null
): { label: string; num: string } | null => {
  const textNode = afterNode
    ? findNextNonEmptyTextNode(block, afterNode)
    : findFirstNonEmptyTextNode(block);
  if (!textNode) return null;

  const match = BIBLE_LEADING_ZACHALO_RE.exec(textNode.data);
  if (!match) return null;

  textNode.data = textNode.data.slice(match[0].length);
  if (!textNode.data) {
    const parent = textNode.parentElement;
    if (parent && parent !== block && (parent.tagName === "STRONG" || parent.tagName === "B") && !parent.textContent) {
      parent.remove();
    }
  }
  return normalizeBibleZachalo(match[1], match[2]);
};

const appendZachaloStack = (gutter: HTMLElement, zachalo: { label: string; num: string }): void => {
  const stack = document.createElement("span");
  stack.className = "verse-zachalo-stack";

  const labelEl = document.createElement("span");
  labelEl.textContent = zachalo.num ? `${zachalo.label} ` : zachalo.label;
  stack.appendChild(labelEl);

  if (zachalo.num) {
    const numEl = document.createElement("span");
    numEl.textContent = zachalo.num;
    stack.appendChild(numEl);
  }

  gutter.appendChild(stack);
};

const replaceInlineBibleZachalos = (block: Element, gutter: Node | null): void => {
  const textNodes: Text[] = [];
  const walker = document.createTreeWalker(block, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  while (node) {
    if (!gutter || (!gutter.contains(node) && node !== gutter)) {
      if (BIBLE_INLINE_ZACHALO_RE.test(node.data)) {
        textNodes.push(node);
      }
      BIBLE_INLINE_ZACHALO_RE.lastIndex = 0;
    }
    node = walker.nextNode() as Text | null;
  }

  for (const textNode of textNodes) {
    const data = textNode.data;
    const frag = document.createDocumentFragment();
    let lastIndex = 0;
    BIBLE_INLINE_ZACHALO_RE.lastIndex = 0;
    let match = BIBLE_INLINE_ZACHALO_RE.exec(data);

    while (match) {
      if (match.index > lastIndex) {
        frag.appendChild(document.createTextNode(data.slice(lastIndex, match.index)));
      }
      const { label, num } = normalizeBibleZachalo(match[1], match[2]);
      const pill = document.createElement("span");
      pill.className = "verse-zachalo-pill";
      pill.textContent = num ? `${label} ${num}` : label;
      frag.appendChild(pill);
      lastIndex = match.index + match[0].length;
      match = BIBLE_INLINE_ZACHALO_RE.exec(data);
    }

    if (lastIndex < data.length) {
      frag.appendChild(document.createTextNode(data.slice(lastIndex)));
    }
    textNode.parentNode?.replaceChild(frag, textNode);
  }
};

/**
 * Форматирует HTML текстов Библии (раздел 1078) на всех трёх языках (ЦСЯ, гражданский, русский)
 * как для отдельной главы, так и для составного раздела из нескольких книг/глав:
 * - выносит номера стихов (арабские и церковнославянские) на левое поле (.verse-gutter / .verse-num);
 * - ставит буквицу (.dropcap) на первый пронумерованный стих каждой главы;
 * - ведущее зачало в начале главы выносит 2-строчной пилюлей на поле (.verse-zachalo-stack),
 *   а остальные зачала оформляет инлайн-пилюлей (.verse-zachalo-pill);
 * - выравнивает все абзацы главы по одной левой оси (.verse-margin / .verse-has-zachalo).
 */
export function formatBibleHtml(html: string): string {
  if (!html || typeof document === "undefined") return html;

  const root = document.createElement("div");
  root.innerHTML = html;

  let waitingFirstVerse = true;
  let chapterParagraphs: Element[] = [];
  let chapterHasNumberedVerses = false;
  let chapterHasLeadingZachalo = false;

  const flushChapter = () => {
    if (chapterHasNumberedVerses) {
      for (const p of chapterParagraphs) {
        p.classList.add("verse-margin");
        if (chapterHasLeadingZachalo) {
          p.classList.add("verse-has-zachalo");
        }
      }
    }
    chapterParagraphs = [];
    chapterHasNumberedVerses = false;
    chapterHasLeadingZachalo = false;
  };

  for (const child of Array.from(root.children)) {
    if (HEADING_TAG_RE.test(child.tagName)) {
      flushChapter();
      waitingFirstVerse = true;
      continue;
    }

    if (child.tagName !== "P") continue;
    chapterParagraphs.push(child);

    const verseNum = extractLeadingVerse(child, true);
    if (verseNum === null) {
      replaceInlineBibleZachalos(child, null);
      continue;
    }

    chapterHasNumberedVerses = true;
    const gutter = attachVerseGutter(child, verseNum);

    if (waitingFirstVerse) {
      const leadingZachalo = extractLeadingBibleZachalo(child, gutter);
      if (leadingZachalo) {
        appendZachaloStack(gutter, leadingZachalo);
        chapterHasLeadingZachalo = true;
      }
      replaceInlineBibleZachalos(child, gutter);
      if (insertDropcapInParagraph(child, gutter)) {
        child.classList.add("verse-first");
      }
      waitingFirstVerse = false;
    } else {
      replaceInlineBibleZachalos(child, gutter);
    }
  }

  flushChapter();

  return root.innerHTML;
}
