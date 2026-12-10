// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import {
  formatBibleHtml,
  formatCalendarReadingVerses,
  formatPsalterHtml,
} from "./verseDropcap";

describe("formatCalendarReadingVerses", () => {
  it("выносит номер стиха и 2-строчную пилюлю зачала на поле, ставит буквицу на 1-й стих", () => {
    const html = formatCalendarReadingVerses([
      { verse: "27", rawText: "[Зач. 43] Все предано Мне Отцем Моим." },
      { verse: "28", rawText: "Придите ко Мне все труждающиеся." },
    ]);

    const root = document.createElement("div");
    root.innerHTML = html;
    const paragraphs = root.querySelectorAll("p");
    expect(paragraphs).toHaveLength(2);

    expect(paragraphs[0].className).toBe("verse verse-first verse-has-zachalo");
    expect(paragraphs[0].querySelector(".verse-num")?.textContent).toBe("27");
    expect(paragraphs[0].querySelector(".verse-zachalo-stack")?.textContent).toBe("Зач. 43");
    expect(paragraphs[0].querySelector(".dropcap")?.textContent).toBe("В");
    expect(paragraphs[0].textContent).toContain("Все предано Мне");

    // Второй стих сохраняет ту же ширину поля verse-has-zachalo, без буквицы
    expect(paragraphs[1].className).toBe("verse verse-has-zachalo");
    expect(paragraphs[1].querySelector(".verse-num")?.textContent).toBe("28");
    expect(paragraphs[1].querySelector(".dropcap")).toBeNull();
  });

  it("оформляет зачало в середине текста и на следующих стихах инлайн-пилюлей", () => {
    const html = formatCalendarReadingVerses([
      { verse: "1", rawText: "В начале было Слово. [Зач. 2] И Слово было у Бога." },
      { verse: "2", rawText: "[Зач. 3] Оно было в начале у Бога." },
    ]);

    const root = document.createElement("div");
    root.innerHTML = html;
    const paragraphs = root.querySelectorAll("p");

    // Ведущего зачала нет — поле стандартное (без verse-has-zachalo)
    expect(paragraphs[0].className).toBe("verse verse-first");
    expect(paragraphs[0].querySelector(".verse-zachalo-stack")).toBeNull();
    expect(paragraphs[0].querySelector(".verse-zachalo-pill")?.textContent).toBe("Зач. 2");
    expect(paragraphs[1].querySelector(".verse-zachalo-pill")?.textContent).toBe("Зач. 3");
  });

  it("снимает комбинирующие диакритические знаки с ЦСЯ-буквицы и сохраняет «Й»/«Ё»", () => {
    const csHtml = formatCalendarReadingVerses([
      { verse: "9", rawText: "[Заⷱ҇ 36] А҆́зъ є҆́смь две́рь:" },
    ]);
    const csRoot = document.createElement("div");
    csRoot.innerHTML = csHtml;
    expect(csRoot.querySelector(".dropcap")?.textContent).toBe("А");
    expect(csRoot.querySelector(".verse-zachalo-stack")?.textContent).toBe("Заⷱ҇ 36");

    const ruYoHtml = formatCalendarReadingVerses([{ verse: "1", rawText: "Ёмкое слово." }]);
    const ruYoRoot = document.createElement("div");
    ruYoRoot.innerHTML = ruYoHtml;
    expect(ruYoRoot.querySelector(".dropcap")?.textContent).toBe("Ё");
  });

  it("разворачивает ведущий курсив _Слово_ и не ломает вводные скобки", () => {
    const emHtml = formatCalendarReadingVerses([
      { verse: "8", rawText: "_Сим_ Дух Святый показывает." },
    ]);
    const emRoot = document.createElement("div");
    emRoot.innerHTML = emHtml;
    expect(emRoot.querySelector(".dropcap")?.textContent).toBe("С");
    expect(emRoot.querySelector("em")?.textContent).toBe("им");

    const parenHtml = formatCalendarReadingVerses([
      { verse: "1", rawText: "(Бра́тїе,) блюди́тесѧ" },
    ]);
    const parenRoot = document.createElement("div");
    parenRoot.innerHTML = parenHtml;
    expect(parenRoot.querySelector(".dropcap")).toBeNull();
    expect(parenRoot.querySelector("p")?.className).toBe("verse");
  });

  it("в многоглавом чтении пишет «глава:стих» при смене главы и расширяет поле (.verse-has-chapter)", () => {
    const html = formatCalendarReadingVerses([
      { chapter: "5", verse: "22", rawText: "[Зач. 213] Плод же духа..." },
      { chapter: "5", verse: "23", rawText: "кротость, воздержание." },
      { chapter: "6", verse: "1", rawText: "Братия! если и впадет..." },
      { chapter: "6", verse: "2", rawText: "[Зач. 214] Носите бремена..." },
    ]);

    const root = document.createElement("div");
    root.innerHTML = html;
    const nums = Array.from(root.querySelectorAll(".verse-num")).map((el) => el.textContent);
    expect(nums).toEqual(["5:22", "23", "6:1", "2"]);
    expect(root.querySelectorAll(".verse-has-chapter")).toHaveLength(4);
    expect(root.querySelectorAll(".dropcap")).toHaveLength(1);
    expect(root.querySelector(".verse-zachalo-pill")?.textContent).toBe("Зач. 214");
  });

  it("в одноглавом чтении главу не подставляет и не расширяет поле под главу", () => {
    const singleHtml = formatCalendarReadingVerses([
      { chapter: "11", verse: "27", rawText: "Все предано Мне." },
      { chapter: "11", verse: "28", rawText: "Придите ко Мне." },
    ]);
    const singleRoot = document.createElement("div");
    singleRoot.innerHTML = singleHtml;
    expect(Array.from(singleRoot.querySelectorAll(".verse-num")).map((el) => el.textContent)).toEqual([
      "27",
      "28",
    ]);
    expect(singleRoot.querySelector(".verse-has-chapter")).toBeNull();

    const multiNoZachaloHtml = formatCalendarReadingVerses([
      { chapter: "11", verse: "33", rawText: "Которые верою..." },
      { chapter: "12", verse: "1", rawText: "Посему и мы..." },
    ]);
    const multiRoot = document.createElement("div");
    multiRoot.innerHTML = multiNoZachaloHtml;
    expect(Array.from(multiRoot.querySelectorAll(".verse-num")).map((el) => el.textContent)).toEqual([
      "11:33",
      "12:1",
    ]);
    expect(multiRoot.querySelectorAll(".verse-has-chapter")).toHaveLength(2);
    expect(multiRoot.querySelector(".verse-has-zachalo")).toBeNull();
  });
});

