import assert from "node:assert/strict";
import {
  activePageText,
  ensureWebViewReady,
  openTab,
  setInputValue,
} from "../src/app.js";
import {
  openDeepLink,
} from "../src/platform.js";
import {
  cancelYooKassaPayment,
  payWithYooKassaCard,
  waitForYooKassaSdkScreen,
} from "../src/yookassa.js";

const DEEP_LINK_HOST = process.env.RITES_LINK_HOST || "valaam.ru";
const HISTORY_URL = `https://${DEEP_LINK_HOST}/rites/my/?EMAIL=vl.yaroslavtsev@gmail.com%7C7d78cb3ba261cf6efa541e75f271aa17`;

const SUCCESS_CARD = "5555555555554477";
const DECLINED_CARD = "5555555555554600";
const CARD_EXPIRY = "1230";
const CARD_CVC = "123";
const TEST_EMAIL = "e2e-adv@valaam.ru";

describe("25–28. Записки: расширенные сценарии оплаты, корзины и истории", () => {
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
          if (p.querySelector(".history-list--busy")) return false;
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

  async function switchRitesSubtab(tabLabel: "В корзине" | "Поданные"): Promise<void> {
    await browser.execute(function (label: string) {
      var tabs = [].slice.call(document.querySelectorAll(".tab-active .page-current .rites-tabbar__link"));
      var target = tabs.filter(function (el: any) {
        return (el.innerText || "").toLowerCase().indexOf(label.toLowerCase()) !== -1;
      })[0] as HTMLElement | undefined;
      if (target) target.click();
    }, tabLabel);
    await browser.pause(400);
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

  it("25) Отмена оплаты в ЮKassa SDK: корзина сохраняется, кнопка разблокируется, повторная оплата проходит", async function () {
    await openTab("rites");
    await waitForRitesCartReady();
    await addRiteToCart("Димитрия");
    await setInputValue(".tab-active .page-current input[name='email']", TEST_EMAIL);
    await browser.pause(300);

    // Открываем ЮKassa SDK и отменяем оплату
    await browser.execute(function () {
      var pay = document.querySelector(".tab-active .page-current .rites-pay") as HTMLElement | null;
      if (pay) pay.click();
    });
    await waitForYooKassaSdkScreen();
    await cancelYooKassaPayment();
    await browser.pause(600);

    // Записка осталась в корзине, а кнопка «Пожертвовать» разблокирована
    assert.ok((await activePageText()).includes("Димитрия"), "После отмены оплаты записка должна остаться в корзине");
    const payDisabled = await browser.execute(function () {
      var btn = document.querySelector(".tab-active .page-current .rites-pay") as HTMLButtonElement | null;
      return !btn || btn.disabled || btn.classList.contains("disabled");
    });
    assert.equal(payDisabled, false, "Кнопка «Пожертвовать» должна разблокироваться после отмены оплаты");

    // Повторная оплата тестовой картой проходит успешно
    await browser.execute(function () {
      var pay = document.querySelector(".tab-active .page-current .rites-pay") as HTMLElement | null;
      if (pay) pay.click();
    });
    await payWithYooKassaCard(SUCCESS_CARD, CARD_EXPIRY, CARD_CVC);

    await $(".dialog.modal-in").waitForExist({ timeout: 45_000 });
    const dlgText = await browser.execute(function () {
      var d = document.querySelector(".dialog.modal-in") as HTMLElement | null;
      return d ? (d.innerText || "").replace(/\s+/g, " ").trim() : "";
    });
    assert.match(dlgText, /Спасибо!.*Записки приняты|пожертвование оформлено/i);

    await browser.execute(function () {
      var btn = document.querySelector(".dialog.modal-in .dialog-button") as HTMLElement | null;
      if (btn) btn.click();
    });
    await browser.pause(500);
  });

  it("26) Отклонённая тестовая карта ЮKassa: ошибка оплаты, записка остаётся в корзине", async function () {
    await openTab("rites");
    await switchRitesSubtab("В корзине");
    await waitForRitesCartReady();
    await addRiteToCart("Сергия");
    await setInputValue(".tab-active .page-current input[name='email']", TEST_EMAIL);
    await browser.pause(300);

    await browser.execute(function () {
      var pay = document.querySelector(".tab-active .page-current .rites-pay") as HTMLElement | null;
      if (pay) pay.click();
    });
    await payWithYooKassaCard(DECLINED_CARD, CARD_EXPIRY, CARD_CVC);

    // После отклонённой карты не должно быть диалога успеха — может показаться тост/диалог ошибки или pending,
    // а записка «Сергия» должна остаться в корзине
    await browser.pause(2000);
    const hasSuccessDialog = await browser.execute(function () {
      var d = document.querySelector(".dialog.modal-in") as HTMLElement | null;
      return d ? /Спасибо!.*Записки приняты|пожертвование оформлено/i.test(d.innerText || "") : false;
    });
    assert.equal(hasSuccessDialog, false, "Для отклонённой карты не должен показываться статус успешной оплаты");

    // Закрываем диалог, если показался (например, pending/error)
    await browser.execute(function () {
      var btn = document.querySelector(".dialog.modal-in .dialog-button") as HTMLElement | null;
      if (btn) btn.click();
    });
    await browser.pause(400);

    await switchRitesSubtab("В корзине");
    await waitForRitesCartReady();
    assert.ok(
      (await activePageText()).includes("Сергия"),
      "После отказа по карте записка «Сергия» должна остаться в корзине"
    );
  });

  it("27) Редактирование, дублирование и частичная оплата в корзине", async function () {
    await openTab("rites");
    await switchRitesSubtab("В корзине");
    await waitForRitesCartReady();

    // Убеждаемся, что в корзине есть хотя бы одна записка
    const initialCards = await browser.execute(function () {
      return document.querySelectorAll(".tab-active .page-current .rites-list .rite-card").length;
    });
    if (initialCards === 0) {
      await addRiteToCart("Сергия");
    }

    const totalBeforeEdit = await browser.execute(function () {
      var el = document.querySelector(".tab-active .page-current .rites-total__sum") as HTMLElement | null;
      return el ? (el.innerText || "").replace(/\s+/g, " ").trim() : "";
    });

    // Редактируем записку: меняем тип поминовения (если доступно > 1) и добавляем второе имя «Елены»
    await browser.execute(function () {
      var edit = document.querySelector(".tab-active .page-current .rite-card__edit") as HTMLElement | null;
      if (edit) edit.click();
    });
    await $(".rite-popup.modal-in").waitForExist({ timeout: 5000 });
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return document.querySelectorAll(".rite-popup.modal-in .rite-name-row").length >= 2;
        }),
      { timeout: 15_000, timeoutMsg: "Форма редактирования записки не загрузилась" }
    );

    // Добавляем имя во вторую строку
    await browser.execute(function () {
      var rows = document.querySelectorAll(".rite-popup.modal-in .rite-name-row");
      var row2 = rows[1] as HTMLElement | undefined;
      if (row2) row2.click();
    });
    await $(".rite-name-sheet.modal-in input[name='sheet-name']").waitForExist({ timeout: 5000 });
    await setInputValue(".rite-name-sheet.modal-in input[name='sheet-name']", "Елены");
    await browser.pause(300);
    await browser.execute(function () {
      var done = document.querySelector(".rite-name-sheet.modal-in .rite-name-sheet__done") as HTMLElement | null;
      if (done) done.click();
    });
    await browser.pause(400);

    // Сохраняем изменения
    await browser.execute(function () {
      var save = document.querySelector(".rite-popup.modal-in .rite-submit") as HTMLElement | null;
      if (save) save.click();
    });
    await browser.waitUntil(async () => (await activePageText()).includes("Елены"), {
      timeout: 15_000,
      timeoutMsg: "Отредактированная записка с именем «Елены» должна обновиться в корзине",
    });

    // Дублируем записку
    await browser.execute(function () {
      var copy = document.querySelector(".tab-active .page-current .rite-card__action--copy") as HTMLElement | null;
      if (copy) copy.click();
    });
    await $(".rite-popup.modal-in").waitForExist({ timeout: 5000 });
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return !!document.querySelector(".rite-popup.modal-in .rite-submit");
        }),
      { timeout: 15_000 }
    );
    await browser.execute(function () {
      var submit = document.querySelector(".rite-popup.modal-in .rite-submit") as HTMLElement | null;
      if (submit) submit.click();
    });
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return document.querySelectorAll(".tab-active .page-current .rites-list .rite-card").length >= 2;
        }),
      { timeout: 15_000, timeoutMsg: "После дублирования в корзине должно стать минимум 2 записки" }
    );

    const totalTwoItems = await browser.execute(function () {
      var el = document.querySelector(".tab-active .page-current .rites-total__sum") as HTMLElement | null;
      return el ? (el.innerText || "").replace(/\s+/g, " ").trim() : "";
    });
    assert.notEqual(totalTwoItems, totalBeforeEdit, "Сумма в корзине должна увеличиться после дублирования записки");

    // Снимаем чекбокс со второй записки — проверяем пересчёт суммы и частичную оплату
    const uncheckedId = await browser.execute(function () {
      var cards = document.querySelectorAll(".tab-active .page-current .rites-list .rite-card");
      var second = cards[1] as HTMLElement | undefined;
      if (!second) return "";
      var chk = second.querySelector(".rite-card__select input[type='checkbox']") as HTMLInputElement | null;
      if (chk && chk.checked) chk.click();
      return second.getAttribute("data-rite-id") || "";
    });
    assert.ok(uncheckedId, "Не удалось снять чекбокс со второй записки");
    await browser.pause(400);

    const totalOneChecked = await browser.execute(function () {
      var el = document.querySelector(".tab-active .page-current .rites-total__sum") as HTMLElement | null;
      return el ? (el.innerText || "").replace(/\s+/g, " ").trim() : "";
    });
    assert.notEqual(totalOneChecked, totalTwoItems, "После снятия чекбокса итоговая сумма должна уменьшиться");

    // Оплачиваем только выбранную записку
    await setInputValue(".tab-active .page-current input[name='email']", TEST_EMAIL);
    await browser.pause(200);
    await browser.execute(function () {
      var pay = document.querySelector(".tab-active .page-current .rites-pay") as HTMLElement | null;
      if (pay) pay.click();
    });
    await payWithYooKassaCard(SUCCESS_CARD, CARD_EXPIRY, CARD_CVC);

    await $(".dialog.modal-in").waitForExist({ timeout: 45_000 });
    await browser.execute(function () {
      var btn = document.querySelector(".dialog.modal-in .dialog-button") as HTMLElement | null;
      if (btn) btn.click();
    });
    await browser.pause(500);

    // Возвращаемся в корзину: невыбранная записка должна остаться в корзине
    await switchRitesSubtab("В корзине");
    await waitForRitesCartReady();
    const stillHasUnchecked = await browser.execute(function (id: string) {
      return !!document.querySelector('.tab-active .page-current .rites-list .rite-card[data-rite-id="' + id + '"]');
    }, uncheckedId);
    assert.equal(stillHasUnchecked, true, "Невыбранная записка должна остаться в корзине после частичной оплаты");
  });

  it("28) История записок: фильтры, сортировка («Сначала старые» / «Сначала новые») и копирование из истории", async () => {
    await openDeepLink(HISTORY_URL, true, true);
    await waitForRitesHistoryReady();

    // Запоминаем первую карточку при сортировке по умолчанию («Сначала новые»)
    const firstNewestId = await browser.execute(function () {
      var first = document.querySelector(".tab-active .page-current .history-list .history-item") as HTMLElement | null;
      return first ? first.getAttribute("data-rite-id") || "" : "";
    });
    assert.ok(firstNewestId, "В истории должна быть хотя бы одна записка");

    // Переключаем сортировку на «Сначала старые»
    await browser.execute(function () {
      var btn = document.querySelector(".tab-active .page-current .history-controls__sort") as HTMLElement | null;
      if (btn) btn.click();
    });
    await $(".history-order-popover.modal-in").waitForExist({ timeout: 5000 });
    await browser.execute(function () {
      var items = [].slice.call(document.querySelectorAll(".history-order-popover.modal-in li"));
      var oldOpt = items.filter(function (el: any) {
        return /старые/i.test(el.innerText || "");
      })[0] as HTMLElement | undefined;
      if (oldOpt) {
        var link = (oldOpt.querySelector("a") as HTMLElement | null) || oldOpt;
        link.click();
      }
    });
    await browser.pause(600);
    await waitForRitesHistoryReady();

    const firstOldestId = await browser.execute(function () {
      var first = document.querySelector(".tab-active .page-current .history-list .history-item") as HTMLElement | null;
      return first ? first.getAttribute("data-rite-id") || "" : "";
    });
    assert.notEqual(
      firstOldestId,
      firstNewestId,
      "Сортировка «Сначала старые» должна изменить порядок записок в истории"
    );

    // Открываем фильтры, выбираем тип требы и применяем
    await browser.execute(function () {
      var btn = document.querySelector(".tab-active .page-current .history-controls__filter") as HTMLElement | null;
      if (btn) btn.click();
    });
    await $(".history-filter-sheet.modal-in").waitForExist({ timeout: 5000 });
    await browser.pause(300);

    const selectedOptionText = await browser.execute(function () {
      var sel = document.querySelector(
        ".history-filter-sheet.modal-in select[name='historyType']"
      ) as HTMLSelectElement | null;
      if (!sel || sel.options.length < 2) return "";
      // Выбираем первую непустую опцию (index 1)
      var opt = sel.options[1];
      sel.value = opt.value;
      sel.dispatchEvent(new Event("change", { bubbles: true }));
      return (opt.text || "").trim();
    });
    assert.ok(selectedOptionText, "В фильтре истории должны быть доступны типы треб");

    await browser.execute(function () {
      var apply = document.querySelector(".history-filter-sheet.modal-in .history-filter-sheet__apply") as HTMLElement | null;
      if (apply) apply.click();
    });
    await browser.pause(600);
    await waitForRitesHistoryReady();

    const badgeText = await browser.execute(function () {
      var b = document.querySelector(".tab-active .page-current .history-controls__badge") as HTMLElement | null;
      return b ? (b.innerText || "").trim() : "";
    });
    assert.equal(badgeText, "1", "На кнопке «Фильтры» должен появиться бейдж с числом активных фильтров (1)");

    // Сбрасываем фильтр
    await browser.execute(function () {
      var btn = document.querySelector(".tab-active .page-current .history-controls__filter") as HTMLElement | null;
      if (btn) btn.click();
    });
    await $(".history-filter-sheet.modal-in").waitForExist({ timeout: 5000 });
    await browser.execute(function () {
      var reset = document.querySelector(".history-filter-sheet.modal-in .history-filter-sheet__reset") as HTMLElement | null;
      if (reset) reset.click();
    });
    await browser.pause(200);
    await browser.execute(function () {
      var apply = document.querySelector(".history-filter-sheet.modal-in .history-filter-sheet__apply") as HTMLElement | null;
      if (apply) apply.click();
    });
    await browser.pause(600);
    await waitForRitesHistoryReady();

    // Копируем записку из истории («Подать ещё раз») в корзину
    const clickedRepeat = await browser.execute(function () {
      var btns = [].slice.call(document.querySelectorAll(".tab-active .page-current .history-item__button"));
      var repeatBtn = btns.filter(function (el: any) {
        return /подать ещё раз/i.test(el.innerText || "");
      })[0] as HTMLElement | undefined;
      if (repeatBtn) {
        repeatBtn.click();
        return true;
      }
      return false;
    });
    assert.equal(clickedRepeat, true, "В истории должна быть кнопка «Подать ещё раз»");

    await $(".rite-popup.modal-in").waitForExist({ timeout: 10_000 });
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return !!document.querySelector(".rite-popup.modal-in .rite-submit");
        }),
      { timeout: 15_000 }
    );
    await browser.execute(function () {
      var submit = document.querySelector(".rite-popup.modal-in .rite-submit") as HTMLElement | null;
      if (submit) submit.click();
    });
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return !document.querySelector(".rite-popup.modal-in");
        }),
      { timeout: 15_000, timeoutMsg: "Попап копирования записки из истории должен закрыться после добавления" }
    );
  });
});
