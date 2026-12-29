import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  holdStartupSync,
  releaseStartupSync,
  runStartupSync,
  STARTUP_SYNC_MAX_HOLD_MS,
} from "@/services/startupSync";

beforeEach(() => {
  vi.useFakeTimers();
});

afterEach(() => {
  releaseStartupSync();
  vi.useRealTimers();
});

describe("startupSync", () => {
  it("без задержки выполняет задачу сразу", () => {
    const task = vi.fn();
    runStartupSync(task);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("задерживает задачу до release и не выполняет её дважды", () => {
    const task = vi.fn();
    holdStartupSync();
    runStartupSync(task);
    expect(task).not.toHaveBeenCalled();

    releaseStartupSync();
    releaseStartupSync();
    vi.advanceTimersByTime(STARTUP_SYNC_MAX_HOLD_MS);
    expect(task).toHaveBeenCalledTimes(1);
  });

  it("если release так и не позвали, выполняет задачу по таймауту", () => {
    const task = vi.fn();
    holdStartupSync();
    runStartupSync(task);

    vi.advanceTimersByTime(STARTUP_SYNC_MAX_HOLD_MS);
    expect(task).toHaveBeenCalledTimes(1);
  });
});
