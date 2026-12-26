# Контракт нативного моста v1

Единый протокол между веб-частью (JS) и нативными приложениями Android и iOS. Изменения вносятся только в этот файл, обе нативки и JS-код следуют ему.

### Транспорт

- Все сообщения: JSON-строки.
- Запрос: `{ "id": "string", "method": "db.get", "params": {} }`.
- Ответ: `{ "id": "...", "ok": true, "result": ... }` или `{ "id": "...", "ok": false, "error": { "code": "...", "message": "..." } }`.
- Событие: `{ "event": "download.progress", "data": {} }`.
- Android, WebView 82 и новее (`WebViewFeature.WEB_MESSAGE_LISTENER`): нативка регистрирует `WebViewCompat.addWebMessageListener(webView, "valaamNativeRpcPort", allowedOrigins, listener)`. JS вызывает `window.valaamNativeRpcPort.postMessage(requestJson)`. Ответ нативка шлёт через `replyProxy.postMessage(responseJson)`, JS получает его строкой в `event.data` события `message` порта (`nativeRpc.ts` сам подписывается на порт и передаёт строку в `window.__nativeRpc.onMessage`, никакого внедряемого шима нет). События нативка шлёт через `evaluateJavascript("window.__nativeRpc.onMessage(<json-object-literal>)")`. JSON подставляется как литерал без собственного экранирования кавычек.
- Android, WebView младше 82 (фича недоступна, порт не регистрируется): JS вызывает `androidJsHandler.rpc(requestJson)` (`@JavascriptInterface`, не блокирует: ставит в очередь). Ответ и события приходят тем же `evaluateJavascript("window.__nativeRpc.onMessage(<json>)")`. `@JavascriptInterface` origin не проверяет, поэтому нативка принимает `rpc` только когда порта нет. При наличии порта вызов `rpc` игнорируется, и JS его не использует.
- iOS: JS вызывает `await window.webkit.messageHandlers.nativeRpc.postMessage(requestJson)`. Нативка реализует `WKScriptMessageHandlerWithReply` и отвечает JSON-строкой с конвертом ответа. События идут через `evaluateJavaScript("window.__nativeRpc.onMessage(<json>)")`.
- Допустимые источники: только главный фрейм страницы приложения. Android с портом ограничивает origin правилами `addWebMessageListener` (`https://app.valaam.ru`, `https://dev.app.valaam.ru`, `https://valaam.ru`, `https://dev.valaam.ru`, а `http://localhost:5173` и `http://10.0.2.2:5173` только в debug-сборке); запрос из другого источника не доставляется. Запасной `androidJsHandler.rpc` такой проверки не делает. iOS проверяет `frameInfo` сообщения: главный фрейм, схема `valaam-app` (хост `app`) или `https` с хостами `valaam.ru`, `www.valaam.ru`, `dev.valaam.ru`, `app.valaam.ru`, `dev.app.valaam.ru`. Запрос из другого источника на iOS отклоняет промис `postMessage` (JS видит `NativeRpcError` с кодом `INTERNAL`).
- Коды ошибок: `UNKNOWN_TABLE`, `INVALID_PARAMS`, `DB_ERROR`, `NETWORK`, `HTTP_ERROR`, `SECTIONS_NOT_READY`, `NOT_SUPPORTED`, `INTERNAL`.

### Рукопожатие

- `bridge.getInfo` -> `{ protocolVersion: 1, platform: "android" | "ios", appVersion: string, capabilities: ("db" | "download" | "autoUpdate" | "images" | "seed" | "pay" | "calendar")[] }`. Capability `seed` нативка объявляет только если seed лежит в ресурсах и его версия формата поддерживается (см. «Seed»). Capability `pay` объявляется, если в сборке есть ЮKassa SDK (см. «Оплата»). Capability `calendar` есть всегда: методы событий системного календаря (см. «Календарь»).

### База данных

Таблицы (имена совпадают со store в IDB), поле ключа и колонки, которые нативка выносит из JSON для индексов:

- `prayers-index`: `id` (число); колонка `parent`.
- `prayer-sections`: `id`; колонка `parent`.
- `saints-index`: `id`.
- `prayer-details`: `id`; колонки `module` (из поля `moduleId`), `modified_ts`.
- `saint-details`: `id`; колонка `modified_ts`.
- `calendar-days`: `code` (строка `YYYYMMDD`).
- `calendar-markers`: `id` (строка, единственная запись `snapshot`).
- `favorites`: `id` (строка); колонки `type`, `sort` (User DB).
- `bookmarks`: `id` (строка); колонка `itemId` (строка) (User DB).
- `reading-history`: `id` (строка); колонка `lastReadAt` (ISO, хранится как миллисекунды) (User DB).
- `user-kv`: `key` (строка); пользовательские настройки, напоминания, `rites-client-id` / `rites-confirmedEmail` (User DB). **В `localStorage` напрямую ничего писать нельзя** — в Android SDK ЮKassa `AdditionalInfoWebViewActivity.onDestroy()` вызывает `WebStorage.getInstance().deleteAllData()` и стирает `localStorage` и `IndexedDB` приложения; используйте `appStorage` (`src/services/storage/appStorage.ts`).
- `metadata`: `key` (строка).

Методы (все асинхронные, значения хранятся как JSON-строка payload без потерь неизвестных полей):

- `db.get {table, key}` -> объект или `null`.
- `db.getMany {table, keys}` -> массив объектов или `null` в порядке `keys`.
- `db.getAll {table}` -> массив объектов.
- `db.put {table, item}` -> `null` (upsert, замена всего payload).
- `db.putAll {table, items}` -> `null` (одна транзакция).
- `db.delete {table, key}` -> `null`.
- `db.clear {table}` -> `null`.
- `db.count {table}` -> число.

### Скачивание

Модули: `calendar`, `calendarIcons`, `molitvoslov`, `spiritualLiterature`, `liturgicalBooks`, `saints`, `saintIcons`, `aboutMonastery`.

`DownloadProgress`: `{ moduleId, status: "idle" | "downloading" | "completed" | "error", downloadedBytes, totalBytes, error?, updatedAt (мс), isUpdate?: boolean, waitingForNetwork?: boolean }`.

- `download.getProgress {moduleId}` -> `DownloadProgress | null`.
- `download.getAllProgress {}` -> `DownloadProgress[]`.
- `download.getModuleInfo {moduleId}` -> `{ downloaded: boolean, downloadedBytes: number | null, estimatedBytes: number | null, lastSyncAt: string | null }`.
- `download.saveEstimate {moduleId, bytes}` -> `null`.
- `download.getSize {moduleId, since?: ISO, options?: {imageSize?}}` -> байты (запрос к API, нужна сеть).
- `download.getUpdateSize {moduleId}` -> `number | null` (`null`, если модуль не скачан; `0`, если меньше 1024 байт).
- `download.start {moduleId, options?: {imageSize?: "s" | "m" | "l"}}` -> `{ accepted: true }`; идемпотентен, продолжает с чекпоинта.
- `download.checkForUpdate {moduleId, since?: ISO}` -> `{ accepted: boolean, started: boolean }`. Нативка отвечает после проверки размера обновления. `accepted: false`, если модуль не скачан или уже идёт загрузка. `started: true`, только если запущена загрузка и по ней придут события `download.progress` (завершится `completed` или `error`). Если обновление меньше 1024 байт, то `accepted: true, started: false`, событий не будет. JS резолвит ожидание сразу при `started: false`.
- `download.cancel {moduleId}` -> `null` (полный откат: отмена, удаление данных, состояния и метаданных; событий после отмены нет).
- `download.delete {moduleId}` -> `null` (то же, что `cancel`, для скачанного модуля).
- `download.dismissError {moduleId}` -> `null` (`error` -> `idle`, чекпоинт сохраняется).
- `download.resumeInterrupted {}` -> `null` (нативка и сама делает это на старте).
- Событие `download.progress` -> `DownloadProgress`. Не чаще 4 раз в секунду, но смена статуса уходит сразу.

Семантика, которую нужно сохранить (она описана в `DownloadManager.ts`):

- `totalBytes` определяется до публикации `downloading` (иначе UI показывает "0 из 0 МБ").
- Обновление (`since` задан) с `totalBytes < 1024` не публикуется и ничего не качает.
- Порядок завершения: сохранить полный размер, затем `lastSync = now`, затем статус `completed` с `downloadedBytes = totalBytes`. Для обновления полный размер берётся запросом без `since`; при ошибке запроса прежнее значение сохраняется.
- Ошибка: статус `error` и текст, чекпоинт сохраняется для докачки.
- Кратковременная потеря сети не является ошибкой: статус остаётся `downloading`, можно выставить `waitingForNetwork`.

API: база `https://app.valaam.ru/api`. Ответ имеет вид `{ status: "success", data, errors }`. Списковые эндпоинты отдают `data = { items, nav: { page_count } }`, параметры `page`, `page_size=100`, `modified_since` (unix-секунды).

