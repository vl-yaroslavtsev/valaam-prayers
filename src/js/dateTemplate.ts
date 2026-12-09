import { addDays } from "date-fns";
import { calculateEaster, oldStyleDate } from "@/js/oldStyle";

/**
 * Шаблон даты (`date_template` API, каталог напоминаний):
 * - `J1002` - ежегодно 2 октября по старому стилю (как в Минее);
 * - `E` - Пасха, `E+70`, `E-9` - через N дней после/до Пасхи;
 * - `SU~J0125`, `SU>J0125`, `SU<J0125`, `SA>J0910` - воскресенье (суббота) ближайшее к дате по старому стилю, после неё или до неё;
 * - `SU<=J0818`, `SU>=J0818` - то же, но если сама дата - воскресенье, берётся она.
 */
export type DateRule =
  | { kind: "fixed"; month: number; day: number }
  | { kind: "easter"; offset: number }
  | {
      kind: "weekday";
      weekday: number;
      mode: "~" | ">" | "<";
      month: number;
      day: number;
      /** `<=` / `>=`: сама дата подходит, если она нужный день недели */
      inclusive?: boolean;
    };

const WEEKDAYS: Record<string, number> = { SU: 0, SA: 6 };

/** @returns правило или null, если шаблон неизвестен */
export function parseDateTemplate(template: string): DateRule | null {
  let match = /^J(\d{2})(\d{2})$/.exec(template);
  if (match) return { kind: "fixed", month: Number(match[1]), day: Number(match[2]) };

  match = /^E([+-]\d+)?$/.exec(template);
  if (match) return { kind: "easter", offset: Number(match[1] ?? 0) };

  match = /^(SU|SA)([~<>])(=?)J(\d{2})(\d{2})$/.exec(template);
  if (match) {
    return {
      kind: "weekday",
      weekday: WEEKDAYS[match[1]],
      mode: match[2] as "~" | "<" | ">",
      month: Number(match[4]),
      day: Number(match[5]),
      ...(match[3] ? { inclusive: true } : {}),
    };
  }

  return null;
}

/** Дата по правилу в указанном году (новый стиль) */
export function resolveDateRule(rule: DateRule, year: number): Date {
  if (rule.kind === "easter") return addDays(calculateEaster(year), rule.offset);

  const base = oldStyleDate(year, rule.month, rule.day);
  if (rule.kind === "fixed") return base;

  const current = base.getDay();
  // Сколько дней вперёд до нужного дня недели (0 - в тот же день)
  const forward = (rule.weekday - current + 7) % 7;

  const back = (7 - forward) % 7;
  if (rule.mode === ">") return addDays(base, forward || (rule.inclusive ? 0 : 7));
  if (rule.mode === "<") return addDays(base, -(back || (rule.inclusive ? 0 : 7)));
  // Ближайший: не дальше трёх дней назад или четырёх вперёд
  return addDays(base, forward <= 3 ? forward : forward - 7);
}
