/**
 * Фоновая синхронизация молитв, святых и календаря при запуске.
 * Если приложение открыто по ссылке на записки, она ждёт, пока записки покажутся,
 * чтобы не отнимать у них сеть и процессор.
 */

/** Запасной выход: страница записок так и не показалась или грузится слишком долго */
export const STARTUP_SYNC_MAX_HOLD_MS = 10000;

let queue: (() => void)[] | null = null;
let timer: ReturnType<typeof setTimeout> | null = null;

export function holdStartupSync(): void {
  queue ??= [];
  timer ??= setTimeout(releaseStartupSync, STARTUP_SYNC_MAX_HOLD_MS);
}

export function releaseStartupSync(): void {
  if (timer) clearTimeout(timer);
  timer = null;
  const tasks = queue;
  queue = null;
  tasks?.forEach((task) => task());
}

export function runStartupSync(task: () => void): void {
  if (queue) queue.push(task);
  else task();
}