describe("formatPsalterHtml", () => {
  it("пропускает заголовки и киноварные надписания, выносит их номер стиха на поле и ставит буквицу на первый стих без разметки", () => {
    const input = [
      "<h1><strong>Псалом 3</strong></h1>",
      "<p><strong>1 Псалом Давида, когда бежал он от Авессалома, сына своего.</strong></p>",
      "<p>2 Господи, как умножились враги мои!</p>",
      "<p>3 Многие говорят душе моей.</p>",
      "<p><strong>10</strong> Господи, Господь наш, как чудно имя Твое по всей земле!</p>",
      "<p><strong>11</strong> <em>Избавь</em> меня от врагов моих.</p>",
      "<h2><strong>Псалом 4</strong></h2>",
      "<h3>1 В конец, песнь, псалом Давида, 4.</h3>",
      "<p>2 Когда я взываю, услышь меня.</p>",
      "<p><strong>По 1-й кафисме:</strong></p>",
      "<h2>Тропари, глас 1:</h2>",
      "<p>Полнота всех благ Ты, Христе мой.</p>",
      "<p>Господи, помилуй <strong>(40)</strong> <strong>и молитва:</strong></p>",
      "<p>Владыка Христе Боже, страданиями Своими.</p>",
    ].join("\n");

    const root = document.createElement("div");
    root.innerHTML = formatPsalterHtml(input);

    // Буквицы: 1-й стих Пс. 3, 1-й стих Пс. 4, молитва в конце кафизмы
    const dropcaps = Array.from(root.querySelectorAll(".dropcap")).map((el) => el.textContent);
    expect(dropcaps).toEqual(["Г", "К", "В"]);

    const verses = root.querySelectorAll(".verse");
    expect(verses).toHaveLength(7);

    // Примечание киноварью: номер 1 ушёл на поле, буквицы нет, киноварь осталась
    expect(verses[0].tagName).toBe("P");
    expect(verses[0].classList.contains("verse-rubric")).toBe(true);
    expect(verses[0].querySelector(".verse-num")?.textContent).toBe("1");
    expect(verses[0].querySelector(".dropcap")).toBeNull();
    expect(verses[0].querySelector("strong")?.textContent).toBe(
      "Псалом Давида, когда бежал он от Авессалома, сына своего."
    );

    // Первый обычный стих — с буквицей
    expect(verses[1].classList.contains("verse-first")).toBe(true);
    expect(verses[1].querySelector(".verse-num")?.textContent).toBe("2");

    // Стих 3 — обычный номер
    expect(verses[2].querySelector(".verse-num")?.textContent).toBe("3");

    // Стихи 10+ в теге <strong>10</strong> — номер вынесен на поле, тег <strong> удалён
    expect(verses[3].querySelector(".verse-num")?.textContent).toBe("10");
    expect(verses[3].querySelector("strong")).toBeNull();
    expect(verses[3].textContent).toContain("Господи, Господь наш");

    expect(verses[4].querySelector(".verse-num")?.textContent).toBe("11");
    expect(verses[4].querySelector("em")?.textContent).toBe("Избавь");

    // Заголовок-примечание с номером стиха — номер на поле, буквица на следующем стихе
    expect(verses[5].tagName).toBe("H3");
    expect(verses[5].classList.contains("verse-rubric")).toBe(true);
    expect(verses[5].querySelector(".verse-num")?.textContent).toBe("1");
    expect(verses[5].querySelector(".dropcap")).toBeNull();

    expect(verses[6].classList.contains("verse-first")).toBe(true);
    expect(verses[6].querySelector(".verse-num")?.textContent).toBe("2");

    // Тропарь после кафизмы не получил буквицу, но выровнен по .verse-margin вместе со стихами
    const troparion = Array.from(root.querySelectorAll("p")).find((p) =>
      p.textContent?.includes("Полнота всех благ")
    );
    expect(troparion?.querySelector(".dropcap")).toBeNull();
    expect(troparion?.classList.contains("verse-margin")).toBe(true);

    // Молитва в конце кафизмы получила буквицу и .verse-margin
    const prayer = Array.from(root.querySelectorAll("p")).find((p) =>
      p.textContent?.includes("ладыка Христе")
    );
    expect(prayer?.classList.contains("psalm-first")).toBe(true);
    expect(prayer?.classList.contains("verse-margin")).toBe(true);
    expect(prayer?.querySelector(".dropcap")?.textContent).toBe("В");
  });

  it("выносит церковнославянские номера стихов Псалтири на поле, ставит буквицу на первый стих и не путает титлованные слова с номерами", () => {
    const input = [
      "<h1>Ѱало́мъ а҃</h1>",
      "<h3>Ѱало́мъ дв҃дꙋ, не надпи́санъ ᲂу҆ є҆врє́й</h3>",
      "<p><strong>а҃</strong> <strong>Б</strong>л҃же́нъ мꙋ́жъ, и҆́же не и҆́де на совѣ́тъ нечести́выхъ.</p>",
      "<p><strong>в҃</strong> <strong>Н</strong>о въ зако́нѣ гдⷭ҇ни во́лѧ є҆гѡ̀.</p>",
      "<p><strong>ѕ҃</strong> а҆́зъ же поста́вленъ є҆́смь цр҃ь.</p>",
      "<p><strong>а҃і</strong> <strong>Р</strong>або́тайте гдⷭ҇еви со стра́хомъ.</p>",
      "<p><strong>рѻ҃ѕ</strong> <strong>З</strong>аблꙋди́хъ ꙗ҆́кѡ ѻ҆вча̀ поги́бшее.</p>",
      "<h2>Ѱало́мъ н҃</h2>",
      "<h3>а҃ Въ коне́цъ, ѱало́мъ дв҃дꙋ, внегда̀ вни́ти къ немꙋ̀ наѳа́нꙋ прⷪ҇ро́кꙋ.</h3>",
      "<h3>в҃ Е҆гда̀ вни́де къ вирсаві́и женѣ̀ ᲂу҆рі́евѣ</h3>",
      "<p><strong>г҃</strong> <strong>П</strong>оми́лꙋй мѧ̀, бж҃е, по вели́цѣй млⷭ҇ти твое́й.</p>",
      "<h2>Ѱало́мъ п҃є</h2>",
      "<h3>Мл҃тва дв҃дꙋ</h3>",
      "<p><strong>а҃</strong> <strong>П</strong>реклонѝ, гдⷭ҇и, ᲂу҆́хо твоѐ.</p>",
      "<p><strong>По а҃-й каѳі́смѣ:</strong></p>",
      "<h2>Тропарѝ, гла́съ а҃</h2>",
      "<p><strong>С</strong>т҃ы́й бж҃е, ст҃ы́й крѣ́пкїй.</p>",
      "<h2>Мл҃тва</h2>",
      "<p><strong>В</strong>лⷣко вседержи́телю, непостижи́ме.</p>",
    ].join("\n");

    const root = document.createElement("div");
    root.innerHTML = formatPsalterHtml(input);

    // Буквицы: 1-й стих Пс. 1, 1-й обычный стих Пс. 50 (после двух h3-надписаний), 1-й стих Пс. 85, молитва в конце кафизмы
    const dropcaps = Array.from(root.querySelectorAll(".dropcap")).map((el) => el.textContent);
    expect(dropcaps).toEqual(["Б", "П", "П", "В"]);

    const verses = Array.from(root.querySelectorAll(".verse"));
    expect(verses.map((v) => v.querySelector(".verse-num")?.textContent)).toEqual([
      "а҃",
      "в҃",
      "ѕ҃",
      "а҃і",
      "рѻ҃ѕ",
      "а҃",
      "в҃",
      "г҃",
      "а҃",
    ]);

    // Первый стих Пс. 1: номер на поле, буквица Б вместо <strong>Б</strong>, лишних <strong> нет
    expect(verses[0].classList.contains("verse-first")).toBe(true);
    expect(verses[0].querySelector("strong")).toBeNull();
    expect(verses[0].textContent).toContain("Бл҃же́нъ мꙋ́жъ");

    // Второй стих сохранил киноварную первую букву <strong>Н</strong>, а тег номера удалён
    expect(verses[1].querySelector("strong")?.textContent).toBe("Н");
    expect(verses[1].querySelectorAll("strong")).toHaveLength(1);

    // Стих 6 со строчным началом без <strong>
    expect(verses[2].querySelector("strong")).toBeNull();

    // Двух- и трёхбуквенные ЦСЯ числа (11, 176)
    expect(verses[3].querySelector(".verse-num")?.textContent).toBe("а҃і");
    expect(verses[4].querySelector(".verse-num")?.textContent).toBe("рѻ҃ѕ");

    // Надписания Пс. 50 в h3: оба номера ушли на поле как verse-rubric, буквицы нет
    expect(verses[5].tagName).toBe("H3");
    expect(verses[5].classList.contains("verse-rubric")).toBe(true);
    expect(verses[6].tagName).toBe("H3");
    expect(verses[6].classList.contains("verse-rubric")).toBe(true);
    expect(verses[7].classList.contains("verse-first")).toBe(true);
    expect(verses[7].querySelector(".dropcap")?.textContent).toBe("П");

    // Заголовок `<h3>Мл҃тва дв҃дꙋ</h3>` не перепутан с номером стиха
    const h3Prayer = Array.from(root.querySelectorAll("h3")).find((h) =>
      h.textContent?.includes("Мл҃тва дв҃дꙋ")
    );
    expect(h3Prayer?.classList.contains("verse")).toBe(false);

    // После `По а҃-й каѳі́смѣ:` абзацы выровнены по .verse-margin, а молитва получила буквицу
    const prayer = Array.from(root.querySelectorAll("p")).find((p) =>
      p.textContent?.includes("вседержи́телю")
    );
    expect(prayer?.classList.contains("psalm-first")).toBe(true);
    expect(prayer?.classList.contains("verse-margin")).toBe(true);
    expect(prayer?.querySelector(".dropcap")?.textContent).toBe("В");
  });

  it("ставит буквицу на первый стих ЦСЯ-псалмов и на молитву в конце кафизмы, сохраняя <strong> у следующих стихов", () => {
    const input = [
      "<h1>Ѱало́мъ дв҃дꙋ, рм҃г</h1>",
      "<p><strong>Б</strong>л҃гослове́нъ гдⷭ҇ь бг҃ъ мо́й.</p>",
      "<p><strong>М</strong>лⷭ҇ть моѧ̀ и҆ прибѣ́жище моѐ.</p>",
      "<h2>Мл҃тва дв҃дꙋ, п҃є</h2>",
      "<p><strong>П</strong>реклонѝ, гдⷭ҇и, ᲂу҆́хо твоѐ.</p>",
      "<h2>Мл҃тва</h2>",
      "<p><strong>В</strong>лⷣко гдⷭ҇и вседержи́телю.</p>",
    ].join("\n");

    const root = document.createElement("div");
    root.innerHTML = formatPsalterHtml(input);

    const dropcaps = Array.from(root.querySelectorAll(".dropcap")).map((el) => el.textContent);
    expect(dropcaps).toEqual(["Б", "П", "В"]);

    const firstPsalmP = root.querySelectorAll("p")[0];
    expect(firstPsalmP.classList.contains("psalm-first")).toBe(true);
    expect(firstPsalmP.classList.contains("verse")).toBe(false);
    expect(firstPsalmP.classList.contains("verse-margin")).toBe(false);
    expect(firstPsalmP.querySelector("strong")).toBeNull();

    // Второй стих сохранил свой <strong>М</strong>
    const secondVerseP = root.querySelectorAll("p")[1];
    expect(secondVerseP.querySelector("strong")?.textContent).toBe("М");

    // Молитва после кафизмы получила буквицу
    const prayerAfterP = root.querySelectorAll("p")[3];
    expect(prayerAfterP.classList.contains("psalm-first")).toBe(true);
    expect(prayerAfterP.querySelector(".dropcap")?.textContent).toBe("В");
  });

  it("не ставит буквицы в «Псалтири на всякую потребу» и «Молитвах перед чтением»", () => {
    const input = [
      "<h1>Псалтирь на всякую потребу</h1>",
      "<p>Чтобы уберечься от тяжких грехов: 18</p>",
    ].join("\n");

    const root = document.createElement("div");
    root.innerHTML = formatPsalterHtml(input);
    expect(root.querySelector(".dropcap")).toBeNull();
    expect(root.querySelector(".verse")).toBeNull();
  });
});

