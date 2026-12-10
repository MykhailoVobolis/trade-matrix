# Access-токен у пам’яті та відновлення через refresh-cookie

## Метадані

| Поле                   | Значення                                         |
| ---------------------- | ------------------------------------------------ |
| ID                     | 003                                              |
| Статус                 | IN_PROGRESS (approved by user on 2026-12-10)     |
| Створено               | 2026-12-10                                       |
| Оновлено               | 2026-12-10                                       |
| Режим                  | SPECIFICATION                                    |
| Гілка                  | `feature/admin-access-management`                |
| Пов’язана специфікація | `docs/specs/001-admin-access-management/spec.md` |

## 1. Мета

Прибрати довготривале збереження access-токена у браузерному сховищі. Після перезавантаження або відкриття нової вкладки frontend отримує новий access-токен через наявну refresh-cookie та `POST /api/auth/refresh`. Зберегти email/password, підтвердження email, 2FA, Google OAuth, автоматичний refresh і контроль доступу.

Це зменшує можливість викрасти збережений access-токен із `localStorage`. Зміна не усуває XSS: скрипт, що вже виконується в origin застосунку, може виконувати запити від імені користувача.

## 2. Поточна поведінка

- `src/lib/auth/auth-session-store.ts` використовує Zustand persist (`tm-auth-session` у `localStorage`) для `accessToken`, `currentUser` та `pendingVerification`. `isAuthenticated` і bootstrap status не зберігаються.
- `src/components/auth/auth-state-bootstrap.tsx` гідратує auth, recovery та 2FA stores, після чого запускає bootstrap. На OAuth error redirect `/app/sign-in?error=...&message=...` refresh пропускається.
- Bootstrap пробує refresh лише за наявності збережених `accessToken` і `currentUser`. PrivateRouteGuard додатково пробує cookie restore, якщо bootstrap не авторизував користувача.
- `src/lib/api/http-client.ts` надсилає cookie через `credentials: "include"`, додає access-токен у `Authorization: Bearer`, виконує refresh і один повтор запиту після 401. Одночасні автоматичні refresh у межах вкладки вже об’єднуються за auth generation.
- `src/lib/auth/auth-session-sync.ts` відхиляє застарілі відповіді в межах вкладки; між вкладками токени не передає.
- Recovery і pending 2FA мають окремі `sessionStorage` stores. Це інші credential types; їх перенесення не входить у задачу.

## 3. Очікувана поведінка

Access-токен і підтверджений профіль користувача існують лише в пам’яті поточної вкладки. Після reload bootstrap отримує їх від backend через refresh-cookie; відсутність `localStorage` auth identity не є ознакою завершеної серверної сесії.

OAuth success повертається на `/app`, де bootstrap відновлює сесію. OAuth denial повертається на `/app/sign-in` із кодом і повідомленням; ця сторінка показує повідомлення та не робить refresh. Вкладка з такою помилкою не очищає auth identity або токени інших вкладок, оскільки вони більше не зберігаються спільно.

## 4. Вимоги

### Функціональні вимоги

| ID    | Вимога                                                                                                                                                                                                                         |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| FR-01 | Не записувати access-токени до `localStorage`, `sessionStorage`, frontend cookies, URL або інших persistent browser stores. Залишити access-токен у наявному Zustand store в пам’яті.                                          |
| FR-02 | `currentUser` також залишається у пам’яті та заповнюється з актуальної відповіді login/verification/2FA/refresh. Persisted identity не є джерелом авторизації.                                                                 |
| FR-03 | Мігрувати старий `tm-auth-session`: не гідратувати legacy `accessToken`/`currentUser`, видалити ці поля зі збереженого запису. Зберегти лише валідний `pendingVerification`, потрібний для reload email verification.          |
| FR-04 | Після початкової гідратації виконати одну спробу refresh-cookie bootstrap без вимоги попереднього access-токена. Public/private guards очікують її завершення.                                                                 |
| FR-05 | Не виконувати refresh на OAuth error redirect `/app/sign-in` з `error` або `message`. Зберегти наявне відображення повідомлення з URL за рішенням користувача.                                                                 |
| FR-06 | Зберегти pending email verification, recovery та 2FA після reload. Cookie bootstrap не повинен підмінити активний незавершений auth flow старою серверною сесією.                                                              |
| FR-07 | Login, email verification і завершення 2FA встановлюють токен у пам’яті; Google success на `/app` працює без frontend OAuth marker або проміжного маршруту.                                                                    |
| FR-08 | Автоматичний refresh після 401 надалі оновлює токен у пам’яті та повторює запит щонайбільше один раз. Застаріла відповідь після logout, зміни акаунта або auth generation не відновлює сесію.                                  |
| FR-09 | Logout очищає auth state поточної вкладки й викликає наявний backend logout. Після відхилення refresh-cookie користувач залишається неавторизованим; PrivateRouteGuard не запускає негайну другу спробу того самого bootstrap. |
| FR-10 | `ACCOUNT_BLOCKED`/`ACCESS_EXPIRED` із refresh або protected request очищають поточну auth state й зберігають повідомлення для sign-in. Відсутність cookie/401 завершує bootstrap без нескінченного loader чи retry loop.       |