- `calendar`: `GET /days/list?from_date=YYYY0114&to_date=YYYY0113` (церковный год, 1–13 января два года: см. `src/services/download/calendarRange.ts`), размер `GET /days/count?...`. Элементы пишутся в `calendar-days`.
- `calendarIcons`: `GET /days/icons?from_date&to_date&image_size=s`, размер `GET /days/icons/count?...`. Элемент `{id, code, url, prayers_url}`: качаются оба URL. Двухфазно: сначала собрать список, затем файлы.
- `molitvoslov`: разделы берутся из таблицы `prayer-sections` (`parent = 842`, кроме `id = 937`). Для каждого `GET /prayers/list?section_id=ID`, размер `GET /prayers/count?section_id=ID` суммой по разделам. Пишутся в `prayer-details` с `moduleId = "molitvoslov"`. Если таблица разделов пуста, ошибка `SECTIONS_NOT_READY`.
- `liturgicalBooks`: раздел 937, `spiritualLiterature`: раздел 976 (те же эндпоинты, свои `moduleId`).
- `aboutMonastery`: раздел 1736 («О монастыре», вместе с «О приложении» 71195): `GET /prayers/list?section_id=1736`, пишутся в `prayer-details` с `moduleId = "aboutMonastery"`. Затем картинки, только с `https://app.valaam.ru`: `picture`, `picture_2x`, `picture_3x` и `<img>` внутри `text`, `text_cs`, `text_cs_cf`, `text_ru` (атрибут `src`, иначе `data-src`, иначе `data-srcorig`). Двухфазно, как иконки. Размер: сумма размеров страниц списка и `Content-Length` (HEAD) каждой картинки.
- `saints`: `GET /saints/list`, размер `GET /saints/count`, пишутся в `saint-details`.
- `saintIcons`: `GET /saints/icons?image_size=m|l`, размер `GET /saints/icons/count?image_size=...`, элемент `{id, url}`.
- URL, начинающиеся с `/`, дополняются префиксом `https://app.valaam.ru`.
- Год календаря берётся из местной даты устройства.

### Автообновление

- `autoUpdate.set {enabled: boolean}` -> `{ enabled, lastCheckAt: string | null }`. Идемпотентен. При включении планирует периодическую проверку раз в 6 часов и сразу проверяет, если `lastCheckAt` старше 6 часов. При выключении снимает расписание, идущие обновления не прерываются.
- `autoUpdate.getState {}` -> `{ enabled, lastCheckAt, nextCheckAt: string | null, running: boolean }`.
- Для каждого скачанного модуля действует `checkForUpdate` с `since = lastSync`. Размер иконок (`imageSize`) нативка запоминает из последнего `download.start`.

Политика сети для автообновления:

- Ручные `download.start` и `download.checkForUpdate`: любая сеть, без ограничений.
- Иконки (`calendarIcons`, `saintIcons`): только по сети без лимита (Wi-Fi/Ethernet).
- Тексты и календарь (`calendar`, `molitvoslov`, `spiritualLiterature`, `liturgicalBooks`, `saints`, `aboutMonastery`): по сети без лимита без ограничений. По сети с лимитом только если суммарный размер ожидающих обновлений этих модулей не больше 5 МБ (`AUTO_UPDATE_METERED_LIMIT_BYTES`). Иначе ждут сеть без лимита. Размер берётся как у `download.getUpdateSize`.
- Не запускаться при Data Saver / Low Data Mode, в роуминге и при низком заряде. Автообновление тихое: без уведомлений.
- `lastCheckAt` обновляется после каждой успешной проверки модулей, разрешённых текущей сетью (даже если изменений нет; отложенные до сети без лимита модули не считаются проверенными). События `download.progress` от запусков автообновления имеют `isUpdate: true`, а их ошибки не публикуются как `status: "error"`. Ручной `download.checkForUpdate` публикует ошибки как обычно.

### Хранилище

- `storage.getInfo {}` -> `{ offlineUsedBytes, freeBytes, totalBytes }`.

### Картинки

- В DOM картинки запрашиваются как относительные пути `/upload/resize_cache/...`.
- Capability `images`. Android перехватывает `https://app.valaam.ru/upload/resize_cache/**`, iOS обслуживает `valaam-cache://app/upload/resize_cache/**` (веб подменяет схему на iOS, пока страница на `https`; когда страница открыта по `valaam-app://`, подмены нет: относительные пути идут в тот же обработчик схемы, см. «Статика в нативке»). Fallback по имени файла (одинаковому для всех размеров) выбирает ближайшую по ширине папку ресайза, а не первую найденную.

