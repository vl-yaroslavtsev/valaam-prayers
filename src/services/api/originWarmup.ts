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
const IDLE_RESET_MS = 240_000;

interface Waiter {
  resolve: () => void;
  reject: (err: unknown) => void;
  cleanup: () => void;
}

interface OriginState {
  warmed: boolean;
  warming: boolean;
  coldSince: number;
  lastActivityAt: number;
  queue: Waiter[];
}

const states = new Map<string, OriginState>();

export function resetOriginWarmup(): void {
  for (const state of states.values()) {
    state.warmed = false;
  }
}

if (typeof window !== "undefined" && typeof window.addEventListener === "function") {
  window.addEventListener("online", resetOriginWarmup);
  window.addEventListener("offline", resetOriginWarmup);
}

// Пока приложение свёрнуто, система закрывает сокеты: после возврата первый запрос снова идёт один.
if (typeof document !== "undefined" && typeof document.addEventListener === "function") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") resetOriginWarmup();
  });
}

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
    state = { warmed: false, warming: false, coldSince: 0, lastActivityAt: 0, queue: [] };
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
  state.lastActivityAt = Date.now();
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

function isCallerCancellation(signal?: AbortSignal | null): boolean {
  if (!signal?.aborted) return false;
  const reason = signal.reason as { name?: string } | undefined;
  return reason?.name !== "TimeoutError";
}

async function fetchWarmed(state: OriginState, url: string, init?: RequestInit): Promise<Response> {
  try {
    const response = await fetch(url, init);
    state.lastActivityAt = Date.now();
    return response;
  } catch (error) {
    if (!isCallerCancellation(init?.signal)) {
      state.warmed = false;
    }
    throw error;
  }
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
    if (Date.now() - state.lastActivityAt < IDLE_RESET_MS) {
      return fetchWarmed(state, url, init);
    }
    state.warmed = false;
  }

  if (init?.signal?.aborted) {
    throw createAbortError(init.signal);
  }

  if (state.warming) {
    await waitForTurn(state, init?.signal);
    if (state.warmed) {
      return fetchWarmed(state, url, init);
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
    if (!isCallerCancellation(init?.signal) && Date.now() - state.coldSince >= SLOW_FAILURE_MS) {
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
