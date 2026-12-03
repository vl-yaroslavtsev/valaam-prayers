import { describe, expect, it } from "vitest";
import {
  HttpError,
  LoadError,
  NetworkError,
  classifyLoadError,
  getOfflineModuleLabel,
  resolvePrayerOfflineModule,
} from "@/services/loadError";
import {
  ABOUT_MONASTERY_SECTION_ID,
  LITURGICAL_BOOKS_SECTION_ID,
  MOLITVOSLOV_ROOT_SECTION_ID,
  SPIRITUAL_LITERATURE_SECTION_ID,
} from "@/services/download/types";

describe("classifyLoadError", () => {
  it("распознаёт типизированные NetworkError и HttpError независимо от navigator.onLine", () => {
    expect(classifyLoadError(new NetworkError("Failed to fetch"), true)).toBe("offline");
    expect(classifyLoadError(new NetworkError("Request timeout", { isTimeout: true }), true)).toBe(
      "offline"
    );
    expect(classifyLoadError(new HttpError(500, "HTTP Error: 500"), true)).toBe("server");
    expect(classifyLoadError(new HttpError(500, "HTTP Error: 500"), false)).toBe("server");
  });

  it("возвращает offline для нетипизированных ошибок, если устройство не в сети", () => {
    expect(classifyLoadError(new Error("unknown"), false)).toBe("offline");
    expect(classifyLoadError(new DOMException("Aborted", "AbortError"), false)).toBe("offline");
  });

  it("учитывает явный LoadError независимо от navigator.onLine", () => {
    expect(classifyLoadError(new LoadError("offline"), true)).toBe("offline");
    expect(classifyLoadError(new LoadError("server"), false)).toBe("server");
  });

  it("считает AbortError и TimeoutError сетевыми (offline), в том числе при navigator.onLine = true", () => {
    expect(classifyLoadError(new DOMException("Aborted", "AbortError"), true)).toBe("offline");
    expect(classifyLoadError(new DOMException("Timed out", "TimeoutError"), true)).toBe("offline");
  });

  it("поддерживает фолбэк для нетипизированных сетевых ошибок fetch", () => {
    expect(classifyLoadError(new TypeError("Failed to fetch"), true)).toBe("offline");
    expect(classifyLoadError(new TypeError("Load failed"), true)).toBe("offline");
    expect(
      classifyLoadError(new TypeError("NetworkError when attempting to fetch resource."), true)
    ).toBe("offline");
    expect(classifyLoadError(new TypeError("cancelled"), true)).toBe("offline");
    expect(classifyLoadError(new Error("Network Error"), true)).toBe("offline");
  });

  it("классифицирует ошибки ответа и программные TypeError как server", () => {
    expect(classifyLoadError(new Error("HTTP Error: 500 Internal Server Error"), true)).toBe(
      "server"
    );
    expect(classifyLoadError(new Error("Not found"), true)).toBe("server");
    expect(classifyLoadError(new Error("Response is not JSON"), true)).toBe("server");
    expect(classifyLoadError(new SyntaxError("Unexpected token"), true)).toBe("server");
    expect(
      classifyLoadError(new TypeError("Cannot read properties of undefined (reading 'x')"), true)
    ).toBe("server");
  });
});

describe("resolvePrayerOfflineModule", () => {
  it("выбирает liturgicalBooks раньше molitvoslov, т.к. 937 вложен в 842", () => {
    const sections = new Set([MOLITVOSLOV_ROOT_SECTION_ID, LITURGICAL_BOOKS_SECTION_ID]);
    expect(resolvePrayerOfflineModule((id) => sections.has(id))).toBe("liturgicalBooks");
  });

  it("распознаёт духовную литературу и молитвослов", () => {
    expect(resolvePrayerOfflineModule((id) => id === SPIRITUAL_LITERATURE_SECTION_ID)).toBe(
      "spiritualLiterature"
    );
    expect(resolvePrayerOfflineModule((id) => id === MOLITVOSLOV_ROOT_SECTION_ID)).toBe(
      "molitvoslov"
    );
  });

  it("распознаёт раздел «О монастыре» (1736)", () => {
    expect(resolvePrayerOfflineModule((id) => id === ABOUT_MONASTERY_SECTION_ID)).toBe("aboutMonastery");
  });

  it("возвращает null для разделов без офлайн-скачивания", () => {
    expect(resolvePrayerOfflineModule(() => false)).toBeNull();
  });
});

describe("getOfflineModuleLabel", () => {
  it("возвращает человекочитаемые названия модулей", () => {
    expect(getOfflineModuleLabel("molitvoslov")).toBe("Молитвослов");
    expect(getOfflineModuleLabel("liturgicalBooks")).toBe("Богослужебные книги");
    expect(getOfflineModuleLabel("spiritualLiterature")).toBe("Духовная литература");
    expect(getOfflineModuleLabel("calendar")).toBe("Календарь");
    expect(getOfflineModuleLabel("saints")).toBe("Жития святых");
    expect(getOfflineModuleLabel("aboutMonastery")).toBe("О монастыре");
  });
});