### Оплата

Нативная оплата ЮKassa SDK. Capability `pay`. Нативка не вызывает сервер платежей: отдаёт токен, проводит подтверждение и закрывает экран SDK. JS-обёртка в приложении не внедряется, веб вызывает методы через `nativeCall` (`src/services/native/pay.ts`).

`PayResult`: `{ status: "success" | "cancelled" | "error" | "unknown", message?: string, paymentToken?: string, paymentMethodType?: string }`. Отмена, отказ SDK, занятость (`message: "busy"`) и неверные параметры приходят самим результатом со `status: "error"` и `message`: вызов не должен зависать ни при каких входных данных. RPC-ошибка только при сбое моста (`NOT_SUPPORTED`, если оплаты нет).

- `pay.tokenize {amount: string, title: string, subtitle: string}` -> `PayResult`. `amount` в рублях: десятичная точка, не больше двух знаков, больше нуля. Открывает экран SDK и отвечает, когда пользователь выбрал способ (`success` с `paymentToken` и `paymentMethodType`), отменил (`cancelled`) или SDK вернул ошибку (`error`). На iOS экран SDK остаётся открытым после `success` (его закрывает `pay.confirm` или `pay.close`), на Android SDK закрывает свой экран сам.
- `pay.confirm {confirmationUrl: string, paymentMethodType: string}` -> `PayResult`. `paymentMethodType` это имя из API ЮKassa (`bank_card`, `sberbank`, `sbp`, `yoo_money`, `alfa_bank`, `alfa_pay`), обычно значение из ответа `pay.tokenize`. `success` платёж подтверждён, `cancelled` отмена, `unknown` итог неизвестен (например, пользователь вернулся из банковского приложения без ответа): веб сам проверяет статус на сервере.
- `pay.close {}` -> `{ status: "success" }`. Закрывает экран SDK. Идущий вызов `pay.tokenize` или `pay.confirm` получает `cancelled`.
- Одновременно идёт один платёжный запрос. Второй получает `status: "error"`, `message: "busy"`.
- Если страница ушла (навигация), ждущий вызов завершается `cancelled`, экран SDK закрывается.
- Порядок вызовов: `pay.tokenize` -> (сервер создаёт платёж) -> `pay.confirm` при необходимости -> `pay.close`. На iOS `pay.confirm` без открытого модуля (после `pay.tokenize` со `success`) это `status: "error"`. Android такой проверки не делает. Нативка не принимает способ оплаты, который не умеет подтверждать (`apple_pay`, неизвестные имена): `status: "error"`.

### Календарь

События своего календаря «Валаам». Capability `calendar`. JS вызывает методы через `src/services/native/calendar.ts` (`nativeCall`). В `src/js/device` календарных методов нет. Галочки страницы напоминаний важнее календаря: веб приводит события к ним, а не наоборот.

Календарь один.

- Android: локальный (`ACCOUNT_TYPE_LOCAL`), аккаунт приложения. Если на этом аккаунте ещё лежит календарь «Календарь Валаам», нативка переименовывает его в «Валаам».
- iOS: `EKCalendar` «Валаам». Источник — локальный `EKSource` (`sourceType == .local`), а если его нет — `defaultCalendarForNewEvents?.source`. Календарь с таким названием уже есть — используется он, второй не создаётся.

Дата и моменты напоминания — локальные строки `yyyy-MM-ddTHH:mm:ss` без пояса. Нативка читает их в часовом поясе устройства.

`CalendarRpcEvent`: `{ id, title, description?, date, url?, alarmDates?, recurrence?, allDay? }`. Отпечаток и выбор календаря в запрос не входят: отпечаток веб считает сам по полям события, календарь всегда «Валаам».

`recurrence`: `{ frequency: "weekly" | "yearly", byDay?: ("SU"|"MO"|"TU"|"WE"|"TH"|"FR"|"SA")[] }`. `weekly` без `byDay` повторяет день недели даты начала. `yearly` берёт месяц, число и время из `date`. Праздники, поминовения и постные дни веб шлёт без `recurrence`: одиночное событие на этот год, если день ещё не прошёл, и на следующий — так же, как Пасха. `yearly` нативка по-прежнему принимает. Повторяющееся событие на Android пишется с `RRULE` и `DURATION` (`PT1H`, а для `allDay` — `P1D`), без `DTEND`. На iOS это `EKRecurrenceRule`, а напоминания — смещение от начала (`EKAlarm.relativeOffset`), чтобы звонок повторялся с каждым вхождением. Без `recurrence` напоминания абсолютные.

