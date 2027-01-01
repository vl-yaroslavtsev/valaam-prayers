import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { resetOriginWarmupForTests, warmedFetch } from "./originWarmup";

interface Deferred<T> {
  promise: Promise<T>;
  resolve: (value: T) => void;
  reject: (reason?: unknown) => void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function makeResponse(status = 200): Response {
  return new Response("{}", { status });
}

async function flushMicrotasks(): Promise<void> {
  await Promise.resolve();
  await Promise.resolve();
  await Promise.resolve();
}

describe("originWarmup (warmedFetch)", () => {
  beforeEach(() => {
    resetOriginWarmupForTests();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("держит остальные запросы до получения заголовков первого, затем запускает их параллельно", async () => {
    const calls: Array<{ url: string; init?: RequestInit; deferred: Deferred<Response> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        const deferred = createDeferred<Response>();
        calls.push({ url, init, deferred });
        return deferred.promise;
      }),
    );

    const p1 = warmedFetch("https://dev.valaam.ru/api/rites/statuses");
    const p2 = warmedFetch("https://dev.valaam.ru/api/rites/cart");
    const p3 = warmedFetch("https://dev.valaam.ru/api/rites/history");

    await flushMicrotasks();
    // Пока первый не получил заголовки — в сеть ушёл только он
    expect(calls.map((c) => c.url)).toEqual(["https://dev.valaam.ru/api/rites/statuses"]);

    // Первый получил заголовки — остальные сразу уходят параллельно
    calls[0].deferred.resolve(makeResponse(200));
    await p1;
    await flushMicrotasks();

    expect(calls.map((c) => c.url)).toEqual([
      "https://dev.valaam.ru/api/rites/statuses",
      "https://dev.valaam.ru/api/rites/cart",
      "https://dev.valaam.ru/api/rites/history",
    ]);

    calls[1].deferred.resolve(makeResponse(200));
    calls[2].deferred.resolve(makeResponse(200));
    await Promise.all([p2, p3]);
  });

  it("отправляет первый прогревающий запрос с cache: no-cache (если не задан no-store)", async () => {
    const calls: Array<{ url: string; init?: RequestInit; deferred: Deferred<Response> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string, init?: RequestInit) => {
        const deferred = createDeferred<Response>();
        calls.push({ url, init, deferred });
        return deferred.promise;
      }),
    );

    const p1 = warmedFetch("https://app.valaam.ru/api/days/calendar", { cache: "default" });
    const p2 = warmedFetch("https://app.valaam.ru/api/prayers", { cache: "default" });

    await flushMicrotasks();
    expect(calls[0].init?.cache).toBe("no-cache");

    calls[0].deferred.resolve(makeResponse(200));
    await p1;
    await flushMicrotasks();

    // После прогрева cache остальных запросов не подменяется
    expect(calls[1].init?.cache).toBe("default");
    calls[1].deferred.resolve(makeResponse(200));
    await p2;

    // Если уже передан no-store — сохраняем no-store
    const pNoStore = warmedFetch("https://dev.valaam.ru/api/rites/statuses", { cache: "no-store" });
    await flushMicrotasks();
    expect(calls[2].init?.cache).toBe("no-store");
    calls[2].deferred.resolve(makeResponse(200));
    await pNoStore;
  });

  it("считает HTTP-ответы 404 и 500 успешным прогревом соединения", async () => {
    const calls: Array<{ url: string; deferred: Deferred<Response> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        const deferred = createDeferred<Response>();
        calls.push({ url, deferred });
        return deferred.promise;
      }),
    );

    // 404 на dev.valaam.ru
    const p404 = warmedFetch("https://dev.valaam.ru/api/rites/missing");
    const pNext1 = warmedFetch("https://dev.valaam.ru/api/rites/cart");
    const pNext2 = warmedFetch("https://dev.valaam.ru/api/rites/history");
    await flushMicrotasks();
    expect(calls).toHaveLength(1);

    calls[0].deferred.resolve(makeResponse(404));
    expect((await p404).status).toBe(404);
    await flushMicrotasks();
    expect(calls.map((c) => c.url)).toEqual([
      "https://dev.valaam.ru/api/rites/missing",
      "https://dev.valaam.ru/api/rites/cart",
      "https://dev.valaam.ru/api/rites/history",
    ]);
    calls[1].deferred.resolve(makeResponse(200));
    calls[2].deferred.resolve(makeResponse(200));
    await Promise.all([pNext1, pNext2]);

