# Регіон покупця як самостійний фільтр Buyers і Suppliers

## Метадані

| Поле           | Значення                                                                                                   |
| -------------- | ---------------------------------------------------------------------------------------------------------- |
| ID             | 006                                                                                                        |
| Статус         | IN_PROGRESS                                                                                                |
| Режим          | SPECIFICATION                                                                                              |
| Створено       | 2026-12-27                                                                                                 |
| Оновлено       | 2026-12-28                                                                                                 |
| Гілка          | `feature/registry-import-column-mapping`; наявні незакомічені зміни зберігаються                           |
| Backend-основа | Контракт 006 та розширення filter-options для region-only scope; формат запитів і відповідей не змінюється |
| Погодження     | Продуктову логіку, архітектурний підхід, вимоги та implementation погоджено користувачем 2026-12-27        |

## 1. Мета

На сторінках `/app/buyers` і `/app/suppliers` дозволити почати аналіз із регіону покупця без попереднього вибору компанії. Вибраний регіон одразу обмежує аналітику, таблицю операцій та основний список компаній. Вибір компанії потім уточнює той самий регіональний контекст і відкриває залежні фільтри.

Період обмежує аналітичні дані, а варіанти фільтрів формуються за всією доступною користувачу історією. Повні rankings та PDF/CSV/XLSX export доступні за вибраної основної компанії або регіону покупця.

## 2. Поточна поведінка

- `buyers-filters.tsx` і `suppliers-filters.tsx` вмикають регіон до вибору компанії. Основні списки — покупці та постачальники відповідно. Залежні селекти доступні після вибору компанії або регіону; backend service guard тепер також дозволяє цей scope.
- Region option requests зараз спрямовані з `getBuyersFilterOptionsRequest` / `getSuppliersFilterOptionsRequest` на загальний `/api/analytics/filter-options`. Backend 006 та його service tests підтверджують, що власні Buyers/Suppliers endpoints доступні без основної компанії; прибрати тимчасове перенаправлення та використовувати module endpoints.
- Чотири `get*FilterOptionsRequest` уже видаляють `dateFrom` і `dateTo`. Аналітичні base params зберігають дати та `buyerRegionCodes`.
- `useBuyersDashboardQuery` / `useBuyersTableQuery` та відповідні supplier hooks не вимагають вибору компанії: за наявності access token вони вже відправляють поточні фільтри. Повернені backend регіональні дані можуть відображатися наявними компонентами.
- Вибір основної компанії зараз очищає `buyerRegionCodes` разом із залежними фільтрами. Це втрачає регіон, з якого користувач почав аналіз.
- Rankings queries перевіряють лише відкриття панелі та dimension; PDF export залежить від наявності даних, CSV/XLSX — від кількості рядків. Непорожні регіональні дані можуть увімкнути ці дії без основної компанії.
- У чотирьох filter components додано fallback `unknown` → «Невизначено»; контракт 006 уточнює UI label на «Не визначено». Перевірити options, selected values та export label resolution як єдиний контракт.
- Порядок селектів уже погоджений: Buyers — «Покупець», «Регіон покупця», «Постачальник», «УКТЗЕД», «Продукт / Номенклатура»; Suppliers та Огляд — «Постачальник», «Регіон покупця», «Покупець», «УКТЗЕД», «Продукт / Номенклатура».

## 3. Очікувана поведінка