`allDay: true` — событие на весь день. Из `date` берётся календарная дата, время игнорируется. Android пишет полночь этой даты в UTC (`ALL_DAY = 1`, пояс UTC), чтобы день не сдвинулся поясом. Одиночное событие кончается в полночь UTC следующего дня, серия имеет `DURATION = P1D`. iOS ставит `isAllDay`, местную полночь и конец на следующие сутки. Напоминание позже полуночи (звонок в 9:00 в тот же день) сохраняется: на Android это отрицательные минуты от местной полуночи (провайдер отсчитывает сигнал события на весь день от неё, а не от полуночи UTC), на iOS у серии — положительный `relativeOffset` от местной полуночи, у одиночного события — абсолютная дата. Без `allDay` событие по-прежнему длится час.

`alarmDates` опущено — одно напоминание в момент `date`. Пустой массив — без напоминаний. Список — эти моменты. Для повторения смещение считается от `date` (для `allDay` — от полуночи дня).

`CalendarRpcItemResult`: `{ id, success, message? }`. Отказ в доступе, отсутствие календаря и ошибка одного события приходят в `results` (`ok: true`), а не ошибкой RPC, чтобы вызов не зависал. `message` есть только при `success: false`.

Ошибка RPC (`ok: false`), код `INVALID_PARAMS`:

- нет `events` или это не массив: `events должен быть массивом`;
- нет `ids` или это не массив: `ids должен быть массивом`;
- iOS, элемент `events` не объект: `Событие должно быть объектом` (весь вызов);
- iOS, элемент `ids` не строка: `id должен быть строкой` (весь вызов).

На Android не-объект в `events` не рвёт вызов: это элемент `results` с пустым `id` и `message` `Событие должно быть объектом`. Неизвестный метод `calendar.*`: `NOT_SUPPORTED`.

`calendar.hasPermissions` и `calendar.requestPermissions` ошибку RPC не возвращают. `granted: false` — доступа нет. `requestPermissions` при отказе пользователя тоже `granted: false`. Диалог показывает только `requestPermissions`, и только если доступа ещё не было.

Сообщения в `results` (`success: false`). Одно и то же у обеих платформ:

- `Permission not granted` — нет доступа, у каждого элемента `addEvents`, `updateEvents` и `deleteEvents`;
- `Нет id` — пустой `id`;
- `Нет названия` — пустой `title` при добавлении;
- `Неизвестное повторение` — `recurrence.frequency` не `weekly` и не `yearly`;
- `Event not found` — удаление `id`, которого приложение не записывало или которое уже стёрто из календаря.

На все элементы `addEvents`, если календарь «Валаам» не удалось найти или создать:

- `Calendar not found` — на Android календаря нет, на iOS нет источника (ни локального, ни у календаря по умолчанию) или календарь не сохранился.

На все элементы `addEvents`, если календарь «Валаам» есть, но скрыт. События при этом не пишутся:

- `Calendar is inactive` — на Android `VISIBLE = 0`, на iOS у календаря включён `hidden`.

Только Android, на все элементы `addEvents`:

- `Некорректная дата` — `date` не разобралась;
- `Некорректное повторение` — `recurrence` не объект.

Только iOS, одно событие: `Invalid date format. Should be: yyyy-MM-ddTHH:mm` — `date` не разобралась (ожидается `yyyy-MM-ddTHH:mm:ss`).

Сбой записи или удаления в системном календаре — `message` с текстом системы: на Android короткий текст исключения или `Unknown Error` (полная трассировка только в logcat), на iOS `localizedDescription`. Веб показывает пользователю только известные сообщения, остальное пишет в консоль. Это не фиксированная строка.

Id события приложения хранится в самом событии. Таблицы привязок нет, отпечаток рядом с событием не пишется.

- Android: `Events.SYNC_DATA1`. Запись и чтение идут как sync adapter календаря «Валаам», иначе провайдер колонку не отдаёт. Ссылка остаётся в `CUSTOM_APP_URI` и в тексте описания.
- iOS: query-параметр `valaamId` в `event.url`. Фрагмент ссылки сохраняется (`https://app.valaam.ru/web/?valaamId=...#calendar:/days/20270107`). В ответ `listEventIds` ссылка возвращается без этого параметра.

