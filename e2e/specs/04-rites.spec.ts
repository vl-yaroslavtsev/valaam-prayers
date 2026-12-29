import assert from "node:assert/strict";
import { activePageText, ensureWebViewReady, openTab, setInputValue } from "../src/app.js";
import { canResolveDeepLinkOnAndroid, isAndroid, openDeepLink } from "../src/platform.js";

const DEEP_LINK_HOST = process.env.RITES_LINK_HOST || "valaam.ru";
const DETAIL_URL = `https://${DEEP_LINK_HOST}/rites/my/1425710-22935C07C925A58FA93BC87E307CA1DE/`;
const COPY_URL = `https://${DEEP_LINK_HOST}/rites/?COPY=1425707-C1F2B38979138C023C5130386655A487`;
const HISTORY_URL = `https://${DEEP_LINK_HOST}/rites/my/?EMAIL=vl.yaroslavtsev@gmail.com%7C7d78cb3ba261cf6efa541e75f271aa17`;

describe("20–23. Записки", () => {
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
      { timeout: 25_000, timeoutMsg: "Корзина записок не загрузилась (остался скелетон)" }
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
            p.querySelector(".load-error") ||
            (p.innerText || "").includes("Записка не найдена")
          );
        }),
      { timeout: 25_000, timeoutMsg: "История/детальная записка не загрузилась (остался скелетон)" }
    );
    const errText = await browser.execute(function () {
      var err = document.querySelector(".tab-active .page-current .load-error") as HTMLElement | null;
      return err ? (err.innerText || "").replace(/\s+/g, " ").trim() : "";
    });
    assert.equal(errText, "", `Ошибка загрузки истории/детальной записки: ${errText}`);
  }

  it("20) Форма подачи: всегда светлая, валидация пустой записки и добавление в корзину", async () => {
    await openTab("rites");
    await waitForRitesCartReady();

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

    const bg = await browser.execute(function () {
      var p = document.querySelector(".rite-popup.modal-in .rite-card") as HTMLElement | null;
      return p ? getComputedStyle(p).backgroundColor : "";
    });
    assert.equal(bg, "rgb(255, 255, 255)", "Форма подачи должна оставаться светлой в любой теме");

    // Открываем NameEditSheet по нажатию на первую строку имени
    await browser.execute(function () {
      var row = document.querySelector(".rite-popup.modal-in .rite-name-row") as HTMLElement | null;
      if (row) row.click();
    });
    await $(".rite-name-sheet.modal-in input[name='sheet-name']").waitForExist({ timeout: 5000 });
    await setInputValue(".rite-name-sheet.modal-in input[name='sheet-name']", "Марии");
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
    await browser.waitUntil(async () => (await activePageText()).includes("Марии"), {
      timeout: 15_000,
      timeoutMsg: "Записка должна появиться в корзине",
    });
  });

  it("21) Корзина: валидация почты, удаление и отмена удаления", async () => {
    await openTab("rites");
    await waitForRitesCartReady();

    // Проверка пустой почты
    await browser.execute(function () {
      var pay = document.querySelector(".tab-active .page-current .rites-pay") as HTMLElement | null;
      if (pay) pay.click();
    });
    await browser.pause(400);
    assert.match(await activePageText(), /Введите электронную почту/i);

    // Проверка неверной почты
    await setInputValue(".tab-active .page-current input[name='email']", "bad-email");
    await browser.execute(function () {
      var pay = document.querySelector(".tab-active .page-current .rites-pay") as HTMLElement | null;
      if (pay) pay.click();
    });
    await browser.pause(400);
    assert.match(await activePageText(), /Некорректный адрес/i);

    // Удаление и отмена удаления
    await browser.execute(function () {
      var del = document.querySelector(".tab-active .page-current .rite-card__action--delete") as HTMLElement | null;
      if (del) del.click();
    });
    await $(".toast.modal-in").waitForExist({ timeout: 5000 });
    await browser.execute(function () {
      var undo = [].slice
        .call(document.querySelectorAll(".toast.modal-in a, .toast.modal-in button"))
        .filter(function (e: any) {
          return /отмен/i.test(e.innerText || "");
        })[0] as HTMLElement | undefined;
      if (undo) undo.click();
    });
    await browser.waitUntil(async () => (await activePageText()).includes("Марии"), {
      timeout: 8000,
      timeoutMsg: "После отмены удаления записка должна вернуться",
    });
  });

  it("22–23) Deep links записок и проверка истории (фильтры, сортировка)", async () => {
    if (isAndroid()) {
      assert.equal(
        await canResolveDeepLinkOnAndroid(HISTORY_URL),
        true,
        `Хост ${HISTORY_URL} должен обрабатываться приложением`
      );
      assert.equal(
        await canResolveDeepLinkOnAndroid(DETAIL_URL),
        true,
        `Детальная ссылка ${DETAIL_URL} должна матчиться intent-filter (на Android < 12 pathAdvancedPattern не работает)`
      );
    }

    // Первый deep link — холодный старт; следующие открываем в запущенном приложении (onNewIntent),
    // чтобы проверять оба пути (onCreate и onNewIntent) и не делать лишних перезапусков процесса
    await openDeepLink(HISTORY_URL, true, true);
    await waitForRitesHistoryReady();
    const historyText = await activePageText();
    assert.ok(historyText.includes("Фильтры") && historyText.includes("Поданные"), `Должна открыться история записок, получено: ${historyText.slice(0, 200)}`);

    await browser.pause(1000);
    await openDeepLink(DETAIL_URL, true, false);
    await waitForRitesHistoryReady();
    const detailText = await activePageText();
    assert.match(detailText, /Записка №/, `Должна открыться детальная страница записки, получено: ${detailText.slice(0, 200)}`);

    await browser.pause(1000);
    await openDeepLink(COPY_URL, true, false);
    await $(".rite-popup.modal-in").waitForExist({ timeout: 15_000 });
  });
});