| Сторінка та стан                        | Регіон покупця             | Основний список компаній                          | Друга компанія                                               | Продукти та УКТЗЕД                                   | Dashboard і table                                                           |
| --------------------------------------- | -------------------------- | ------------------------------------------------- | ------------------------------------------------------------ | ---------------------------------------------------- | --------------------------------------------------------------------------- |
| Buyers, без покупця та без регіону      | Доступний; немає вибору    | Покупці доступні без регіонального звуження       | Постачальники недоступні                                     | Недоступні                                           | Відобразити фактичну порожню відповідь API для dashboard і table            |
| Buyers, лише регіон                     | Доступний; регіон вибраний | Покупці доступні й звужені регіоном               | Постачальники доступні; options звужені регіоном             | Доступні; options звужені регіоном                   | Усі відповідні операції покупців за регіон і вибраний період                |
| Buyers, лише покупець                   | Доступний; немає вибору    | Покупці доступні                                  | Постачальники доступні; options враховують покупця           | Доступні; options враховують покупця                 | Операції вибраного покупця за вибраний період                               |
| Buyers, покупець і регіон               | Доступний; регіон вибраний | Покупці доступні й звужені регіоном               | Постачальники доступні; options враховують покупця та регіон | Доступні; options враховують покупця та регіон       | Операції покупця в регіоні за вибраний період                               |
| Suppliers, без постачальника та регіону | Доступний; немає вибору    | Постачальники доступні без регіонального звуження | Покупці недоступні                                           | Недоступні                                           | Відобразити фактичну порожню відповідь API для dashboard і table            |
| Suppliers, лише регіон                  | Доступний; регіон вибраний | Постачальники доступні й звужені регіоном         | Покупці доступні; options звужені регіоном                   | Доступні; options звужені регіоном                   | Усі відповідні операції постачальників у регіоні покупця за вибраний період |
| Suppliers, лише постачальник            | Доступний; немає вибору    | Постачальники доступні                            | Покупці доступні; options враховують постачальника           | Доступні; options враховують постачальника           | Операції вибраного постачальника за вибраний період                         |
| Suppliers, постачальник і регіон        | Доступний; регіон вибраний | Постачальники доступні й звужені регіоном         | Покупці доступні; options враховують постачальника та регіон | Доступні; options враховують постачальника та регіон | Операції постачальника в регіоні покупця за вибраний період                 |

Rankings та PDF/CSV/XLSX export потребують основної компанії або регіону покупця; без обох значень дії заблоковані.

Backend acceptance test `region-filter-standalone.spec.ts` підтверджує, що без компанії та регіону dashboard і table повертають порожній результат. Frontend не повинен блокувати ці запити або замінювати їх власною вимогою вибрати фільтр.

## 4. Вимоги

### Функціональні вимоги

| ID    | Вимога                                                                                                                                                                                                                                                                                                          |
| ----- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-01 | Регіон доступний одразу на обох сторінках. Початковий список і пошук не потребують основної компанії. Зберегти погоджений порядок селектів.                                                                                                                                                                     |
| FR-02 | Buyers dashboard і table надсилають поточні `buyerRegionCodes`, `dateFrom`, `dateTo` без вимоги `buyerTaxNumbers`; Suppliers — аналогічно без вимоги `supplierTaxNumbers`. Показувати фактичний успішний результат API за регіоном, зберегти loading/error/empty states.                                        |
| FR-03 | Варіанти всіх фільтрів на Огляд, Buyers, Suppliers і Products не містять `dateFrom` / `dateTo` у запитах, включно з пошуком, наступними сторінками, select all, chip term loading та label resolution. Аналітичні запити, table, rankings та export зберігають вибраний період.                                 |
| FR-04 | На Buyers регіон звужує основний список покупців; на Suppliers — основний список постачальників. Зберегти `buyerRegionCodes` у запиті options основного списку, очищаючи лише його власний selection за чинним self-filter pattern. Власні module endpoints доступні для регіонів без основної компанії.        |
| FR-05 | Другий список компаній, продукти та УКТЗЕД доступні після вибору основної компанії або регіону. Їхні options враховують вибрані обмеження: компанію, регіон або їх перетин. Зміна чи очищення основної компанії не очищає регіон; зміна регіону не очищає компанію. Порожня аналітика не скидає selections.     |
| FR-06 | Backend повертає невизначений регіон як `{ value: "unknown", label: "Не визначено" }`; dropdown options, selected chips, label resolution та відповідні filter labels показують «Не визначено». Search надсилає це написання без нормалізації; API value `unknown` та backend grouping semantics не змінюються. |
| FR-07 | Повні rankings доступні за основною компанією або `buyerRegionCodes`, включно з `unknown`, для всіх dimensions. Без компанії та регіону запити заблоковані, попередні результати не показані як актуальні. Прев’ю показуються згідно з dashboard response.                                                      |
| FR-08 | PDF/CSV/XLSX export доступні за основною компанією або регіоном та чинних умов даних/pending state. Controls і handlers перевіряють цей контекст; асинхронні результати використовуються лише для поточного scope. CSV/XLSX містять усі відповідні рядки.                                                       |
| FR-09 | Підказки пояснюють, що компанія або регіон відкривають аналітику, залежні фільтри, повні рейтинги й експорт.                                                                                                                                                                                                    |
| FR-10 | URL state використовує наявний повторюваний `buyerRegionCodes`; зберегти чинне розділення contextual drilldown та самостійно налаштованої сторінки при навігації через sidebar. Перестановка, вибір, очищення й відновлення регіону не повинні змінити це правило.                                              |

