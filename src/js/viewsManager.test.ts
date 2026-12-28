import { beforeEach, describe, expect, it, vi } from "vitest";
import type { Router } from "framework7/types";

const f7Mocks = vi.hoisted(() => ({
  tabShow: vi.fn(),
  viewGet: vi.fn(),
}));

vi.mock("framework7-vue", () => ({
  f7: {
    tab: { show: f7Mocks.tabShow },
    view: { get: f7Mocks.viewGet },
  },
}));

import {
  isRitesHistoryUrl,
  navigateWhenReady,
  openViewUrl,
  parseCalendarDayUrl,
  parseHashTarget,
  parseRitesCopyHash,
  parseRitesDetailHash,
  returnToRootWhenReady,
} from "./viewsManager";

function createRouter(
  allowPageChange: boolean,
  history: string[] = ["/calendar/"],
  currentPath?: string,
) {
  const router = {
    allowPageChange,
    history,
    currentRoute: currentPath ? { path: currentPath } : undefined,
    navigate: vi.fn(),
    back: vi.fn(),
    once: vi.fn(),
  };
  return router as unknown as Router.Router & {
    navigate: ReturnType<typeof vi.fn>;
    back: ReturnType<typeof vi.fn>;
    once: ReturnType<typeof vi.fn>;
  };
}

describe("navigateWhenReady", () => {
  it("сразу открывает url, если роутер уже инициализирован", () => {
    const router = createRouter(true);

    navigateWhenReady(router, "/days/20261031");

    expect(router.navigate).toHaveBeenCalledWith("/days/20261031");
    expect(router.once).not.toHaveBeenCalled();
  });

  it("ждёт окончания стартовой страницы, если вкладку открывают впервые", () => {
    const router = createRouter(false);

    navigateWhenReady(router, "/days/20261031");

    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.once).toHaveBeenCalledWith("pageAfterIn", expect.any(Function));

    const onPageAfterIn = router.once.mock.calls[0][1] as () => void;
    onPageAfterIn();

    expect(router.navigate).toHaveBeenCalledWith("/days/20261031");
  });
});

describe("parseCalendarDayUrl", () => {
  it("извлекает код дня из /days/YYYYMMDD (с закрывающим слэшем и без)", () => {
    expect(parseCalendarDayUrl("/days/20261031")).toBe("20261031");
    expect(parseCalendarDayUrl("/days/20261031/")).toBe("20261031");
  });

  it("не трогает подпути чтений, текстов и другие адреса", () => {
    expect(parseCalendarDayUrl("/days/20261031/readings/105194")).toBeNull();
    expect(parseCalendarDayUrl("/days/20261031/text/thought")).toBeNull();
    expect(parseCalendarDayUrl("/saints/42")).toBeNull();
  });
});

describe("isRitesHistoryUrl", () => {
  it("распознаёт ссылки на вкладку «Мои записки» с параметрами и без", () => {
    expect(isRitesHistoryUrl("/my")).toBe(true);
    expect(isRitesHistoryUrl("/my?EMAIL=user@example.com|abc")).toBe(true);
    expect(isRitesHistoryUrl("/rites/my/")).toBe(true);
    expect(isRitesHistoryUrl("/rites/my/?EMAIL=user@example.com|abc")).toBe(true);
  });

  it("не путает с другими маршрутами раздела записок", () => {
    expect(isRitesHistoryUrl("/rites/")).toBe(false);
    expect(isRitesHistoryUrl("/rites/test/")).toBe(false);
  });
});

