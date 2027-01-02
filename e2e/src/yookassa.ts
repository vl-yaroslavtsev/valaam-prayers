import assert from "node:assert/strict";
import { isAndroid, pressBackKey, swipeRatio, switchToNative, switchToWebView } from "./platform.js";

const YOOKASSA_SCREEN_PATTERN =
  /Банковская карта|Bank card|Новая карта|New card|Способ оплаты|Payment method|Номер карты|Card number|yoomoney|Срок действия|CVC|CVV/i;

export async function waitForYooKassaSdkScreen(timeoutMs = 25_000): Promise<void> {
  await switchToNative();
  await browser.waitUntil(
    async () => {
      const src = await browser.getPageSource();
      return YOOKASSA_SCREEN_PATTERN.test(src);
    },
    { timeout: timeoutMs, timeoutMsg: "Нативный экран оплаты ЮKassa SDK не открылся" }
  );
}

async function isYooKassaScreenStillVisibleOnIOS(): Promise<boolean> {
  const src = await browser.getPageSource().catch(() => "");
  return YOOKASSA_SCREEN_PATTERN.test(src);
}

export async function cancelYooKassaPayment(): Promise<void> {
  await switchToNative();
  if (isAndroid()) {
    await pressBackKey();
    await browser.waitUntil(
      async () => {
        const act = await browser.getCurrentActivity().catch(() => "");
        return Boolean(act && act.includes("MainActivity"));
      },
      { timeout: 15_000, timeoutMsg: "После отмены оплаты не произошёл возврат в MainActivity" }
    );
    await switchToWebView();
    return;
  }

  // iOS: ищем кнопку закрытия / отмены в модальном окне ЮKassa SDK или смахиваем модальный sheet вниз
  const closeSelectors = [
    '-ios predicate string:type == "XCUIElementTypeButton" AND (label CONTAINS[c] "Закрыть" OR label CONTAINS[c] "Отмен" OR label CONTAINS[c] "Close" OR label CONTAINS[c] "Cancel" OR name CONTAINS[c] "close")',
  ];
  let dismissed = false;
  for (const sel of closeSelectors) {
    const btn = await $(sel);
    if (await btn.isExisting()) {
      await btn.click();
      await browser.pause(800);
      dismissed = !(await isYooKassaScreenStillVisibleOnIOS());
      if (dismissed) break;
    }
  }
  if (!dismissed) {
    await swipeRatio(0.5, 0.2, 0.5, 0.9, 350);
    await browser.pause(800);
  }
  await browser.waitUntil(async () => !(await isYooKassaScreenStillVisibleOnIOS()), {
    timeout: 15_000,
    timeoutMsg: "После отмены оплаты экран ЮKassa SDK на iOS не закрылся",
  });
  await switchToWebView();
}

