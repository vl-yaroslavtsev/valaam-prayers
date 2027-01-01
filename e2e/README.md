# Valaam Prayers E2E (Appium 2 + WebdriverIO)

Кроссплатформенный набор e2e-тестов для **Android** (эмуляторы, USB-устройства, BrowserStack) и **iOS** (симуляторы, устройства на macOS, BrowserStack).

## Установка

```bash
cd e2e
npm install
npx appium driver install uiautomator2@4.2.9   # для Android (Appium 2.x)
npx appium driver install xcuitest             # для iOS (только macOS)
```

## Подготовка приложений

* **Android**: соберите `app-debug.apk` (в нём уже включён `WEB_VIEW_DEBUG_ENABLED = true` и тестовый режим YooKassa).
* **iOS**: соберите `Valaam` в конфигурации **Debug** (в `ViewController.swift` под `#if DEBUG` уже включён `webView.isInspectable = true` для iOS 16.4+, а в `NativeRpcHandler.swift` — отладочные RPC `debug.*` для очистки WebStorage, имитации офлайна и заполненного диска, чтения яркости/статус-бара/EventKit).

  Для симулятора:
  ```bash
  xcodebuild -project ../valaam-prayers-ios/Valaam.xcodeproj -scheme Valaam -configuration Debug -sdk iphonesimulator build
  ```
  `run-ios-matrix.mjs` автоматически находит свежий `Valaam.app` в `~/Library/Developer/Xcode/DerivedData/Valaam-*/Build/Products/Debug-iphonesimulator/Valaam.app` (либо задайте `APP_PATH` явно).

## Запуск

### 1. Локальный запуск Android (автоматрица устройств)
Скрипт `scripts/run-android-matrix.mjs` сам поднимает Appium (если он ещё не запущен), по очереди запускает нужные эмуляторы и останавливает те, которые запустил сам, а в конце печатает сводку `PASS`/`FAIL`:
```bash
npm run e2e:android:smoke    # smoke (01–03) на valaam_api35 + valaam_api26
npm run e2e:android:full     # полный прогон (01–10) на USB-телефоне (если подключён) + valaam_api26 + valaam_api33 + valaam_api35
npm run e2e:android:offline  # стресс-тесты офлайн-загрузки (11: авиарежим, stop-app/force-stop/смахивание, adb reboot, полный диск) на valaam_api26 + valaam_api33 + valaam_api35 (только эмуляторы)
```
Если задать `UDID`, прогон выполнится только на одном указанном устройстве. Переопределить список эмуляторов можно через `E2E_AVDS="valaam_api26,valaam_api35"`, а пропустить USB-телефон — через `E2E_SKIP_USB=true`.

Для ручного запуска Appium в отдельном терминале:
```bash
npm run e2e:appium   # из корня (или npm run appium из e2e/)
```

### Выбор устройства Android (`UDID`)
Если подключено несколько устройств (например, эмулятор и телефон по USB), укажите `UDID` явно — иначе Appium возьмёт первое доступное.

1. Узнайте `serial` устройства:
   ```powershell
   C:\Users\Vladimir\AppData\Local\Android\Sdk\platform-tools\adb.exe devices
   ```
   Пример вывода:
   ```text
   RF8X60B56FT     device   # реальный телефон по USB
   emulator-5554   device   # запущенный эмулятор (например, valaam_api26)
   ```

2. Запустите тесты на выбранном устройстве:

   **PowerShell (Windows):**
   ```powershell
   # На эмуляторе
   $env:UDID="emulator-5554"; npm run e2e:android

   # На реальном телефоне по USB
   $env:UDID="RF8X60B56FT"; npm run e2e:android:smoke

   # Сбросить переменную в текущей вкладке
   Remove-Item Env:UDID
   ```

   **Bash / macOS / Linux:**
   ```bash
   UDID=emulator-5554 npm run e2e:android
   ```

Переменные окружения:
* `UDID` — конкретный эмулятор или реальный телефон по USB (`adb devices`)
* `DEVICE_NAME` — имя устройства в логах Appium (например, `valaam_api26`)
* `PLATFORM_VERSION` — явная версия Android, например `8.0` или `15.0`
* `APK_PATH` — путь к `.apk` (по умолчанию `StudioProjects/valaam-prayers-android/app/build/outputs/apk/debug/app-debug.apk`)
* `NO_RESET=true` — не сбрасывать данные приложения перед запуском
* `SKIP_LARGE_OFFLINE_DOWNLOAD=true` — пропустить скачивание 427 МБ (п. 2) в быстром прогоне
* `RITES_LINK_HOST=dev.valaam.ru` — проверить deep links на dev-хосте (по умолчанию `valaam.ru`)

*(Для тестов яркости на реальном телефоне отключите автояркость.)*

