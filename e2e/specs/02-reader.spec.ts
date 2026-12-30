import assert from "node:assert/strict";
import {
  activePageText,
  closeTextSettingsSheet,
  currentReaderProgress,
  dismissOverlays,
  dragRangeSlider,
  ensureReaderHudVisible,
  ensureWebViewReady,
  goToHomeRoot,
  hideReaderHud,
  jsClick,
  jsClickItemLink,
  openFavoriteByTitle,
  openMenuItem,
  openSmartSelect,
  openTab,
  openTextSettingsSheet,
  pickSmartSelectOption,
  setInputValue,
  tapBookmarkCorner,
} from "../src/app.js";
import {
  getWindowBrightnessOverride,
  isAndroid,
  isBrowserStack,
  pressBackKey,
  pressVolumeKey,
  swipeRatio,
  tapRatio,
} from "../src/platform.js";

describe("4–13. Читалка", () => {
  before(async () => {
    await ensureWebViewReady();
  });

  beforeEach(async () => {
    await dismissOverlays();
    await openFavoriteByTitle("молитвы утренние");
  });

  it("4) Содержание, переход по пункту и нижняя навигация по главам", async () => {
    await ensureReaderHudVisible();
    await jsClick(".tab-active .page-current [data-testid='reader-toc-btn']");
    await $(".popup.modal-in").waitForExist({ timeout: 5000 });
    await browser.pause(400);

    const clicked = await browser.execute(function () {
      var els = [].slice.call(document.querySelectorAll(".popup.modal-in .treeview-item-label")) as HTMLElement[];
      var target = els.filter(function (e) {
        return (e.innerText || "").replace(/\u0301/g, "").includes("Псалом 50");
      })[0];
      if (target) {
        target.click();
        return true;
      }
      return false;
    });
    assert.equal(clicked, true, "Пункт «Псалом 50» должен быть в содержании");
    await browser.pause(700);
    const chapterText = await activePageText();
    assert.match(chapterText, /Псало́м 50|Псалом 50|из \d+/);
  });

  it("5) Закладки: добавление 3 закладок, редактирование, удаление", async () => {
    // Скрываем HUD, чтобы правый верхний угол относился к тексту
    await hideReaderHud();

    for (let i = 0; i < 3; i++) {
      await hideReaderHud();
      await tapBookmarkCorner();
      await browser.waitUntil(
        async () =>
          browser.execute(function () {
            return !!document.querySelector(".tab-active .page-current .bookmark-corner-indicator");
          }),
        { timeout: 3000 }
      ).catch(() => {});
      const pBefore = await currentReaderProgress();
      await swipeRatio(0.85, 0.5, 0.15, 0.5, 350);
      await browser.waitUntil(
        async () => (await currentReaderProgress()) !== pBefore,
        { timeout: 4000 }
      ).catch(() => {});
      await browser.pause(350);
    }

    await ensureReaderHudVisible();
    await jsClick(".tab-active .page-current [data-testid='reader-toc-btn']");
    await $(".popup.modal-in").waitForExist({ timeout: 5000 });
    await jsClick(".popup.modal-in [data-testid='toc-tab-bookmarks']");
    await browser.pause(500);

    const beforeCount = await browser.execute(function () {
      return document.querySelectorAll("#tab-text-zakladki .bookmarks-list li").length;
    });
    assert.ok(beforeCount >= 3, `Ожидалось >= 3 закладок, получено ${beforeCount}`);

    // Редактирование первой закладки
    await browser.execute(function () {
      var btn = document.querySelector("#tab-text-zakladki .bookmark-actions-link") as HTMLElement | null;
      if (btn) btn.click();
    });
    await browser.pause(400);
    await $(".bookmark-actions-popover.modal-in").waitForExist({ timeout: 5000 });
    await browser.execute(function () {
      var edit = [].slice
        .call(document.querySelectorAll(".bookmark-actions-popover.modal-in li"))
        .filter(function (e: any) {
          return (e.innerText || "").includes("Редактировать");
        })[0] as HTMLElement | undefined;
      if (edit) {
        var link = (edit.querySelector("a, .item-content") as HTMLElement | null) || edit;
        link.click();
      }
    });
    await $(".bookmark-edit-dialog.modal-in").waitForExist({ timeout: 5000 });
    await setInputValue(".bookmark-edit-dialog.modal-in input", "E2E закладка");
    await browser.execute(function () {
      var btns = document.querySelectorAll(".bookmark-edit-dialog.modal-in .dialog-button");
      if (btns[1]) (btns[1] as HTMLElement).click();
    });
    await browser.pause(500);

    assert.ok(
      (await browser.execute(function () {
        var tab = document.querySelector("#tab-text-zakladki");
        return ((tab && tab.textContent) || "").includes("E2E закладка");
      })) === true,
      "Переименованная закладка должна отображаться в списке"
    );

    // Удаление первой закладки
    await browser.execute(function () {
      var btn = document.querySelector("#tab-text-zakladki .bookmark-actions-link") as HTMLElement | null;
      if (btn) btn.click();
    });
    await browser.pause(400);
    await $(".bookmark-actions-popover.modal-in").waitForExist({ timeout: 5000 });
    await browser.execute(function () {
      var del = [].slice
        .call(document.querySelectorAll(".bookmark-actions-popover.modal-in li"))
        .filter(function (e: any) {
          return (e.innerText || "").includes("Удалить");
        })[0] as HTMLElement | undefined;
      if (del) {
        var link = (del.querySelector("a, .item-content") as HTMLElement | null) || del;
        link.click();
      }
    });
    await browser.pause(500);

    const afterCount = await browser.execute(function () {
      return document.querySelectorAll("#tab-text-zakladki .bookmarks-list li").length;
    });
    assert.equal(afterCount, beforeCount - 1, "Закладка должна удалиться");

    await jsClick(".popup.modal-in [data-testid='toc-back-btn']");
    await browser.pause(400);
  });

  it("6) Поиск по слову, переход по результату и навигация между результатами", async () => {
    await ensureReaderHudVisible();
    await jsClick(".tab-active .page-current [data-testid='reader-more-btn']");
    await $("[data-testid='reader-more-search']").waitForExist({ timeout: 5000 });
    await jsClickItemLink("[data-testid='reader-more-search']");
    await $(".popup.modal-in .search-page-searchbar input, .popup.modal-in input[type='search']").waitForExist({
      timeout: 5000,
    });
    await browser.pause(400);

    await setInputValue(".popup.modal-in .search-page-searchbar input, .popup.modal-in input[type='search']", "Господи");
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return document.querySelectorAll(".popup.modal-in .search-results-list li").length > 0;
        }),
      { timeout: 6000, timeoutMsg: "Поиск по слову «Господи» должен вернуть результаты" }
    );

    await jsClickItemLink(".popup.modal-in .search-results-list li");
    await browser.pause(700);
    assert.match(await activePageText(), /из \d+/, "Должен быть выполнен переход к результату поиска");
  });

  it("7) Переключение языка ЦСЯ <-> гражданский", async () => {
    await ensureReaderHudVisible();
    await browser.execute(function () {
      var sel = document.querySelector(".tab-active .page-current select[name='language']") as HTMLSelectElement | null;
      if (sel) {
        sel.value = "cs";
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    await browser.waitUntil(async () => (await activePageText()).includes("ЦС"), {
      timeout: 6000,
      timeoutMsg: "Язык должен переключиться на ЦС",
    });

    await browser.execute(function () {
      var sel = document.querySelector(".tab-active .page-current select[name='language']") as HTMLSelectElement | null;
      if (sel) {
        sel.value = "cs-cf";
        sel.dispatchEvent(new Event("change", { bubbles: true }));
      }
    });
    await browser.waitUntil(async () => (await activePageText()).includes("ГР"), {
      timeout: 6000,
      timeoutMsg: "Язык должен переключиться обратно на ГР",
    });
  });

  it("8) Настройки шрифтов, высоты строки и цветовой схемы вживую", async () => {
    await openTextSettingsSheet();
    const beforeBg = await browser.execute(function () {
      var pg = document.querySelector(".tab-active .page-current .page-content") as HTMLElement | null;
      return pg ? getComputedStyle(pg).backgroundColor : "";
    });

    await openSmartSelect(".text-settings-sheet .text-theme-select");
    await pickSmartSelectOption(/^Сепия$/i);
    await browser.pause(400);

    const afterBg = await browser.execute(function () {
      var pg = document.querySelector(".tab-active .page-current .page-content") as HTMLElement | null;
      return pg ? getComputedStyle(pg).backgroundColor : "";
    });
    assert.notEqual(afterBg, beforeBg, "Цветовая схема должна применяться вживую");
    await closeTextSettingsSheet();
  });

  it("9) Составная книга (Апостол): отображение и иерархическое содержание", async () => {
    await openFavoriteByTitle("апостол", 4000);
    assert.ok((await activePageText()).includes("Апостол"));
    await ensureReaderHudVisible();
    await jsClick(".tab-active .page-current [data-testid='reader-toc-btn']");
    await $(".popup.modal-in").waitForExist({ timeout: 5000 });
    assert.ok(
      await browser.execute(function () {
        return document.querySelectorAll(".popup.modal-in .treeview-item").length > 5;
      }),
      "У составной книги должно отображаться дерево содержания"
    );
    await jsClick(".popup.modal-in [data-testid='toc-back-btn']");
  });

  it("10) Горизонтальное и вертикальное листание (тап и свайп)", async () => {
    await openTextSettingsSheet();
    await openSmartSelect(".text-settings-sheet .page-mode-select");
    await pickSmartSelectOption(/горизонт/i);
    await closeTextSettingsSheet();
    await browser.pause(350);
    await hideReaderHud();

    const p0 = await currentReaderProgress();
    await swipeRatio(0.85, 0.5, 0.15, 0.5, 350);
    await browser.waitUntil(async () => (await currentReaderProgress()) !== p0, {
      timeout: 5000,
      timeoutMsg: "Горизонтальный свайп должен перелистнуть страницу",
    });

    await openTextSettingsSheet();
    await openSmartSelect(".text-settings-sheet .page-mode-select");
    await pickSmartSelectOption(/вертик/i);
    await closeTextSettingsSheet();
    await browser.pause(350);
    await swipeRatio(0.5, 0.8, 0.5, 0.25, 350);
    await browser.pause(500);
  });

  it("11) Листание клавишами громкости (горизонтально и вертикально)", async function () {
    if (!isAndroid()) this.skip();

    await openMenuItem("menu-settings");
    await browser.execute(function () {
      var link = [].slice
        .call(document.querySelectorAll(".tab-active .page-current .item-link"))
        .filter(function (e: any) {
          return (e.innerText || "").includes("Настройки чтения");
        })[0] as HTMLElement | undefined;
      if (link) link.click();
    });
    await browser.pause(500);
    await browser.execute(function () {
      var chk = document.querySelector("[data-testid='sr-volume-buttons'] input[type='checkbox']") as HTMLInputElement | null;
      if (chk && !chk.checked) chk.click();
    });

    await openFavoriteByTitle("молитвы утренние");
    const p0 = await currentReaderProgress();
    await pressVolumeKey("down");
    await browser.waitUntil(async () => (await currentReaderProgress()) !== p0, {
      timeout: 3000,
      timeoutMsg: "Volume Down должен листать вперёд",
    });
    await pressVolumeKey("up");
    await browser.waitUntil(async () => (await currentReaderProgress()) === p0, {
      timeout: 3000,
      timeoutMsg: `Volume Up должен возвращать назад к ${p0}`,
    });
  });

  it("12) Яркость экрана через настройки текста", async function () {
    if (!isAndroid() || isBrowserStack()) this.skip();

    await openTextSettingsSheet();
    await browser.execute(function () {
      var chk = document.querySelector("[data-testid='ts-brightness-system-toggle'] input") as HTMLInputElement | null;
      if (chk && chk.checked) chk.click();
    });
    await browser.pause(400);

    await dragRangeSlider(".text-settings-sheet.modal-in .range-slider", 0.85, 0.3);
    const customBr = await getWindowBrightnessOverride();
    assert.ok(customBr !== null && customBr > 0, `Ожидалась пользовательская яркость > 0, получено ${customBr}`);

    await closeTextSettingsSheet();
    await goToHomeRoot();
    assert.equal(await getWindowBrightnessOverride(), -1, "Вне читалки яркость должна стать системной (-1)");

    await openFavoriteByTitle("молитвы утренние");
    assert.equal(await getWindowBrightnessOverride(), customBr, "При возврате яркость должна восстановиться");

    await openTextSettingsSheet();
    await browser.execute(function () {
      var chk = document.querySelector("[data-testid='ts-brightness-system-toggle'] input") as HTMLInputElement | null;
      if (chk && !chk.checked) chk.click();
    });
    await browser.pause(400);
    assert.equal(await getWindowBrightnessOverride(), -1, "После включения «как в системе» яркость должна стать -1");
  });

  it("13) Яркость свайпом по левому краю", async function () {
    if (!isAndroid() || isBrowserStack()) this.skip();

    await openMenuItem("menu-settings");
    await browser.execute(function () {
      var link = [].slice
        .call(document.querySelectorAll(".tab-active .page-current .item-link"))
        .filter(function (e: any) {
          return (e.innerText || "").includes("Настройки чтения");
        })[0] as HTMLElement | undefined;
      if (link) link.click();
    });
    await browser.pause(500);
    await browser.execute(function () {
      var chk = document.querySelector("[data-testid='sr-edge-brightness'] input[type='checkbox']") as HTMLInputElement | null;
      if (chk && !chk.checked) chk.click();
    });

    await openFavoriteByTitle("молитвы утренние");
    await swipeRatio(0.03, 0.35, 0.03, 0.72, 500);
    await browser.pause(600);
    const afterSwipe = await getWindowBrightnessOverride();
    assert.ok(afterSwipe !== null && afterSwipe !== -1, "Свайп по левому краю должен реально менять системный override яркости");
  });

  it("13a) Аппаратная кнопка «Назад»: выход из читалки и возврат по структуре", async function () {
    if (!isAndroid()) this.skip();

    // 1. В режиме читалки нажатие аппаратной кнопки «Назад» выходит из читалки на предыдущий экран
    const inReaderBefore = await browser.execute(function () {
      return !!document.querySelector(".tab-active .page-current [data-testid='reader-toc-btn']");
    });
    assert.equal(inReaderBefore, true, "Перед нажатием «Назад» должна быть открыта читалка");

    await pressBackKey();
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return (
            !document.querySelector(".tab-active .page-current [data-testid='reader-toc-btn']") &&
            !document.querySelector("#view-home .page-current .navbar .back")
          );
        }),
      {
        timeout: 5000,
        timeoutMsg: "Нажатие аппаратной кнопки «Назад» должно выйти из режима читалки",
      }
    );

    // 2. Возврат по вложенной структуре: Главная -> Настройки -> Настройки чтения -> Назад -> Назад
    await openMenuItem("menu-settings");
    await browser.execute(function () {
      var link = [].slice
        .call(document.querySelectorAll(".tab-active .page-current .item-link"))
        .filter(function (e: any) {
          return (e.innerText || "").indexOf("Настройки чтения") !== -1;
        })[0] as HTMLElement | undefined;
      if (link) link.click();
    });
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return !!document.querySelector(".tab-active .page-current [data-testid='sr-volume-buttons']");
        }),
      { timeout: 5000, timeoutMsg: "Страница «Настройки чтения» не открылась" }
    );

    await pressBackKey();
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return !document.querySelector(".tab-active .page-current [data-testid='sr-volume-buttons']");
        }),
      { timeout: 5000, timeoutMsg: "Кнопка «Назад» должна вернуть с «Настроек чтения» в «Настройки»" }
    );
    await browser.pause(400);

    await pressBackKey();
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return !document.querySelector("#view-home .page-current .navbar .back");
        }),
      { timeout: 5000, timeoutMsg: "Кнопка «Назад» должна вернуть из «Настроек» на главный экран" }
    );

    // 3. Возврат с другой вкладки на главную
    await openTab("prayers");
    const activeBeforeTabBack = await browser.execute(function () {
      var t = document.querySelector(".view.tab-active");
      return t ? t.id : "";
    });
    assert.equal(activeBeforeTabBack, "view-prayers", "Должна быть активна вкладка «Молитвы»");

    await pressBackKey();
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          var t = document.querySelector(".view.tab-active");
          return !!t && t.id === "view-home";
        }),
      { timeout: 5000, timeoutMsg: "Кнопка «Назад» на корневой вкладке должна вернуть на «Главную»" }
    );
  });
});
