import { onBeforeUnmount, onMounted, watch, type Ref } from "vue";
import { f7 } from "framework7-vue";

/**
 * Попап записки абсолютно спозиционирован внутри прокручиваемой страницы.
 * Фокус в поле шторки заставляет браузер и Framework7 прокрутить страницу,
 * и бланк уезжает вместе с ней. На iOS при открытой клавиатуре дополнительно
 * прокручивается visualViewport — блокируем скролл документа, пока шторка открыта.
 */
const SHEET_INPUT = ".rite-name-sheet input, .rite-amount-sheet input";
const SHEET_BODY = ".rite-name-sheet__body, .rite-amount-sheet__body";

type InputParams = { scrollIntoViewOnFocus?: boolean };

function inputParams(): InputParams | undefined {
  return f7.params.input as InputParams | undefined;
}

function pageScrollTops(): [HTMLElement, number][] {
  return [...document.querySelectorAll<HTMLElement>(".page-content")].map((node) => [node, node.scrollTop]);
}

function resetVisualViewportScroll(): void {
  const viewport = window.visualViewport;
  if (window.scrollY !== 0 || (viewport && viewport.offsetTop !== 0)) {
    window.scrollTo(0, 0);
  }
}

function restorePageScroll(tops: [HTMLElement, number][]): void {
  for (const [node, top] of tops) {
    if (node.scrollTop !== top) node.scrollTop = top;
  }
  resetVisualViewportScroll();
}

let suspended = 0;
let savedScrollIntoView: boolean | undefined;

/** На время фокуса выключаем прокрутку Framework7 и возвращаем страницу на место */
function holdPageScroll(): void {
  const params = inputParams();
  if (suspended === 0) savedScrollIntoView = params?.scrollIntoViewOnFocus;
  suspended += 1;
  if (params) params.scrollIntoViewOnFocus = false;
  const tops = pageScrollTops();
  queueMicrotask(() => {
    suspended -= 1;
    if (suspended === 0 && params) params.scrollIntoViewOnFocus = savedScrollIntoView;
    restorePageScroll(tops);
    requestAnimationFrame(() => restorePageScroll(tops));
  });
}

export function focusSheetInput(input: HTMLInputElement | null): void {
  if (!input) return;
  holdPageScroll();
  input.focus({ preventScroll: true });
}

const KEYBOARD_PRIMER_ID = "sheet-keyboard-primer";
let holdingKeyboard = false;

function visibleSheetInput(): HTMLInputElement | null {
  for (const input of document.querySelectorAll<HTMLInputElement>(SHEET_INPUT)) {
    if (input.getClientRects().length > 0) return input;
  }
  return null;
}

function keyboardPrimer(): HTMLInputElement {
  const existing = document.getElementById(KEYBOARD_PRIMER_ID);
  if (existing instanceof HTMLInputElement) return existing;
  const input = document.createElement("input");
  input.id = KEYBOARD_PRIMER_ID;
  input.type = "text";
  input.autocomplete = "off";
  input.setAttribute("aria-hidden", "true");
  input.setAttribute("enterkeyhint", "done");
  // Поле должно оставаться видимым для iOS: иначе focus() не откроет клавиатуру.
  // tabIndex=-1 и opacity:0 на части версий iOS тоже не поднимают клавиатуру.
  input.style.cssText =
    "position:fixed;left:0;bottom:0;width:100%;height:24px;opacity:0.02;border:0;padding:0;margin:0;font-size:16px;pointer-events:none;";
  // Шторка F7 на время анимации снимает фокус в body. Пока клавиатуру держим,
  // сразу возвращаем фокус на поле шторки или на служебное поле.
  input.addEventListener("blur", () => {
    if (!holdingKeyboard) return;
    const next = visibleSheetInput();
    if (next) {
      next.focus({ preventScroll: true });
      holdingKeyboard = false;
      return;
    }
    input.focus({ preventScroll: true });
  });
  document.body.append(input);
  return input;
}

/**
 * iOS показывает клавиатуру только если focus() вызван синхронно в обработчике касания.
 * Шторка в этот момент ещё display:none, поэтому сначала фокус на служебном поле.
 * Когда откроется настоящее поле, фокус переходит на него и клавиатура остаётся.
 */
export function primeSheetKeyboard(inputMode = "text"): void {
  holdingKeyboard = true;
  const primer = keyboardPrimer();
  // Та же раскладка, что у поля шторки: иначе iOS на мгновение покажет буквы перед цифрами.
  primer.setAttribute("inputmode", inputMode);
  primer.focus();
}

/** Переносит уже открытую клавиатуру на видимое поле шторки */
export function handoverSheetKeyboard(): void {
  const input = visibleSheetInput();
  if (!input) return;
  focusSheetInput(input);
  holdingKeyboard = false;
}

/** Снимает фокус со служебного поля, если шторка закрылась до передачи фокуса */
export function releaseSheetKeyboard(): void {
  holdingKeyboard = false;
  const input = document.getElementById(KEYBOARD_PRIMER_ID);
  if (input instanceof HTMLInputElement && document.activeElement === input) input.blur();
}

let locks = 0;

function onWindowFocus(event: FocusEvent): void {
  const target = event.target;
  if (!(target instanceof Element) || !target.matches(SHEET_INPUT)) return;
  holdPageScroll();
}

/** Прокручивать можно только переполненное тело шторки, края держит overscroll-behavior */
function onTouchMove(event: TouchEvent): void {
  const body = event.target instanceof Element ? event.target.closest(SHEET_BODY) : null;
  const canScroll = body !== null && body.scrollHeight > body.clientHeight;
  if (!canScroll && event.cancelable) event.preventDefault();
}

/**
 * Пока шторка смонтирована, фокус в её полях не прокручивает страницу под попапом.
 * Пока шторка открыта, блокируем прокрутку visualViewport на iOS поверх записки.
 */
export function useSheetFocusScrollLock(opened: Ref<boolean>): void {
  watch(opened, (isOpen, _, onCleanup) => {
    if (!isOpen) return;
    const viewport = window.visualViewport;
    document.addEventListener("touchmove", onTouchMove, { capture: true, passive: false });
    viewport?.addEventListener("scroll", resetVisualViewportScroll);
    onCleanup(() => {
      document.removeEventListener("touchmove", onTouchMove, { capture: true });
      viewport?.removeEventListener("scroll", resetVisualViewportScroll);
    });
  }, { immediate: true });

  onMounted(() => {
    if (locks === 0) window.addEventListener("focus", onWindowFocus, true);
    locks += 1;
  });
  onBeforeUnmount(() => {
    locks -= 1;
    if (locks === 0) window.removeEventListener("focus", onWindowFocus, true);
  });
}
