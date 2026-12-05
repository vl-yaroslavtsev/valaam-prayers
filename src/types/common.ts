export type TextTheme =
  | "light"
  | "dark"
  | "night"
  | "grey"
  | "sepia"
  | "sepia-contrast"
  | "cream"
  | "yellow";

export const isDarkTextTheme = (theme: string): boolean =>
  theme === "dark" || theme === "night";

export type Language = "cs" | "cs-cf" | "ru";