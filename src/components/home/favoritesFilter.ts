import { parsePrayerItemKey, parseSaintKey } from "@/js/itemKey";
import type { FavoritesItem, FavoriteType } from "@/stores/favorites";
import type { ReadingHistoryItem } from "@/stores/readingHistory";
import type { Language } from "@/types/common";

export type FavoriteFilterId =
  | "all"
  | "scripture"
  | "prayers"
  | "saints"
  | "books"
  | "thoughts"
  | "instructions";

export interface FavoriteFilterChip {
  id: FavoriteFilterId;
  title: string;
}

interface FavoriteCategoryChip extends FavoriteFilterChip {
  id: Exclude<FavoriteFilterId, "all">;
  types: readonly FavoriteType[];
}

const ALL_CHIP: FavoriteFilterChip = { id: "all", title: "Все" };

export const FAVORITE_CATEGORY_CHIPS: readonly FavoriteCategoryChip[] = [
  { id: "scripture", title: "Библия", types: ["bible", "readings"] },
  { id: "prayers", title: "Молитвы", types: ["prayers"] },
  { id: "saints", title: "Святые", types: ["saints"] },
  { id: "books", title: "Книги", types: ["books"] },
  { id: "thoughts", title: "Мысли и притчи", types: ["thoughts", "parables"] },
  { id: "instructions", title: "Указания", types: ["instructions"] },
];

const CATEGORY_BY_ID = new Map(FAVORITE_CATEGORY_CHIPS.map((chip) => [chip.id, chip]));

/**
 * Доступные чипсы Избранного в заданном порядке.
 * Показываются только чипсы, у которых есть элементы; если непустая категория
 * всего одна (или пусто), чипсы не выводятся вообще.
 */
export function getAvailableFavoriteChips(favorites: readonly FavoritesItem[]): FavoriteFilterChip[] {
  const presentTypes = new Set(favorites.map((item) => item.type));
  const activeCategories = FAVORITE_CATEGORY_CHIPS.filter((chip) =>
    chip.types.some((type) => presentTypes.has(type))
  );

  if (activeCategories.length <= 1) {
    return [];
  }

  return [ALL_CHIP, ...activeCategories.map(({ id, title }) => ({ id, title }))];
}

export function filterFavoritesByChip(
  favorites: readonly FavoritesItem[],
  filter: FavoriteFilterId
): FavoritesItem[] {
  if (filter === "all") {
    return [...favorites].sort((a, b) => a.sort - b.sort);
  }
  const category = CATEGORY_BY_ID.get(filter);
  if (!category) {
    return [];
  }
  return favorites
    .filter((item) => category.types.includes(item.type))
    .sort((a, b) => a.sort - b.sort);
}

/**
 * Для мысли дня, притчи дня и карточки святого прогресс чтения не хранится,
 * поэтому в списке Избранного у них не показывается кнопка сброса прогресса.
 */
export function canFavoriteResetProgress(type: FavoriteType): boolean {
  return type !== "thoughts" && type !== "parables" && type !== "saints";
}

export interface HomeDataLookups {
  getPrayerById(id: number): { name: string; url: string; compose?: boolean } | undefined;
  getPrayerLanguages(item: { name: string; url: string }): Language[];
  getPrayerBookPath?(id: number): string[];
  getSaintById(id: number): { name: string } | undefined;
  getHistoryItem(id: string): ReadingHistoryItem | undefined;
}

export interface HydratedFavoriteItem extends FavoritesItem {
  name: string;
  url: string;
  lang: Language[];
  bookPath?: string[];
  canResetProgress: boolean;
  progress?: number;
  pages?: number;
  lastReadAt?: Date;
}

export function hydrateFavoriteItem(
  f: FavoritesItem,
  lookups: HomeDataLookups
): HydratedFavoriteItem {
  let canResetProgress = canFavoriteResetProgress(f.type);
  let name = "";
  let url = "";
  let lang: Language[] = [];
  let bookPath: string[] | undefined;

  if (f.type === "books" || f.type === "prayers" || f.type === "bible") {
    const rawId = parsePrayerItemKey(f.id);
    const item = rawId != null ? lookups.getPrayerById(rawId) : undefined;
    if (item && rawId != null) {
      name = item.name;
      url = item.url;
      lang = lookups.getPrayerLanguages(item);
      if (item.compose === false) {
        canResetProgress = false;
      }
      const path = lookups.getPrayerBookPath?.(rawId);
      if (path && path.length > 0) {
        bookPath = path;
      }
    }
  } else if (f.type === "saints") {
    const saintId = parseSaintKey(f.id);
    if (saintId != null) {
      const saint = lookups.getSaintById(saintId);
      if (saint) {
        name = saint.name;
      }
      url = `/saints/${saintId}`;
    }
  } else {
    name = f.title ?? "";
    url = f.url ?? "";
  }

  const history = canResetProgress ? lookups.getHistoryItem(f.id) : undefined;

  return {
    ...f,
    canResetProgress,
    progress: history?.progress,
    pages: history?.pages,
    lastReadAt: history?.lastReadAt,
    name,
    url,
    lang,
    bookPath,
  };
}

export interface HydratedHistoryItem extends ReadingHistoryItem {
  name: string;
  url: string;
  bookPath?: string[];
}

export function buildLastReadingItems(
  items: readonly ReadingHistoryItem[],
  getPrayerById: (id: number) => { name: string; url: string } | undefined,
  getPrayerBookPath?: (id: number) => string[]
): HydratedHistoryItem[] {
  return items.map((r) => {
    let name = "";
    let url = "";
    let bookPath: string[] | undefined;

    if (r.type === "prayers" || r.type === "books") {
      const rawId = parsePrayerItemKey(r.id);
      const item = rawId != null ? getPrayerById(rawId) : undefined;
      if (item && rawId != null) {
        name = item.name;
        url = item.url;
        const path = getPrayerBookPath?.(rawId);
        if (path && path.length > 0) {
          bookPath = path;
        }
      }
    } else {
      name = r.title ?? "";
      url = r.url ?? "";
    }

    return {
      ...r,
      name,
      url,
      bookPath,
    };
  });
}