describe("ссылки на записки", () => {
  const HASH = "12345-0123456789ABCDEF0123456789ABCDEF";

  it("страница записки: хэш берётся из /rites/my/{HASH}/", () => {
    expect(parseRitesDetailHash(`/rites/my/${HASH}/`)).toBe(HASH);
    expect(parseRitesDetailHash(`/rites/my/${HASH}`)).toBe(HASH);
    expect(parseRitesDetailHash(`/rites/my/${HASH}/?EMAIL=a@b.ru|abc`)).toBe(HASH);
    expect(parseRitesDetailHash("/rites/my/9876.ABCDEF/")).toBe("9876.ABCDEF");
  });

  it("страница записки: список, корзина и копирование не принимаются за неё", () => {
    expect(parseRitesDetailHash("/rites/my/")).toBeNull();
    expect(parseRitesDetailHash("/rites/my/?EMAIL=a@b.ru|abc")).toBeNull();
    expect(parseRitesDetailHash("/rites/")).toBeNull();
    expect(parseRitesDetailHash(`/rites/?COPY=${HASH}`)).toBeNull();
  });

  it("копирование: хэш берётся из /rites/?COPY={HASH}", () => {
    expect(parseRitesCopyHash(`/rites/?COPY=${HASH}`)).toBe(HASH);
    expect(parseRitesCopyHash(`/rites?COPY=${HASH}`)).toBe(HASH);
  });

  it("копирование: без хэша и на других путях его нет", () => {
    expect(parseRitesCopyHash("/rites/")).toBeNull();
    expect(parseRitesCopyHash("/rites/?COPY=")).toBeNull();
    expect(parseRitesCopyHash(`/rites/my/?COPY=${HASH}`)).toBeNull();
  });

  it("hash-диплинки ведут во view записок", () => {
    expect(parseHashTarget(`#/rites/my/${HASH}/`)).toEqual({
      viewName: "rites",
      url: `/rites/my/${HASH}/`,
    });
    expect(parseHashTarget(`#/rites/?COPY=${HASH}`)).toEqual({
      viewName: "rites",
      url: `/rites/?COPY=${HASH}`,
    });
    expect(parseHashTarget("#/rites/my/?EMAIL=user@valaam.ru|abc")).toEqual({
      viewName: "rites",
      url: "/rites/my/?EMAIL=user@valaam.ru|abc",
    });
  });
});

describe("returnToRootWhenReady", () => {
  it("сразу закрывает одну страницу поверх корня без пересоздания", () => {
    const router = createRouter(true, ["/calendar/", "/saints/42"]);

    returnToRootWhenReady(router);

    expect(router.back).toHaveBeenCalledWith("", { animate: false });
  });

  it("сбрасывает глубокий стек истории до корневого маршрута", () => {
    const router = createRouter(true, ["/calendar/", "/saints/42", "/saints/42/life"]);

    returnToRootWhenReady(router);

    expect(router.back).toHaveBeenCalledWith("/calendar/", { force: true, animate: false });
  });

  it("ждёт pageAfterIn, если роутер занят переходом", () => {
    const router = createRouter(false, ["/calendar/", "/saints/42"]);

    returnToRootWhenReady(router);

    expect(router.back).not.toHaveBeenCalled();
    expect(router.once).toHaveBeenCalledWith("pageAfterIn", expect.any(Function));

    const onPageAfterIn = router.once.mock.calls[0][1] as () => void;
    onPageAfterIn();

    expect(router.back).toHaveBeenCalledWith("", { animate: false });
  });
});

describe("openViewUrl", () => {
  beforeEach(() => {
    f7Mocks.tabShow.mockReset();
    f7Mocks.viewGet.mockReset();
  });

  it("переключает вкладку на указанный view и открывает url", () => {
    const router = createRouter(true, ["/rites/"], "/rites/");
    f7Mocks.viewGet.mockReturnValue({ router });

    openViewUrl("rites", "/rites/my/");

    expect(f7Mocks.tabShow).toHaveBeenCalledWith("#view-rites");
    expect(f7Mocks.viewGet).toHaveBeenCalledWith("#view-rites");
    expect(router.navigate).toHaveBeenCalledWith("/rites/my/");
  });

  it("ждёт инициализации роутера при первом открытии вкладки", () => {
    const router = createRouter(false, []);
    f7Mocks.viewGet.mockReturnValue({ router });

    openViewUrl("rites", "/rites/my/");

    expect(f7Mocks.tabShow).toHaveBeenCalledWith("#view-rites");
    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.once).toHaveBeenCalledWith("pageAfterIn", expect.any(Function));

    const onPageAfterIn = router.once.mock.calls[0][1] as () => void;
    onPageAfterIn();

    expect(router.navigate).toHaveBeenCalledWith("/rites/my/");
  });

  it("не дублирует переход, если нужный путь уже открыт в этом view", () => {
    const router = createRouter(true, ["/rites/", "/rites/my/"], "/rites/my/");
    f7Mocks.viewGet.mockReturnValue({ router });

    openViewUrl("rites", "/rites/my/");

    expect(f7Mocks.tabShow).toHaveBeenCalledWith("#view-rites");
    expect(router.navigate).not.toHaveBeenCalled();
    expect(router.once).not.toHaveBeenCalled();
  });
});

