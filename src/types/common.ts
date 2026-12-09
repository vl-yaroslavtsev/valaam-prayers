export type TextTheme =
  | "light"
  | "dark"
  | "night"
  | "night-contrast"
  | "grey"
  | "sepia"
  | "sepia-contrast"
  | "cream"
  | "yellow";

export const isDarkTextTheme = (theme: string): boolean =>
  theme === "dark" || theme === "night" || theme === "night-contrast";

export type Language = "cs" | "cs-cf" | "ru";

/** Область запоминания языка чтения в читалке */
export type LanguageScope = "default" | "bible" | "calendarReadings";