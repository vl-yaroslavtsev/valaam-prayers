import { swipeCssPoints, switchToWebView, tapCssPoint, tapRatio } from "./platform.js";
import { handleWebViewUpdateScreenIfShown } from "./webviewGate.js";

export type TabId = "home" | "prayers" | "calendar" | "books" | "rites";
export type MenuItemId =
  | "menu-search"
  | "menu-holidays"
  | "menu-reminders"
  | "menu-settings"
  | "menu-about-monastery"
  | "menu-about-app";

export async function ensureWebViewReady(): Promise<void> {
  await handleWebViewUpdateScreenIfShown();
  await switchToWebView();
  await browser.waitUntil(
    async () =>
      browser.execute(function () {
        return document.readyState === "complete" && !!document.querySelector(".framework7-root");
      }),
    { timeout: 30_000, timeoutMsg: "Framework7 root did not mount" }
  );
  await dismissTutorials();
}

/** Закрывает всплывающие подсказки, левое меню и остаточные модалки перед навигацией. */
export async function dismissTutorials(): Promise<void> {
  for (let i = 0; i < 4; i++) {
    const closed = await browser.execute(function () {
      var el = document.querySelector(".sh-close, .rbt-close") as HTMLElement | null;
      if (el) {
        el.click();
        return true;
      }
      return false;
    });
    if (!closed) break;
    await browser.pause(300);
  }
}

export async function dismissOverlays(): Promise<void> {
  await dismissTutorials();
  await browser.execute(function () {
    var popBack = document.querySelector(".popup.modal-in [data-testid='toc-back-btn']") as HTMLElement | null;
    if (popBack) popBack.click();
    var sheetBd = document.querySelector(
      ".text-settings-sheet-backdrop.backdrop-in, .sheet-backdrop.backdrop-in, .popover-backdrop.backdrop-in, .popover-backdrop"
    ) as HTMLElement | null;
    if (sheetBd && document.querySelector(".popover.modal-in, .sheet-modal.modal-in")) {
      sheetBd.click();
    }
    var panelBd = document.querySelector(".panel-backdrop.panel-backdrop-in") as HTMLElement | null;
    if (panelBd) panelBd.click();
  });
  await browser.pause(350);
}

export async function jsClick(selector: string): Promise<boolean> {
  return browser.execute(function (sel: string) {
    var el = document.querySelector(sel) as HTMLElement | null;
    if (!el) return false;
    el.click();
    return true;
  }, selector);
}

/** Кликает по внутренней ссылке внутри F7 list-item (например, smart-select или menu-item). */
export async function jsClickItemLink(selector: string): Promise<boolean> {
  return browser.execute(function (sel: string) {
    var root = document.querySelector(sel) as HTMLElement | null;
    if (!root) return false;
    var link = (root.querySelector("a.item-link, a, .item-content") as HTMLElement | null) || root;
    link.click();
    return true;
  }, selector);
}

/** Открывает F7 smart-select по селектору его <li> или <a>. */
export async function openSmartSelect(selector: string): Promise<void> {
  const opened = await jsClickItemLink(selector);
  if (!opened) throw new Error(`Smart-select trigger not found: ${selector}`);
  await browser.waitUntil(
    async () =>
      browser.execute(function () {
        return document.querySelectorAll(".popover.modal-in").length > 0;
      }),
    { timeout: 5000, timeoutMsg: `Smart-select popover did not open for ${selector}` }
  );
  await browser.pause(300);
}

/** Тапает в правый верхний угол читалки (внутрь BOOKMARK_ZONE_SIZE = 56px, ниже системного статус-бара). */
export async function tapBookmarkCorner(): Promise<boolean> {
  const pt = await browser.execute(function () {
    var el = document.querySelector(
      ".tab-active .page-current .swiper, .tab-active .page-current .text-pager-horizontal, .tab-active .page-current .text-pager-vertical, .tab-active .page-current .page-content"
    ) as HTMLElement | null;
    if (!el) return null;
    var r = el.getBoundingClientRect();
    return { x: r.right - 20, y: r.top + 44 };
  });
  if (!pt) return false;
  await tapCssPoint(pt.x, pt.y);
  await browser.pause(550);
  return true;
}

export async function openTab(tab: TabId): Promise<void> {
  await dismissOverlays();
  const selector = `[data-testid="tab-${tab}"]`;
  const el = await $(selector);
  await el.waitForExist({ timeout: 10_000 });
  await jsClick(selector);
  await browser.pause(500);
}