describe("parseHashTarget", () => {
  it("возвращает null для пустого или неизвестного hash", () => {
    expect(parseHashTarget("")).toBeNull();
    expect(parseHashTarget("#")).toBeNull();
    expect(parseHashTarget("#unknown:/path")).toBeNull();
  });

  it("определяет вкладку по пути в новом формате #/...", () => {
    expect(parseHashTarget("#/rites/my?EMAIL=3453.2345@valaam.ru")).toEqual({
      viewName: "rites",
      url: "/rites/my?EMAIL=3453.2345@valaam.ru",
    });
    expect(parseHashTarget("#/rites/")).toEqual({ viewName: "rites", url: "/rites/" });
    expect(parseHashTarget("#/days/20261018")).toEqual({
      viewName: "calendar",
      url: "/days/20261018",
    });
    expect(parseHashTarget("#/calendar/holidays/")).toEqual({
      viewName: "calendar",
      url: "/calendar/holidays/",
    });
    expect(parseHashTarget("#/saints/42/life")).toEqual({
      viewName: "calendar",
      url: "/saints/42/life",
    });
    expect(parseHashTarget("#/settings/")).toEqual({ viewName: "home", url: "/settings/" });
    expect(parseHashTarget("#/")).toEqual({ viewName: "home", url: "/" });
  });

  it("сохраняет двоеточие в query-параметрах", () => {
    expect(parseHashTarget("#/rites/my?EMAIL=a:b")).toEqual({
      viewName: "rites",
      url: "/rites/my?EMAIL=a:b",
    });
    expect(parseHashTarget("#rites:/rites/my?EMAIL=a:b")).toEqual({
      viewName: "rites",
      url: "/rites/my?EMAIL=a:b",
    });
  });

  it("различает books и prayers по isBook и не вызывает isBook для других путей", () => {
    const isBook = vi.fn((id: number) => id === 1983 || id === 2002 || id === 3001);

    expect(parseHashTarget("#/rites/my", isBook)).toEqual({
      viewName: "rites",
      url: "/rites/my",
    });
    expect(isBook).not.toHaveBeenCalled();

    expect(parseHashTarget("#/prayers/23466", isBook)).toEqual({
      viewName: "prayers",
      url: "/prayers/23466",
    });
    expect(parseHashTarget("#/prayers/1983", isBook)).toEqual({
      viewName: "books",
      url: "/prayers/1983",
    });
    expect(parseHashTarget("#/prayers/text/3001?lang=ru", isBook)).toEqual({
      viewName: "books",
      url: "/prayers/text/3001?lang=ru",
    });
    expect(parseHashTarget("#/prayers/composed-text/2002", isBook)).toEqual({
      viewName: "books",
      url: "/prayers/composed-text/2002",
    });
    expect(parseHashTarget("#/prayers/text/47166")).toEqual({
      viewName: "prayers",
      url: "/prayers/text/47166",
    });
  });

  it("поддерживает старый формат #view:/path и #view", () => {
    expect(parseHashTarget("#rites:/rites/my?EMAIL=user@valaam.ru")).toEqual({
      viewName: "rites",
      url: "/rites/my?EMAIL=user@valaam.ru",
    });
    expect(parseHashTarget("#rites:/my?EMAIL=user@valaam.ru")).toEqual({
      viewName: "rites",
      url: "/my?EMAIL=user@valaam.ru",
    });
    expect(parseHashTarget("#prayers:/prayers/23466")).toEqual({
      viewName: "prayers",
      url: "/prayers/23466",
    });
    expect(parseHashTarget("#calendar:/days/20261018")).toEqual({
      viewName: "calendar",
      url: "/days/20261018",
    });
    expect(parseHashTarget("#books:/prayers/2002")).toEqual({
      viewName: "books",
      url: "/prayers/2002",
    });
    expect(parseHashTarget("#rites")).toEqual({ viewName: "rites", url: undefined });
    expect(parseHashTarget("#rites:")).toEqual({ viewName: "rites", url: undefined });
  });

  it("ведёт диплинк офлайн-доступа во вкладку home с сохранением highlight", () => {
    expect(parseHashTarget("#/settings/offline/?highlight=saints")).toEqual({
      viewName: "home",
      url: "/settings/offline/?highlight=saints",
    });
  });
});