async function payWithCardOnAndroid(cardNumber: string, expiry: string, cvc: string): Promise<void> {
  await waitForYooKassaSdkScreen();
  await browser.pause(600);

  try {
    const cardOptionSelectors = [
      'android=new UiSelector().textContains("Банковская карта")',
      'android=new UiSelector().textContains("Bank card")',
      'android=new UiSelector().textContains("Новая карта")',
      'android=new UiSelector().textContains("New card")',
    ];
    const tapCardOptionIfPresent = async (): Promise<void> => {
      for (const sel of cardOptionSelectors) {
        const opt = await $(sel);
        if (await opt.isExisting()) {
          await opt.click();
          await browser.pause(800);
          return;
        }
      }
    };

    await tapCardOptionIfPresent();

    await browser.waitUntil(
      async () => {
        const edits = await $$('android=new UiSelector().className("android.widget.EditText")');
        if ((await edits.length) >= 1) return true;
        await tapCardOptionIfPresent();
        return false;
      },
      { timeout: 20_000, interval: 1000, timeoutMsg: "Поля ввода карты ЮKassa не появились" }
    );

    const fillEditText = async (instanceIdx: number, value: string): Promise<void> => {
      const sel = `android=new UiSelector().className("android.widget.EditText").instance(${instanceIdx})`;
      for (let attempt = 0; attempt < 3; attempt++) {
        try {
          const el = await $(sel);
          await el.click();
          await el.setValue(value);
          return;
        } catch (err) {
          const msg = err instanceof Error ? err.message : String(err);
          if (attempt === 2 || !/stale element|no longer attached/i.test(msg)) {
            throw err;
          }
          await browser.pause(350);
        }
      }
    };

    await fillEditText(0, cardNumber);
    await browser.pause(500);

    await browser.waitUntil(
      async () => {
        const edits = await $$('android=new UiSelector().className("android.widget.EditText")');
        return (await edits.length) >= 3;
      },
      { timeout: 10_000, timeoutMsg: "Поля срока действия и CVC не появились" }
    );

    await fillEditText(1, expiry);
    await browser.pause(300);

    await fillEditText(2, cvc);
    await browser.pause(400);

    await browser.hideKeyboard().catch(() => {});
    await browser.pause(300);

    const payButtonSelectors = [
      'android=new UiSelector().textContains("Заплатить")',
      'android=new UiSelector().textContains("Продолжить")',
      'android=new UiSelector().textContains("Далее")',
      'android=new UiSelector().textContains("Оплатить")',
      'android=new UiSelector().textMatches("(?i)^(Next|Pay|Continue).*")',
    ];
    let clickedPay = false;
    for (const sel of payButtonSelectors) {
      const btn = await $(sel);
      if (await btn.isExisting()) {
        await btn.click();
        clickedPay = true;
        break;
      }
    }
    assert.equal(clickedPay, true, "Не найдена кнопка оплаты на экране ввода карты ЮKassa");

    const deadline = Date.now() + 60_000;
    let returnedToMain = false;
    while (Date.now() < deadline) {
      const act = await browser.getCurrentActivity().catch(() => "");
      if (act && act.includes("MainActivity")) {
        await browser.pause(2500);
        const actAfter = await browser.getCurrentActivity().catch(() => "");
        if (actAfter && actAfter.includes("MainActivity")) {
          returnedToMain = true;
          break;
        }
        continue;
      }
      const confirmSelectors = [
        'android=new UiSelector().textContains("Заплатить")',
        'android=new UiSelector().textMatches("(?i)^Pay\\b.*")',
        'android=new UiSelector().textContains("Подтвердить")',
        'android=new UiSelector().textMatches("(?i)^Confirm.*")',
        'android=new UiSelector().textMatches("(?i)^(Close|Done|OK|Понятно|Закрыть|Готово)$")',
      ];
      for (const sel of confirmSelectors) {
        const btn = await $(sel);
        if (await btn.isExisting()) {
          await btn.click();
          await browser.pause(1200);
          break;
        }
      }
      await browser.pause(800);
    }
    assert.equal(returnedToMain, true, "После оплаты картой не произошёл возврат в MainActivity");
  } finally {
    for (let i = 0; i < 3; i++) {
      const act = await browser.getCurrentActivity().catch(() => "");
      if (!act || act.includes("MainActivity")) break;
      await pressBackKey().catch(() => {});
      await browser.pause(600);
    }
    await switchToWebView().catch(() => {});
  }
}

