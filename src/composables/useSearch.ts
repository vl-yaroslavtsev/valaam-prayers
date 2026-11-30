import { computed, getCurrentScope, onScopeDispose, ref, shallowRef, watch } from "vue";
import { searchApi, SearchServerError } from "@/services/api/SearchApi";
import type { SearchData, SearchItem } from "@/services/api/SearchApi";
import { isOnline } from "@/services/download/network";
import { searchLocal } from "@/services/search/localSearch";
import type { LocalSearchEntry } from "@/services/search/localSearch";

/** Макс. размер ответа сервера в канале ограничен, начинаем с 10. */
export const SEARCH_PAGE_SIZE = 10;
/** Пауза после последнего ввода перед автопоиском (мс). */
export const SEARCH_DEBOUNCE_MS = 550;
/** Минимальная длина запроса для автопоиска; короче — только по Enter или кнопке поиска. */
export const SEARCH_MIN_AUTO_LENGTH = 3;

export type SearchState = "idle" | "loading" | "done" | "error";

/**
 * Состояние экрана поиска.
 *
 * Источник выбирается сам, без переключателя: онлайн — сервер (названия и тексты),
 * нет сети (или сервер недоступен) — локальный поиск по названиям из индекса.
 * Ответ сервера с `status: 'error'` в локальный поиск не уходит — это ошибка с повтором.
 */
export function useSearch(getLocalIndex: () => readonly LocalSearchEntry[]) {
  const query = ref("");
  const state = ref<SearchState>("idle");
  const items = shallowRef<SearchItem[]>([]);
  const total = ref(0);
  /** Откуда взяты текущие результаты. */
  const source = ref<"server" | "local">("server");
  const isLoadingMore = ref(false);
  const loadMoreFailed = ref(false);

  const submittedQuery = ref("");
  const page = ref(1);
  // Токен запроса: устаревшие ответы (пользователь успел отправить другой запрос) отбрасываются.
  let requestId = 0;
  let abortController: AbortController | null = null;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;

  /** Текст в поле отличается от того, по которому показаны результаты. */
  const isDirty = computed(() => query.value.trim() !== submittedQuery.value);
  const hasMore = computed(() => state.value === "done" && page.value * SEARCH_PAGE_SIZE < total.value);

  const clearDebounce = () => {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
  };

  const abortRequest = () => {
    abortController?.abort();
    abortController = null;
  };

  const cancelPending = () => {
    clearDebounce();
    abortRequest();
  };

  if (getCurrentScope()) {
    onScopeDispose(cancelPending);
  }

  const reset = () => {
    state.value = "idle";
    items.value = [];
    total.value = 0;
    isLoadingMore.value = false;
    loadMoreFailed.value = false;
    page.value = 1;
  };

  const loadFirstPage = async (
    q: string,
    signal: AbortSignal,
  ): Promise<{ data: SearchData; from: "server" | "local" }> => {
    if (isOnline()) {
      try {
        return { data: await searchApi.search(q, 1, SEARCH_PAGE_SIZE, signal), from: "server" };
      } catch (err) {
        if (signal.aborted) throw err;
        if (err instanceof SearchServerError) throw err;
        // Сеть недоступна (таймаут, обрыв, HTTP-ошибка) — ищем локально.
      }
    }
    return { data: searchLocal(getLocalIndex(), q, 1, SEARCH_PAGE_SIZE), from: "local" };
  };

  const run = async (q: string) => {
    cancelPending();
    const id = ++requestId;
    submittedQuery.value = q;

    if (!q) {
      reset();
      return;
    }

    const controller = new AbortController();
    abortController = controller;
    page.value = 1;
    isLoadingMore.value = false;
    loadMoreFailed.value = false;
    state.value = "loading";

    try {
      const { data, from } = await loadFirstPage(q, controller.signal);
      if (id !== requestId) return;
      source.value = from;
      items.value = data.items;
      total.value = data.total;
      state.value = "done";
    } catch (err) {
      if (id !== requestId || controller.signal.aborted) return;
      console.warn("Search failed:", err);
      reset();
      state.value = "error";
    }
  };

  watch(query, (value) => {
    clearDebounce();
    const trimmed = value.trim();

    if (!trimmed) {
      abortRequest();
      requestId++;
      submittedQuery.value = "";
      reset();
      return;
    }

    if (trimmed.length < SEARCH_MIN_AUTO_LENGTH || trimmed === submittedQuery.value) return;

    debounceTimer = setTimeout(() => {
      debounceTimer = null;
      void run(trimmed);
    }, SEARCH_DEBOUNCE_MS);
  });

  /** Отправить текущий запрос (лупа или Enter). */
  const submit = () => run(query.value.trim());

  /** Повторить последний запрос (после ошибки или чтобы снова попробовать сервер). */
  const retry = () => run(submittedQuery.value);

  const clear = () => {
    cancelPending();
    requestId++;
    query.value = "";
    submittedQuery.value = "";
    reset();
  };

  /** Подгрузка следующей страницы. После ошибки — только по явному `force`, чтобы не спамить запросами. */
  const loadMore = async (force = false) => {
    if (!hasMore.value || isLoadingMore.value || (loadMoreFailed.value && !force)) return;

    const id = requestId;
    const signal = abortController?.signal;
    const nextPage = page.value + 1;
    isLoadingMore.value = true;
    loadMoreFailed.value = false;
    try {
      const data =
        source.value === "local"
          ? searchLocal(getLocalIndex(), submittedQuery.value, nextPage, SEARCH_PAGE_SIZE)
          : await searchApi.search(submittedQuery.value, nextPage, SEARCH_PAGE_SIZE, signal);
      if (id !== requestId) return;
      items.value = [...items.value, ...data.items];
      total.value = data.total;
      page.value = nextPage;
    } catch (err) {
      if (id !== requestId || signal?.aborted) return;
      console.warn("Search load more failed:", err);
      loadMoreFailed.value = true;
    } finally {
      if (id === requestId) isLoadingMore.value = false;
    }
  };

  return {
    query,
    state,
    items,
    total,
    source,
    isDirty,
    hasMore,
    isLoadingMore,
    loadMoreFailed,
    submit,
    retry,
    clear,
    loadMore,
  };
}
