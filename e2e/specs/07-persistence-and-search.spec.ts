import assert from "node:assert/strict";
import {
  activePageText,
  currentReaderProgress,
  dismissTutorials,
  ensureReaderHudVisible,
  ensureWebViewReady,
  goBackInActiveTab,
  goToHomeRoot,
  openFavoriteByTitle,
  openMenuItem,
  openTab,
  setInputValue,
  tapBookmarkCorner,
} from "../src/app.js";
import {
  APP_PACKAGE,
  isAndroid,
  isBrowserStack,
  setOffline,
  swipeCssPoints,
  swipeRatio,
  switchToNative,
  tapCssPoint,
} from "../src/platform.js";

describe("29–31. Сохранность данных (избранное, прогресс, закладки) и глобальный поиск", () => {
  before(async () => {
    await ensureWebViewReady();
  });

  after(async () => {
    if (isAndroid() || isBrowserStack()) {
      await setOffline(false).catch(() => {});
    }
  });

  async function wipeWebStorageAndRestart(): Promise<void> {
    if (!isAndroid()) return;
    await browser.execute(function () {
      var h = (window as any).androidJsHandler;
      if (h && typeof h.debugDeleteWebStorage === "function") {
        h.debugDeleteWebStorage();
      }
    });
    await browser.pause(1200);
    await switchToNative();
    await browser.terminateApp(APP_PACKAGE);
    await browser.pause(1200);
    await browser.activateApp(APP_PACKAGE);
    await browser.pause(2500);
    await ensureWebViewReady();
  }

  it("29) Избранное на Главной: добавление, сортировка, удаление и сохранность после WebStorage.deleteAllData() и перезапуска", async function () {
    // 1. Открываем раздел «Молитвы» и добавляем в избранное первую молитву, которой ещё нет в избранном
    await openTab("prayers");
    await browser.pause(600);

    // Открываем первый подраздел/молитву в «Молитвах»
    const openedPrayer = await browser.execute(function () {
      var links = [].slice.call(document.querySelectorAll("#view-prayers .page-current .item-link")) as HTMLElement[];
      if (links[0]) {
        links[0].click();
        return (links[0].innerText || "").trim();
      }
      return "";
    });
    assert.ok(openedPrayer, "В разделе «Молитвы» должны быть пункты");
    await browser.pause(1000);

    // Если открылся список, открываем первую конечную молитву внутри
    for (let depth = 0; depth < 3; depth++) {
      const inReader = await browser.execute(function () {
        return !!document.querySelector("#view-prayers .page-current [data-testid='reader-settings-btn']");
      });
      if (inReader) break;
      await browser.execute(function () {
        var links = [].slice.call(document.querySelectorAll("#view-prayers .page-current .item-link")) as HTMLElement[];
        if (links[0]) links[0].click();
      });
      await browser.pause(1200);
    }

    await ensureReaderHudVisible();
    const addedTitle = await browser.execute(function () {
      var t = document.querySelector("#view-prayers .page-current .navbar .title") as HTMLElement | null;
      return t ? (t.innerText || "").replace(/\s+/g, " ").trim() : "";
    });

    // Нажимаем на звёздочку избранного (кнопка сразу перед reader-settings-btn)
    await browser.execute(function () {
      var settingsBtn = document.querySelector(
        "#view-prayers .page-current [data-testid='reader-settings-btn']"
      ) as HTMLElement | null;
      var favBtn = settingsBtn ? (settingsBtn.previousElementSibling as HTMLElement | null) : null;
      var icon = favBtn ? (favBtn.querySelector(".icon") as HTMLElement | null) : null;
      // Если ещё не в избранном — добавляем (если уже в избранном, оставляем)
      if (icon) {
        var isFilled = icon.innerHTML.indexOf("favorite-filled") !== -1 || icon.className.indexOf("filled") !== -1;
        if (!isFilled) icon.click();
      }
    });
    await browser.pause(600);

    // 2. Переходим на Главную: проверяем список избранного, переупорядочиваем и удаляем последний элемент
    await goToHomeRoot();
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return document.querySelectorAll("#view-home .favorites-list li[data-id]").length >= 3;
        }),
      { timeout: 10_000, timeoutMsg: "На Главной должно быть минимум 3 элемента избранного" }
    );

    const idsBefore = await browser.execute(function () {
      return [].slice
        .call(document.querySelectorAll("#view-home .favorites-list li[data-id]"))
        .map(function (el: any) {
          return el.getAttribute("data-id") || "";
        });
    });
    assert.ok(idsBefore.length >= 3, `Ожидалось >= 3 избранных, получено ${idsBefore.length} (${addedTitle})`);

    // Включаем режим редактирования/сортировки и закрываем обучающую подсказку по сортировке, если показалась
    await browser.execute(function () {
      var edit = document.querySelector("#view-home .home-edit-link") as HTMLElement | null;
      if (edit) edit.click();
    });
    await browser.pause(500);
    await dismissTutorials();
    await browser.pause(300);

    // Перетаскиваем первый элемент вниз (на место второго) за .sortable-handler
    const dragPts = await browser.execute(function () {
      var handles = document.querySelectorAll("#view-home .favorites-list li[data-id] .sortable-handler");
      if (handles.length < 2) return null;
      var r0 = (handles[0] as HTMLElement).getBoundingClientRect();
      var r1 = (handles[1] as HTMLElement).getBoundingClientRect();
      return {
        x1: r0.left + r0.width / 2,
        y1: r0.top + r0.height / 2,
        x2: r1.left + r1.width / 2,
        y2: r1.bottom + 12,
      };
    });
    if (dragPts) {
      await swipeCssPoints(dragPts.x1, dragPts.y1, dragPts.x2, dragPts.y2, 600);
      await browser.pause(700);
    }

    // Удаляем последний элемент тапом по его .delete-handler
    const deleteTarget = await browser.execute(function () {
      var items = document.querySelectorAll("#view-home .favorites-list li[data-id]");
      var last = items[items.length - 1] as HTMLElement | undefined;
      if (!last) return null;
      last.scrollIntoView({ block: "center" });
      var id = last.getAttribute("data-id") || "";
      var del = last.querySelector(".delete-handler") as HTMLElement | null;
      if (!del) return null;
      var r = del.getBoundingClientRect();
      return { id: id, x: r.left + r.width / 2, y: r.top + r.height / 2 };
    });
    assert.ok(deleteTarget && deleteTarget.id, "Не удалось найти кнопку удаления последнего избранного");
    await tapCssPoint(deleteTarget.x, deleteTarget.y);
    const deletedId = deleteTarget.id;
    await browser.waitUntil(
      async () =>
        browser.execute(function (id: string) {
          return !document.querySelector('#view-home .favorites-list li[data-id="' + id + '"]');
        }, deletedId),
      { timeout: 6000, timeoutMsg: "Удалённый элемент должен исчезнуть из избранного" }
    );

    // Выходим из режима редактирования
    await browser.execute(function () {
      var edit = document.querySelector("#view-home .home-edit-link") as HTMLElement | null;
      if (edit && document.querySelector("#view-home .favorites-list.sortable-enabled")) {
        edit.click();
      }
    });
    await browser.pause(600);

    const idsAfterEdit: string[] = await browser.execute(function () {
      return [].slice
        .call(document.querySelectorAll("#view-home .favorites-list li[data-id]"))
        .map(function (el: any) {
          return String(el.getAttribute("data-id") || "");
        });
    });
    assert.equal(idsAfterEdit.includes(deletedId), false, "Удалённый элемент должен исчезнуть из избранного");

    // 3. Очищаем WebStorage и полностью перезапускаем приложение
    await wipeWebStorageAndRestart();
    await goToHomeRoot();
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return document.querySelectorAll("#view-home .favorites-list li[data-id]").length >= 2;
        }),
      { timeout: 15_000, timeoutMsg: "Избранное должно загрузиться после перезапуска" }
    );

    const idsAfterRestart = await browser.execute(function () {
      return [].slice
        .call(document.querySelectorAll("#view-home .favorites-list li[data-id]"))
        .map(function (el: any) {
          return el.getAttribute("data-id") || "";
        });
    });
    assert.deepEqual(
      idsAfterRestart,
      idsAfterEdit,
      "Состав и порядок избранного должны сохраниться после WebStorage.deleteAllData() и перезапуска"
    );
  });

  it("30) Прогресс чтения, закладки и история чтения сохраняются после WebStorage.deleteAllData() и перезапуска", async function () {
    await openFavoriteByTitle("молитвы утренние");
    const pStart = await currentReaderProgress();
    assert.match(pStart || "", /\d+ из \d+/, "Читалка должна показать прогресс страниц");

    // Листаем на 2 страницы вперёд
    await swipeRatio(0.85, 0.5, 0.15, 0.5);
    await browser.pause(600);
    await swipeRatio(0.85, 0.5, 0.15, 0.5);
    await browser.pause(700);

    const pTarget = await currentReaderProgress();
    assert.notEqual(pTarget, pStart, "После листания прогресс чтения должен измениться");

    // Добавляем закладку в правом верхнем углу
    await tapBookmarkCorner();
    await browser.pause(600);

    // Очищаем WebStorage и полностью перезапускаем приложение
    await wipeWebStorageAndRestart();

    // На Главной в блоке «Сейчас читаю» должна сохраниться история чтения («Молитвы утренние»)
    await goToHomeRoot();
    await browser.pause(800);
    const homeText = await activePageText();
    assert.match(homeText, /Сейчас читаю/i);
    assert.match(homeText, /утренние/i, "В истории чтения на Главной должны сохраниться «Молитвы утренние»");

    // Открываем «Молитвы утренние» снова — должны вернуться на ту же страницу
    await openFavoriteByTitle("молитвы утренние");
    const pAfterRestart = await currentReaderProgress();
    assert.equal(
      pAfterRestart,
      pTarget,
      `Прогресс чтения должен сохраниться после перезапуска (ожидалось ${pTarget}, получено ${pAfterRestart})`
    );

    // Проверяем, что закладка сохранилась (открываем содержание -> вкладка «Закладки»)
    await ensureReaderHudVisible();
    await browser.execute(function () {
      var btn = document.querySelector(".tab-active .page-current [data-testid='reader-toc-btn']") as HTMLElement | null;
      if (btn) btn.click();
    });
    await $(".popup.modal-in").waitForExist({ timeout: 6000 });
    await browser.execute(function () {
      var tab = [].slice
        .call(document.querySelectorAll(".popup.modal-in .tab-link, .popup.modal-in a, .popup.modal-in button"))
        .filter(function (el: any) {
          return /закладк/i.test(el.innerText || "");
        })[0] as HTMLElement | undefined;
      if (tab) tab.click();
    });
    await browser.pause(500);
    const bookmarksText = await browser.execute(function () {
      var p = document.querySelector(".popup.modal-in") as HTMLElement | null;
      return p ? (p.innerText || "").replace(/\s+/g, " ") : "";
    });
    assert.equal(
      /закладок пока нет|нет закладок/i.test(bookmarksText),
      false,
      `После перезапуска добавленная закладка должна сохраниться, получено: ${bookmarksText.slice(0, 200)}`
    );
    await browser.execute(function () {
      var back = document.querySelector(".popup.modal-in [data-testid='toc-back-btn']") as HTMLElement | null;
      if (back) back.click();
    });
    await browser.pause(400);
  });

  it("31) Глобальный поиск (menu-search): онлайн и офлайн, переход к тексту и на страницу святого", async function () {
    async function ensureOnSearchPage(): Promise<void> {
      const onSearch = await browser.execute(function () {
        return !!document.querySelector(".tab-active .page-current.search-page");
      });
      if (!onSearch) {
        await goBackInActiveTab();
        await browser.pause(500);
        const nowOnSearch = await browser.execute(function () {
          return !!document.querySelector(".tab-active .page-current.search-page");
        });
        if (!nowOnSearch) {
          await openMenuItem("menu-search");
        }
      }
      await $(".tab-active .page-current.search-page").waitForExist({ timeout: 8000 });
    }

    async function runGlobalSearch(query: string, expectOfflineNotice = false): Promise<void> {
      await ensureOnSearchPage();
      await browser.execute(function () {
        var clr = document.querySelector(".tab-active .page-current.search-page .search-field__clear") as HTMLElement | null;
        if (clr) clr.click();
      });
      await browser.pause(200);
      await setInputValue(
        ".tab-active .page-current.search-page input[type='search'], .tab-active .page-current.search-page .searchbar input",
        query
      );
      await browser.pause(200);
      await browser.execute(function () {
        var form = document.querySelector(".tab-active .page-current.search-page form.searchbar") as HTMLFormElement | null;
        if (form) form.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      });
      await browser.waitUntil(
        async () =>
          browser.execute(function (wantNotice: boolean) {
            var p = document.querySelector(".tab-active .page-current.search-page") as HTMLElement | null;
            if (!p) return false;
            if (wantNotice && !p.querySelector(".search-notice")) return false;
            return !!(p.querySelector(".search-card") || (p.innerText || "").includes("Ничего не найдено"));
          }, expectOfflineNotice),
        { timeout: 25_000, timeoutMsg: `Результаты глобального поиска по «${query}» не появились` }
      );
    }

    // 1. Онлайн-поиск святого («Николай») и переход на страницу святого
    await setOffline(false).catch(() => {});
    await openMenuItem("menu-search");
    await runGlobalSearch("Николай");

    const openedSaint = await browser.execute(function () {
      var cards = [].slice.call(
        document.querySelectorAll(".tab-active .page-current.search-page .search-card")
      ) as HTMLAnchorElement[];
      var saintCard = cards.filter(function (a) {
        return (a.getAttribute("href") || "").indexOf("/saints/") === 0;
      })[0];
      if (saintCard) {
        saintCard.click();
        return true;
      }
      return false;
    });
    assert.equal(openedSaint, true, "В онлайн-поиске по «Николай» должна быть карточка святого");
    await browser.waitUntil(
      async () => (await activePageText()).toLowerCase().includes("никола"),
      { timeout: 15_000, timeoutMsg: "Страница святого из поиска не открылась" }
    );
    await goBackInActiveTab();
    await browser.pause(500);

    // 2. Онлайн-поиск молитвы («Отче наш») и переход в читалку
    await runGlobalSearch("Отче наш");
    const openedPrayer = await browser.execute(function () {
      var cards = [].slice.call(
        document.querySelectorAll(".tab-active .page-current.search-page .search-card")
      ) as HTMLAnchorElement[];
      var prayerCard =
        cards.filter(function (a) {
          var href = a.getAttribute("href") || "";
          return href.indexOf("/prayers/") === 0 || href.indexOf("/text/") !== -1;
        })[0] || cards[0];
      if (prayerCard) {
        prayerCard.click();
        return true;
      }
      return false;
    });
    assert.equal(openedPrayer, true, "В онлайн-поиске по «Отче наш» должен быть результат");
    await browser.waitUntil(
      async () => Boolean(await currentReaderProgress()) || (await activePageText()).length > 100,
      { timeout: 15_000, timeoutMsg: "Текст молитвы из поиска не открылся" }
    );
    await goBackInActiveTab();
    await browser.pause(500);

    // 3. Офлайн-поиск: отключаем сеть, ждём navigator.onLine === false, проверяем локальный индекс
    if (isAndroid() || isBrowserStack()) {
      await setOffline(true);
      await browser
        .waitUntil(
          async () => browser.execute(function () { return navigator.onLine === false; }),
          { timeout: 6000 }
        )
        .catch(() => {});
      await runGlobalSearch("Утренние", true);
      const offlineNotice = await browser.execute(function () {
        var n = document.querySelector(".tab-active .page-current.search-page .search-notice") as HTMLElement | null;
        return n ? (n.innerText || "").trim() : "";
      });
      assert.match(
        offlineNotice,
        /Нет связи с сервером|только по названиям/i,
        `В офлайн-поиске должно появиться уведомление о локальном поиске, получено: ${offlineNotice}`
      );
      const offlineCards = await browser.execute(function () {
        return document.querySelectorAll(".tab-active .page-current.search-page .search-card").length;
      });
      assert.ok(offlineCards > 0, "Офлайн-поиск по «Утренние» должен находить результаты из локального индекса");
      await setOffline(false);
    }
  });
});
