import assert from "node:assert/strict";
import {
  closeTextSettingsSheet,
  dismissOverlays,
  ensureReaderHudVisible,
  ensureWebViewReady,
  goBackInActiveTab,
  goToHomeRoot,
  hideReaderHud,
  jsClick,
  openFavoriteByTitle,
  openMenuItem,
  openTab,
  setInputValue,
} from "../src/app.js";

interface PaginationViolation {
  page: number;
  totalPages: number;
  kind: "overflow_bottom" | "overlap_progress" | "under_toolbar" | "overflow_right" | "empty_page" | "half_empty_page";
  detail: string;
  lastLine?: string;
}

interface PaginationAuditReport {
  totalPages: number;
  checkedPages: number;
  minFillRatio: number;
  maxBottomOverflowPx: number;
  toolbarVisible: boolean;
  toolbarTop: number;
  violations: PaginationViolation[];
}

async function waitForReaderPaginated(timeoutMs = 30_000): Promise<void> {
  await browser.waitUntil(
    async () =>
      browser.execute(function () {
        var page = document.querySelector(".tab-active .page-current");
        if (!page) return false;
        if (page.querySelector(".text-paginator-loading-overlay")) return false;
        var label = page.querySelector(".text-paginator-progress-label") as HTMLElement | null;
        if (!label || !/\d+\s+из\s+\d+/.test(label.innerText || "")) return false;
        var sw = page.querySelector(".swiper.text-paginator") as any;
        return Boolean(sw && sw.swiper && sw.swiper.virtual && sw.swiper.virtual.slides && sw.swiper.virtual.slides.length > 0);
      }),
    { timeout: timeoutMs, timeoutMsg: "Читалка не завершила пагинацию текста" }
  );
  await browser.pause(350);
}

async function switchReaderLanguage(lang: "cs-cf" | "cs"): Promise<boolean> {
  await ensureReaderHudVisible();
  const hasOption = await browser.execute(function (targetLang: string) {
    var sel = document.querySelector(".tab-active .page-current select[name='language']") as HTMLSelectElement | null;
    if (!sel) return false;
    var opts = [].slice.call(sel.options) as HTMLOptionElement[];
    var found = opts.some(function (o) {
      return o.value === targetLang;
    });
    if (!found) return false;
    if (sel.value !== targetLang) {
      sel.value = targetLang;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
    }
    return true;
  }, lang);

  if (!hasOption) return false;

  await browser.waitUntil(
    async () =>
      browser.execute(function (targetLang: string) {
        var page = document.querySelector(".tab-active .page-current");
        if (!page) return false;
        if (page.querySelector(".text-paginator-loading-overlay")) return false;
        var sw = page.querySelector(".swiper.text-paginator") as HTMLElement | null;
        return Boolean(sw && sw.classList.contains("lang-" + targetLang));
      }, lang),
    { timeout: 20_000, timeoutMsg: `Язык читалки не переключился на ${lang}` }
  );
  await waitForReaderPaginated();
  await hideReaderHud();
  return true;
}

/**
 * Пролистывает все страницы открытого текста (от startIndex до конца)
 * и на каждой странице проверяет реальную DOM-геометрию строк текста:
 * - последняя строчка не вылезает ниже padding-bottom / счётчика страниц;
 * - при открытом нижнем меню (ChapterNavigationToolbar) текст не залазит под него;
 * - нет пустых или неоправданно полупустых промежуточных страниц.
 */
