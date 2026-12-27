// Минимальные DOM-полифиллы для старых Android WebView (Chrome 60–85).
// В современных браузерах нативные API уже есть и код ниже не выполняется.

function polyfillReplaceChildren(proto: { replaceChildren?: (...nodes: (Node | string)[]) => void } | undefined) {
  if (!proto || typeof proto.replaceChildren === "function") return;
  proto.replaceChildren = function replaceChildren(this: Node, ...nodes: (Node | string)[]) {
    while (this.firstChild) {
      this.removeChild(this.firstChild);
    }
    for (const node of nodes) {
      this.appendChild(typeof node === "string" ? document.createTextNode(node) : node);
    }
  };
}

if (typeof Element !== "undefined") polyfillReplaceChildren(Element.prototype);
if (typeof Document !== "undefined") polyfillReplaceChildren(Document.prototype);
if (typeof DocumentFragment !== "undefined") polyfillReplaceChildren(DocumentFragment.prototype);

// AbortController появился в Chrome 66; на заводском Android 8.0 (Chrome 60) его нет.
if (typeof window !== "undefined" && typeof window.AbortController === "undefined") {
  class FallbackAbortSignal {
    aborted = false;
    reason: unknown = undefined;
    onabort: ((this: AbortSignal, ev: Event) => unknown) | null = null;
    private listeners = new Set<EventListenerOrEventListenerObject>();

    addEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
      if (type === "abort" && listener) this.listeners.add(listener);
    }

    removeEventListener(type: string, listener: EventListenerOrEventListenerObject | null) {
      if (type === "abort" && listener) this.listeners.delete(listener);
    }

    dispatchEvent(event: Event): boolean {
      if (event.type !== "abort") return true;
      if (typeof this.onabort === "function") {
        this.onabort.call(this as unknown as AbortSignal, event);
      }
      for (const listener of Array.from(this.listeners)) {
        if (typeof listener === "function") listener.call(this, event);
        else if (typeof listener.handleEvent === "function") listener.handleEvent(event);
      }
      return true;
    }

    throwIfAborted() {
      if (this.aborted) throw this.reason ?? new Error("Aborted");
    }
  }

  class FallbackAbortController {
    readonly signal = new FallbackAbortSignal() as unknown as AbortSignal;

    abort(reason?: unknown) {
      const sig = this.signal as unknown as FallbackAbortSignal;
      if (sig.aborted) return;
      sig.aborted = true;
      sig.reason = reason ?? new Error("AbortError");
      const ev = typeof Event === "function" ? new Event("abort") : ({ type: "abort" } as Event);
      sig.dispatchEvent(ev);
    }
  }

  (window as unknown as Record<string, unknown>).AbortController = FallbackAbortController;
  (window as unknown as Record<string, unknown>).AbortSignal = FallbackAbortSignal;
}

// Flexbox gap появился в Chrome 84 / Safari 14.1. На старых Android WebView (Chrome 60–83)
// помечаем <html> классом no-flex-gap, чтобы CSS мог включить margin-fallback только там.
function markMissingFlexGap() {
  if (typeof document === "undefined" || !document.documentElement) return;
  const detect = () => {
    if (!document.body) return;
    const flex = document.createElement("div");
    flex.style.display = "flex";
    flex.style.flexDirection = "column";
    flex.style.rowGap = "1px";
    flex.style.position = "absolute";
    flex.style.visibility = "hidden";
    flex.appendChild(document.createElement("div"));
    flex.appendChild(document.createElement("div"));
    document.body.appendChild(flex);
    const isSupported = flex.scrollHeight === 1;
    flex.remove();
    if (!isSupported) {
      document.documentElement.classList.add("no-flex-gap");
    }
  };
  if (document.body) {
    detect();
  } else {
    document.addEventListener("DOMContentLoaded", detect, { once: true });
  }
}

markMissingFlexGap();
