/**
 * Сегменты пути результата поиска (разделитель-кружочек рисуется в шаблоне).
 * Если сегментов больше двух, середина заменяется на «…»: конец пути важнее,
 * он отвечает на вопрос «где именно».
 */
export function formatSearchPath(path: readonly string[]): string[] {
  if (path.length === 0) return [];
  return path.length > 2 ? [path[0], "…", path[path.length - 1]] : [...path];
}