- `calendar.hasPermissions {}` -> `{ granted: boolean }`. Диалог не показывает.
- `calendar.requestPermissions {}` -> `{ granted: boolean }`. Показывает системный запрос, если доступа ещё нет.
- `calendar.listEventIds {}` -> `{ events: { id, title, date, url?, alarmDates?, allDay? }[] }`. События календаря «Валаам», у которых записан id приложения. Событие без id не возвращается и не удаляется. Диалог не показывает. Без доступа, если календаря ещё нет, календарь скрыт или чтение не удалось — `{ events: [] }`, календарь при этом не создаётся.
- `calendar.enableCalendar {}` -> `{ success: boolean }`. Находит или создаёт календарь «Валаам» и включает отображение. Android ставит `VISIBLE = 1` и `SYNC_EVENTS = 1`. iOS снимает `hidden` и сохраняет календарь. `success: false` — доступа нет, календарь не создался или остался скрытым. Диалог не показывает.
- `calendar.addEvents { events }` -> `{ results }`. Создаёт календарь «Валаам», если его ещё нет. На Android календарь принимает не больше `Calendars.MAX_REMINDERS` напоминаний на событие (у Google 5): остаются ближайшие к началу, лишние отбрасываются. То же для `updateEvents`. Ссылка `url` на Android попадает в `CUSTOM_APP_URI` и в текст описания, на iOS — в `event.url` вместе с `valaamId`. Повтор того же id сначала снимает прежнее событие.
- `calendar.updateEvents { events }` -> `{ results }`. Ищет событие по id в календаре «Валаам» и меняет название, напоминания и ссылку, не снимая серию. У события на весь день день начала не сдвигается. У обычного события сдвигается время начала. Если события нет — `Event not found`.
- `calendar.deleteEvents { ids }` -> `{ results }`. Удаляет события календаря «Валаам» с этим id. Повторяющаяся серия снимается целиком. Если события нет — `Event not found`. На Android удаление идёт как sync adapter: обычный delete только ставит `DELETED=1`, и без синхронизации событие остаётся видимым.

### Статика в нативке

Собранный бандл (`www/`, тот же, что деплоится на сервер) лежит в ресурсах приложения. Различие только в рантайме: веб определяет нативку по наличию моста.

- Android: `WebViewAssetLoader`, домен `app.valaam.ru`, префикс `/native/` -> `assets/web/`. Страница: `https://app.valaam.ru/native/index.html`. Origin прежний, поэтому сохраняются localStorage и IndexedDB, а перехват `/upload/resize_cache/**` работает как раньше. Путь `/webview/` для нативки использовать нельзя: старый Service Worker (scope `/webview/`) отдал бы закэшированный старый бандл.
- iOS: схема `valaam-app`, страница `valaam-app://app/native/index.html`, `WKURLSchemeHandler`. `/native/**` отдаётся из ресурса `web/`, `/upload/**` из офлайн-кэша иконок с сетевым фолбэком, остальное 404. Origin меняется, поэтому localStorage один раз сбрасывается. Для работы обработчика `limitsNavigationsToAppBoundDomains` выключен.
- API остаётся `https://app.valaam.ru/api` (сервер отражает `Origin` в `Access-Control-Allow-Origin`).
- Service Worker в нативке не регистрируется. Веб при старте отписывает старые регистрации и удаляет все Cache Storage (на Android они остались от прежних версий).
- Deep links `https://app.valaam.ru/web/#calendar:/days/20261018` продолжают открывать приложение. Нативка берёт из ссылки только фрагмент и открывает локальную страницу с этим фрагментом: `https://app.valaam.ru/native/index.html#...` (Android) или `valaam-app://app/native/index.html#...` (iOS). Веб сам разбирает фрагмент (при загрузке и на `hashchange`).

### Seed

Начальные данные в формате ответов API. Нативка один раз применяет их к пустой БД тем же кодом приёма данных, что и загрузчик (второго парсера нет). Модули `calendar`, `aboutMonastery` и `molitvoslov` после применения считаются скачанными, а последующие обновления идут по сети с `modified_since`, равным времени съёма seed. Исключение для `calendar`, `calendarIcons` и виджета: `modified_since` не вернёт дни, которых клиент ещё не качал и которые не менялись на сервере, поэтому если диапазон календаря вырос с момента последней синхронизации (диапазон на тот момент считается той же функцией от её времени), обновление идёт без `modified_since`.