### Нефункціональні вимоги

| ID     | Вимога                                                                                                                                                                                                                                                                                      |
| ------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| NFR-01 | Backend залишається джерелом істини для сесії, ролі та доступу. Наявність профілю в пам’яті не замінює серверну перевірку запитів.                                                                                                                                                          |
| NFR-02 | Використати чинні store, HTTP client, guards та auth generation; не додавати auth library, нову залежність або новий frontend/backend callback маршрут.                                                                                                                                     |
| NFR-03 | Не дублювати refresh-запити в межах вкладки під час bootstrap, Strict Mode, guard mount або паралельних 401. Серіалізувати refresh між вкладками того самого origin, щоб не змагатися за rotation однієї cookie. Помилка мережі не авторизує користувача і не запускає нескінченні повтори. |
| NFR-04 | Не передавати access-токен між вкладками через `localStorage`, BroadcastChannel або інші канали. Кожна вкладка отримує токен через backend cookie endpoint.                                                                                                                                 |
| NFR-05 | Відсутність доступу до browser storage не призводить до імпорту legacy token або падіння bootstrap; session recovery не залежить від успішного persistent storage.                                                                                                                          |

## 5. Межі задачі

У задачі: auth-session persistence migration, bootstrap і guards, узгодження всіх refresh запитів для cookie rotation, регресійна перевірка існуючих auth flows.

Поза задачею: зміни backend, атрибутів/строку/ротації refresh-cookie, заміна Bearer auth на BFF/cookie-only API, переробка pending recovery/2FA credential storage, нова синхронізація login/logout між вкладками, зміна текстів OAuth повідомлень, commit/push без окремого запиту.

## 6. Технічне рішення

### 6.1. Збереження та міграція

Зберегти Zustand persist для `pendingVerification`, обмеживши partialize явним списком дозволених полів. Підвищити версію persisted schema та реалізувати міграцію старого запису. Гідратація повинна переносити лише дозволені поля: одного partialize недостатньо, оскільки старий JSON може бути прочитаний і merged до першого наступного запису.

До запуску bootstrap legacy credentials мають бути відкинуті та прибрані зі збереженого JSON. Не читати старий токен для refresh, не передавати його в auth-session-sync і не використовувати як fallback. Очищення legacy storage не викликає backend logout і не видаляє refresh-cookie. Якщо browser storage недоступний, завершити bootstrap через cookie, а email verification відновлювати лише за доступним контекстом.

### 6.2. Bootstrap та маршрути

`AuthStateBootstrap` спочатку завершує гідратацію pending stores, потім обирає bootstrap policy. На звичайному початковому відкритті застосунку отримати сесію через refresh-cookie. Для OAuth denial завершити bootstrap як unauthenticated без HTTP refresh.

Перед cookie restore врахувати активний pending flow на відповідному маршруті: email verification (`/app/verify-code` з pendingVerification), 2FA (`/app/two-fa` з pending challenge або поточними Google 2FA callback parameters), recovery routes з чинним recovery context. На цих маршрутах відновити їхній контекст та завершити auth bootstrap без opportunistic refresh, який міг би перенаправити на `/app` під попереднім акаунтом. Захищені setup/change-password маршрути відновлюють звичайну сесію.

Узгодити `bootstrapSession`/`restoreSessionFromRefresh`, щоб bootstrap був єдиним початковим cookie restore, а guards очікували готовий результат. При невдалому початковому refresh PrivateRouteGuard переходить до sign-in, а не робить другий refresh відразу. Зберегти захист від повторного mount і від застарілої auth generation.

### 6.3. Наявні API-запити