async function auditAllReaderPages(options?: {
  checkBottomToolbar?: boolean;
  startIndex?: number;
  maxPages?: number;
}): Promise<PaginationAuditReport> {
  const checkBottomToolbar = Boolean(options?.checkBottomToolbar);
  const startIndex = options?.startIndex ?? 0;
  const maxPages = options?.maxPages ?? 0;

  await waitForReaderPaginated();

  const report = await browser.executeAsync<PaginationAuditReport | { error: string }, [boolean, number, number]>(
    function (
      checkToolbar: boolean,
      startIdx: number,
      limitPages: number,
      done: (res?: PaginationAuditReport | { error: string }) => void
    ) {
      var page = document.querySelector(".tab-active .page-current");
      var swEl = page ? (page.querySelector(".swiper.text-paginator") as any) : null;
      var sw = swEl && swEl.swiper;
      if (!page || !sw || !sw.virtual || !sw.virtual.slides) {
        done({ error: "Горизонтальный Swiper читалки не найден" });
        return;
      }

      var total = sw.virtual.slides.length;
      var endIdx = limitPages > 0 ? Math.min(total, startIdx + limitPages) : total;
      var violations: PaginationViolation[] = [];
      var minFillRatio = 1;
      var maxBottomOverflowPx = 0;
      var checkedPages = 0;
      var toolbarVisible = false;
      var toolbarTop = 0;

      function measureSlide(idx: number) {
        var activeSlide = swEl.querySelector(".swiper-slide-active") as HTMLElement | null;
        var pageEl = activeSlide ? (activeSlide.querySelector(".text-page") as HTMLElement | null) : null;
        if (!pageEl) {
          violations.push({
            page: idx + 1,
            totalPages: total,
            kind: "empty_page",
            detail: "Не найден .text-page в активном слайде",
          });
          return { fillRatio: 0, remainingH: 0, lineH: 24, firstTag: "", firstText: "" };
        }

        var pageRect = pageEl.getBoundingClientRect();
        var cs = getComputedStyle(pageEl);
        var padTop = parseFloat(cs.paddingTop) || 0;
        var padBottom = parseFloat(cs.paddingBottom) || 0;
        var padRight = parseFloat(cs.paddingRight) || 0;
        var fontSize = parseFloat(cs.fontSize) || 18;
        var lineH = parseFloat(cs.lineHeight) || fontSize * 1.3;
        var contentTop = pageRect.top + padTop;
        var contentBottomLimit = pageRect.bottom - padBottom;
        var contentRightLimit = pageRect.right - padRight;
        var usableH = Math.max(1, contentBottomLimit - contentTop);

        var maxTextBottom = contentTop;
        var maxTextRight = pageRect.left;
        var lastLine = "";
        var hasText = false;

        var walker = document.createTreeWalker(pageEl, NodeFilter.SHOW_TEXT);
        var node: Node | null;
        while ((node = walker.nextNode())) {
          var txt = (node.nodeValue || "").replace(/\s+/g, " ").trim();
          if (!txt) continue;
          var parentEl = node.parentElement;
          if (parentEl && getComputedStyle(parentEl).display === "none") continue;
          hasText = true;
          var range = document.createRange();
          range.selectNodeContents(node);
          var rects = range.getClientRects();
          for (var r = 0; r < rects.length; r++) {
            var rect = rects[r];
            if (rect.width <= 0 || rect.height <= 0) continue;
            if (rect.bottom > maxTextBottom) {
              maxTextBottom = rect.bottom;
              lastLine = txt.slice(-80);
            }
            if (rect.right > maxTextRight) {
              maxTextRight = rect.right;
            }
          }
        }

        // Проверяем также явные блочные элементы (например, разделители/иконки), если текста нет
        var firstChild = pageEl.firstElementChild as HTMLElement | null;
        var firstTag = firstChild ? firstChild.tagName.toLowerCase() : "";
        var firstText = (pageEl.innerText || "").replace(/\s+/g, " ").trim().slice(0, 60);

        if (!hasText && firstText.length === 0) {
          violations.push({
            page: idx + 1,
            totalPages: total,
            kind: "empty_page",
            detail: "Страница полностью пустая",
          });
          return { fillRatio: 0, remainingH: usableH, lineH: lineH, firstTag: firstTag, firstText: firstText };
        }

        var bottomOverflow = maxTextBottom - contentBottomLimit;
        if (bottomOverflow > maxBottomOverflowPx) maxBottomOverflowPx = bottomOverflow;

        // 1. Выход за нижнюю границу .text-page или scrollHeight > clientHeight.
        // У шрифтов ЦСЯ (PonomarUnicode и др.) метрика глифов в Range.getClientRects()
        // слегка выступает за CSS line-box (~3.1px при scrollOverflow=0 на экранах с дробным DPR),
        // не залезая при этом на индикатор страницы или нижнее меню.
        var scrollOverflow = pageEl.scrollHeight - pageEl.clientHeight;
        var bottomLimitPx = swEl.classList.contains("lang-cs") && scrollOverflow <= 1 ? 5 : 3;
        if (bottomOverflow > bottomLimitPx || scrollOverflow > 3) {
          violations.push({
            page: idx + 1,
            totalPages: total,
            kind: "overflow_bottom",
            detail:
              "Текст ниже допустимой границы: bottomOverflow=" +
              bottomOverflow.toFixed(1) +
              "px, scrollOverflow=" +
              scrollOverflow.toFixed(1) +
              "px (limit=" +
              contentBottomLimit.toFixed(1) +
              ", maxTextBottom=" +
              maxTextBottom.toFixed(1) +
              ")",
            lastLine: lastLine,
          });
        }

        // 2. Наложение на индикатор номера страницы (.text-paginator-progress)
        var prog = page!.querySelector(".text-paginator-progress-label") as HTMLElement | null;
        if (prog) {
          var progRect = prog.getBoundingClientRect();
          if (progRect.height > 0 && progRect.width > 0 && maxTextBottom > progRect.top + 2) {
            violations.push({
              page: idx + 1,
              totalPages: total,
              kind: "overlap_progress",
              detail:
                "Последняя строка (" +
                maxTextBottom.toFixed(1) +
                ") залезает на индикатор страницы (top=" +
                progRect.top.toFixed(1) +
                ")",
              lastLine: lastLine,
            });
          }
        }

        // 3. При открытом нижнем меню содержания — текст не должен залезать под него
        if (checkToolbar) {
          var tb = page!.querySelector(".chapter-navigation-toolbar") as HTMLElement | null;
          if (tb && !tb.classList.contains("toolbar-hidden")) {
            var tbRect = tb.getBoundingClientRect();
            if (tbRect.height > 10 && tbRect.top < window.innerHeight) {
              toolbarVisible = true;
              toolbarTop = tbRect.top;
              if (maxTextBottom > tbRect.top + 2) {
                violations.push({
                  page: idx + 1,
                  totalPages: total,
                  kind: "under_toolbar",
                  detail:
                    "Текст (" +
                    maxTextBottom.toFixed(1) +
                    ") залезает под нижнее меню содержания (toolbar.top=" +
                    tbRect.top.toFixed(1) +
                    ", overlap=" +
                    (maxTextBottom - tbRect.top).toFixed(1) +
                    "px)",
                  lastLine: lastLine,
                });
              }
            }
          }
        }

        // 4. Выход текста за правый край
        if (maxTextRight > contentRightLimit + 5) {
          violations.push({
            page: idx + 1,
            totalPages: total,
            kind: "overflow_right",
            detail:
              "Текст выходит за правый край: maxTextRight=" +
              maxTextRight.toFixed(1) +
              " > limit=" +
              contentRightLimit.toFixed(1),
            lastLine: lastLine,
          });
        }

        var usedH = Math.max(0, maxTextBottom - contentTop);
        var remainingH = Math.max(0, usableH - usedH);
        var fillRatio = usedH / usableH;
        return { fillRatio: fillRatio, remainingH: remainingH, lineH: lineH, firstTag: firstTag, firstText: firstText, lastLine: lastLine };
      }

      var pageMetrics: Array<{
        idx: number;
        fillRatio: number;
        remainingH: number;
        lineH: number;
        firstTag: string;
        firstText: string;
        lastLine?: string;
      }> = [];

      var currentIdx = startIdx;
      function step() {
        if (currentIdx >= endIdx) {
          // Анализ полупустых промежуточных страниц (зная, с чего начинается следующая страница)
          for (var m = 0; m < pageMetrics.length - 1; m++) {
            var cur = pageMetrics[m];
            var next = pageMetrics[m + 1];
            // Пропускаем последнюю страницу всего текста
            if (cur.idx >= total - 1) continue;
            if (cur.fillRatio < minFillRatio) minFillRatio = cur.fillRatio;

            var nextStartsWithHeading =
              next.firstTag === "h1" ||
              next.firstTag === "h2" ||
              next.firstTag === "h3" ||
              next.firstTag === "h4" ||
              next.firstTag === "hr";

            if (!nextStartsWithHeading && cur.fillRatio < 0.5 && cur.remainingH > cur.lineH * 4) {
              violations.push({
                page: cur.idx + 1,
                totalPages: total,
                kind: "half_empty_page",
                detail:
                  "Полупустая промежуточная страница: заполнено " +
                  Math.round(cur.fillRatio * 100) +
                  "% (свободно " +
                  Math.round(cur.remainingH) +
                  "px, ~" +
                  (cur.remainingH / cur.lineH).toFixed(1) +
                  " строк; след. стр. начинается с <" +
                  next.firstTag +
                  '> "' +
                  next.firstText.slice(0, 40) +
                  '")',
                lastLine: cur.lastLine,
              });
            }
          }

          done({
            totalPages: total,
            checkedPages: checkedPages,
            minFillRatio: Math.round(minFillRatio * 100) / 100,
            maxBottomOverflowPx: Math.round(maxBottomOverflowPx * 10) / 10,
            toolbarVisible: toolbarVisible,
            toolbarTop: Math.round(toolbarTop),
            violations: violations,
          });
          return;
        }

        sw.slideTo(currentIdx, 0, false);
        requestAnimationFrame(function () {
          requestAnimationFrame(function () {
            var m = measureSlide(currentIdx);
            pageMetrics.push({
              idx: currentIdx,
              fillRatio: m.fillRatio,
              remainingH: m.remainingH,
              lineH: m.lineH,
              firstTag: m.firstTag,
              firstText: m.firstText,
              lastLine: m.lastLine,
            });
            checkedPages++;
            currentIdx++;
            step();
          });
        });
      }

      step();
    },
    checkBottomToolbar,
    startIndex,
    maxPages
  );

  if (!report || "error" in report) {
    throw new Error(report && "error" in report ? report.error : "Пустой отчёт пагинации");
  }
  return report;
}

