import assert from "node:assert/strict";
import {
  activePageText,
  currentReaderProgress,
  ensureWebViewReady,
  goBackInActiveTab,
  openFavoriteByTitle,
  openMenuItem,
  openTab,
  pickSmartSelectOption,
  waitForImagesLoaded,
} from "../src/app.js";
import {
  getAndroidApiLevel,
  isAndroid,
  isBrowserStack,
  setOffline,
  setSystemDarkMode,
} from "../src/platform.js";

describe("1–3. Начальная загрузка, офлайн-скачивание и тема", () => {
  before(async () => {
    await ensureWebViewReady();
  });

  after(async () => {
    if (isAndroid() || isBrowserStack()) {
      await setOffline(false).catch(() => {});
    }
  });

  it("1) Начальная загрузка с seed без сети: книги, календарь, О приложении, О монастыре", async () => {
    if (isAndroid() || isBrowserStack()) {
      await setOffline(true);
    }

    await openFavoriteByTitle("молитвы утренние");
    assert.match((await currentReaderProgress()) || "", /\d+ из \d+/, "Утренние молитвы должны открыться с пагинацией");

    await openFavoriteByTitle("на сон грядущим");
    assert.match((await currentReaderProgress()) || "", /\d+ из \d+/, "Молитвы на сон грядущим должны открыться");

    await openFavoriteByTitle("евангелие", 4000);
    assert.ok((await activePageText()).includes("Евангелие"), "Евангелие должно открыться без сети");

    await openFavoriteByTitle("апостол", 4000);
    assert.ok((await activePageText()).includes("Апостол"), "Апостол должен открыться без сети");

    await openTab("calendar");
    await browser.pause(800);
    assert.ok((await activePageText()).includes("Месяц"), "Календарь (месяц) должен открыться");

    await browser.execute(function () {
      var btns = [].slice.call(document.querySelectorAll("#view-calendar .navbar .button")) as HTMLElement[];
      if (btns[1]) btns[1].click();
    });
    await browser.waitUntil(async () => (await activePageText()).length > 100, {
      timeout: 10_000,
      timeoutMsg: "Календарь (неделя) должен отображать дни",
    });

    await browser.execute(function () {
      var btns = [].slice.call(document.querySelectorAll("#view-calendar .navbar .button")) as HTMLElement[];
      if (btns[2]) btns[2].click();
    });
    await browser.waitUntil(async () => (await activePageText()).length > 100, {
      timeout: 10_000,
      timeoutMsg: "Календарь (день) должен отображать содержимое",
    });

    await openMenuItem("menu-about-app");
    assert.ok((await activePageText()).includes("О приложении"), "Страница «О приложении» должна открыться");

    await openMenuItem("menu-about-monastery");
    assert.ok((await activePageText()).includes("Валаам"), "Раздел «О монастыре» должен открыться");
  });

  it("2) Офлайн-скачивание (святые, иконы календаря, иконы святых) и проверка без сети", async function () {
    // Скачивание ~427 МБ (иконы святых + календаря + святые) на эмуляторе может занимать больше стандартных 180 с
    this.timeout(480_000);
    if (!isAndroid() && !isBrowserStack()) {
      this.skip();
    }
    if (process.env.SKIP_LARGE_OFFLINE_DOWNLOAD === "true") {
      this.skip();
    }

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

    const moduleIds = ["calendarIcons", "saints", "saintIcons"];
    for (const moduleId of moduleIds) {
      await browser.execute(function (id: string) {
        var row = document.querySelector('[data-module-id="' + id + '"]');
        var btn = row ? (row.querySelector(".offline-action") as HTMLElement | null) : null;
        if (btn && btn.getAttribute("aria-label") === "Скачать") {
          btn.click();
        }
      }, moduleId);
    }

    await browser.waitUntil(
      async () =>
        browser.execute(function (ids: string[]) {
          return ids.every(function (id) {
            var row = document.querySelector('[data-module-id="' + id + '"]') as HTMLElement | null;
            return row ? (row.innerText || "").includes("Скачано") : false;
          });
        }, moduleIds),
      { timeout: 360_000, interval: 2000, timeoutMsg: "Offline modules did not finish downloading" }
    );

    await setOffline(true);
    try {
      await openTab("calendar");
      for (let i = 0; i < 10; i++) {
        const hasBack = await browser.execute(function () {
          return !!document.querySelector("#view-calendar .page-current .navbar .back");
        });
        if (!hasBack) break;
        await goBackInActiveTab();
        await browser.pause(350);
      }
      await browser.waitUntil(
        async () =>
          browser.execute(function () {
            return document.querySelectorAll("#view-calendar .page-current .navbar .button").length >= 3;
          }),
        { timeout: 10_000, timeoutMsg: "Не удалось вернуться на корневой экран календаря" }
      );
      // Переключаемся сначала на «Месяц», затем на «День», чтобы пересоздать слайды дня
      // и подхватить только что скачанные офлайн-иконы (в тесте 1 «День» мог остаться активным).
      await browser.execute(function () {
        var btns = [].slice.call(document.querySelectorAll("#view-calendar .page-current .navbar .button")) as HTMLElement[];
        if (btns[0]) btns[0].click();
      });
      await browser.pause(400);
      await browser.execute(function () {
        var btns = [].slice.call(document.querySelectorAll("#view-calendar .page-current .navbar .button")) as HTMLElement[];
        if (btns[2]) btns[2].click();
      });
      await browser.waitUntil(
        async () =>
          browser.execute(function () {
            return document.querySelectorAll("#view-calendar .swiper-slide-active img").length > 0;
          }),
        { timeout: 15_000, timeoutMsg: "В режиме «День» не появились иконы календаря без сети" }
      );
      await browser.pause(800);
      const calImgs = await waitForImagesLoaded("#view-calendar .swiper-slide-active");
      assert.ok(calImgs.count > 0 && calImgs.broken.length === 0, `Битые иконы календаря: ${calImgs.broken.join(", ")}`);

      // Проверяем страницу святого и его икону без сети
      const saintOpened = await browser.execute(function () {
        var link = document.querySelector("#view-calendar .swiper-slide-active a[href^='/saints/']") as HTMLElement | null;
        if (link) {
          link.click();
          return true;
        }
        return false;
      });
      if (saintOpened) {
        await browser.waitUntil(
          async () =>
            browser.execute(function () {
              var p = document.querySelector("#view-calendar .page-current") as HTMLElement | null;
              return !!p && (p.innerText || "").length > 100 && p.querySelectorAll("img").length > 0;
            }),
          { timeout: 10_000, timeoutMsg: "Страница святого и икона не загрузились без сети" }
        );
        await browser.pause(600);
        const saintImgs = await waitForImagesLoaded("#view-calendar .page-current");
        assert.equal(saintImgs.broken.length, 0, `Битые иконы святого без сети: ${saintImgs.broken.join(", ")}`);
        await goBackInActiveTab();
      }
    } finally {
      await setOffline(false);
    }
  });

  it("3) Тема приложения (светлая / тёмная / системная)", async () => {
    await openMenuItem("menu-settings");
    const openThemeSelect = async () => {
      await browser.execute(function () {
        var sel = document.querySelector("select[name='appTheme']");
        var row = sel ? (sel.closest("a.item-link, .item-link") as HTMLElement | null) : null;
        if (row) row.click();
      });
      await browser.pause(400);
    };

    await openThemeSelect();
    await pickSmartSelectOption(/^Темная$|^Тёмная$/i);
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return document.documentElement.classList.contains("dark");
        }),
      { timeout: 5000, timeoutMsg: "Тёмная тема должна добавить класс dark на <html>" }
    );

    await openThemeSelect();
    await pickSmartSelectOption(/^Светлая$/i);
    await browser.waitUntil(
      async () =>
        browser.execute(function () {
          return !document.documentElement.classList.contains("dark");
        }),
      { timeout: 5000, timeoutMsg: "Светлая тема должна убрать класс dark с <html>" }
    );

    await openThemeSelect();
    await pickSmartSelectOption(/^Системная$/i);
    // Даём настройке appTheme="auto" сохраниться в нативное хранилище до пересоздания Activity
    await browser.pause(1200);

    const api = await getAndroidApiLevel();
    if (!isAndroid() || api >= 29) {
      await setSystemDarkMode(true);
      try {
        await browser.waitUntil(
          async () =>
            browser.execute(function () {
              return document.documentElement.classList.contains("dark");
            }),
          { timeout: 12_000, timeoutMsg: "Системная тема должна реагировать на тёмный режим ОС" }
        );
      } finally {
        await setSystemDarkMode(false).catch(() => {});
      }
    }
  });
});