### Нефункціональні вимоги

| ID     | Вимога                                                                                                                                                                                                                                                                   |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| NFR-01 | Використати чинні API clients, TanStack Query, URL state і shadcn/Base UI components; без нових залежностей, глобального store або route. Не змінювати backend DTO/response shapes.                                                                                      |
| NFR-02 | Зберегти auth/user isolation, query cancellation/cache conventions і pagination. Не відображати `placeholderData` з іншого scope як актуальні filter options, rankings, dashboard чи table. Export actions та handlers використовують лише state і дані поточного scope. |
| NFR-03 | Зміни обмежити контрактом 006 і зберегти наявні незакомічені зміни. Не включати unrelated refactoring або автоматичний незалежний review.                                                                                                                                |

## 5. Межі задачі

У задачі: незалежний регіон на Buyers/Suppliers, правильні options endpoints і параметри, доступність усіх інших селектів після вибору компанії або регіону, збереження регіону при виборі компанії, guards rankings/export, unknown label, відповідні підказки та перевірка сумісності вже змінених чотирьох options clients.

Поза задачею: backend implementation/deployment/fixtures, нові аналітичні показники, нові DTO чи параметри, зміна select-all/chip UX, повторне проєктування navigation persistence, commit/push/PR та незалежний review без окремого запиту.

## 6. Технічне рішення

### 6.1. Файли та відповідальності

| Файли                                                                                                                                                   | Зміни                                                                                                                                                                                                                                               |
| ------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `src/components/buyers/buyers-filters.tsx`, `src/components/suppliers/suppliers-filters.tsx`                                                            | Зберегти незалежну доступність регіону; зберігати регіон при виборі/очищенні основної компанії; залежні filter options враховують обидва обмеження; актуальні підказки й canonical labels.                                                          |
| `src/lib/buyers/buyers-api.ts`, `src/lib/suppliers/suppliers-api.ts`                                                                                    | Використовувати власні module filter-options routes для всіх dimensions; не змінювати формат. Не передавати дати та selection запитуваної dimension.                                                                                                |
| `src/lib/overview/overview-api.ts`, `src/lib/products/products-api.ts`                                                                                  | Перевірити вже реалізоване вилучення дат у filter-options; не змінювати аналітичні base params.                                                                                                                                                     |
| `src/lib/buyers/buyers-query.ts`, `src/lib/suppliers/suppliers-query.ts`                                                                                | Зберегти dashboard/table requests без frontend gate, додати primary-company умову для rankings. Filter-options keys включають фактичний request scope, але виключають dates та selection запитуваної dimension; прибрати stale placeholder options. |
| `src/components/buyers/buyers-dashboard-screen.tsx`, `src/components/suppliers/suppliers-dashboard-screen.tsx`                                          | Узгодити доступність ranking panels, PDF і table export з вибором основної компанії; не приховувати дозволені регіональні dashboard/table дані.                                                                                                     |
| `src/components/buyers/buyers-dashboard-client.tsx`, `src/components/suppliers/suppliers-dashboard-client.tsx`                                          | Захистити PDF та server export handlers тією самою умовою основної компанії; зберегти поточні URL/persistence flows.                                                                                                                                |
| `src/components/overview/overview-dashboard-client.tsx`, `src/components/products/products-dashboard-client.tsx`, `src/lib/pdf/dashboard-pdf-export.ts` | Перед завантаженням CSV/XLSX/PDF перевірити, що поточний request scope збігається зі scope, для якого сформовано export; PDF перевірити повторно після асинхронного render.                                                                         |
| `src/components/overview/overview-filters.tsx`, `src/components/products/products-filters.tsx`, print label consumers                                   | Перевірити canonical unknown label там, де вже доступний регіон; змінювати лише за потреби сумісності.                                                                                                                                              |