function formatViolations(label: string, report: PaginationAuditReport): string {
  const sample = report.violations
    .slice(0, 12)
    .map((v) => `стр. ${v.page}/${v.totalPages} [${v.kind}]: ${v.detail}${v.lastLine ? ` | "${v.lastLine}"` : ""}`)
    .join("\n  ");
  return (
    `${label}: найдено ${report.violations.length} проблем пагинации из ${report.checkedPages} стр. ` +
    `(minFill=${Math.round(report.minFillRatio * 100)}%, maxOverflow=${report.maxBottomOverflowPx}px):\n  ${sample}`
  );
}

/** Открывает молитву через глобальный поиск (menu-search) по точному фрагменту названия. */
async function openPrayerViaSearch(query: string, matchPatterns: string[]): Promise<void> {
  await openMenuItem("menu-search");
  await browser.waitUntil(
    async () =>
      browser.execute(function () {
        return !!document.querySelector(".tab-active .page-current.search-page input[type='search']");
      }),
    { timeout: 10_000, timeoutMsg: "Страница поиска не открылась" }
  );
  await setInputValue(".tab-active .page-current.search-page input[type='search']", query);
  await browser.pause(200);
  await browser.execute(function () {
    var form = document.querySelector(".tab-active .page-current.search-page form.searchbar") as HTMLFormElement | null;
    if (form) form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
  });
  await browser.waitUntil(
    async () =>
      browser.execute(function () {
        var p = document.querySelector(".tab-active .page-current.search-page") as HTMLElement | null;
        if (!p) return false;
        return !!(p.querySelector(".search-card") || (p.innerText || "").includes("Ничего не найдено"));
      }),
    { timeout: 25_000, timeoutMsg: `Результаты поиска по «${query}» не появились` }
  );

  const clicked = await browser.execute(function (patterns: string[]) {
    var cards = [].slice.call(
      document.querySelectorAll(".tab-active .page-current.search-page .search-card")
    ) as HTMLAnchorElement[];
    var target: HTMLAnchorElement | undefined;
    for (var p = 0; p < patterns.length && !target; p++) {
      var pat = patterns[p].toLowerCase();
      target = cards.filter(function (a) {
        var href = a.getAttribute("href") || "";
        var titleEl = a.querySelector(".search-card-title, .item-title, h3, .title") as HTMLElement | null;
        var rawTitle = titleEl ? titleEl.innerText || "" : (a.innerText || "").split("\n")[0] || "";
        var txt = rawTitle.replace(/\u0301/g, "").toLowerCase();
        return href.indexOf("/prayers/text/") === 0 && txt.includes(pat);
      })[0];
    }
    if (!target) return false;
    target.click();
    return true;
  }, matchPatterns);
  assert.equal(clicked, true, `В поиске по «${query}» не найдена карточка молитвы (${matchPatterns.join(" / ")})`);
  await waitForReaderPaginated();
}