### 3. Локальный запуск iOS (macOS / Xcode, автоматрица устройств)
Скрипт `scripts/run-ios-matrix.mjs` сам поднимает Appium (если он ещё не запущен), по очереди запускает нужные симуляторы iOS (и останавливает только те, которые запустил сам), выдаёт разрешение `calendar` и печатает сводку `PASS`/`FAIL`:
```bash
npm run e2e:ios:smoke    # smoke (01–03) на latest iOS + iOS 15.4
npm run e2e:ios:full     # полный прогон (01–10) на USB iPhone (если подключён) + iOS 15.4 + iOS 17.x + latest iOS
npm run e2e:ios:offline  # стресс-тесты офлайн-загрузки (11: офлайн, terminate, перезагрузка симулятора, малый диск) на iOS 15.4 + iOS 17.x + latest iOS (только симуляторы)
```
Переменные окружения для iOS:
* `E2E_IOS_SIMULATORS` — переопределить матрицу симуляторов, например `E2E_IOS_SIMULATORS="iPhone 13:15.4,iPhone 15:17.5,iPhone 16:latest"`
* `E2E_SKIP_USB=true` — пропустить подключённый по USB реальный iPhone в `e2e:ios:full`
* `UDID` — прогон только на одном конкретном симуляторе или реальном устройстве
* `APP_PATH` — путь к `Valaam.app` для симулятора (если не задан, ищется в `DerivedData`)
* `IOS_DEVICE_APP_PATH` — путь к `Valaam.app` (Debug-iphoneos) для реального USB-устройства
* `XCODE_ORG_ID` / `XCODE_SIGNING_ID` — параметры подписи WebDriverAgent для реального iOS-устройства

Проверка, что нативка и WebView открывают не больше одного HTTP/2-соединения на домен, запускается только на реальном iPhone по USB:

```bash
npm run e2e:ios:connections
```

из корня репозитория, либо `npm run test:ios:connections` из `e2e/`. Нужны Debug-сборка с `webView.isInspectable`, пакет `pymobiledevice3`, разблокированный телефон и включённый Веб-инспектор: Настройки → Приложения → Safari → Дополнения → Веб-инспектор. Тест снимает сетевой дамп устройства, проходит холодный старт, параллельные офлайн-загрузки, основные экраны веба, фон и возврат, затем проверяет по процессам `Valaam` и WebKit, что на каждый домен одновременно открыто одно соединение.

*(Для прогона `09-widget.spec.ts` на iOS 17+ предварительно добавьте виджет «Валаам - виджет (Большой)» на домашний экран симулятора — на iOS нет программного API для закрепления виджета. На iOS 15.4 тест виджета пропускается автоматически, т.к. таргет виджета — iOS 17.0+.)*

### 4. BrowserStack (Android и iOS)
```bash
BS_USER=<user> BS_KEY=<key> BS_APP=bs://<app-id> BS_PLATFORM=android BS_DEVICE="Samsung Galaxy S23" BS_OS_VERSION="13.0" npm run test:bs
BS_USER=<user> BS_KEY=<key> BS_APP=bs://<app-id> BS_PLATFORM=ios BS_DEVICE="iPhone 15" BS_OS_VERSION="17" npm run test:bs
```

## Автообновление Chrome / WebView 106 в тестах

В приложении минимальная версия движка — `MIN_CHROME_MAJOR = 106` (`WebViewSupport.kt`).
При запуске теста функция `handleWebViewUpdateScreenIfShown()` в [src/webviewGate.ts](src/webviewGate.ts):
1. Проверяет появление кнопки `ru.valaam.android.guide:id/update_button` (`Обновить Google Chrome` / `Обновить Android System WebView`).
2. Нажимает её и определяет, ведёт ли она на **Chrome** или **WebView**.
3. Ищет подходящий по ABI устройства (`ro.product.cpu.abilist`) APK в `e2e/vendor/`:
   * `chrome-106*.apk` (или переменная окружения `CHROME_106_APK`)
   * `webview-106*.apk` (или переменная окружения `WEBVIEW_106_APK`)
4. Устанавливает APK (`browser.installApp`), перезапускает приложение и проверяет, что окно обновления исчезло.

Все ваши эмуляторы (`valaam_api26`, `30`, `33`, `35`) имеют архитектуру `x86_64`. Для реальных телефонов можно положить рядом `arm64-v8a` APK с суффиксом архитектуры в имени файла (например, `chrome-106-arm64-v8a.apk`, `webview-106-arm64-v8a.apk`) — тест выберет нужный автоматически.

Бинарники `vendor/*.apk` исключены из Git через `.gitignore`.

## Примечания
* `02-reader.spec.ts` использует ES5-синтаксис внутри `browser.execute(...)`, чтобы тесты корректно работали и на старом WebView (Android 8 / Chrome 69).
* Аппаратные клавиши громкости (п. 11), `dumpsys power` яркости (пп. 12–13) и системный календарь (п. 14) автоматически пропускаются там, где платформа их не поддерживает (iOS-симулятор / BrowserStack).
* Полная тестовая оплата картой YooKassa `5555 5555 5555 4477` зависит от нативного SDK экрана (`NATIVE_APP` контекста) и при необходимости запускается отдельным шагом на `debug`-сборке.