### 6.2. API та state

- Buyers: `GET /api/analytics/buyers`, `/table`, `/filter-options`; Suppliers: відповідні `/api/analytics/suppliers` routes. Module filter-options routes повертають buyer-region options без основної компанії. Dashboard/table приймають запити без компанії та регіону й повертають empty response; region-only запити працюють із вибраним періодом. Filter-options усіх чотирьох modules приймають запити без `dateFrom` і `dateTo`; якщо дати передані, backend їх валідує, але не використовує у candidate scope.
- Наявні `buyerTaxNumbers`, `supplierTaxNumbers`, `buyerRegionCodes`, `products`, `uktzed`, `search`, `page`, `limit` зберігаються. Для основного company selector власний dimension selection очищується, регіон лишається. Для регіону очищується власний selection, інші актуальні обмеження лишаються.
- Не надсилати `dateFrom` і `dateTo` чи selection запитуваної dimension у filter-options flow. Cache scope включає dimension, search, page/limit і всі інші selected dimensions, що реально обмежують candidates; виключає dates, comparison parameters і selection запитуваної dimension. Не імітувати регіональну аналітику frontend-фільтрацією вже отриманої таблиці чи підвантаженням усіх компаній.
- Залежні options на Buyers/Suppliers доступні, коли вибрано основну компанію або `buyerRegionCodes`; options враховують обидва значення, якщо вибрані обидва. Rankings та export потребують основну компанію або регіон покупця.
- Оновлення основної компанії очищує залежну другу компанію, products і УКТЗЕД за чинним pattern, зберігає незалежний регіон і період. Зміна регіону з вибраною компанією утворює перетин; регіон не скидає компанію. Порожня відповідь dashboard/table не очищає жодне selection.
- Зберегти обробку API errors через чинні `ApiError` та query states. Порожній успішний response означає empty state, а не вимогу вибрати компанію.

### 6.3. Внутрішні стандарти

Обов’язкові repository AGENTS.md: мінімальні зміни, type-safe TypeScript, feature-specific logic поза `src/components/ui`, shadcn/Base UI як чинна UI-основа. Local RAG підтвердив state ownership: server state → TanStack Query, URL state → search params/router, local UI state → `useState`/`useReducer` (`Development standart.md`, chunk 692). Це підтримує використання чинних hooks/state без нового store. Нових version-specific Next.js API не потрібно.

### 6.4. Перевірений backend-контракт

- Buyers `GET /api/analytics/buyers/filter-options`: dimensions `suppliers`, `products`, `uktzed` повертають варіанти, якщо передано `buyerTaxNumbers` або `buyerRegionCodes`. Якщо передані обидва — застосувати обидва до candidate query.
- Suppliers `GET /api/analytics/suppliers/filter-options`: dimensions `buyers`, `products`, `uktzed` повертають варіанти, якщо передано `supplierTaxNumbers` або `buyerRegionCodes`. Якщо передані обидва — застосувати обидва до candidate query.
- Без основної компанії та регіону зберегти порожню відповідь для залежних dimensions. Формат параметрів і response shape не змінювати.
- Перевірка source: обидва service guards допускають dependent dimensions за компанією або регіоном і передають повний scope у repository. Наявний `region-filter-standalone.spec.ts` покриває dashboard/table, але не region-only filter-options.
- Filter-options як і раніше запитуються без дат; аналітична семантика `unknown`, rankings та export не змінюються.