/** Переходит во вкладку Календарь в режим «День» и возвращает на корневой экран календаря. */
async function openCalendarDayMode(): Promise<void> {
  await openTab("calendar");
  for (let i = 0; i < 6; i++) {
    const hasBack = await browser.execute(function () {
      return !!document.querySelector("#view-calendar .page-current .navbar .back");
    });
    if (!hasBack) break;
    await goBackInActiveTab();
    await browser.pause(350);
  }
  await browser.execute(function () {
    var btns = [].slice.call(document.querySelectorAll("#view-calendar .page-current .navbar .button")) as HTMLElement[];
    if (btns[2]) btns[2].click();
  });
  await browser.waitUntil(
    async () =>
      browser.execute(function () {
        var slide = document.querySelector("#view-calendar .page-current .swiper-slide-active") as HTMLElement | null;
        return Boolean(slide && (slide.innerText || "").length > 100);
      }),
    { timeout: 15_000, timeoutMsg: "Режим «День» в календаре не загрузился" }
  );
  await browser.pause(500);
}

/** Открывает «Богослужебные указания» на текущем активном слайде дня календаря. */
async function openInstructionsFromActiveCalendarDay(): Promise<{ opened: boolean; dayLabel: string }> {
  const res = await browser.execute(function () {
    var slide = document.querySelector("#view-calendar .page-current .swiper-slide-active") as HTMLElement | null;
    if (!slide) return { opened: false, dayLabel: "" };
    var label = (slide.innerText || "").replace(/\s+/g, " ").trim().slice(0, 45);
    var links = [].slice.call(slide.querySelectorAll("a.day-link, a")) as HTMLAnchorElement[];
    var target = links.filter(function (a) {
      return (a.innerText || "").includes("Богослужебные указания");
    })[0];
    if (!target) return { opened: false, dayLabel: label };
    target.click();
    return { opened: true, dayLabel: label };
  });
  if (res.opened) {
    await waitForReaderPaginated();
  }
  return res;
}