Seed генерирует `npm run seed:fetch` (`scripts/fetch-seed.mjs`) в папку `native-seed/` в корне веб-проекта. Папка в `.gitignore`, лежит вне `www/`, `src/` и `public/`, поэтому на сервер не попадает. Нативные сборки копируют её в ресурсы приложения вместе с `www/` (`npm run native:prepare` собирает и то и другое).

Не входят в seed веб-бандла: `spiritualLiterature`, `liturgicalBooks`, иконки календаря и молитвослова, карточки святых (`saint-details`), индекс мыслей. Иконки виджета лежат отдельно, см. ключ `widget`.

Файлы:

```
native-seed/
  manifest.json                         # пишется последним, без него seed не готов
  prayers.json                          # GET /prayers
  saints-index.json                     # GET /saints
  calendar-markers.json                 # GET /days/calendar
  calendar-days-001.json ...            # GET /days/list?from_date&to_date&page=N&page_size=100
  about-monastery-001.json ...          # GET /prayers/list?section_id=1736&page=N&page_size=100
  molitvoslov-<sectionId>-001.json ...  # GET /prayers/list?section_id=<id>&page=N&page_size=100
  widget-days-001.json ...              # GET /days/widget/list?from_date&to_date&page=N&page_size=100
  upload/...                            # иконки виджета (manifest.widget.icons) и картинки «О монастыре» (manifest.modules.aboutMonastery.images)
```

Каждый файл самоописываемый (конверт):

```json
{
  "seedVersion": 1,
  "createdAt": "2026-10-19T19:30:00.000Z",
  "createdAtTs": 1792438200,
  "request": "/prayers/list?section_id=835&page=1&page_size=100",
  "response": { "status": "success", "data": { "items": [], "nav": { "page_count": 12 } }, "errors": [] }
}
```

`response` это тело ответа API без изменений. Нативка берёт `response.data` тем же кодом, что и ответ сети. Страницы по 100 элементов, как у загрузчика, файл до нескольких МБ (сейчас максимум около 8 МБ у разделов с длинными текстами), поэтому нативке достаточно держать в памяти одну страницу.

`manifest.json`:

```json
{
  "seedVersion": 1,
  "createdAt": "2026-10-19T19:30:00.000Z",
  "createdAtTs": 1792438200,
  "webVersion": "1.43.0",
  "calendarRange": { "from": "20260114", "to": "20270113" },
  "indexes": [{ "name": "prayers", "file": "prayers.json", "bytes": 1743235 }],
  "modules": {
    "calendar": {
      "apiSize": 13739240,
      "files": [{ "file": "calendar-days-001.json", "bytes": 3905042, "page": 1, "totalPages": 4 }]
    },
    "molitvoslov": {
      "apiSize": 88620640,
      "sections": [1078, 835],
      "files": [{ "file": "molitvoslov-835-001.json", "bytes": 3900000, "sectionId": 835, "page": 1, "totalPages": 6 }]
    },
    "aboutMonastery": {
      "apiSize": 2500000,
      "files": [{ "file": "about-monastery-001.json", "bytes": 180000, "page": 1, "totalPages": 1 }],
      "images": [{ "file": "upload/webp/api/iblock/b1e/414_q75/cover.webp", "bytes": 45000 }]
    }
  },
  "widget": {
    "files": [{ "file": "widget-days-001.json", "bytes": 120000 }],
    "icons": ["upload/webp/api/iblock/5cb/414_q75/file.webp"]
  }
}
```

- `indexes` содержит `prayers`, `saints`, `calendarMarkers`. Виджета в `indexes` нет: он копируется в свою базу. Порядок файлов модуля: календарь по страницам; молитвослов по `sections` в указанном порядке, внутри раздела по страницам.
- `widget` лежит рядом с `modules`. `files` — страницы `/days/widget/list` за тот же диапазон, что и календарь (`manifest.calendarRange`), тот же конверт. `icons` — до 30 относительных путей `upload/...` с сегодняшнего дня вперёд; файлы лежат в каталоге seed по этим путям.
- `seedVersion` это версия формата. Нативка с версией больше поддерживаемой (сейчас 1) seed пропускает.
- `createdAt` это заголовок `Date` первого ответа сервера минус 60 секунд запаса (не часы компьютера и не время окончания съёма). Тогда `modified_since = createdAt` гарантированно заберёт всё изменённое с момента съёма.
- `apiSize` это поле `size` из `/days/count` и `/prayers/count` (сумма по разделам). Для `aboutMonastery` это сумма размеров ответов страниц списка и размеров файлов картинок (как в `download.getSize`). Оно идёт в `download_size_<id>`, как и при загрузке по сети.
- Разделы молитвослова скрипт вычисляет из `/prayers`: `parent = 842`, кроме `id = 937`.