## 7. План реалізації

1. Статус змінено на IN_PROGRESS; наявний working tree збережено без reset або branch switch.
2. Backend source та acceptance tests підтверджують module region options без компанії, `unknown` label/search, options без дат і empty dashboard/table без фільтрів. Використати власні Buyers/Suppliers filter-options routes; API-layer edits обмежити removal workaround та неактуальних params. Виконано.
3. При виборі/очищенні основної компанії зберігати регіон; увімкнути залежні селекти й запити при виборі компанії або регіону. Перевірити URL restoration і selected labels. Frontend готовий; backend guards перевірені у source, live options відповіді очікують runtime-перевірки.
4. Додати primary-company guards до Buyers/Suppliers rankings та exports; для всіх export handlers перевіряти scope на початку й перед завантаженням. Виконано в коді; automated test підтверджує rankings query gate.
5. Актуалізувати підказки й unknown labels, перевірити регіональний dashboard/table flow без компанії та із компанією. Код узгоджено; backend runtime перевірка недоступна.
6. Виконати статичні перевірки та доступні runtime сценарії, записати фактичні результати й обмеження. Build і runtime обмежені відсутністю мережі/backend.

## 8. Acceptance criteria

| ID    | Сценарій і очікуваний результат                                                                                                                                                                                                                                                                                                                                                            | Вимоги                      |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | --------------------------- |
| AC-01 | На чистих Buyers/Suppliers регіон відкривається до вибору компанії й показує API options з власного module endpoint. Вибір реального регіону або `unknown` одразу відправляє dashboard/table з `buyerRegionCodes` та поточним періодом без основної компанії. `unknown` повертається як label та value «Не визначено»/`unknown` і так само показаний у dropdown, chip та label resolution. | FR-01, FR-02, FR-04, FR-06  |
| AC-02 | Region-only state звужує основний список компаній і лишає доступними другий список компаній, products та УКТЗЕД, options яких звужені регіоном. Вибір компанії зберігає регіон та звужує залежні options перетином компанії й регіону. Очищення компанії зберігає регіон, тому селекти лишаються доступними; очищення і компанії, і регіону вимикає їх.                                    | FR-04, FR-05                |
| AC-03 | Network inspection на чотирьох сторінках підтверджує відсутність `dateFrom`/`dateTo` у filter-options, включно з пошуком і pagination/chip/select-all flows. Зміна періоду змінює аналітику/table, але для тих самих інших фільтрів не змінює історичний набір options. Пошук за «Не визначено» знаходить варіант з `value: "unknown"`, а UI показує «Не визначено».                       | FR-03, FR-06                |
| AC-04 | Region-only state дозволяє всі rankings та PDF/CSV/XLSX export за чинних умов наявності даних. Зберігаються товари, УКТЗЕД, друга компанія, період, pagination rankings. Компанія і регіон утворюють перетин; `unknown` зберігає семантику. Очищення обох блокує дії; очищення лише компанії при збереженому регіоні — ні. URL/refresh/drilldown/sidebar persistence збережено.            | FR-07, FR-08, FR-10, NFR-02 |
| AC-05 | Без основної компанії та регіону frontend надсилає dashboard і table requests та відображає фактичні empty responses як відповідні empty states. Не вводити frontend gate, який блокує запити або змушує вибрати компанію/регіон.                                                                                                                                                          | FR-02, NFR-01               |
| AC-06 | Зміна регіону при вибраній основній компанії зберігає company selection і оновлює dashboard/table та залежні options під новий перетин. Зміна чи очищення компанії зберігає регіон. Empty analytics response не очищає жодне selection.                                                                                                                                                    | FR-05, FR-10, NFR-02        |
| AC-07 | Після зміни region/company/options scope попередні options, rankings, dashboard і table не відображаються як поточні placeholder data; після очищення компанії та регіону rankings запит не виконується. PDF та інші exports не використовують dashboard/table data від попереднього scope і не запускаються без основної компанії та регіону.                                             | FR-07, FR-08, NFR-02        |
| AC-08 | Для однакових інших фільтрів зміна періоду або selection запитуваної dimension не створює новий options cache scope і не змінює candidates. Зміна search, pagination, dimension або інших dimension filters створює відповідний scope. Network requests до всіх чотирьох modules не містять `dateFrom` і `dateTo`.                                                                         | FR-03, FR-04, NFR-02        |