describe("40–42. Аудит пагинации читалки (молитвы, указания, ГР/ЦСЯ, нижнее меню)", () => {
  before(async () => {
    await ensureWebViewReady();
  });

  beforeEach(async () => {
    await dismissOverlays();
    await closeTextSettingsSheet().catch(() => {});
  });

  it("40) Все страницы (ГР и ЦСЯ): Утренние, На сон грядущим, Правило к причащению, Благодарственные", async function () {
    this.timeout(360_000);

    const targets: Array<{
      label: string;
      open: () => Promise<void>;
    }> = [
      {
        label: "Молитвы утренние",
        open: () => openFavoriteByTitle("молитвы утренние"),
      },
      {
        label: "Молитвы на сон грядущим",
        open: () => openFavoriteByTitle("на сон грядущим"),
      },
      {
        label: "Правило ко Святому Причащению",
        open: () =>
          openPrayerViaSearch("Последование ко Святому Причащению", [
            "последование ко святому причащению",
            "правило ко святому причащению",
          ]),
      },
      {
        label: "Благодарственные молитвы по Святом Причащении",
        open: () =>
          openPrayerViaSearch("Благодарственные молитвы по Святом Причащении", [
            "благодарственныя молитвы",
            "молитвы благодарственные",
            "благодарственные молитвы",
          ]),
      },
    ];

    const failures: string[] = [];

    for (const target of targets) {
      await target.open();
      for (const lang of ["cs-cf", "cs"] as const) {
        const switched = await switchReaderLanguage(lang);
        assert.equal(switched, true, `${target.label}: не удалось переключить язык на ${lang}`);
        const report = await auditAllReaderPages();
        assert.ok(report.checkedPages >= 2, `${target.label} (${lang}): слишком мало страниц (${report.checkedPages})`);
        if (report.violations.length > 0) {
          failures.push(formatViolations(`${target.label} [${lang}]`, report));
        }
      }
      await goToHomeRoot();
    }

    if (failures.length > 0) {
      assert.fail(failures.join("\n\n"));
    }
  });

  it("41) Все страницы: Богослужебные указания за несколько дней календаря", async function () {
    this.timeout(240_000);

    await openCalendarDayMode();

    const failures: string[] = [];
    let auditedDays = 0;

    // Пролистываем подряд несколько дней в календаре (режим «День») и проверяем богослужебные указания
    for (let step = 0; step < 5 && auditedDays < 3; step++) {
      if (step > 0) {
        await browser.execute(function () {
          var sw = document.querySelector("#view-calendar .page-current swiper-container") as any;
          if (sw && sw.swiper) sw.swiper.slideNext(0);
        });
        await browser.pause(700);
      }

      const { opened, dayLabel } = await openInstructionsFromActiveCalendarDay();
      if (!opened) continue;
      auditedDays++;

      const report = await auditAllReaderPages();
      assert.ok(report.checkedPages >= 1, `Указания (${dayLabel}): не найдено страниц`);
      if (report.violations.length > 0) {
        failures.push(formatViolations(`Богослужебные указания (${dayLabel})`, report));
      }

      // Проверяем также ЦСЯ, если переключатель доступен
      if (await switchReaderLanguage("cs")) {
        const reportCs = await auditAllReaderPages();
        if (reportCs.violations.length > 0) {
          failures.push(formatViolations(`Богослужебные указания (${dayLabel}) [cs]`, reportCs));
        }
      }

      await goBackInActiveTab().catch(() => {});
      await browser.pause(500);
    }

    assert.ok(auditedDays >= 2, `Ожидалось проверить указания минимум за 2 дня календаря, проверено: ${auditedDays}`);
    if (failures.length > 0) {
      assert.fail(failures.join("\n\n"));
    }
  });

  it("42) Переход по содержанию (TOC) и пролистывание с видимым нижним меню: текст не залезает под меню", async function () {
    this.timeout(240_000);

    await openFavoriteByTitle("молитвы утренние");
    const failures: string[] = [];

    for (const lang of ["cs-cf", "cs"] as const) {
      await switchReaderLanguage(lang);
      await ensureReaderHudVisible();
      await jsClick(".tab-active .page-current [data-testid='reader-toc-btn']");
      await $(".popup.modal-in").waitForExist({ timeout: 5000 });
      await browser.pause(400);

      // Кликаем по пункту содержания (предпочтительно «Псалом 50» или любой 2-й/3-й пункт)
      const clicked = await browser.execute(function () {
        var els = [].slice.call(document.querySelectorAll(".popup.modal-in .treeview-item-label")) as HTMLElement[];
        var target =
          els.filter(function (e) {
            return (e.innerText || "").replace(/\u0301/g, "").includes("Псалом 50");
          })[0] || els[Math.min(2, els.length - 1)];
        if (target) {
          target.click();
          return true;
        }
        return false;
      });
      assert.equal(clicked, true, `Не удалось выбрать пункт в содержании (${lang})`);

      // Ждём закрытия popup и появления нижнего меню ChapterNavigationToolbar
      await browser.waitUntil(
        async () =>
          browser.execute(function () {
            var tb = document.querySelector(".tab-active .page-current .chapter-navigation-toolbar") as HTMLElement | null;
            if (!tb || tb.classList.contains("toolbar-hidden")) return false;
            var r = tb.getBoundingClientRect();
            return r.height > 10 && r.top < window.innerHeight;
          }),
        { timeout: 10_000, timeoutMsg: `Нижнее меню навигации по главам не появилось после перехода по содержанию (${lang})` }
      );
      await browser.pause(400);

      const startIndex = await browser.execute(function () {
        var sw = document.querySelector(".tab-active .page-current .swiper.text-paginator") as any;
        return sw && sw.swiper ? sw.swiper.activeIndex : 0;
      });

      // Пролистываем все оставшиеся страницы с открытым нижним меню
      const report = await auditAllReaderPages({
        checkBottomToolbar: true,
        startIndex,
      });

      assert.equal(
        report.toolbarVisible,
        true,
        `Нижнее меню должно оставаться видимым во время пролистывания (${lang})`
      );
      if (report.violations.length > 0) {
        failures.push(formatViolations(`Молитвы утренние с нижним меню [${lang}]`, report));
      }
    }

    if (failures.length > 0) {
      assert.fail(failures.join("\n\n"));
    }
  });
});
