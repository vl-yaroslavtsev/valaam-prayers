/**
 * Прогрев HTTP/2-соединения по origin при холодном старте.
 *
 * Пока первое TLS+HTTP/2-соединение к origin ещё не установлено, первый запрос идёт один
 * с `cache: "no-cache"` (если не задан `no-store`/`reload`), чтобы не отдаться из дискового
 * кэша WebView в обход сети. После прихода заголовков (резолва `fetch`) origin помечается
 * прогретым, и вся очередь уходит параллельно поверх открытого HTTP/2-канала.
 *
 * Если прогревающий запрос упал быстро — право следующего запроса передаётся ровно одному
 * следующему в очереди (эстафета). Если же он висел долго (таймаут >= 10 с), вся очередь
 * отклоняется той же ошибкой, чтобы при одновременном истечении таймеров запросы не ушли
 * в сеть пачкой.
 */

const SLOW_FAILURE_MS = 10_000;

interface Waiter {
  resolve: () => void;
  reject: (err: unknown) => void;
  cleanup: () => void;
}

interface OriginState {
  warmed: boolean;
  warming: boolean;
  coldSince: number;
  queue: Waiter[];
}

const states = new Map<string, OriginState>();

function createAbortError(signal?: AbortSignal | null): Error {
  if (signal?.reason instanceof Error) return signal.reason;
  const err = new Error("The operation was aborted.");
  err.name = "AbortError";
  return err;
}

function resolveOrigin(url: string): string | null {
  try {
    const base = typeof location !== "undefined" ? location.href : undefined;
    const parsed = new URL(url, base);
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") return null;
    return parsed.origin;
  } catch {
    return null;
  }
}

function getState(origin: string): OriginState {
  let state = states.get(origin);
  if (!state) {
    state = { warmed: false, warming: false, coldSince: 0, queue: [] };
    states.set(origin, state);
  }
  return state;
}

function waitForTurn(state: OriginState, signal?: AbortSignal | null): Promise<void> {
  if (signal?.aborted) {
    return Promise.reject(createAbortError(signal));
  }
  return new Promise<void>((resolve, reject) => {
    const onAbort = () => {
      const idx = state.queue.indexOf(waiter);
      if (idx !== -1) state.queue.splice(idx, 1);
      waiter.cleanup();
      reject(createAbortError(signal));
    };
    const waiter: Waiter = {
      resolve: () => {
        waiter.cleanup();
        resolve();
      },
      reject: (err) => {
        waiter.cleanup();
        reject(err);
      },
      cleanup: () => {
        signal?.removeEventListener("abort", onAbort);
      },
    };
    signal?.addEventListener("abort", onAbort, { once: true });
    state.queue.push(waiter);
  });
}

function releaseAll(state: OriginState): void {
  state.warmed = true;
  state.warming = false;
  const pending = state.queue.splice(0);
  for (const waiter of pending) {
    waiter.resolve();
  }
}

function rejectAll(state: OriginState, error: unknown): void {
  state.warming = false;
  const pending = state.queue.splice(0);
  for (const waiter of pending) {
    waiter.reject(error);
  }
}

function handoffNext(state: OriginState): void {
  const next = state.queue.shift();
  if (next) {
    // Оставляем warming = true: следующий в очереди становится единственным прогревающим
    next.resolve();
  } else {
    state.warming = false;
  }
}

function withWarmupCache(init?: RequestInit): RequestInit {
  if (init?.cache === "no-store" || init?.cache === "reload") {
    return init;
  }
  return { ...init, cache: "no-cache" };
}

/**
 * Обёртка над `fetch`, сериализующая первый запрос к каждому origin до прихода заголовков.
 */
export async function warmedFetch(
  url: string,
  init?: RequestInit,
): Promise<Response> {
  if (init?.keepalive) {
    return fetch(url, init);
  }

  const origin = resolveOrigin(url);
  if (!origin) {
    return fetch(url, init);
  }

  const state = getState(origin);
  if (state.warmed) {
    return fetch(url, init);
  }

  if (init?.signal?.aborted) {
    throw createAbortError(init.signal);
  }

  if (state.warming) {
    await waitForTurn(state, init?.signal);
    if (state.warmed) {
      return fetch(url, init);
    }
    if (init?.signal?.aborted) {
      handoffNext(state);
      throw createAbortError(init.signal);
    }
  } else {
    state.warming = true;
    state.coldSince = Date.now();
  }

  try {
    const response = await fetch(url, withWarmupCache(init));
    releaseAll(state);
    return response;
  } catch (error) {
    if (Date.now() - state.coldSince >= SLOW_FAILURE_MS) {
      rejectAll(state, error);
    } else {
      handoffNext(state);
    }
    throw error;
  }
}

/** Сброс состояния прогрева для тестов */
export function resetOriginWarmupForTests(): void {
  states.clear();
}
