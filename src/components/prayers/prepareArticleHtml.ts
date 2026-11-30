import { resolveImageUrl } from "@/components/calendar/dayFormat";

const EXTERNAL_HREF_RE = /^(https?:|mailto:|tel:)/i;
const HTTP_HREF_RE = /^https?:/i;

/**
 * Готовит HTML информационных статей раздела «О монастыре» (1736) и «О приложении» (71195):
 * - переносит data-src / data-srcorig в src и резолвит серверные пути картинок;
 * - помечает внешние ссылки классом external (чтобы Framework7 не перехватывал их как роуты).
 */
export function prepareArticleHtml(html: string): string {
  if (!html) return "";

  const doc = new DOMParser().parseFromString(html, "text/html");

  doc.body.querySelectorAll("img").forEach((img) => {
    const rawSrc =
      img.getAttribute("src")?.trim() ||
      img.getAttribute("data-src")?.trim() ||
      img.getAttribute("data-srcorig")?.trim() ||
      "";

    if (rawSrc) {
      const resolved = resolveImageUrl(rawSrc);
      if (resolved) {
        img.setAttribute("src", resolved);
      }
    }

    img.removeAttribute("data-src");
    img.removeAttribute("data-srcorig");
    img.classList.remove("lazy");
    if (!img.hasAttribute("loading")) {
      img.setAttribute("loading", "lazy");
    }
    if (!img.hasAttribute("decoding")) {
      img.setAttribute("decoding", "async");
    }
  });

  doc.body.querySelectorAll("a[href]").forEach((link) => {
    const rawHref = link.getAttribute("href")?.trim();
    if (!rawHref) return;

    link.setAttribute("href", rawHref);
    if (EXTERNAL_HREF_RE.test(rawHref)) {
      link.classList.add("external");
      if (HTTP_HREF_RE.test(rawHref)) {
        link.setAttribute("target", "_blank");
        link.setAttribute("rel", "noopener noreferrer");
      }
    }
  });

  return doc.body.innerHTML;
}
