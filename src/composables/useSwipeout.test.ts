import { describe, expect, it } from "vitest";
import {
  SCREEN_EDGE_WIDTH,
  isScreenEdgeClientX,
  swipeoutClearCache,
} from "./useSwipeout";

describe("isScreenEdgeClientX", () => {
  const width = 400;

  it("считает краем полосу SCREEN_EDGE_WIDTH у обоих краёв", () => {
    expect(isScreenEdgeClientX(0, width)).toBe(true);
    expect(isScreenEdgeClientX(SCREEN_EDGE_WIDTH - 1, width)).toBe(true);
    expect(isScreenEdgeClientX(SCREEN_EDGE_WIDTH, width)).toBe(false);

    expect(isScreenEdgeClientX(width - SCREEN_EDGE_WIDTH, width)).toBe(false);
    expect(isScreenEdgeClientX(width - SCREEN_EDGE_WIDTH + 1, width)).toBe(true);
    expect(isScreenEdgeClientX(width - 1, width)).toBe(true);
  });
});

describe("swipeoutClearCache", () => {
  it("очищает кэш смещения и ширины кнопок с обеих сторон", () => {
    const root = document.createElement("li");
    root.innerHTML = `
      <div class="swipeout-actions-left"><a href="#">reset</a></div>
      <div class="swipeout-actions-right"><a href="#">delete</a></div>
    `;
    const leftBtn = root.querySelector(".swipeout-actions-left a") as HTMLElement & {
      f7SwipeoutButtonOffset?: number;
      f7SwipeoutButtonWidth?: number;
    };
    const rightBtn = root.querySelector(".swipeout-actions-right a") as HTMLElement & {
      f7SwipeoutButtonOffset?: number;
      f7SwipeoutButtonWidth?: number;
    };
    leftBtn.f7SwipeoutButtonOffset = 10;
    leftBtn.f7SwipeoutButtonWidth = 72;
    rightBtn.f7SwipeoutButtonOffset = 20;
    rightBtn.f7SwipeoutButtonWidth = 72;

    swipeoutClearCache(root);

    expect(leftBtn.f7SwipeoutButtonOffset).toBeUndefined();
    expect(leftBtn.f7SwipeoutButtonWidth).toBeUndefined();
    expect(rightBtn.f7SwipeoutButtonOffset).toBeUndefined();
    expect(rightBtn.f7SwipeoutButtonWidth).toBeUndefined();
  });
});
