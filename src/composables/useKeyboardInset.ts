import { onBeforeUnmount, ref } from "vue";

/** Насколько экранная клавиатура перекрывает низ окна, в пикселях */
export function useKeyboardInset() {
  const inset = ref(0);

  function update(): void {
    const viewport = window.visualViewport;
    if (!viewport) {
      inset.value = 0;
      return;
    }
    // Не innerHeight: на iOS он может сжиматься вместе с клавиатурой
    inset.value = Math.max(0, Math.round(document.documentElement.clientHeight - viewport.height));
  }

  const viewport = window.visualViewport;
  viewport?.addEventListener("resize", update);
  update();

  onBeforeUnmount(() => {
    viewport?.removeEventListener("resize", update);
  });

  return inset;
}
