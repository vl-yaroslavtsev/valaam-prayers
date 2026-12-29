import assert from "node:assert/strict";
import {
  activePageText,
  ensureWebViewReady,
  openMenuItem,
  openTab,
  pickSmartSelectOption,
  setInputValue,
} from "../src/app.js";
import {
  APP_PACKAGE,
  isAndroid,
  switchToNative,
  switchToWebView,
} from "../src/platform.js";

const TEST_CARD_NUMBER = "5555555555554477";
const TEST_CARD_EXPIRY = "1230";
const TEST_CARD_CVC = "123";
const TEST_EMAIL = "e2e-webstorage@valaam.ru";
const TEST_RITE_NAME = "Александра";

describe("24. Подача записки картой ЮKassa и сохранность данных после WebStorage.deleteAllData()", () => {
  before(async () => {
    await ensureWebViewReady();
  });

  async function waitForRitesCartReady(): Promise<void> {
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          var p = document.querySelector(".tab-active .page-current") as HTMLElement | null;
          if (!p) return false;
          if (p.querySelector(".rites-state[aria-busy='true']")) return false;
          return !!(p.querySelector(".rites-empty") || p.querySelector(".rites-items") || p.querySelector(".load-error"));
        }),
      { timeout: 25_000, timeoutMsg: "Корзина записок не загрузилась" }
    );
    const errText = await browser.execute(function () {
      var err = document.querySelector(".tab-active .page-current .load-error") as HTMLElement | null;
      return err ? (err.innerText || "").replace(/\s+/g, " ").trim() : "";
    });
    assert.equal(errText, "", `Ошибка загрузки корзины записок: ${errText}`);
  }

  async function waitForRitesHistoryReady(): Promise<void> {
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          var p = document.querySelector(".tab-active .page-current") as HTMLElement | null;
          if (!p) return false;
          if (p.querySelector(".history-state[aria-busy='true']")) return false;
          return !!(
            p.querySelector(".history-filters") ||
            p.querySelector(".history-list") ||
            p.querySelector(".rites-empty") ||
            p.querySelector(".load-error")
          );
        }),
      { timeout: 25_000, timeoutMsg: "История записок не загрузилась" }
    );
    const errText = await browser.execute(function () {
      var err = document.querySelector(".tab-active .page-current .load-error") as HTMLElement | null;
      return err ? (err.innerText || "").replace(/\s+/g, " ").trim() : "";
    });
    assert.equal(errText, "", `Ошибка загрузки истории записок: ${errText}`);
  }

  async function addRiteToCart(name: string): Promise<void> {
    await browser.execute(function () {
      var btn = [].slice
        .call(document.querySelectorAll(".tab-active .page-current button, .tab-active .page-current a"))
        .filter(function (e: any) {
          return /подать записку|добавить записку/i.test(e.innerText || "");
        })[0] as HTMLElement | undefined;
      if (btn) btn.click();
    });
    await $(".rite-popup.modal-in").waitForExist({ timeout: 5000 });
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return !!document.querySelector(".rite-popup.modal-in .rite-name-row");
        }),
      { timeout: 20_000, timeoutMsg: "Форма подачи записки не загрузилась" }
    );

    await browser.execute(function () {
      var row = document.querySelector(".rite-popup.modal-in .rite-name-row") as HTMLElement | null;
      if (row) row.click();
    });
    await $(".rite-name-sheet.modal-in input[name='sheet-name']").waitForExist({ timeout: 5000 });
    await setInputValue(".rite-name-sheet.modal-in input[name='sheet-name']", name);
    await browser.pause(300);
    await browser.execute(function () {
      var done = document.querySelector(".rite-name-sheet.modal-in .rite-name-sheet__done") as HTMLElement | null;
      if (done) done.click();
    });
    await browser.pause(400);

    await browser.execute(function () {
      var add = document.querySelector(".rite-popup.modal-in .rite-submit") as HTMLElement | null;
      if (add) add.click();
    });
    await browser.waitUntil(async () => (await activePageText()).includes(name), {
      timeout: 15_000,
      timeoutMsg: `Записка с именем «${name}» должна появиться в корзине`,
    });
  }

  /** Проходит нативный экран оплаты YooKassa SDK (Android) тестовой картой (RU и EN локали). */
  async function completeYooKassaCardPaymentOnAndroid(): Promise<void> {
    await switchToNative();

    // Ждём появления экрана ЮKassa SDK (выбор способа оплаты или сразу форма карты)
    await browser.waitUntil(
      async () => {
        const src = await browser.getPageSource();
        return /Банковская карта|Bank card|Новая карта|New card|Способ оплаты|Payment method|Номер карты|Card number|yoomoney/i.test(
          src
        );
      },
      { timeout: 25_000, timeoutMsg: "Нативный экран оплаты ЮKassa SDK не открылся" }
    );

    // Если показан список способов оплаты — выбираем «Банковская карта» / «Bank card» / «Новая карта»
    const cardOptionSelectors = [
      'android=new UiSelector().textContains("Банковская карта")',
      'android=new UiSelector().textContains("Bank card")',
      'android=new UiSelector().textContains("Новая карта")',
      'android=new UiSelector().textContains("New card")',
    ];
    for (const sel of cardOptionSelectors) {
      const opt = await $(sel);
      if (await opt.isExisting()) {
        await opt.click();
        await browser.pause(800);
        break;
      }
    }

    // Ждём появления полей ввода карты
    await browser.waitUntil(
      async () => {
        const edits = await $$('android=new UiSelector().className("android.widget.EditText")');
        return (await edits.length) >= 1;
      },
      { timeout: 15_000, timeoutMsg: "Поля ввода банковской карты ЮKassa не появились" }
    );

    // Вводим номер карты
    const cardInput = await $('android=new UiSelector().className("android.widget.EditText").instance(0)');
    await cardInput.click();
    await cardInput.setValue(TEST_CARD_NUMBER);
    await browser.pause(500);

    // В YooKassa SDK после ввода 16 цифр обычно появляются поля срока действия и CVC
    await browser.waitUntil(
      async () => {
        const edits = await $$('android=new UiSelector().className("android.widget.EditText")');
        return (await edits.length) >= 3;
      },
      { timeout: 10_000, timeoutMsg: "Поля срока действия и CVC не появились после ввода номера карты" }
    );

    const edits = await $$('android=new UiSelector().className("android.widget.EditText")');
    await edits[1].click();
    await edits[1].setValue(TEST_CARD_EXPIRY);
    await browser.pause(300);

    await edits[2].click();
    await edits[2].setValue(TEST_CARD_CVC);
    await browser.pause(400);

    // Скрываем клавиатуру, если она перекрывает кнопку оплаты
    await browser.hideKeyboard().catch(() => {});
    await browser.pause(300);

    // Нажимаем кнопку оплаты (RU/EN)
    const payButtonSelectors = [
      'android=new UiSelector().textContains("Заплатить")',
      'android=new UiSelector().textContains("Продолжить")',
      'android=new UiSelector().textContains("Далее")',
      'android=new UiSelector().textContains("Оплатить")',
      'android=new UiSelector().textMatches("(?i)^(Next|Pay|Continue).*")',
    ];
    let clickedPay = false;
    for (const sel of payButtonSelectors) {
      const btn = await $(sel);
      if (await btn.isExisting()) {
        await btn.click();
        clickedPay = true;
        break;
      }
    }
    assert.equal(clickedPay, true, "Не найдена кнопка оплаты на экране ввода карты ЮKassa");

    // Ждём возврата в MainActivity; на экранах подтверждения/успеха ЮKassa нажимаем «Confirm» / «Заплатить» / «Close» / «Закрыть»
    const deadline = Date.now() + 60_000;
    let returnedToMain = false;
    while (Date.now() < deadline) {
      const act = await browser.getCurrentActivity().catch(() => "");
      if (act && act.includes("MainActivity")) {
        // Даём короткую паузу на случай, если сейчас запустится ConfirmationActivity
        await browser.pause(2500);
        const actAfter = await browser.getCurrentActivity().catch(() => "");
        if (actAfter && actAfter.includes("MainActivity")) {
          returnedToMain = true;
          break;
        }
        continue;
      }
      const confirmSelectors = [
        'android=new UiSelector().textContains("Заплатить")',
        'android=new UiSelector().textMatches("(?i)^Pay\\b.*")',
        'android=new UiSelector().textContains("Подтвердить")',
        'android=new UiSelector().textMatches("(?i)^Confirm.*")',
        'android=new UiSelector().textMatches("(?i)^(Close|Done|Закрыть|Готово)$")',
      ];
      for (const sel of confirmSelectors) {
        const btn = await $(sel);
        if (await btn.isExisting()) {
          await btn.click();
          await browser.pause(1200);
          break;
        }
      }
      await browser.pause(800);
    }
    assert.equal(returnedToMain, true, "После оплаты картой не произошёл возврат в MainActivity");

    await switchToWebView();
  }

  it("Подача записки тестовой картой, вызов WebStorage.deleteAllData(), перезапуск и проверка сохранности данных", async function () {
    if (!isAndroid()) {
      this.skip();
    }

    // 1. Выставляем пользовательские настройки, чтобы проверить их сохранность после очистки WebStorage и перезапуска:
    //    - Тёмная тема приложения
    //    - Переключаем «Кнопки громкости» в «Настройках чтения»
    await openMenuItem("menu-settings");
    await browser.execute(function () {
      var sel = document.querySelector("select[name='appTheme']");
      var row = sel ? (sel.closest("a.item-link, .item-link") as HTMLElement | null) : null;
      if (row) row.click();
    });
    await browser.pause(400);
    await pickSmartSelectOption(/^Темная$|^Тёмная$/i);
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return document.documentElement.classList.contains("dark");
        }),
      { timeout: 5000, timeoutMsg: "Тёмная тема должна включиться" }
    );

    await browser.execute(function () {
      var link = document.querySelector("a[href='/settings/reading/']") as HTMLElement | null;
      if (link) link.click();
    });
    await $("[data-testid='sr-volume-buttons']").waitForExist({ timeout: 8000 });
    await browser.pause(300);

    const expectedVolumeButtons = await browser.execute(function () {
      var inp = document.querySelector(
        "[data-testid='sr-volume-buttons'] input[type='checkbox']"
      ) as HTMLInputElement | null;
      if (!inp) throw new Error("Переключатель «Кнопки громкости» не найден");
      var target = !inp.checked;
      inp.click();
      return target;
    });
    await browser.pause(400);

    // 2. Создаём записку и заполняем почту
    await openTab("rites");
    await waitForRitesCartReady();
    await addRiteToCart(TEST_RITE_NAME);

    // Запоминаем номер созданной записки из карточки в корзине (если отображается)
    const submittedRiteNumber = await browser.execute(function () {
      var card = document.querySelector(".tab-active .page-current .rites-list [data-rite-id]") as HTMLElement | null;
      if (!card) return "";
      var m = (card.innerText || "").match(/№\s*\d+/);
      return m ? m[0].replace(/\s+/g, "") : "";
    });

    await setInputValue(".tab-active .page-current input[name='email']", TEST_EMAIL);
    await browser.pause(300);

    // 3. Нажимаем «Пожертвовать» и оплачиваем тестовой картой ЮKassa
    await browser.execute(function () {
      var pay = document.querySelector(".tab-active .page-current .rites-pay") as HTMLElement | null;
      if (pay) pay.click();
    });

    await completeYooKassaCardPaymentOnAndroid();

    // 4. Проверяем, что после подачи показался успешный статус
    await $(".dialog.modal-in").waitForExist({ timeout: 45_000 });
    const dialogText = await browser.execute(function () {
      var dlg = document.querySelector(".dialog.modal-in") as HTMLElement | null;
      return dlg ? (dlg.innerText || "").replace(/\s+/g, " ").trim() : "";
    });
    assert.match(
      dialogText,
      /Спасибо!.*Записки приняты|пожертвование оформлено/i,
      `Ожидался успешный статус после подачи записки, получено: ${dialogText}`
    );

    // 5. Нажимаем ОК в диалоге — приложение должно перейти в историю («Поданные»)
    await browser.execute(function () {
      var btn = document.querySelector(".dialog.modal-in .dialog-button") as HTMLElement | null;
      if (btn) btn.click();
    });
    await browser.pause(500);
    await waitForRitesHistoryReady();

    // Проверяем, что мы на вкладке истории и поданная записка есть в истории
    await browser.waitUntil(
      async () =>
        browser.execute(
          function (name: string, num: string) {
            var list = document.querySelector(".tab-active .page-current .history-list") as HTMLElement | null;
            if (!list) return false;
            var txt = (list.innerText || "").replace(/\s+/g, " ");
            return txt.indexOf(name) !== -1 && (!num || txt.replace(/\s+/g, "").indexOf(num) !== -1);
          },
          TEST_RITE_NAME,
          submittedRiteNumber
        ),
      {
        timeout: 25_000,
        timeoutMsg: `Поданная записка (${TEST_RITE_NAME} ${submittedRiteNumber}) не найдена в истории`,
      }
    );

    // 6. Ставим «канарейки» в localStorage и IndexedDB и вызываем WebStorage.getInstance().deleteAllData(),
    //    как это делает AdditionalInfoWebViewActivity.onDestroy() в боевом SDK ЮKassa при оплате СБП.
    const canaryWritten = await browser.executeAsync(function (done: (res: { ls: boolean; idb: boolean }) => void) {
      var lsOk = false;
      try {
        localStorage.setItem("__e2e_webstorage_canary__", "must-be-wiped");
        lsOk = localStorage.getItem("__e2e_webstorage_canary__") === "must-be-wiped";
      } catch (_e) {
        lsOk = false;
      }

      try {
        var req = indexedDB.open("__e2e_canary_db__", 1);
        req.onupgradeneeded = function () {
          var db = req.result;
          if (!db.objectStoreNames.contains("items")) {
            db.createObjectStore("items");
          }
        };
        req.onsuccess = function () {
          var db = req.result;
          var tx = db.transaction("items", "readwrite");
          tx.objectStore("items").put("must-be-wiped", "k1");
          tx.oncomplete = function () {
            db.close();
            done({ ls: lsOk, idb: true });
          };
          tx.onerror = function () {
            db.close();
            done({ ls: lsOk, idb: false });
          };
        };
        req.onerror = function () {
          done({ ls: lsOk, idb: false });
        };
      } catch (_e) {
        done({ ls: lsOk, idb: false });
      }
    });
    assert.equal(canaryWritten.ls, true, "Канарейка должна записаться в localStorage");
    assert.equal(canaryWritten.idb, true, "Канарейка должна записаться в IndexedDB");

    const hasDebugClear = await browser.execute(function () {
      var h = (window as any).androidJsHandler;
      if (h && typeof h.debugDeleteWebStorage === "function") {
        h.debugDeleteWebStorage();
        return true;
      }
      return false;
    });
    assert.equal(
      hasDebugClear,
      true,
      "В debug-сборке должен быть доступен window.androidJsHandler.debugDeleteWebStorage()"
    );
    await browser.pause(1500);

    // 7. Полностью закрываем приложение (выгружаем из памяти) и запускаем снова
    await switchToNative();
    await browser.terminateApp(APP_PACKAGE);
    await browser.pause(1500);
    await browser.activateApp(APP_PACKAGE);
    await browser.pause(2500);
    await ensureWebViewReady();

    // 8. Проверяем, что WebStorage действительно был очищен (канарейки в localStorage и IndexedDB исчезли)
    const canaryAfterRestart = await browser.executeAsync(function (
      done: (res: { lsValue: string | null; idbHasCanary: boolean }) => void
    ) {
      var lsValue: string | null = null;
      try {
        lsValue = localStorage.getItem("__e2e_webstorage_canary__");
      } catch (_e) {
        lsValue = null;
      }

      try {
        var req = indexedDB.open("__e2e_canary_db__", 1);
        var createdFresh = false;
        req.onupgradeneeded = function () {
          createdFresh = true;
          var db = req.result;
          if (!db.objectStoreNames.contains("items")) {
            db.createObjectStore("items");
          }
        };
        req.onsuccess = function () {
          var db = req.result;
          if (createdFresh) {
            db.close();
            done({ lsValue: lsValue, idbHasCanary: false });
            return;
          }
          var tx = db.transaction("items", "readonly");
          var getReq = tx.objectStore("items").get("k1");
          getReq.onsuccess = function () {
            var val = getReq.result;
            db.close();
            done({ lsValue: lsValue, idbHasCanary: val === "must-be-wiped" });
          };
          getReq.onerror = function () {
            db.close();
            done({ lsValue: lsValue, idbHasCanary: false });
          };
        };
        req.onerror = function () {
          done({ lsValue: lsValue, idbHasCanary: false });
        };
      } catch (_e) {
        done({ lsValue: lsValue, idbHasCanary: false });
      }
    });
    assert.equal(
      canaryAfterRestart.lsValue,
      null,
      "WebStorage.deleteAllData() должен был очистить localStorage"
    );
    assert.equal(
      canaryAfterRestart.idbHasCanary,
      false,
      "WebStorage.deleteAllData() должен был очистить IndexedDB"
    );

    // 9. Проверяем сохранность настроек после перезапуска:
    //    - Тёмная тема сохранилась
    const isDarkAfterRestart = await browser.execute(function () {
      return document.documentElement.classList.contains("dark");
    });
    assert.equal(
      isDarkAfterRestart,
      true,
      "Тёмная тема должна сохраниться после WebStorage.deleteAllData() и перезапуска"
    );

    //    - Настройка «Кнопки громкости» сохранилась
    await openMenuItem("menu-settings");
    await browser.execute(function () {
      var link = document.querySelector("a[href='/settings/reading/']") as HTMLElement | null;
      if (link) link.click();
    });
    await $("[data-testid='sr-volume-buttons']").waitForExist({ timeout: 8000 });
    await browser.pause(300);
    const volumeButtonsAfterRestart = await browser.execute(function () {
      var inp = document.querySelector(
        "[data-testid='sr-volume-buttons'] input[type='checkbox']"
      ) as HTMLInputElement | null;
      return inp ? inp.checked : null;
    });
    assert.equal(
      volumeButtonsAfterRestart,
      expectedVolumeButtons,
      "Настройка «Кнопки громкости» должна сохраниться после WebStorage.deleteAllData() и перезапуска"
    );

    // 10. Проверяем сохранность истории записок после перезапуска
    await openTab("rites");
    await waitForRitesCartReady();

    // Переходим на вкладку «Поданные»
    await browser.execute(function () {
      var tabs = [].slice.call(document.querySelectorAll(".tab-active .page-current .rites-tabbar__link"));
      var historyTab = tabs.filter(function (el: any) {
        return /поданные/i.test(el.innerText || "");
      })[0] as HTMLElement | undefined;
      if (historyTab) historyTab.click();
    });
    await browser.pause(500);
    await waitForRitesHistoryReady();

    await browser.waitUntil(
      async () =>
        browser.execute(
          function (name: string, num: string) {
            var list = document.querySelector(".tab-active .page-current .history-list") as HTMLElement | null;
            if (!list) return false;
            var txt = (list.innerText || "").replace(/\s+/g, " ");
            return txt.indexOf(name) !== -1 && (!num || txt.replace(/\s+/g, "").indexOf(num) !== -1);
          },
          TEST_RITE_NAME,
          submittedRiteNumber
        ),
      {
        timeout: 25_000,
        timeoutMsg: `После WebStorage.deleteAllData() и перезапуска записка (${TEST_RITE_NAME} ${submittedRiteNumber}) должна остаться в истории`,
      }
    );

    // 11. Проверяем сохранность почты для подачи записок (возвращаемся в корзину, добавляем записку — поле email должно быть заполнено)
    await browser.execute(function () {
      var tabs = [].slice.call(document.querySelectorAll(".tab-active .page-current .rites-tabbar__link"));
      var cartTab = tabs.filter(function (el: any) {
        return /в корзине/i.test(el.innerText || "");
      })[0] as HTMLElement | undefined;
      if (cartTab) cartTab.click();
    });
    await browser.pause(400);
    await waitForRitesCartReady();
    await addRiteToCart("Марии");

    const savedEmailAfterRestart = await browser.execute(function () {
      var inp = document.querySelector(".tab-active .page-current input[name='email']") as HTMLInputElement | null;
      return inp ? inp.value.trim() : "";
    });
    assert.equal(
      savedEmailAfterRestart,
      TEST_EMAIL,
      `Почта для подачи записок должна сохраниться после WebStorage.deleteAllData() и перезапуска (ожидалось ${TEST_EMAIL}, получено ${savedEmailAfterRestart})`
    );
  });
});