describe("formatBibleHtml", () => {
  it("выносит номера стихов и зачала в ЦСЯ-главах и ставит буквицу на первый стих каждой главы составной книги", () => {
    const input = [
      "<h1>Евангелие</h1>",
      "<h2>Евангелие от Матфея (Мф.)</h2>",
      "<h3>Глава 1</h3>",
      "<p><strong>а҃</strong> (Заⷱ҇̾а҃.) Кни́га родст­ва̀ і҆и҃са хрⷭ҇та̀.</p>",
      "<p><strong>в҃</strong> А҆враа́мъ родѝ і҆саа́ка. (Заⷱ҇̾в҃.) І҆саа́къ же родѝ і҆а́кова.</p>",
      "<h3>Глава 2</h3>",
      "<p><strong>а҃</strong> І҆и҃сꙋ же ро́ждшꙋсѧ въ виѳлее́мѣ.</p>",
      "<p><strong>в҃</strong> глаго́люще: гдѣ̀ є҆́сть рожде́йсѧ цр҃ь і҆ꙋде́йскїй;</p>",
      "<h3>Глава 10</h3>",
      "<p><strong>а҃</strong> (Заⷱ҇.) И҆ приз­ва̀ ѻ҆бана́де­сѧть ᲂу҆чн҃кѝ своѧ̑.</p>",
    ].join("\n");

    const root = document.createElement("div");
    root.innerHTML = formatBibleHtml(input);

    // Буквица в начале каждой из 3 глав
    const dropcaps = Array.from(root.querySelectorAll(".dropcap")).map((el) => el.textContent);
    expect(dropcaps).toEqual(["К", "І", "И"]);

    const verses = Array.from(root.querySelectorAll("p.verse"));
    expect(verses).toHaveLength(5);
    expect(verses.map((v) => v.querySelector(".verse-num")?.textContent)).toEqual([
      "а҃",
      "в҃",
      "а҃",
      "в҃",
      "а҃",
    ]);

    // Глава 1: ведущее зачало вынесено 2-строчной пилюлей на поле, оба стиха главы имеют .verse-has-zachalo
    expect(verses[0].classList.contains("verse-first")).toBe(true);
    expect(verses[0].classList.contains("verse-has-zachalo")).toBe(true);
    expect(verses[0].querySelector(".verse-zachalo-stack")?.textContent).toBe("Заⷱ҇ а҃");
    expect(verses[1].classList.contains("verse-has-zachalo")).toBe(true);
    expect(verses[1].querySelector(".verse-zachalo-pill")?.textContent).toBe("Заⷱ҇ в҃");

    // Глава 2: без ведущего зачала — .verse-has-zachalo не ставится
    expect(verses[2].classList.contains("verse-first")).toBe(true);
    expect(verses[2].classList.contains("verse-has-zachalo")).toBe(false);
    expect(verses[3].classList.contains("verse-has-zachalo")).toBe(false);

    // Глава 10: зачало без номера `(Заⷱ҇.)`
    expect(verses[4].classList.contains("verse-first")).toBe(true);
    expect(verses[4].classList.contains("verse-has-zachalo")).toBe(true);
    expect(verses[4].querySelector(".verse-zachalo-stack")?.textContent).toBe("Заⷱ҇");
  });

  it("корректно разбирает слитые теги <strong> с номером, зачалом и первой буквой (Рим. 5)", () => {
    const input = [
      "<h1>Глава 5</h1>",
      "<p><strong>а҃ (Заⷱ҇ п҃и.) Ѡ҆</strong>правди́вшесѧ ᲂу҆̀бо вѣ́рою.</p>",
      "<p><strong>ѕ҃ (Заⷱ҇.) Е҆</strong>ще́ бо хрⷭ҇то́съ сꙋ́щымъ на́мъ немощны̑мъ.</p>",
    ].join("\n");

    const root = document.createElement("div");
    root.innerHTML = formatBibleHtml(input);
    const verses = Array.from(root.querySelectorAll("p.verse"));

    expect(verses).toHaveLength(2);
    expect(verses[0].querySelector(".verse-num")?.textContent).toBe("а҃");
    expect(verses[0].querySelector(".verse-zachalo-stack")?.textContent).toBe("Заⷱ҇ п҃и");
    expect(verses[0].querySelector(".dropcap")?.textContent).toBe("Ѡ");
    expect(verses[0].querySelector("strong")).toBeNull();

    expect(verses[1].querySelector(".verse-num")?.textContent).toBe("ѕ҃");
    expect(verses[1].querySelector(".verse-zachalo-pill")?.textContent).toBe("Заⷱ҇");
    expect(verses[1].querySelector(".dropcap")).toBeNull();
  });

  it("в гражданском и русском тексте пропускает ненумерованное надписание псалма и ставит буквицу на 1-й стих", () => {
    const input = [
      "<h1>Псалом 1</h1>",
      "<p>Псалом Давида.</p>",
      "<p>1 Блажен муж, который не ходит на совет нечестивых.</p>",
      "<p><strong>10</strong> Итак вразумитесь, цари.</p>",
    ].join("\n");

    const root = document.createElement("div");
    root.innerHTML = formatBibleHtml(input);
    const paragraphs = Array.from(root.querySelectorAll("p"));

    expect(paragraphs).toHaveLength(3);
    // Надписание без номера выровнено по .verse-margin, но без буквицы и без .verse
    expect(paragraphs[0].classList.contains("verse")).toBe(false);
    expect(paragraphs[0].classList.contains("verse-margin")).toBe(true);
    expect(paragraphs[0].querySelector(".dropcap")).toBeNull();

    // Первый пронумерованный стих получил буквицу и номер на поле
    expect(paragraphs[1].classList.contains("verse-first")).toBe(true);
    expect(paragraphs[1].querySelector(".verse-num")?.textContent).toBe("1");
    expect(paragraphs[1].querySelector(".dropcap")?.textContent).toBe("Б");

    // Стих 10 в теге <strong>
    expect(paragraphs[2].querySelector(".verse-num")?.textContent).toBe("10");
    expect(paragraphs[2].querySelector("strong")).toBeNull();
  });
});
