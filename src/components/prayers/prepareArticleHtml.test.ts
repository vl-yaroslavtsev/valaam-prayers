import { describe, expect, it } from "vitest";
import { prepareArticleHtml } from "./prepareArticleHtml";

describe("prepareArticleHtml", () => {
  it("переносит data-src в src, убирает класс lazy и выставляет нативную ленивую загрузку", () => {
    const html =
      '<p><img class="lazy" data-src="/upload/images/65480-2.jpg" data-srcorig="/upload/images/65480-2.jpg" alt="" /></p>';
    const result = prepareArticleHtml(html);

    expect(result).toContain('src="/upload/images/65480-2.jpg"');
    expect(result).toContain('loading="lazy"');
    expect(result).toContain('decoding="async"');
    expect(result).not.toContain("data-src");
    expect(result).not.toContain('class="lazy"');
  });

  it("помечает внешние http/mailto/tel ссылки как external (с очисткой пробелов), а внутренние не трогает", () => {
    const html = [
      '<p><a href=" https://valaam.ru/ ">Сайт</a></p>',
      '<p><a href="mailto:office@valaam.ru">Почта</a></p>',
      '<p><a href="tel:+78122527700">Телефон</a></p>',
      '<p><a href="/prayers/text/67282">Как добраться</a></p>',
    ].join("");

    const doc = new DOMParser().parseFromString(prepareArticleHtml(html), "text/html");
    const links = Array.from(doc.body.querySelectorAll("a"));

    expect(links[0].getAttribute("href")).toBe("https://valaam.ru/");
    expect(links[0].classList.contains("external")).toBe(true);
    expect(links[0].getAttribute("target")).toBe("_blank");
    expect(links[0].getAttribute("rel")).toBe("noopener noreferrer");

    expect(links[1].classList.contains("external")).toBe(true);
    expect(links[1].hasAttribute("target")).toBe(false);

    expect(links[2].classList.contains("external")).toBe(true);
    expect(links[2].hasAttribute("target")).toBe(false);

    expect(links[3].getAttribute("href")).toBe("/prayers/text/67282");
    expect(links[3].classList.contains("external")).toBe(false);
  });
});