API контракт не змінюється: `/api/auth/refresh` з cookie повертає `accessToken` та `user`; API-запити використовують `Authorization: Bearer`. Feature components продовжують читати access-токен із store. Автоматичний refresh записує відповідь лише в пам’ять. Не змінювати query keys/feature API без потреби для цієї міграції.

Перевірити обидва шляхи refresh (bootstrap та автоматичний 401) на однакову обробку block/expiry, auth generation і запобігання дублюванню. Не додавати нові повтори, що приховують відмови backend.

Backend source підтверджує refresh-cookie для всіх authenticated flows: `trade-matrix-api/src/auth/auth.controller.ts:130` (email verification), `:258` (password login без pending 2FA), `:292` (2FA completion), `:452` (Google success). Pending 2FA отримує окрему cookie; повна refresh session з’являється після успішного другого фактора. Controller задає refresh-cookie як HttpOnly/Secure/SameSite=None з path `/api/auth`; фактичне прийняття cookie браузером перевіряється під час інтеграції.

Backend `auth.service.ts:798` та `:934` перевіряє поточний refresh hash і виконує rotation через compare/update; програш конкурентної rotation повертає 401 (`:963`). Отже, обидва frontend шляхи refresh повинні використовувати одну мінімальну координацію: in-flight promise у вкладці та same-origin browser lock між вкладками (Web Locks API), із перевіркою auth generation після очікування lock. Запит відправляється всередині lock, щоб браузер узяв актуальну cookie. Access-токен і user data через lock/канали не передаються. Для цільового браузера без Web Locks не запускати непомітно небезпечну конкурентну rotation; сумісність потребує явного рішення до релізу (backend concurrency support або погоджений frontend fallback).

### 6.4. Стандарти й джерела