async function payWithCardOnIOS(cardNumber: string, expiry: string, cvc: string): Promise<void> {
  await waitForYooKassaSdkScreen();
  await browser.pause(600);

  try {
    const cardOptionSelectors = [
      '-ios predicate string:label CONTAINS[c] "Банковская карта" OR name CONTAINS[c] "Банковская карта"',
      '-ios predicate string:label CONTAINS[c] "Bank card" OR name CONTAINS[c] "Bank card"',
      '-ios predicate string:label CONTAINS[c] "Новая карта" OR name CONTAINS[c] "Новая карта"',
      '-ios predicate string:label CONTAINS[c] "New card" OR name CONTAINS[c] "New card"',
    ];
    const tapCardOptionIfPresent = async (): Promise<void> => {
      for (const sel of cardOptionSelectors) {
        const opt = await $(sel);
        if (await opt.isExisting()) {
          await opt.click();
          await browser.pause(800);
          return;
        }
      }
    };

    await tapCardOptionIfPresent();

    const textFieldsSelector =
      '-ios predicate string:type == "XCUIElementTypeTextField" OR type == "XCUIElementTypeSecureTextField"';
    await browser.waitUntil(
      async () => {
        const fields = await $$(textFieldsSelector);
        if ((await fields.length) >= 1) return true;
        await tapCardOptionIfPresent();
        return false;
      },
      { timeout: 20_000, interval: 1000, timeoutMsg: "Поля ввода карты ЮKassa на iOS не появились" }
    );

    const fieldsInitial = await $$(textFieldsSelector);
    await fieldsInitial[0].click();
    await fieldsInitial[0].setValue(cardNumber);
    await browser.pause(500);

    await browser.waitUntil(
      async () => {
        const fields = await $$(textFieldsSelector);
        return (await fields.length) >= 3;
      },
      { timeout: 10_000, timeoutMsg: "Поля срока действия и CVC на iOS не появились" }
    );

    const fields = await $$(textFieldsSelector);
    await fields[1].click();
    await fields[1].setValue(expiry);
    await browser.pause(300);

    await fields[2].click();
    await fields[2].setValue(cvc);
    await browser.pause(400);

    // Скрываем клавиатуру на iOS, если мешает кнопке оплаты
    await browser.hideKeyboard().catch(() => {});
    await browser.pause(300);

    const payButtonSelectors = [
      '-ios predicate string:type == "XCUIElementTypeButton" AND (label CONTAINS[c] "Заплатить" OR label CONTAINS[c] "Оплатить" OR label CONTAINS[c] "Продолжить" OR label CONTAINS[c] "Далее" OR label BEGINSWITH[c] "Pay" OR label BEGINSWITH[c] "Continue" OR label BEGINSWITH[c] "Next")',
    ];
    let clickedPay = false;
    for (const sel of payButtonSelectors) {
      const btn = await $(sel);
      if (await btn.isExisting()) {
        await btn.click();
        clickedPay = true;
        break;
      }
    }
    assert.equal(clickedPay, true, "Не найдена кнопка оплаты на экране ввода карты ЮKassa (iOS)");

    const deadline = Date.now() + 60_000;
    let dismissed = false;
    while (Date.now() < deadline) {
      if (!(await isYooKassaScreenStillVisibleOnIOS())) {
        await browser.pause(1500);
        if (!(await isYooKassaScreenStillVisibleOnIOS())) {
          dismissed = true;
          break;
        }
      }
      const confirmSel =
        '-ios predicate string:type == "XCUIElementTypeButton" AND (label CONTAINS[c] "Заплатить" OR label CONTAINS[c] "Подтвердить" OR label CONTAINS[c] "Готово" OR label CONTAINS[c] "Закрыть" OR label CONTAINS[c] "Понятно" OR label ==[c] "Pay" OR label ==[c] "Confirm" OR label ==[c] "Done" OR label ==[c] "Close" OR label ==[c] "OK")';
      const btn = await $(confirmSel);
      if (await btn.isExisting()) {
        await btn.click().catch(() => {});
        await browser.pause(1200);
        continue;
      }
      await browser.pause(800);
    }
    assert.equal(dismissed, true, "После оплаты картой экран ЮKassa SDK на iOS не закрылся");
  } finally {
    if (await isYooKassaScreenStillVisibleOnIOS()) {
      await cancelYooKassaPayment().catch(() => {});
    }
    await switchToWebView().catch(() => {});
  }
}

export async function payWithYooKassaCard(cardNumber: string, expiry: string, cvc: string): Promise<void> {
  if (isAndroid()) {
    await payWithCardOnAndroid(cardNumber, expiry, cvc);
  } else {
    await payWithCardOnIOS(cardNumber, expiry, cvc);
  }
}