    // 500 на app.valaam.ru
    const p500 = warmedFetch("https://app.valaam.ru/api/broken");
    const pApp1 = warmedFetch("https://app.valaam.ru/api/prayers");
    const pApp2 = warmedFetch("https://app.valaam.ru/api/saints");
    await flushMicrotasks();
    expect(calls).toHaveLength(4);

    calls[3].deferred.resolve(makeResponse(500));
    expect((await p500).status).toBe(500);
    await flushMicrotasks();
    expect(calls).toHaveLength(6);
    calls[4].deferred.resolve(makeResponse(200));
    calls[5].deferred.resolve(makeResponse(200));
    await Promise.all([pApp1, pApp2]);
  });

  it("после быстрой ошибки первого передаёт эстафету ровно одному следующему, а не всей очереди сразу", async () => {
    const calls: Array<{ url: string; deferred: Deferred<Response> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        const deferred = createDeferred<Response>();
        calls.push({ url, deferred });
        return deferred.promise;
      }),
    );

    const p1 = warmedFetch("https://app.valaam.ru/api/prayers");
    const p2 = warmedFetch("https://app.valaam.ru/api/saints");
    const p3 = warmedFetch("https://app.valaam.ru/api/days/calendar");
    const p4 = warmedFetch("https://app.valaam.ru/api/days/today");

    await flushMicrotasks();
    expect(calls.map((c) => c.url)).toEqual(["https://app.valaam.ru/api/prayers"]);

    // Первый падает быстро — идёт ровно один следующий (p2), p3 и p4 всё ещё ждут
    calls[0].deferred.reject(new TypeError("Failed to fetch"));
    await expect(p1).rejects.toThrow("Failed to fetch");
    await flushMicrotasks();

    expect(calls.map((c) => c.url)).toEqual([
      "https://app.valaam.ru/api/prayers",
      "https://app.valaam.ru/api/saints",
    ]);

    // Второй получает ответ — origin прогрет, p3 и p4 выходят параллельно
    calls[1].deferred.resolve(makeResponse(200));
    await p2;
    await flushMicrotasks();

    expect(calls.map((c) => c.url)).toEqual([
      "https://app.valaam.ru/api/prayers",
      "https://app.valaam.ru/api/saints",
      "https://app.valaam.ru/api/days/calendar",
      "https://app.valaam.ru/api/days/today",
    ]);

    calls[2].deferred.resolve(makeResponse(200));
    calls[3].deferred.resolve(makeResponse(200));
    await Promise.all([p3, p4]);
  });

  it("после долгого таймаута (>= 10 с) отклоняет всю очередь той же ошибкой без новых запросов и оставляет origin непрогретым", async () => {
    vi.useFakeTimers();
    const calls: Array<{ url: string; deferred: Deferred<Response> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        const deferred = createDeferred<Response>();
        calls.push({ url, deferred });
        return deferred.promise;
      }),
    );

    const p1 = warmedFetch("https://dev.valaam.ru/api/rites/statuses");
    const p2 = warmedFetch("https://dev.valaam.ru/api/rites/cart");
    const p3 = warmedFetch("https://dev.valaam.ru/api/rites/history");
    const p4 = warmedFetch("https://dev.valaam.ru/api/rites/filter");

    await flushMicrotasks();
    expect(calls).toHaveLength(1);

    // Сервер молчит 15 секунд, затем первый запрос падает по таймауту
    vi.advanceTimersByTime(15_000);
    const timeoutErr = new Error("The operation was aborted.");
    timeoutErr.name = "AbortError";
    calls[0].deferred.reject(timeoutErr);

    await expect(p1).rejects.toBe(timeoutErr);
    await expect(p2).rejects.toBe(timeoutErr);
    await expect(p3).rejects.toBe(timeoutErr);
    await expect(p4).rejects.toBe(timeoutErr);

    // Ни один из ждущих запросов не должен уйти в сеть
    expect(calls).toHaveLength(1);

    // Origin остался непрогретым: при новой попытке снова идёт ровно один прогревающий
    const retry1 = warmedFetch("https://dev.valaam.ru/api/rites/statuses");
    const retry2 = warmedFetch("https://dev.valaam.ru/api/rites/cart");
    await flushMicrotasks();
    expect(calls).toHaveLength(2);

    calls[1].deferred.resolve(makeResponse(200));
    await retry1;
    await flushMicrotasks();
    expect(calls).toHaveLength(3);
    calls[2].deferred.resolve(makeResponse(200));
    await retry2;
  });

  it("отсчитывает 10 с от начала прогрева: падение 1-го на 8-й с и 2-го на 15-й с отклоняет оставшуюся очередь", async () => {
    vi.useFakeTimers();
    const calls: Array<{ url: string; deferred: Deferred<Response> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        const deferred = createDeferred<Response>();
        calls.push({ url, deferred });
        return deferred.promise;
      }),
    );

    const p1 = warmedFetch("https://dev.valaam.ru/api/rites/statuses");
    const p2 = warmedFetch("https://dev.valaam.ru/api/rites/cart");
    const p3 = warmedFetch("https://dev.valaam.ru/api/rites/history");
    const p4 = warmedFetch("https://dev.valaam.ru/api/rites/filter");

    await flushMicrotasks();
    expect(calls).toHaveLength(1);

    // 1-й падает на 8-й секунде — передаётся эстафета ровно 2-му
    vi.advanceTimersByTime(8_000);
    calls[0].deferred.reject(new TypeError("Reset"));
    await expect(p1).rejects.toThrow("Reset");
    await flushMicrotasks();
    expect(calls).toHaveLength(2);

    // 2-й падает на 15-й секунде (сам висел 7 с, но от начала прогрева прошло 15 с >= 10 с)
    vi.advanceTimersByTime(7_000);
    const timeoutErr = new Error("The operation was aborted.");
    timeoutErr.name = "AbortError";
    calls[1].deferred.reject(timeoutErr);

    await expect(p2).rejects.toBe(timeoutErr);
    await expect(p3).rejects.toBe(timeoutErr);
    await expect(p4).rejects.toBe(timeoutErr);
    // 3-й и 4-й не ушли в сеть
    expect(calls).toHaveLength(2);
  });

  it("отменённый через AbortSignal запрос сразу выходит из очереди с AbortError и не задерживает других", async () => {
    const calls: Array<{ url: string; deferred: Deferred<Response> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        const deferred = createDeferred<Response>();
        calls.push({ url, deferred });
        return deferred.promise;
      }),
    );

    const ctrl2 = new AbortController();
    const preAborted = new AbortController();
    preAborted.abort();

    // Уже отменённый запрос не занимает место первого
    await expect(
      warmedFetch("https://dev.valaam.ru/api/rites/gid", { signal: preAborted.signal }),
    ).rejects.toMatchObject({ name: "AbortError" });
    expect(calls).toHaveLength(0);

    const p1 = warmedFetch("https://dev.valaam.ru/api/rites/statuses");
    const p2 = warmedFetch("https://dev.valaam.ru/api/rites/gid", { signal: ctrl2.signal });
    const p3 = warmedFetch("https://dev.valaam.ru/api/rites/cart");

    await flushMicrotasks();
    expect(calls.map((c) => c.url)).toEqual(["https://dev.valaam.ru/api/rites/statuses"]);

    // Отменяем p2, пока он ждёт в очереди — он сразу отклоняется
    ctrl2.abort();
    await expect(p2).rejects.toMatchObject({ name: "AbortError" });

    // Первый падает быстро — эстафета переходит напрямую к p3, пропуская отменённый p2
    calls[0].deferred.reject(new TypeError("Network error"));
    await expect(p1).rejects.toThrow("Network error");
    await flushMicrotasks();

    expect(calls.map((c) => c.url)).toEqual([
      "https://dev.valaam.ru/api/rites/statuses",
      "https://dev.valaam.ru/api/rites/cart",
    ]);

    calls[1].deferred.resolve(makeResponse(200));
    await p3;
  });

  it("прогревает разные origin независимо", async () => {
    const calls: Array<{ url: string; deferred: Deferred<Response> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        const deferred = createDeferred<Response>();
        calls.push({ url, deferred });
        return deferred.promise;
      }),
    );

    const pDev = warmedFetch("https://dev.valaam.ru/api/rites/statuses");
    const pApp = warmedFetch("https://app.valaam.ru/api/prayers");

    await flushMicrotasks();
    expect(calls.map((c) => c.url)).toEqual([
      "https://dev.valaam.ru/api/rites/statuses",
      "https://app.valaam.ru/api/prayers",
    ]);

    calls[0].deferred.resolve(makeResponse(200));
    calls[1].deferred.resolve(makeResponse(200));
    await Promise.all([pDev, pApp]);
  });

  it("после простоя >= 4 мин или события online прогревает origin заново", async () => {
    vi.useFakeTimers();
    const calls: Array<{ url: string; deferred: Deferred<Response> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        const deferred = createDeferred<Response>();
        calls.push({ url, deferred });
        return deferred.promise;
      }),
    );

    const p1 = warmedFetch("https://app.valaam.ru/api/1");
    await flushMicrotasks();
    calls[0].deferred.resolve(makeResponse(200));
    await p1;

    // Простой 4 минуты — следующий залп снова сериализует первый запрос
    vi.advanceTimersByTime(240_000);
    const p2 = warmedFetch("https://app.valaam.ru/api/2");
    const p3 = warmedFetch("https://app.valaam.ru/api/3");
    await flushMicrotasks();
    expect(calls).toHaveLength(2);
    calls[1].deferred.resolve(makeResponse(200));
    await p2;
    await flushMicrotasks();
    expect(calls).toHaveLength(3);
    calls[2].deferred.resolve(makeResponse(200));
    await p3;

    // Смена сети (событие online) — снова прогреваем
    window.dispatchEvent(new Event("online"));
    const p4 = warmedFetch("https://app.valaam.ru/api/4");
    const p5 = warmedFetch("https://app.valaam.ru/api/5");
    await flushMicrotasks();
    expect(calls).toHaveLength(4);
    calls[3].deferred.resolve(makeResponse(200));
    await p4;
    await flushMicrotasks();
    expect(calls).toHaveLength(5);
    calls[4].deferred.resolve(makeResponse(200));
    await p5;
  });

  it("отмена первого прогревающего запроса по внешнему AbortSignal после 10 с передаёт эстафету, а не роняет очередь", async () => {
    vi.useFakeTimers();
    const calls: Array<{ url: string; deferred: Deferred<Response> }> = [];
    vi.stubGlobal(
      "fetch",
      vi.fn((url: string) => {
        const deferred = createDeferred<Response>();
        calls.push({ url, deferred });
        return deferred.promise;
      }),
    );

    const ctrl1 = new AbortController();
    const p1 = warmedFetch("https://app.valaam.ru/api/1", { signal: ctrl1.signal });
    const p2 = warmedFetch("https://app.valaam.ru/api/2");
    const p3 = warmedFetch("https://app.valaam.ru/api/3");
    await flushMicrotasks();
    expect(calls).toHaveLength(1);

    vi.advanceTimersByTime(12_000);
    ctrl1.abort();
    const abortErr = new DOMException("Aborted", "AbortError");
    calls[0].deferred.reject(abortErr);

    await expect(p1).rejects.toBe(abortErr);
    await flushMicrotasks();
    // Эстафета перешла ровно к p2, а не упала вся очередь
    expect(calls).toHaveLength(2);

    calls[1].deferred.resolve(makeResponse(200));
    await p2;
    await flushMicrotasks();
    expect(calls).toHaveLength(3);
    calls[2].deferred.resolve(makeResponse(200));
    await p3;
  });

  it("после возврата приложения на экран снова пускает первым один запрос", async () => {
    const resolvers: Array<(value: Response) => void> = [];
    const fetchMock = vi.fn(() => new Promise<Response>((resolve) => resolvers.push(resolve)));
    vi.stubGlobal("fetch", fetchMock);

    const warm = warmedFetch("https://dev.valaam.ru/api/a");
    resolvers[0](makeResponse());
    await warm;

    document.dispatchEvent(new Event("visibilitychange"));

    const p1 = warmedFetch("https://dev.valaam.ru/api/b");
    const p2 = warmedFetch("https://dev.valaam.ru/api/c");
    await flushMicrotasks();
    expect(fetchMock).toHaveBeenCalledTimes(2);

    resolvers[1](makeResponse());
    await p1;
    await flushMicrotasks();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    resolvers[2](makeResponse());
    await p2;
  });
});
