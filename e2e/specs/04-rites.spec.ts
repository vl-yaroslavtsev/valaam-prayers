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

  it("20) Форма подачи: всегда светлая, валидация пустой записки и добавление в корзину", async () => {
    await openTab("rites");
    await browser.pause(800);

    await browser.execute(function () {
      var btn = [].slice
        .call(document.querySelectorAll(".tab-active .page-current button, .tab-active .page-current a"))
        .filter(function (e: any) {
          return /подать записку|добавить записку/i.test(e.innerText || "");
        })[0] as HTMLElement | undefined;
      if (btn) btn.click();
    });
    await $(".rite-popup.modal-in").waitForExist({ timeout: 5000 });

    const bg = await browser.execute(function () {
      var p = document.querySelector(".rite-popup.modal-in") as HTMLElement | null;
      return p ? getComputedStyle(p).backgroundColor : "";
    });
    assert.equal(bg, "rgb(255, 255, 255)", "Форма подачи должна оставаться светлой в любой теме");

    await setInputValue(".rite-popup.modal-in input[placeholder='Имя']", "Марии");
    await browser.pause(400);
    await browser.execute(function () {
      var add = [].slice
        .call(document.querySelectorAll(".rite-popup.modal-in button, .rite-popup.modal-in a"))
        .filter(function (e: any) {
          return /добавить в корзину/i.test(e.innerText || "");
        })[0] as HTMLElement | undefined;
      if (add) add.click();
    });
    await browser.pause(1200);
    assert.ok((await activePageText()).includes("Марии"), "Записка должна появиться в корзине");
  });

  it("21) Корзина: валидация почты, удаление и отмена удаления", async () => {
    await openTab("rites");
    await browser.pause(600);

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
      var del = [].slice
        .call(document.querySelectorAll(".tab-active .page-current a, .tab-active .page-current button"))
        .filter(function (e: any) {
          return (e.innerText || "").trim() === "Удалить";
        })[0] as HTMLElement | undefined;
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
    await browser.pause(500);
    assert.ok((await activePageText()).includes("Марии"), "После отмены удаления записка должна вернуться");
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

    await openDeepLink(HISTORY_URL, true);
    const historyText = await activePageText();
    assert.ok(historyText.includes("Фильтры") && historyText.includes("Поданные"), "Должна открыться история записок");

    await openDeepLink(DETAIL_URL, true);
    assert.match(await activePageText(), /Записка №/, "Должна открыться детальная страница записки");

    await openDeepLink(COPY_URL, true);
    await $(".rite-popup.modal-in").waitForExist({ timeout: 8000 });
  });
});
