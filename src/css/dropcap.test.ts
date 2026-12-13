import { afterEach, describe, expect, it } from "vitest";
import "@/css/reading-text.less";

function mountDropcap(classes: string): { root: HTMLElement; dropcap: HTMLElement } {
  const root = document.createElement("div");
  root.className = classes;
  const p = document.createElement("p");
  p.className = "verse verse-first";
  const dropcap = document.createElement("span");
  dropcap.className = "dropcap";
  dropcap.textContent = "В";
  p.appendChild(dropcap);
  root.appendChild(p);
  document.body.appendChild(root);
  return { root, dropcap };
}

/** Вычисляет линейную формулу вида `calc((var(--lh) * a + b) * 1em)` в долях кегля. */
function evalFontSizeEm(expr: string, lhVar: string, lineHeight: number): number {
  const escaped = lhVar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = expr.match(
    new RegExp(`calc\\(\\s*\\(\\s*var\\(${escaped}\\)\\s*\\*\\s*([\\d.]+)\\s*([+-])\\s*([\\d.]+)\\s*\\)\\s*\\*\\s*1em\\s*\\)`)
  );
  expect(match, `неожиданная формула font-size: ${expr}`).not.toBeNull();
  const [, a, sign, b] = match!;
  return lineHeight * Number(a) + (sign === "-" ? -Number(b) : Number(b));
}

/** Вычисляет `padding-top` вида `max(0px, calc((var(--lh) * a - b) * var(--fs)))` в долях кегля. */
function evalPaddingTopEm(expr: string, lhVar: string, fsVar: string, lineHeight: number): number {
  const escLh = lhVar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const escFs = fsVar.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = expr.match(
    new RegExp(
      `max\\(\\s*0px,\\s*calc\\(\\s*\\(\\s*var\\(${escLh}\\)\\s*\\*\\s*([\\d.]+)\\s*([+-])\\s*([\\d.]+)\\s*\\)\\s*\\*\\s*var\\(${escFs}\\)\\s*\\)\\s*\\)`
    )
  );
  expect(match, `неожиданная формула padding-top: ${expr}`).not.toBeNull();
  const [, a, sign, b] = match!;
  return Math.max(0, lineHeight * Number(a) + (sign === "-" ? -Number(b) : Number(b)));
}

describe("буквица в читалке подстраивается под межстрочное расстояние", () => {
  afterEach(() => {
    document.body.innerHTML = "";
  });

  const cases = [
    {
      name: "русский и гражданский шрифт (Chekhovskoy)",
      classes: "reading-text prayer-text lang-ru",
      fontFamily: "Chekhovskoy",
      lhVar: "--text-line-height",
      fsVar: "--text-font-size",
    },
    {
      name: "церковнославянский шрифт (Indiction Unicode)",
      classes: "reading-text prayer-text lang-cs",
      fontFamily: "Indiction Unicode",
      lhVar: "--text-line-height-cs",
      fsVar: "--text-font-size-cs",
    },
  ] as const;

  for (const { name, classes, fontFamily, lhVar, fsVar } of cases) {
    it(`${name}: держит высоту на 2 строки во всём диапазоне 0.80–2.00`, () => {
      const { dropcap } = mountDropcap(classes);
      const style = getComputedStyle(dropcap);

      expect(style.fontFamily).toContain(fontFamily);

      const dcLineHeight = Number(style.lineHeight);
      expect(dcLineHeight).toBeGreaterThan(0);

      let prevFontSize = 0;
      for (let step = 80; step <= 200; step += 5) {
        const lineHeight = step / 100;
        const fontSizeEm = evalFontSizeEm(style.fontSize, lhVar, lineHeight);
        const paddingTopEm = evalPaddingTopEm(style.paddingTop, lhVar, fsVar, lineHeight);
        const floatHeightEm = paddingTopEm + dcLineHeight * fontSizeEm;

        // Буквица растёт с ростом межстрочного расстояния
        expect(fontSizeEm).toBeGreaterThan(prevFontSize);
        prevFontSize = fontSizeEm;

        // Выше одной строки (2-я строка обтекает буквицу) и строго ниже двух строк (3-я не обтекает)
        expect(floatHeightEm, `L=${lineHeight}`).toBeGreaterThan(lineHeight);
        expect(floatHeightEm, `L=${lineHeight}`).toBeLessThan(2 * lineHeight - 0.05);
      }
    });
  }
});