export async function openMenuItem(item: MenuItemId): Promise<void> {
  await dismissOverlays();
  await browser.execute(function () {
    var panel = document.querySelector(".panel-left");
    if (panel && panel.classList.contains("panel-in")) return;
    var btn = document.querySelector(".tab-active .panel-open, .panel-open") as HTMLElement | null;
    if (btn) btn.click();
  });
  await browser.pause(450);
  const selector = `[data-testid="${item}"]`;
  const el = await $(selector);
  await el.waitForExist({ timeout: 10_000 });
  await browser.execute(function (sel: string) {
    var root = document.querySelector(sel) as HTMLElement | null;
    if (!root) return;
    var link = (root.querySelector("a, .item-link, .item-content") as HTMLElement | null) || root;
    link.click();
  }, selector);
  await browser.pause(700);
  // Гарантируем, что левая панель закрылась
  await browser.execute(function () {
    var panel = document.querySelector(".panel-left.panel-in");
    if (panel) {
      var bd = document.querySelector(".panel-backdrop") as HTMLElement | null;
      if (bd) bd.click();
    }
  });
  await browser.pause(300);
}

export async function goBackInActiveTab(): Promise<void> {
  await jsClick(".tab-active .page-current .navbar .back");
  await browser.pause(450);
}

export async function goToHomeRoot(): Promise<void> {
  await openTab("home");
  for (let i = 0; i < 4; i++) {
    const hasBack = await browser.execute(function () {
      return !!document.querySelector("#view-home .page-current .navbar .back");
    });
    if (!hasBack) break;
    await goBackInActiveTab();
  }
  await dismissOverlays();
}

export async function openFavoriteByTitle(substring: string, waitMs = 1800): Promise<void> {
  await goToHomeRoot();
  const clicked = await browser.execute(function (sub: string) {
    var links = [].slice.call(document.querySelectorAll("#view-home .item-link")) as HTMLElement[];
    var target = links.filter(function (el) {
      return (el.innerText || "").toLowerCase().indexOf(sub.toLowerCase()) !== -1;
    })[0];
    if (target) {
      target.click();
      return true;
    }
    return false;
  }, substring);
  if (!clicked) throw new Error(`Favorite item not found: ${substring}`);
  await browser.pause(waitMs);
  await dismissTutorials();
}

export async function activePageText(): Promise<string> {
  return browser.execute(function () {
    var p = document.querySelector(".tab-active .page-current") as HTMLElement | null;
    return p ? (p.innerText || "").replace(/\s+/g, " ").trim() : "";
  });
}

export async function currentReaderProgress(): Promise<string | null> {
  return browser.execute(function () {
    var p = document.querySelector(".tab-active .page-current") as HTMLElement | null;
    if (!p) return null;
    var m = (p.innerText || "").match(/\d+\s+из\s+\d+/);
    return m ? m[0].replace(/\s+/g, " ") : null;
  });
}

export async function isReaderHudVisible(): Promise<boolean> {
  return browser.execute(function () {
    var nav = document.querySelector(".tab-active .page-current .navbar") as HTMLElement | null;
    if (!nav) return false;
    return !nav.classList.contains("navbar-hidden") && !nav.classList.contains("navbar-hidden-statusbar");
  });
}

export async function ensureReaderHudVisible(): Promise<void> {
  await dismissTutorials();
  if (!(await isReaderHudVisible())) {
    await tapRatio(0.5, 0.5);
    await browser.pause(600);
  }
  await dismissTutorials();
}

export async function hideReaderHud(): Promise<void> {
  await dismissTutorials();
  if (await isReaderHudVisible()) {
    await tapRatio(0.5, 0.5);
    await browser.pause(500);
  }
}

export async function openTextSettingsSheet(): Promise<void> {
  const alreadyOpen = await browser.execute(function () {
    return !!document.querySelector(".text-settings-sheet.modal-in");
  });
  if (alreadyOpen) return;
  await ensureReaderHudVisible();
  await browser.execute(function () {
    var link = document.querySelector(".tab-active .page-current [data-testid='reader-settings-btn']") as HTMLElement | null;
    var icon = link ? (link.querySelector(".icon") as HTMLElement | null) : null;
    if (icon) icon.click();
    else if (link) link.click();
  });
  await $(".text-settings-sheet.modal-in").waitForExist({ timeout: 5000 });
  await browser.pause(450);
}