Соответствие таблицам и метаданным (применяет нативка):

- `prayers.json`: `data.elements` в `prayers-index`, `data.sections` в `prayer-sections`, `last_sync_prayers = createdAt`.
- `saints-index.json`: `data` (массив) в `saints-index`, `last_sync_saints = createdAt`.
- `calendar-markers.json`: из сырого `data` оставляются ключи из 8 цифр (значение строка или `null`), плюс `min` и `max` числами. В `calendar-markers` пишется `{ id: "snapshot", min, max, days }` (та же трансформация, что в `DaysApi.getCalendarMarkers`).
- `calendar-days-*.json`: `data.items` в `calendar-days`.
- `molitvoslov-*.json`: `data.items` с добавленным `moduleId = "molitvoslov"` в `prayer-details`.
- `about-monastery-*.json`: `data.items` с добавленным `moduleId = "aboutMonastery"` в `prayer-details`; картинки из `images` копируются в офлайн-кэш картинок и регистрируются в `icon_files` с `module = "aboutMonastery"`.
- По завершению модуля: `last_sync_download_<id> = createdAt` (не текущее время), `download_size_<id> = download_estimate_<id> = apiSize`, состояние модуля `completed`, `downloadedBytes = totalBytes = apiSize`.

Состояние seed хранится в `metadata`, ключ `seed_state`, значение `{ status, seedVersion, createdAt, error? }`:

- Метка пишется один раз и никогда не удаляется: ни `download.delete`, ни обновление приложения её не трогают, поэтому seed повторно не применяется. `applying` и `importing` означают «продолжить с чекпоинта», `completed`, `skipped`, `error` означают «ничего не делать».
- Нет метки и нет seed в ресурсах (или версия не поддерживается): метка не пишется, статус `skipped` только в памяти.
- Нет метки, seed есть, БД не пуста: метка `skipped`. «Пустая БД» это таблицы `prayers-index`, `prayer-sections`, `saints-index`, `calendar-days`, `calendar-markers`, `prayer-details` пусты и в `metadata` нет ключей `last_sync_*`. Пользовательские таблицы не учитываются.
- Нет метки, seed есть, БД пуста: метка `applying`, этап 1.

Этапы:

1. Блокирующий (секунды): индексы, разделы, раскраска; в конце `last_sync_prayers` и `last_sync_saints = createdAt`, статус `importing`. Ошибка: откат строк этих таблиц и ключей `last_sync_*`, метка `error`, дальше приложение работает по сети.
2. Фоновый: модули `calendar`, `aboutMonastery`, затем `molitvoslov` (все присутствующие в `manifest.modules`) как обычные модули с прогрессом в `download.progress`. Запись по странице и картинке (длинных транзакций нет), чекпоинт после каждого файла. Ошибка модуля: его данные и состояние стираются (как `cancel`), модуль остаётся нескачанным, seed идёт дальше. После всех модулей метка `completed`.

Пока модуль принадлежит seed: `download.start` ничего не делает (`accepted: true`), `download.checkForUpdate` возвращает `accepted: false, started: false`, `download.cancel` и `download.delete` останавливают seed этого модуля и стирают данные (метка не меняется), `download.resumeInterrupted` и автообновление такие модули пропускают. `download.getModuleInfo.downloaded` становится `true` только по завершению модуля.

JS API:

- `seed.getState {}` -> `{ status: "applying" | "importing" | "completed" | "skipped" | "error", seedVersion: number | null, createdAt: string | null, error?: string }`. Нативка отвечает только после принятия решения (метка и пустота БД проверены), статуса «неизвестно» нет.
- Событие `seed.state` с тем же телом при смене статуса. События до загрузки JS теряются, поэтому JS сам запрашивает `seed.getState`.
- `applying` означает, что индексы ещё пишутся: JS не должен читать таблицы. `importing` и дальше: индексы готовы, модули догружаются в фоне. Веб в `initStorage()` ждёт выход из `applying` (таймаут 30 секунд, затем работает по сети).
- WebView можно создавать и загружать во время применения seed. Нативная заставка остаётся, пока веб не вызовет `setWebViewVisible(true)` или `hideLaunchScreen`, то есть пока `initStores()` не закончится.

