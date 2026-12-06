/**
 * Старый (юлианский) и новый (григорианский) стиль, Пасха.
 * Порт PHP-класса Calendar\Utils: расчёт идёт по номерам юлианских дней, разница календарей не зашита числом 13
 * (13 суток в 1900-2099 годах, 14 с 29 февраля 2100 года ст. ст.).
 */

/** Номер юлианского дня для даты по юлианскому календарю. */
function julianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return day + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - 32083;
}

/** Дата по григорианскому календарю из номера юлианского дня: [год, месяц, день]. */
function jdnToGregorian(jdn: number): [number, number, number] {
  const a = jdn + 32044;
  const b = Math.floor((4 * a + 3) / 146097);
  const c = a - Math.floor((146097 * b) / 4);
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return [100 * b + d - 4800 + Math.floor(m / 10), m + 3 - 12 * Math.floor(m / 10), e - Math.floor((153 * m + 2) / 5) + 1];
}

/** Номер юлианского дня для даты по григорианскому календарю. */
function gregorianToJdn(year: number, month: number, day: number): number {
  const a = Math.floor((14 - month) / 12);
  const y = year + 4800 - a;
  const m = month + 12 * a - 3;
  return (
    day + Math.floor((153 * m + 2) / 5) + 365 * y + Math.floor(y / 4) - Math.floor(y / 100) + Math.floor(y / 400) - 32045
  );
}

/** Дата по юлианскому календарю из номера юлианского дня: [год, месяц, день]. */
function jdnToJulian(jdn: number): [number, number, number] {
  const c = jdn + 32082;
  const d = Math.floor((4 * c + 3) / 1461);
  const e = c - Math.floor((1461 * d) / 4);
  const m = Math.floor((5 * e + 2) / 153);
  return [d - 4800 + Math.floor(m / 10), m + 3 - 12 * Math.floor(m / 10), e - Math.floor((153 * m + 2) / 5) + 1];
}

/**
 * Дата по новому стилю для месяца и дня по старому стилю в юлианском году.
 * 29 февраля ст. ст. в обычный юлианский год считается 28 февраля.
 */
function oldStyleToNewStyle(oldYear: number, month: number, day: number): Date {
  const safeDay = month === 2 && day === 29 && oldYear % 4 !== 0 ? 28 : day;
  const [y, m, d] = jdnToGregorian(julianToJdn(oldYear, month, safeDay));
  return new Date(y, m - 1, d);
}

/**
 * Дата памяти неподвижного круга по новому стилю в заданном году по новому стилю.
 * Месяц и день заданы по старому стилю, как в Минее. Памяти с 19 по 31 декабря ст. ст.
 * приходятся на январь следующего года по новому стилю.
 *
 * @param year — год по новому стилю
 * @param month — месяц по старому стилю (1-12)
 * @param day — день по старому стилю
 */
export function oldStyleDate(year: number, month: number, day: number): Date {
  const date = oldStyleToNewStyle(year, month, day);
  if (date.getFullYear() > year) {
    const prev = oldStyleToNewStyle(year - 1, month, day);
    if (prev.getFullYear() === year) return prev;
  }
  return date;
}

/** Месяц (1-12) и день по старому стилю для даты по новому стилю. */
export function toOldStyleMonthDay(date: Date): { month: number; day: number } {
  const [, month, day] = jdnToJulian(gregorianToJdn(date.getFullYear(), date.getMonth() + 1, date.getDate()));
  return { month, day };
}

/**
 * Дата православной Пасхи по новому стилю (алгоритм Гаусса для юлианского календаря).
 * Порт PHP-функции Utils::calculateEaster.
 */
export function calculateEaster(year: number): Date {
  const a = year % 19;
  const b = year % 4;
  const c = year % 7;

  // Для юлианского календаря M = 15, N = 6
  const M = 15;
  const N = 6;

  const d = (19 * a + M) % 30;
  const e = (2 * b + 4 * c + 6 * d + N) % 7;

  let days = 22 + d + e;

  // Особые случаи для православной Пасхи
  if (d === 29 && e === 6) days -= 7;
  if (d === 28 && e === 6 && (11 * M + 11) % 30 < 19) days -= 7;

  let month = 3;
  if (days > 31) {
    month = 4;
    days -= 31;
  }

  // Дата по юлианскому календарю плюс разница календарей: 13 суток в 1900-2099 годах, 14 с 2100 года
  const shift = Math.floor(year / 100) - Math.floor(year / 400) - 2;
  return new Date(year, month - 1, days + shift);
}
