import assert from "node:assert/strict";
import {
  activePageText,
  ensureWebViewReady,
  openFavoriteByTitle,
  openMenuItem,
  openSmartSelect,
  openTab,
  pickSmartSelectOption,
  waitForImagesLoaded,
} from "../src/app.js";
import {
  getSystemUiFlags,
  isBrowserStack,
  queryCalendarEventsSummary,
  swipeRatio,
  tapCssPoint,
} from "../src/platform.js";

describe("14–19. Напоминания, календарь, святой и системные панели", () => {
  before(async () => {
    await ensureWebViewReady();
  });

  it("14) Напоминания о праздниках: добавление и удаление в системном календаре", async function () {
    if (isBrowserStack()) this.skip();

    // На реальном устройстве в системном календаре уже могут быть личные события пользователя —
    // фиксируем базовое количество до включения напоминаний и проверяем дельту.
    const before = await queryCalendarEventsSummary();

    await openMenuItem("menu-reminders");
    await browser.execute(function () {
      var chk = document.querySelector(".tab-active .page-current input[type='checkbox']") as HTMLInputElement | null;
      if (chk && !chk.checked) chk.click();
    });
    await browser.pause(2500);

    const added = await queryCalendarEventsSummary();
    assert.ok(
      added.count > before.count,
      `Ожидалось увеличение числа событий праздников в календаре (было ${before.count}, стало ${added.count})`
    );
    assert.ok(
      added.alarmCount > before.alarmCount,
      `У добавленных событий должны быть созданы записи reminders/alarms (было ${before.alarmCount}, стало ${added.alarmCount})`
    );

    await browser.execute(function () {
      var chk = document.querySelector(".tab-active .page-current input[type='checkbox']") as HTMLInputElement | null;
      if (chk && chk.checked) chk.click();
    });
    await browser.pause(2500);

    const removed = await queryCalendarEventsSummary();
    assert.equal(
      removed.count,
      before.count,
      `После отключения напоминаний число событий должно вернуться к исходному (${before.count}), получено ${removed.count}`
    );
  });

  it("15) Календарь месяц: переключение, свайп и переход к дню", async () => {
    await openTab("calendar");
    await browser.pause(600);
    const beforeMonth = await activePageText();

    await swipeRatio(0.85, 0.35, 0.15, 0.35, 250);
    await browser.pause(900);
    const afterMonth = await activePageText();
    assert.notEqual(afterMonth, beforeMonth, "Свайп должен переключать месяц");

    const dayPt = await browser.execute(function () {
      var card = document.querySelector("#view-calendar .calendar-month-card") as HTMLElement | null;
      if (!card) return null;
      var cr = card.getBoundingClientRect();
      var days = [].slice.call(
        card.querySelectorAll(".calendar-day:not(.calendar-day-next):not(.calendar-day-prev)")
      ) as HTMLElement[];
      var target = days.filter(function (e) {
        if ((e.innerText || "").trim() !== "19") return false;
        var r = e.getBoundingClientRect();
        return r.width > 0 && r.left >= cr.left - 2 && r.right <= cr.right + 2;
      })[0];
      if (!target) return null;
      var tr = target.getBoundingClientRect();
      return { x: tr.left + tr.width / 2, y: tr.top + tr.height / 2 };
    });
    assert.ok(dayPt, "День 19 должен быть виден в текущем месяце");
    await tapCssPoint(dayPt.x, dayPt.y);
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          var active = document.querySelector("#view-calendar .navbar .button-active");
          return !!active && (active.textContent || "").includes("День");
        }),
      { timeout: 6000, timeoutMsg: "Тап по дню должен открывать режим «День»" }
    );
  });

  it("16) Календарь неделя: прокрутка с подгрузкой дней", async () => {
    await openTab("calendar");
    await browser.execute(function () {
      var btns = [].slice.call(document.querySelectorAll("#view-calendar .navbar .button")) as HTMLElement[];
      if (btns[1]) btns[1].click();
    });
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return document.querySelectorAll("#view-calendar li.week-item").length > 0;
        }),
      { timeout: 15_000, timeoutMsg: "В режиме «Неделя» не загрузились карточки дней" }
    );
    const before = await activePageText();
    for (let i = 0; i < 4; i++) {
      await swipeRatio(0.5, 0.8, 0.5, 0.15, 200);
      await browser.pause(300);
    }
    let after = await activePageText();
    if (after === before) {
      await browser.waitUntil(
        async () => {
          after = await activePageText();
          return after !== before;
        },
        { timeout: 15_000, interval: 500, timeoutMsg: "При прокрутке недели должна подгружаться следующая порция дней" }
      );
    }
    assert.notEqual(after, before, "При прокрутке недели должна подгружаться следующая порция дней");
  });

  it("17–18) Календарь день и страница святого (свт. Николай, 19 декабря)", async () => {
    await openTab("calendar");
    await browser.execute(function () {
      var btns = [].slice.call(document.querySelectorAll("#view-calendar .navbar .button")) as HTMLElement[];
      if (btns[0]) btns[0].click();
    });
    await browser.pause(600);

    // Если после теста 15 открыт Январь — возвращаемся в Декабрь
    const monthTitle = await browser.execute(function () {
      var el = document.querySelector("#view-calendar .current-month-value");
      return el ? (el.textContent || "").trim() : "";
    });
    if (monthTitle && monthTitle.indexOf("Декабрь") === -1) {
      await browser.execute(function () {
        var prev = document.querySelector("#view-calendar .calendar-prev-month-button") as HTMLElement | null;
        if (prev) prev.click();
      });
      await browser.pause(600);
    }

    const dayPt = await browser.execute(function () {
      var card = document.querySelector("#view-calendar .calendar-month-card") as HTMLElement | null;
      if (!card) return null;
      var cr = card.getBoundingClientRect();
      var days = [].slice.call(
        card.querySelectorAll(".calendar-day:not(.calendar-day-next):not(.calendar-day-prev)")
      ) as HTMLElement[];
      var target = days.filter(function (e) {
        if ((e.innerText || "").trim() !== "19") return false;
        var r = e.getBoundingClientRect();
        return r.width > 0 && r.left >= cr.left - 2 && r.right <= cr.right + 2;
      })[0];
      if (!target) return null;
      var tr = target.getBoundingClientRect();
      return { x: tr.left + tr.width / 2, y: tr.top + tr.height / 2 };
    });
    assert.ok(dayPt, "День 19 должен быть виден в текущем месяце");
    await tapCssPoint(dayPt.x, dayPt.y);

    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return document.querySelectorAll("#view-calendar .swiper-slide-active a").length >= 5;
        }),
      { timeout: 15_000, timeoutMsg: "В дне должны быть ссылки на чтения, указания, притчу, мысль, тропари и святых" }
    );

    const saintOpened = await browser.execute(function () {
      var nik = document.querySelector("#view-calendar .swiper-slide-active a[href='/saints/94667']") as HTMLElement | null;
      if (nik) {
        nik.click();
        return true;
      }
      return false;
    });
    if (saintOpened) {
      await browser.pause(1500);
      const txt = await activePageText();
      assert.ok(txt.includes("Николай"), "Должна открыться страница святителя Николая");
      const imgs = await waitForImagesLoaded("#view-calendar .page-current");
      assert.equal(imgs.broken.length, 0, `Битые изображения на странице святого: ${imgs.broken.join(", ")}`);
    }
  });

  it("19) Настройки: системные панели (3 режима)", async function () {
    if (isBrowserStack()) this.skip();

    const modes = ["Показаны", "Скрыть статус-бар", "Полный экран"];
    const flags: Record<string, string | null> = {};

    for (const mode of modes) {
      await openMenuItem("menu-settings");
      await browser.execute(function () {
        var link = [].slice
          .call(document.querySelectorAll(".tab-active .page-current .item-link"))
          .filter(function (e: any) {
            return (e.innerText || "").includes("Настройки чтения");
          })[0] as HTMLElement | undefined;
        if (link) link.click();
      });
      await browser.pause(400);
      await openSmartSelect("[data-testid='sr-system-bars']");
      await pickSmartSelectOption(new RegExp(`^${mode}$`));
      await openFavoriteByTitle("молитвы утренние");
      await browser.pause(700);
      flags[mode] = await getSystemUiFlags();
    }

    assert.notEqual(flags["Показаны"], flags["Полный экран"], `Ожидались разные sysui флаги: ${JSON.stringify(flags)}`);
  });
});