export async function closeTextSettingsSheet(): Promise<void> {
  await browser.execute(function () {
    var bd = document.querySelector(".text-settings-sheet-backdrop.backdrop-in, .sheet-backdrop.backdrop-in") as HTMLElement | null;
    if (bd) bd.click();
  });
  await browser.pause(400);
}

/** Выбирает опцию в F7 smart-select popover через click по input/label (не по <li>!). */
export async function pickSmartSelectOption(optionLabelPattern: RegExp): Promise<void> {
  const source = optionLabelPattern.source;
  const flags = optionLabelPattern.flags;
  await browser.waitUntil(
    async () =>
      browser.execute(function () {
        return document.querySelectorAll(".popover.modal-in").length > 0;
      }),
    { timeout: 5000, timeoutMsg: "Smart-select popover did not open" }
  );
  const clicked = await browser.execute(function (src: string, fl: string) {
    var re = new RegExp(src, fl);
    var pops = [].slice.call(document.querySelectorAll(".popover.modal-in")) as HTMLElement[];
    var pop = pops[pops.length - 1];
    if (!pop) return false;
    var rows = [].slice.call(pop.querySelectorAll("li")) as HTMLElement[];
    var li = rows.filter(function (el) {
      return re.test((el.innerText || "").replace(/\s+/g, " ").trim());
    })[0];
    if (!li) return false;
    var input = li.querySelector("input[type='radio'], input[type='checkbox']") as HTMLInputElement | null;
    var label = li.querySelector("label") as HTMLElement | null;
    var link = li.querySelector("a, .item-content") as HTMLElement | null;
    if (input) {
      if (!input.checked) {
        input.click();
      } else {
        input.dispatchEvent(new Event("change", { bubbles: true }));
      }
      return true;
    }
    if (label) {
      label.click();
      return true;
    }
    if (link) {
      link.click();
      return true;
    }
    li.click();
    return true;
  }, source, flags);
  if (!clicked) throw new Error(`Option matching ${optionLabelPattern} not found in popover`);
  // Ждём закрытия popover (closeOnSelect: true); если остался открыт — закрываем backdrop
  await browser.pause(450);
  await browser.execute(function () {
    var pop = document.querySelector(".popover.modal-in");
    if (pop) {
      var bd = document.querySelector(".popover-backdrop.backdrop-in") as HTMLElement | null;
      if (bd) bd.click();
    }
  });
  await browser.pause(300);
}

/** Перетаскивает Framework7 Range slider в заданную долю (0..1) по точным CSS-координатам WebView. */
export async function dragRangeSlider(containerSelector: string, toRatio: number, fromRatio = 0.4): Promise<boolean> {
  const coords = await browser.execute(function (sel: string, from: number, to: number) {
    var el = document.querySelector(sel) as HTMLElement | null;
    if (!el) return null;
    var r = el.getBoundingClientRect();
    return {
      y: r.top + r.height / 2,
      x1: r.left + r.width * from,
      x2: r.left + r.width * to,
    };
  }, containerSelector, fromRatio, toRatio);
  if (!coords) return false;
  await swipeCssPoints(coords.x1, coords.y, coords.x2, coords.y, 400);
  await browser.pause(500);
  return true;
}

export async function waitForImagesLoaded(containerSelector: string): Promise<{ count: number; broken: string[] }> {
  return browser.execute(function (sel: string) {
    var imgs = [].slice.call(document.querySelectorAll(sel + " img")) as HTMLImageElement[];
    var broken = imgs
      .filter(function (img) {
        return !img.complete || img.naturalWidth === 0;
      })
      .map(function (img) {
        return img.getAttribute("src") || "";
      });
    return { count: imgs.length, broken: broken };
  }, containerSelector);
}

export async function setInputValue(selector: string, value: string): Promise<void> {
  await browser.execute(function (sel: string, val: string) {
    var inp = document.querySelector(sel) as HTMLInputElement | null;
    if (!inp) throw new Error("Input not found: " + sel);
    inp.value = val;
    inp.dispatchEvent(new Event("input", { bubbles: true }));
    inp.dispatchEvent(new Event("change", { bubbles: true }));
    inp.dispatchEvent(new Event("blur", { bubbles: true }));
  }, selector, value);
}

export function stripStress(text: string): string {
  return text.replace(/\u0301/g, "");
}