## 9. Перевірки

- Targeted ESLint, TypeScript `pnpm exec tsc --noEmit --incremental false`, Prettier check та `git diff --check` для змінених файлів.
- Runtime/network перевірки AC-01–AC-08 на обох сторінках із backend 006: no-filter empty response, відомий регіон із даними, `unknown`, регіон без даних за період, зміна/очищення компанії та регіону, перемикання options scope і перезавантаження URL.
- Порівняти options для двох різних періодів за незмінних інших фільтрів і аналітику для тих самих періодів; зафіксувати, що options історичні, а dashboard/table періодичні.
- Користувач авторизував цільові automated tests. Оскільки frontend test runner раніше не був налаштований, додано мінімальний Node built-in test для production request builders та query keys без нових залежностей. Він також перевіряє no-selection dashboard/table requests і ranking gate на Buyers/Suppliers.

## 10. Ризики, припущення та відкриті питання

- Backend source у sibling checkout `trade-matrix-api` підтверджує, що Buyers/Suppliers service guards дозволяють dependent filter-options за регіоном або основною компанією та передають scope у repository. Наявний backend spec покриває dashboard/table, але не region-only filter-options. HTTP runtime запит до `localhost:8000` зараз не підключився; браузерний доступ також недоступний.
- Runtime request/response з готовим authenticated backend ще потрібно перевірити. Статичний backend source/test review підтверджує контракт, але не замінює цю перевірку.
- `placeholderData` прибрано з dashboard/table/options queries, щоб відповідь попереднього scope не залишалась у поточному UI. Rankings та exports gated поточним primary company; export handlers повторно звіряють scope перед використанням результату.
- У межах frontend слово export охоплює наявні PDF, CSV та XLSX дії, щоб регіональний режим не обходив вимогу основної компанії через локальний PDF.
- Новий номер 006 використаний на пряме прохання користувача та для відповідності backend-контракту; у поточному frontend репозиторії попередні специфікації мають номери 001–004.
- Блокуючих питань щодо бізнес-поведінки немає; специфікацію APPROVED користувачем 2026-12-27.

## 11. Checklist

- [x] Зафіксувати наданий backend-контракт та поточні розбіжності frontend.
- [x] Погодити frontend-специфікацію та оновити її за backend verification.
- [x] Узгодити options endpoints, історичні параметри та company-or-region залежності.
- [x] Перевірити backend guards: dependent filter-options дозволені за компанією або регіоном.
- [x] Зберігати регіон при company updates.
- [x] Додати guards rankings та всіх export actions.
- [x] Узгодити labels і підказки.
- [ ] Перевірити AC-01–AC-08 runtime-сценаріями з backend та записати обмеження.
- [x] Виконати target automated tests, ESLint, TypeScript, Prettier та `git diff --check`.
- [ ] Успішно виконати production build.
- [x] Переглянути implementation diff; не виконувати commit/push/PR.

## 12. Результати перевірок

Implementation у роботі. Backend contract перевірено read-only. `pnpm test:region-filter-006` — 4/4 пройшли; вони перевіряють options scope/routes для всіх чотирьох modules, усі dimensions, no-selection та region-only dashboard/table і ranking gates. `pnpm lint`, TypeScript, Prettier check і `git diff --check` пройшли. `pnpm build` заблокований: Next не зміг завантажити Geist/Geist Mono із Google Fonts у поточному offline середовищі. Authenticated runtime/network перевірки недоступні: `localhost:8000` не слухає.

Статус acceptance criteria:

- AC-01 — частково: filter-options route, region-only запити та `unknown` value у request перевірені тестами; фактична backend-відповідь і UI не перевірені runtime.
- AC-02 — frontend gates і backend guards звірені статично: компанія або регіон вмикають dependent options, обидва scope values передаються разом; фактичні варіанти API не підтверджені runtime.
- AC-03 — request builders/options keys для всіх чотирьох modules перевірені; backend source/tests підтверджують пошук «Не визначено», але live search/network не перевірені.
- AC-04 — rankings gate перевірений automated test; company/export controls та stale response guards звірені статично; runtime interaction не перевірена.
- AC-05 — dashboard/table requests без компанії та регіону підтверджені тестами; фактичні empty API responses і UI empty states не перевірені.
- AC-06 — збереження регіону при змінах компанії звірено статично; change/clear сценарії та відсутність selection reset після empty response не перевірені runtime.
- AC-07 — `placeholderData` прибрано, export scope guards звірені статично; race сценарії не перевірені runtime.
- AC-08 — пройшов на request/key рівні: зміни дат і self-selection не змінюють options scope; інші filters, search, page та limit змінюють його; filter-options запити не містять дат. Candidate responses не перевірені runtime.

## 13. Розширення rankings/export за регіоном — 2026-12-28

Погоджене користувачем розширення готового backend 006: компанія або регіон дозволяють усі rankings і CSV/XLSX export на Buyers/Suppliers. Frontend застосовує ту саму умову до локального PDF. Цей розділ замінює історичні primary-company-only обмеження у початковому плані та звіті вище. Backend у межах frontend-зміни не змінюється.

- Оновити query gates, ranking empty states, export controls та handlers на company-or-region.
- Зберегти перевірки актуальності scope після асинхронних операцій та вимогу наявності даних.
- Цільові перевірки: звичайний регіон та `unknown`, усі dimensions, filters/page/limit в requests, company-only і no-selection gates; export request scope.
- Authenticated runtime/network перевірка залишається окремою: доступність backend перевіряється повторно.

### Фактична перевірка розширення

- Реалізовано company-or-region gates для ranking queries, панелей та PDF/CSV/XLSX controls/handlers на обох сторінках. Перевірки актуальності scope збережено.
- `pnpm test:region-filter-006`: 4/4 passed; додано assertions для звичайного регіону/`unknown`, усіх ranking dimensions, page/limit та product filters, export request scope; no-selection лишається заблокованим, company selection дозволяє rankings.
- Targeted ESLint, TypeScript `--noEmit --incremental false` та `git diff --check`: passed.
- Production build: failed лише під час завантаження Geist/Geist Mono з Google Fonts (мережеве з’єднання недоступне).
- Runtime HTTP: `localhost:8000` повернув HTTP 000, підключення відсутнє в цьому середовищі. Не перевірено в браузері відкриття панелей, скачування CSV/XLSX/PDF та зміна scope під час export. Статус специфікації лишається IN_PROGRESS.

## Виправлення за review PR 11 — 2026-12-28

- Чипи товарів і пошукові значення ізольовано ID поточного користувача в storage та стані компонента. Старі ключі без власника не відновлюються.
- Статуси завантаженого пакета перевіряються окремим TanStack query через наявний list endpoint без UI pagination/search/status. Невідомі ID не завершують tracking; polling активних/очікуваних станів лишається 2/15 секунд і припиняється після відомих кінцевих статусів.
- `failed / MAPPING_EXPIRED` спричиняє reconciliation контексту замість закриття діалогу; пояснення повторного завантаження залишається до закриття користувачем.
- Додано `node --test scripts/pr-review-regressions.test.mjs`: зміна акаунтів/legacy storage/in-memory isolation, пакет за межами першої серверної сторінки, рішення для expiry та інших статусів.
- Browser/live HTTP сценарії не виконані в поточному середовищі; перевірки використовують production hooks/query logic із контрольованими відповідями.

Результат перевірок review fixes: 3/3 нових regression tests і 4/4 tests 006 passed; повний ESLint, TypeScript, Prettier та diff-check passed. Build зупинився на мережевому завантаженні Geist/Geist Mono з Google Fonts. Незалежний повторний review не виконувався.
