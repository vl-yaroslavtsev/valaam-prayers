/**
 * Сноски и якоря внутри текста читалки.
 * Метки сносок приходят как <sup class="fn-ref" data-fn="1"><a href="#fn-1" ...>1</a></sup>,
 * тексты сносок — в конце блока в <section data-footnotes><ol><li data-fn="1">...</li></ol></section>,
 * переходы по тексту — как <a href="#v-a"> на пустой <a id="v-a"></a>.
 */

export type TextAction =
  | { type: "footnote"; id: string }
  | { type: "anchor"; id: string };

export interface PreparedReadingHtml {
  html: string;
  footnotes: Record<string, string>;
}

const BLOCK_TAGS = new Set(["P", "H1", "H2", "H3", "H4", "H5", "H6", "BLOCKQUOTE", "LI", "DIV"]);
const WORD_JOINER = "\u2060";
const ANNOTATION_HINT_RE = /(?:data-footnotes|fn-ref|\sid=)/i;
const EXTERNAL_HREF_RE = /^(https?:|mailto:|tel:)/i;
const HTTP_HREF_RE = /^https?:/i;
const EXTERNAL_LINK_HINT_RE = /<a\b[^>]*\bhref\s*=\s*["']?\s*(https?:|mailto:|tel:)/i;

const decodeFragment = (href: string): string => {
  const raw = href.slice(1);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
};

const isFirstContent = (block: Element, anchor: Element): boolean => {
  for (const node of block.childNodes) {
    if (node === anchor) return true;
    if (node.nodeType === Node.TEXT_NODE && !(node.textContent || "").trim()) continue;
    return false;
  }
  return false;
};

/** Пустой якорь не переживает нарезку страниц: id переносится на абзац, в котором он стоит. */
const liftEmptyAnchors = (root: HTMLElement): void => {
  root.querySelectorAll("a[id]").forEach((anchor) => {
    if (!(anchor instanceof HTMLAnchorElement) || anchor.getAttribute("href")) return;
    if ((anchor.textContent || "").trim()) return;

    const id = anchor.id;
    let block: HTMLElement | null = anchor.parentElement;
    while (block && block !== root && !BLOCK_TAGS.has(block.tagName)) {
      block = block.parentElement;
    }
    const blockHasText = !!block && block !== root && !!(block.textContent || "").trim();
    if (block && block !== root && !block.id && blockHasText && isFirstContent(block, anchor)) {
      block.id = id;
      anchor.remove();
      return;
    }

    if (!anchor.textContent) anchor.textContent = WORD_JOINER;
    anchor.classList.add("text-anchor");
  });
};

/** Классы совпадают с f7-badge (span), чтобы не тянуть сюда Vue и framework7-vue. */
const renderFootnoteBadge = (label: string, id: string): HTMLElement => {
  const badge = document.createElement("span");
  badge.className = "badge fn-badge";
  badge.dataset.fn = id;
  badge.setAttribute("role", "button");
  badge.setAttribute("aria-label", `Сноска ${label}`);
  badge.textContent = label;
  return badge;
};

type WordSlice = {
  text: Text;
  index: number;
  wordLength: number;
  end: number;
};

/** Последнее слово текста: само слово и хвост пробелов перед сноской. */
const wordAtEnd = (data: string): Omit<WordSlice, "text"> | null => {
  const match = /(\S+)\s*$/.exec(data);
  if (!match) return null;
  return {
    index: match.index,
    wordLength: match[1].length,
    end: match.index + match[0].length,
  };
};

const lastWordIn = (root: Node): WordSlice | null => {
  if (root.nodeType === Node.TEXT_NODE) {
    const text = root as Text;
    const found = wordAtEnd(text.data);
    return found ? { text, ...found } : null;
  }
  if (!(root instanceof Element)) return null;
  if (root.tagName === "BR" || root.tagName === "HR" || BLOCK_TAGS.has(root.tagName)) return null;

  const texts: Text[] = [];
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  let node = walker.nextNode() as Text | null;
  while (node) {
    texts.push(node);
    node = walker.nextNode() as Text | null;
  }
  for (let i = texts.length - 1; i >= 0; i -= 1) {
    if (!texts[i].data.trim()) continue;
    const found = wordAtEnd(texts[i].data);
    return found ? { text: texts[i], ...found } : null;
  }
  return null;
};

/** Слово непосредственно перед меткой. Через <br> и другой абзац не перешагиваем. */
const findLastWordBefore = (sup: Element): WordSlice | null => {
  let node: Node | null = sup.previousSibling;
  while (node) {
    if (node instanceof Element) {
      if (node.tagName === "BR" || node.tagName === "HR" || BLOCK_TAGS.has(node.tagName)) return null;
    }
    const slice = lastWordIn(node);
    if (slice) return slice;
    if (node.nodeType === Node.TEXT_NODE && (node.textContent || "").trim()) return null;
    node = node.previousSibling;
  }
  return null;
};

const pruneEmptyInline = (start: Node, stop: Node): void => {
  let current: Node | null = start;
  while (current && current !== stop) {
    const parent: Node | null = current.parentNode;
    if (current instanceof Text) {
      if (current.textContent) return;
      current.remove();
      current = parent;
      continue;
    }
    if (!(current instanceof Element) || BLOCK_TAGS.has(current.tagName)) return;
    if (current.textContent || current.querySelector("img, br, hr")) return;
    current.remove();
    current = parent;
  }
};

/** Слово с той же инлайновой обёрткой (strong, em), в которой оно стояло. */
const styledWord = (slice: WordSlice, stop: Element): Node => {
  const { text, index, wordLength, end } = slice;
  const word = text.data.slice(index, index + wordLength);
  const ancestors: HTMLElement[] = [];
  let el = text.parentElement;
  while (el && el !== stop && !BLOCK_TAGS.has(el.tagName)) {
    ancestors.push(el);
    el = el.parentElement;
  }

  text.data = text.data.slice(0, index) + text.data.slice(end);
  if (!text.data) pruneEmptyInline(text, stop);

  let node: Node = document.createTextNode(word);
  for (const ancestor of ancestors) {
    const clone = ancestor.cloneNode(false) as HTMLElement;
    clone.removeAttribute("id");
    clone.append(node);
    node = clone;
  }
  return node;
};

/**
 * Последнее слово перед меткой и сам бейдж переносятся только вместе.
 * Целиком предыдущий элемент не берём: в указаниях это часто `<strong>` на всю фразу,
 * и nowrap делает строку шире колонки — первые страницы остаются почти пустыми.
 */
const attachToWord = (sup: Element, badge: HTMLElement): void => {
  const wrap = document.createElement("span");
  wrap.className = "fn-word";
  const stop = sup.parentElement;
  const slice = stop ? findLastWordBefore(sup) : null;
  if (slice && stop) {
    wrap.append(styledWord(slice, stop), badge);
  } else {
    wrap.append(badge);
  }
  sup.replaceWith(wrap);
};

/**
 * Внешняя ссылка не должна уходить в роутер Framework7.
 * http(s) ещё и открывается в новой вкладке, mailto и tel остаются в том же окне.
 */
const markExternalLinks = (root: ParentNode): void => {
  root.querySelectorAll("a[href]").forEach((link) => {
    const rawHref = link.getAttribute("href")?.trim();
    if (!rawHref) return;
    if (rawHref !== link.getAttribute("href")) link.setAttribute("href", rawHref);
    if (!EXTERNAL_HREF_RE.test(rawHref)) return;
    link.classList.add("external");
    if (HTTP_HREF_RE.test(rawHref)) {
      link.setAttribute("target", "_blank");
      link.setAttribute("rel", "noopener noreferrer");
    }
  });
};

const extractFootnoteContent = (li: Element): string => {
  li.querySelectorAll(".footnote-backref").forEach((backref) => backref.remove());
  li.querySelectorAll("p").forEach((p) => {
    if (p.childElementCount === 0 && !(p.textContent || "").trim()) p.remove();
  });
  return li.innerHTML.replace(/\s+(<\/p>)/g, "$1").trim();
};

/**
 * Изолирует локальные номера сносок и якоря внутри одного текстового блока,
 * чтобы при склейке нескольких текстов (главы книги) `data-fn="1"` и `id="v-a"`
 * из разных блоков не пересекались.
 */
export function scopeReadingAnnotations(html: string, scope: string): string {
  if (!scope || !ANNOTATION_HINT_RE.test(html)) return html;

  const root = document.createElement("div");
  root.innerHTML = html;

  root.querySelectorAll("sup.fn-ref[data-fn]").forEach((sup) => {
    const rawId = sup.getAttribute("data-fn")?.trim();
    if (rawId) sup.setAttribute("data-fn", `${scope}:${rawId}`);
  });

  root.querySelectorAll("[data-footnotes] li[data-fn]").forEach((li) => {
    const rawId = li.getAttribute("data-fn")?.trim();
    if (rawId) li.setAttribute("data-fn", `${scope}:${rawId}`);
  });

  const scopedAnchorIds = new Set<string>();
  root.querySelectorAll("[id]").forEach((el) => {
    if (el.closest("[data-footnotes]") || el.closest("sup.fn-ref")) return;
    const id = el.getAttribute("id");
    if (!id) return;
    scopedAnchorIds.add(id);
    el.setAttribute("id", `${scope}--${id}`);
  });

  if (scopedAnchorIds.size > 0) {
    root.querySelectorAll('a[href^="#"]').forEach((link) => {
      if (link.closest("sup.fn-ref") || link.classList.contains("footnote-backref")) return;
      const href = link.getAttribute("href");
      if (!href || href.length <= 1) return;
      const targetId = decodeFragment(href);
      if (scopedAnchorIds.has(targetId)) {
        link.setAttribute("href", `#${scope}--${targetId}`);
      }
    });
  }

  return root.innerHTML;
}

/**
 * Готовит HTML к пагинации: вырезает блоки `[data-footnotes]` и извлекает тексты сносок,
 * заменяет метки сносок бейджами, переносит пустые якоря на абзац, чтобы не исчезли при нарезке.
 * При склейке нескольких текстов ключи заранее разводятся через `scopeReadingAnnotations`.
 */
export function prepareReadingHtml(html: string): PreparedReadingHtml {
  const hasAnnotations = ANNOTATION_HINT_RE.test(html);
  if (!hasAnnotations && !EXTERNAL_LINK_HINT_RE.test(html)) {
    return { html, footnotes: {} };
  }

  const root = document.createElement("div");
  root.innerHTML = html;

  if (!hasAnnotations) {
    markExternalLinks(root);
    return { html: root.innerHTML, footnotes: {} };
  }

  const footnotes: Record<string, string> = {};
  root.querySelectorAll("[data-footnotes]").forEach((section) => {
    section.querySelectorAll("li[data-fn]").forEach((li) => {
      const id = li.getAttribute("data-fn")?.trim();
      if (!id) return;
      markExternalLinks(li);
      const content = extractFootnoteContent(li);
      if (content) footnotes[id] = content;
    });
    section.remove();
  });

  root.querySelectorAll("sup.fn-ref[data-fn]").forEach((sup) => {
    const id = sup.getAttribute("data-fn")?.trim();
    if (!id || !footnotes[id]) return;
    const label = (sup.textContent || "").trim() || id.slice(id.lastIndexOf(":") + 1);
    attachToWord(sup, renderFootnoteBadge(label, id));
  });

  liftEmptyAnchors(root);
  markExternalLinks(root);

  return { html: root.innerHTML, footnotes };
}

export function htmlHasElementId(html: string, id: string): boolean {
  if (!id || !html.includes(id)) return false;
  const root = document.createElement("div");
  root.innerHTML = html;
  try {
    return !!root.querySelector(`[id="${CSS.escape(id)}"]`);
  } catch {
    return false;
  }
}

const actionFromElement = (node: Element): TextAction | null => {
  if (node.classList.contains("fn-badge")) {
    const id = node.getAttribute("data-fn");
    if (id) return { type: "footnote", id };
  }
  if (node instanceof HTMLAnchorElement) {
    const href = node.getAttribute("href");
    if (href?.startsWith("#") && href.length > 1) {
      const id = decodeFragment(href);
      if (id) return { type: "anchor", id };
    }
  }
  return null;
};

const ancestors = (target: EventTarget | null): Node[] => {
  const nodes: Node[] = [];
  let current = target instanceof Node ? target : null;
  while (current) {
    nodes.push(current);
    current = current.parentNode;
  }
  return nodes;
};

/** Клик по ссылке на другой сайт: листание страницы её не перехватывает. */
export function isExternalLinkEvent(event: Event): boolean {
  const path = event.composedPath();
  const nodes = path.length > 0 ? path : ancestors(event.target);
  for (const node of nodes) {
    if (node instanceof HTMLAnchorElement && node.classList.contains("external")) return true;
  }
  return false;
}

export function textActionFromEvent(event: Event): TextAction | null {
  const path = event.composedPath();
  const nodes = path.length > 0 ? path : ancestors(event.target);
  for (const node of nodes) {
    if (!(node instanceof Element)) continue;
    const action = actionFromElement(node);
    if (action) return action;
  }
  return null;
}