Обов’язкові: repository AGENTS.md, чинний backend контракт і підтверджені вимоги користувача. Local RAG основного агента повернув `Development standart.md`, chunks 2134 (server-validated cookie session management у контексті Better Auth) і 2955 (JWT із refresh token або session-based auth). Ці уривки не вимагають переходу на Better Auth і не підтверджують backend rotation guarantees. Використано локальні Next.js 16.3.1 guides `01-app/02-guides/authentication.md` та `01-app/01-getting-started/05-server-and-client-components.md`, прочитані основним агентом. Для серіалізації між вкладками пропонується Web Locks API: [MDN описує його як механізм блокувань між вкладками/worker одного origin](https://developer.mozilla.org/en-US/docs/Web/API/Web_Locks_API); API потребує secure context, що слід перевірити для цільових середовищ. Нові framework APIs чи залежності не потрібні.

## 7. План реалізації

1. Погодити специфікацію; позначити APPROVED/IN_PROGRESS перед application changes.
2. Змінити persistence schema, міграцію та hydration allowlist; зберегти pending verification.
3. Перевести bootstrap на refresh-cookie без persisted identity та узгодити винятки OAuth denial/pending flows.
4. Прибрати повторну початкову restore-спробу guard; узгодити bootstrap та 401 refresh через одну координацію всередині вкладки й між вкладками; перевірити expiry/generation.
5. Виконати статичні перевірки та цільові регресійні сценарії; записати фактичні результати й обмеження.

## 8. Критерії приймання

| ID    | Перевірка                                                                                                                                                                                                                      | Вимоги           |
| ----- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ---------------- |
| AC-01 | Після login, verification, 2FA, refresh і logout у persistent browser stores немає access-токена; `currentUser` не збережений у `tm-auth-session`.                                                                             | FR-01–02         |
| AC-02 | Старий JSON із accessToken/currentUser/pendingVerification мігрує без імпорту токена/профілю; pendingVerification зберігається, legacy credentials вилучені. Відсутній/пошкоджений/недоступний storage не падає.               | FR-03, NFR-05    |
| AC-03 | Reload `/app`, пряме відкриття приватного deep link та нова вкладка з чинною cookie відновлюють сесію без localStorage identity. До завершення запиту захищений UI не відображається.                                          | FR-04, NFR-01    |
| AC-04 | Без cookie або з expired/revoked cookie bootstrap завершується, приватний маршрут переходить на sign-in; на одне початкове відкриття немає другого guard refresh.                                                              | FR-09, NFR-03    |
| AC-05 | OAuth denial з кожним узгодженим кодом показує повідомлення; Network не містить refresh-запиту для цього landing. Інша відкрита вкладка не втрачає токен у пам’яті від цієї події.                                             | FR-05, NFR-04    |
| AC-06 | Email/password login, підтвердження email, email/TOTP 2FA і Google success працюють; reload активного verification/2FA/recovery flow зберігає цей flow.                                                                        | FR-06–07         |
| AC-07 | Паралельні 401 у вкладці роблять одну автоматичну refresh-спробу; запити повторюються щонайбільше один раз; stale response після logout/new login не відновлює старий акаунт.                                                  | FR-08, NFR-03    |
| AC-08 | Block/expiry на bootstrap і protected requests очищають поточну сесію та показують причину на sign-in.                                                                                                                         | FR-10            |
| AC-09 | Одночасний reload двох вкладок і паралельний 401 refresh не конкурують за стару cookie: запити серіалізовані, обидві вкладки отримують власний токен у пам’яті. Сумісність браузерів без Web Locks має явне рішення до релізу. | FR-04, NFR-03–04 |

## 9. Перевірка та валідація

Релевантний ESLint, `pnpm exec tsc --noEmit`, `git diff --check` та production build. У проєкті немає test script/runner: не додавати framework заради цієї зміни. Регресійні сценарії AC-01–09 виконати вручну або наявним дозволеним інструментом на контрольованих акаунтах і backend. Не позначати невиконані сценарії успішними.

## 10. Ризики, припущення та питання

- Видачу cookie для всіх authenticated flows підтверджено read-only аналізом backend controller; cookie attributes підтверджено у `setRefreshTokenCookie`. Фактичне прийняття cookie, CORS і deployed backend version потребують інтеграційної перевірки.
- Кожна нова вкладка/reload потребує refresh-запиту. До відповіді є очікування; network failure завершується unauthenticated state, без offline доступу до старого профілю.
- Refresh-cookie спільна між вкладками. Backend compare/update rotation підтверджує race із 401 для одного запиту. Серіалізація повинна охопити bootstrap і автоматичний 401 refresh; інакше міграція створює регресію під час відкриття кількох вкладок. Підтримка Web Locks цільовими браузерами є припущенням, яке слід перевірити до завершення AC-09; якщо вона відсутня, потрібне окреме рішення, а не непомітний unsafe fallback.
- Видалення persisted access-токена не вирішує всі проблеми XSS. HttpOnly cookie та серверні перевірки залишаються частиною backend відповідальності.
- Відкриті до deployment вкладки старої версії можуть ще тримати чи записати legacy state; новий frontend завжди ігнорує такі credentials та мігрує їх після reload. Негайне відкликання вже виданих токенів поза задачею.
- Новий механізм негайного міжвкладкового logout не додається: backend визначає чинність сесії, інші вкладки дізнаються про відкликання через наявні API/refresh відповіді.
- Блокувальних питань щодо наявності cookie немає. Для запропонованого підходу припускається підтримка Web Locks цільовими браузерами; несумісність блокує реліз до узгодження fallback або backend concurrency support.

## 11. Чекліст реалізації

- [x] Користувач погодив цю специфікацію 2026-12-10.
- [x] Access-токен і currentUser вилучені з persistence; legacy schema мігрує через allowlist.
- [x] Bootstrap відновлює сесію через cookie без збереженого токена.
- [x] OAuth errors, активні pending flows і Google 2FA callback із `method` пропускають звичайний refresh.
- [x] Guards не дублюють початковий refresh; bootstrap та 401 refresh узгоджені між вкладками; stale responses не відновлюють сесію або не повторюють запит від іншого користувача.
- [x] Block/expiry, logout і автоматичний 401 refresh обробляються оновленим кодом.
- [x] Недоступне browser storage не зриває гідратацію та cookie bootstrap.
- [x] Порожня остання сторінка Allowlist після приховування admin-запису прибирається з пагінації.
- [x] Статичні перевірки після виправлень виконані; результати записані.
- [ ] Цільові регресійні сценарії AC-01–09 перевірені в браузері з backend.

## 12. Результати валідації

Після код-рев’ю виправлено перевірку власника access-токена перед прийняттям refresh-відповіді та повтором запиту, обробку Google 2FA callback і скасованого bootstrap, безпечну гідратацію/запис auth stores при недоступному browser storage, а також кількість сторінок Allowlist після приховування admin-запису. Успішно пройшли цільовий ESLint, `pnpm exec tsc --noEmit`, Prettier для змінених файлів, `git diff --check` і `pnpm exec next build --webpack`. Автоматизованого test runner у проєкті немає. Браузерні сценарії AC-01–09 із контрольованим акаунтом і backend ще потрібно пройти; тому статус залишається `IN_PROGRESS`, а не `COMPLETE`.
