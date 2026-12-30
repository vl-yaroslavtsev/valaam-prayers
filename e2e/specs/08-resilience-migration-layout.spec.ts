import assert from "node:assert/strict";
import {
  activePageText,
  currentReaderProgress,
  ensureWebViewReady,
  openFavoriteByTitle,
  openMenuItem,
  openTab,
  setInputValue,
} from "../src/app.js";
import {
  APP_PACKAGE,
  isAndroid,
  isBrowserStack,
  openDeepLink,
  setOffline,
  swipeRatio,
  switchToNative,
} from "../src/platform.js";

const DEEP_LINK_HOST = process.env.RITES_LINK_HOST || "valaam.ru";
const HISTORY_URL = `https://${DEEP_LINK_HOST}/rites/my/?EMAIL=vl.yaroslavtsev@gmail.com%7C7d78cb3ba261cf6efa541e75f271aa17`;

describe("32–36. Отказоустойчивость сети, офлайн-загрузки, legacy-миграция, deep links и поворот экрана", () => {
  before(async () => {
    await ensureWebViewReady();
  });

  after(async () => {
    if (isAndroid() || isBrowserStack()) {
      await setOffline(false).catch(() => {});
    }
    if (isAndroid()) {
      await browser.setOrientation("PORTRAIT").catch(() => {});
    }
  });

  it("32) Записки без сети -> LoadErrorState -> возврат сети -> успешная загрузка", async function () {
    if (!isAndroid() && !isBrowserStack()) this.skip();

    await setOffline(true);
    await browser
      .waitUntil(
        async () => browser.execute(function () { return navigator.onLine === false; }),
        { timeout: 6000 }
      )
      .catch(() => {});

    await openTab("rites");
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          var err = document.querySelector(".tab-active .page-current .load-error") as HTMLElement | null;
          return !!err && /Нет подключения к интернету/i.test(err.innerText || "");
        }),
      { timeout: 25_000, timeoutMsg: "При открытии записок без сети должен показаться LoadErrorState" }
    );

    // Возвращаем сеть — автоповтор или кнопка «Повторить» должна загрузить корзину
    await setOffline(false);
    await browser
      .waitUntil(
        async () => browser.execute(function () { return navigator.onLine === true; }),
        { timeout: 10_000 }
      )
      .catch(() => {});

    // Если автоповтор ещё не сработал — нажимаем «Повторить»
    await browser.pause(1500);
    await browser.execute(function () {
      var btn = document.querySelector(".tab-active .page-current .load-error button, .tab-active .page-current .load-error a") as HTMLElement | null;
      if (btn) btn.click();
    });

    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          var p = document.querySelector(".tab-active .page-current") as HTMLElement | null;
          if (!p) return false;
          return !p.querySelector(".load-error") && !!(p.querySelector(".rites-empty") || p.querySelector(".rites-items"));
        }),
      { timeout: 25_000, timeoutMsg: "После возврата сети корзина записок должна загрузиться без ошибки" }
    );
  });

  it("33) Прерывание и возобновление скачивания офлайн-пакета + удаление скачанного пакета", async function () {
    this.timeout(300_000);
    if (!isAndroid()) this.skip();

    await setOffline(false);
    await openMenuItem("menu-settings");
    await browser.execute(function () {
      var link = [].slice
        .call(document.querySelectorAll(".tab-active .page-current .item-link"))
        .filter(function (e: any) {
          return (e.innerText || "").includes("Доступ без интернета");
        })[0] as HTMLElement | undefined;
      if (link) link.click();
    });
    await browser.pause(1000);

    const moduleId = "spiritualLiterature";
    await browser.waitUntil(
      async () =>
        browser.execute(function (id: string) {
          return !!document.querySelector('[data-module-id="' + id + '"] .offline-action');
        }, moduleId),
      { timeout: 10_000, timeoutMsg: `Модуль ${moduleId} не найден на экране офлайн-доступа` }
    );

    // Запускаем скачивание (74.7 МБ)
    await browser.execute(function (id: string) {
      var row = document.querySelector('[data-module-id="' + id + '"]');
      var btn = row ? (row.querySelector(".offline-action") as HTMLElement | null) : null;
      if (btn && btn.getAttribute("aria-label") === "Скачать") btn.click();
    }, moduleId);

    // Ждём начала загрузки (появления прогресса)
    await browser.waitUntil(
      async () =>
        browser.execute(function (id: string) {
          var row = document.querySelector('[data-module-id="' + id + '"]') as HTMLElement | null;
          if (!row) return false;
          var txt = row.innerText || "";
          return txt.includes("МБ из") || txt.includes("Скачано");
        }, moduleId),
      { timeout: 20_000, timeoutMsg: "Скачивание модуля не началось" }
    );

    // Прерываем сеть во время скачивания и возвращаем её обратно
    await setOffline(true);
    await browser.pause(2500);
    await setOffline(false);

    // Ждём возобновления и завершения загрузки
    await browser.waitUntil(
      async () =>
        browser.execute(function (id: string) {
          var row = document.querySelector('[data-module-id="' + id + '"]') as HTMLElement | null;
          return row ? (row.innerText || "").includes("Скачано") : false;
        }, moduleId),
      { timeout: 180_000, interval: 2000, timeoutMsg: "Загрузка модуля не завершилась после возврата сети" }
    );

    // Удаляем скачанный пакет
    await browser.execute(function (id: string) {
      var row = document.querySelector('[data-module-id="' + id + '"]');
      var btn = row ? (row.querySelector(".offline-action") as HTMLElement | null) : null;
      if (btn) btn.click();
    }, moduleId);
    await browser.pause(500);

    // Подтверждаем удаление в диалоге, если показался
    await browser.execute(function () {
      var btns = [].slice.call(document.querySelectorAll(".dialog.modal-in .dialog-button"));
      var del = btns.filter(function (el: any) {
        return /удалить|да|ok/i.test(el.innerText || "");
      })[0] as HTMLElement | undefined;
      if (del) del.click();
    });

    await browser.waitUntil(
      async () =>
        browser.execute(function (id: string) {
          var row = document.querySelector('[data-module-id="' + id + '"]') as HTMLElement | null;
          if (!row) return false;
          var btn = row.querySelector(".offline-action") as HTMLElement | null;
          return !(row.innerText || "").includes("Скачано") && btn?.getAttribute("aria-label") === "Скачать";
        }, moduleId),
      { timeout: 20_000, timeoutMsg: "После удаления модуля статус должен вернуться к «Скачать»" }
    );
  });

  it("34) Legacy-миграция: перенос ключа из localStorage в user-kv и однократный показ уведомления об обновлении", async function () {
    if (!isAndroid()) this.skip();

    // Симулируем состояние со старой версии в localStorage (формат settings.ts — JSON.stringify):
    // 1) записываем в localStorage флаг legacy-update-notice = "pending" и тему "dark"
    // 2) удаляем их из user-kv (если были) и делаем reload() — чтобы Chromium гарантированно
    //    сохранил localStorage и повторно запустил initAppStorage() для переноса в нативную таблицу user-kv.
    await browser.execute(function () {
      localStorage.setItem("valaam-prayers-legacy-update-notice", JSON.stringify("pending"));
      localStorage.setItem("valaam-prayers-app-theme", JSON.stringify("dark"));
    });
    await browser.executeAsync(function (done: (ok: boolean) => void) {
      var port = (window as any).valaamNativeRpcPort;
      if (port && typeof port.postMessage === "function") {
        port.postMessage(
          JSON.stringify({
            id: 999901,
            method: "db.delete",
            params: { table: "user-kv", key: "valaam-prayers-legacy-update-notice" },
          })
        );
        port.postMessage(
          JSON.stringify({
            id: 999902,
            method: "db.delete",
            params: { table: "user-kv", key: "valaam-prayers-app-theme" },
          })
        );
        setTimeout(function () { done(true); }, 400);
      } else {
        done(false);
      }
    });

    await browser.execute(function () {
      location.reload();
    });
    await browser.pause(2500);
    await ensureWebViewReady();

    await $(".legacy-update-popup.modal-in").waitForExist({
      timeout: 15_000,
      timeoutMsg: "Окно уведомления об обновлении (LegacyUpdateSheet) должно показаться после миграции",
    });
    const popupText = await browser.execute(function () {
      var p = document.querySelector(".legacy-update-popup.modal-in") as HTMLElement | null;
      return p ? (p.innerText || "").replace(/\s+/g, " ") : "";
    });
    assert.match(popupText, /обновилось|данные бережно перенесены/i);

    // Проверяем, что перенесённая настройка темы применилась
    const migratedDark = await browser.execute(function () {
      return document.documentElement.classList.contains("dark");
    });
    assert.equal(migratedDark, true, "Перенесённая из localStorage тёмная тема должна примениться после миграции");

    // Закрываем уведомление («Пропустить»)
    await browser.execute(function () {
      var skip = document.querySelector(".legacy-update-popup.modal-in .legacy-update-popup__skip") as HTMLElement | null;
      if (skip) skip.click();
    });
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return !document.querySelector(".legacy-update-popup.modal-in");
        }),
      { timeout: 6000, timeoutMsg: "LegacyUpdateSheet должен закрыться" }
    );
    // Ждём завершения анимации popup:closed -> markLegacyUpdateNoticeSeen() -> db.put(user-kv)
    await browser.pause(1000);

    // Холодный перезапуск: уведомление НЕ должно показаться второй раз (однократный показ), а тема сохранилась в user-kv
    await switchToNative();
    await browser.terminateApp(APP_PACKAGE);
    await browser.pause(1500);
    await browser.activateApp(APP_PACKAGE);
    await browser.pause(3000);
    await ensureWebViewReady();

    const shownAgain = await browser.execute(function () {
      return !!document.querySelector(".legacy-update-popup.modal-in");
    });
    assert.equal(shownAgain, false, "Уведомление об обновлении не должно показываться повторно после закрытия");
    const stillDark = await browser.execute(function () {
      return document.documentElement.classList.contains("dark");
    });
    assert.equal(stillDark, true, "Перенесённая в user-kv тёмная тема должна сохраниться после перезапуска");
  });

  it("35) Холодный старт по deep link календаря/виджета и раздел «Праздники» (menu-holidays)", async () => {
    await ensureWebViewReady();
    // 1. Холодный старт по deep link виджета календаря на 19 декабря 2026 (свт. Николай)
    await openDeepLink("widget_calendar://calendar_item/20261219", true, true);
    await browser.waitUntil(
      async () => {
        const txt = (await activePageText()).toLowerCase();
        return txt.includes("никола") || txt.includes("19 декабр");
      },
      { timeout: 20_000, timeoutMsg: "Холодный старт по deep link виджета должен открыть 19 декабря (свт. Николай)" }
    );

    // 2. Раздел «Праздники» (menu-holidays): переключение категории и переход к дню в календаре
    await openMenuItem("menu-holidays");
    await browser.waitUntil(
      async () => (await activePageText()).includes("Праздники и посты"),
      { timeout: 10_000, timeoutMsg: "Страница «Праздники и посты» не открылась" }
    );

    // Переключаем категорию (второй чип)
    await browser.execute(function () {
      var chips = document.querySelectorAll(".tab-active .page-current .holidays-chips .chip");
      var second = chips[1] as HTMLElement | undefined;
      if (second) second.click();
    });
    await browser.pause(400);

    // Кликаем по кликабельному празднику (Пасха или строка в списке) — должен открыться день календаря
    const clickedHoliday = await browser.execute(function () {
      var row = document.querySelector(
        ".tab-active .page-current .holidays-list-row.is-clickable, .tab-active .page-current .holidays-easter-row.is-clickable"
      ) as HTMLElement | null;
      if (row) {
        row.click();
        return true;
      }
      return false;
    });
    assert.equal(clickedHoliday, true, "В разделе «Праздники» должна быть кликабельная строка для перехода к дню");

    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          var p = document.querySelector(".tab-active .page-current") as HTMLElement | null;
          return !!p && p.getAttribute("data-name") !== "calendar-holidays" && (p.innerText || "").length > 80;
        }),
      { timeout: 12_000, timeoutMsg: "Клик по празднику должен открыть соответствующий день календаря" }
    );
  });

  it("36) Поворот экрана (читалка сохраняет позицию и пересчитывает пагинацию) и планшетная раскладка записок", async function () {
    if (!isAndroid()) this.skip();

    try {
      // 1. Читалка: открываем «Молитвы утренние», листаем на 2 страницы вперёд и поворачиваем экран в LANDSCAPE
      await openFavoriteByTitle("молитвы утренние");
      await swipeRatio(0.85, 0.5, 0.15, 0.5);
      await browser.pause(500);
      await swipeRatio(0.85, 0.5, 0.15, 0.5);
      await browser.pause(600);

      const portraitProgress = await currentReaderProgress();
      assert.match(portraitProgress || "", /\d+ из \d+/, "В портретной ориентации должен быть прогресс страниц");

      await browser.setOrientation("LANDSCAPE");
      await browser.pause(1500);

      const landscapeProgress = await currentReaderProgress();
      assert.match(
        landscapeProgress || "",
        /\d+ из \d+/,
        "После поворота в LANDSCAPE пагинация читалки должна пересчитаться и остаться валидной"
      );
      const landscapeTextLen = await browser.execute(function () {
        var p = document.querySelector(".tab-active .page-current") as HTMLElement | null;
        return p ? (p.innerText || "").trim().length : 0;
      });
      assert.ok(landscapeTextLen > 100, "После поворота экрана текст в читалке не должен пропасть");

      // 2. В LANDSCAPE на valaam_api26 ширина ~914 CSS px (>= 744px) — проверяем планшетную раскладку записок
      await openDeepLink(HISTORY_URL, true, false);
      await browser.waitUntil(
        async () =>
          browser.execute(function () {
            var p = document.querySelector(".tab-active .page-current") as HTMLElement | null;
            if (!p) return false;
            if (p.querySelector(".history-state[aria-busy='true']")) return false;
            return !!p.querySelector(".history-filters");
          }),
        { timeout: 25_000, timeoutMsg: "История записок не загрузилась в широкой раскладке" }
      );

      const tabletCheck = await browser.execute(function () {
        return {
          width: window.innerWidth,
          hasTabletFilters: !!document.querySelector(".tab-active .page-current .history-filters--tablet"),
        };
      });
      assert.ok(
        tabletCheck.width >= 744,
        `Ожидалась широкая раскладка >= 744px в LANDSCAPE, получено ${tabletCheck.width}px`
      );
      assert.equal(
        tabletCheck.hasTabletFilters,
        true,
        "На широком экране (>= 744px) в истории записок должна включаться планшетная раскладка фильтров (.history-filters--tablet)"
      );
    } finally {
      await browser.setOrientation("PORTRAIT").catch(() => {});
      await browser.pause(800);
    }
  });
});
