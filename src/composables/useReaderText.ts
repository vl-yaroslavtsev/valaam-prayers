import { ref, shallowRef, computed } from "vue";
import type { Language, LanguageScope } from "@/types/common";
import { useSettingsStore } from "@/stores/settings";
import { classifyLoadError, type LoadErrorKind } from "@/services/loadError";
import { prepareReadingHtml } from "@/text-processing-v3/readingAnnotations";
import { formatBibleHtml, formatPsalterHtml } from "@/text-processing-v3/verseDropcap";
import type { ReaderTextDocument } from "@/components/textReader";

const LANGUAGE_TEXT_FIELD: Record<Language, "text_cs_cf" | "text_cs" | "text_ru"> = {
  "cs-cf": "text_cs_cf",
  cs: "text_cs",
  ru: "text_ru",
};

const escapeHtml = (value: string): string =>
  value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");

const renderBookPathSubtitle = (bookPath?: readonly string[]): string => {
  if (!bookPath?.length) return "";
  const items = bookPath
    .map((segment) => `<span class="subtitle-item">${escapeHtml(segment)}</span>`)
    .join("");
  return `<div class="subtitle">${items}</div>\n\n`;
};

/**
 * Подготавливает HTML текста документа для читалки и извлекает сноски.
 */
export function buildReaderText(
  doc: ReaderTextDocument,
  language: Language | null,
  title: string
): { html: string; footnotes: Record<string, string> } {
  const field = language ? LANGUAGE_TEXT_FIELD[language] : undefined;
  const rawSource = (field ? doc[field] : doc.text) || "";

  const prepared = prepareReadingHtml(rawSource);
  let html = prepared.html;

  if (/^\s*<h[12]/.test(html)) {
    html = html.replace(/^(\s*)<h2([^>]*)>/i, "$1<h1$2>").replace(/<\/h2>/i, "</h1>");
  } else {
    html = `<h1>${escapeHtml(title)}</h1>\n\n${html}`;
  }

  if (doc.formatMode === "psalter") {
    html = formatPsalterHtml(html);
  } else if (doc.formatMode === "bible") {
    html = formatBibleHtml(html);
  }

  const subtitle = renderBookPathSubtitle(doc.bookPath);
  if (subtitle) {
    html = `${subtitle}${html}`;
  }

  return { html, footnotes: prepared.footnotes };
}

export interface UseReaderTextOptions {
  initialTitle: string;
  load: () => Promise<ReaderTextDocument>;
  languageScope?: LanguageScope | (() => LanguageScope);
}

/**
 * Композабл загрузки документа читалки, выбора языка и подготовки HTML/сносок.
 */
export function useReaderText({ initialTitle, load, languageScope }: UseReaderTextOptions) {
  const settingsStore = useSettingsStore();

  const resolvedLanguageScope = computed<LanguageScope>(() =>
    typeof languageScope === "function" ? languageScope() : (languageScope ?? "default")
  );

  const data = shallowRef<ReaderTextDocument | null>(null);
  const isLoading = ref(true);
  const error = shallowRef<unknown>(null);
  const errorKind = ref<LoadErrorKind | null>(null);

  let loadToken = 0;

  const reload = async (): Promise<void> => {
    const token = ++loadToken;
    isLoading.value = true;
    error.value = null;
    errorKind.value = null;
    try {
      const result = await load();
      if (token !== loadToken) return;
      data.value = result;
    } catch (err) {
      if (token !== loadToken) return;
      console.error("Failed to load reader text:", err);
      error.value = err;
      errorKind.value = classifyLoadError(err);
    } finally {
      if (token === loadToken) {
        isLoading.value = false;
      }
    }
  };

  void reload();

  const title = computed(() => data.value?.title || initialTitle);
  const favoriteTitle = computed(() => data.value?.favoriteTitle ?? title.value);
  const availableLanguages = computed<Language[]>(() => data.value?.lang ?? []);

  // Предпочтение языка живёт в настройках и меняется только явным выбором в селекторе.
  // Если у текста этого языка нет, показываем запасной и настройку не перезаписываем.
  const selectedLanguage = ref<Language | null>(null);
  const currentLanguage = computed<Language | null>({
    get: () => {
      if (selectedLanguage.value) return selectedLanguage.value;
      if (data.value) {
        return settingsStore.getLanguageFromAvailable(data.value.lang, resolvedLanguageScope.value);
      }
      return settingsStore.getLanguage(resolvedLanguageScope.value);
    },
    set: (language: Language | null) => {
      const previous = currentLanguage.value;
      selectedLanguage.value = language;
      if (language && language !== previous) {
        settingsStore.setLanguage(language, resolvedLanguageScope.value);
      }
    },
  });

  const prepared = computed(() => {
    if (error.value || !data.value) {
      return { html: "", footnotes: {} as Record<string, string> };
    }
    return buildReaderText(data.value, currentLanguage.value, title.value);
  });

  const text = computed(() => prepared.value.html);
  const footnotes = computed(() => prepared.value.footnotes);

  return {
    title,
    favoriteTitle,
    text,
    footnotes,
    currentLanguage,
    availableLanguages,
    isLoading,
    error,
    errorKind,
    data,
    retry: reload,
  };
}
