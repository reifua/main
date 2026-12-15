# `add-rent-worker` (MOD-4, `rent.if.ua`)

Worker для двох page-форм сайту `rent.if.ua`: **add-property** і **demo**.
Логіка адаптована з `realtyua/main/workers`, але все конкретне — інший
акаунт Cloudflare, інший домен і адреси — належить `rent.if.ua`.

> Статус: **код підготовлено, не задеплоєно**. Потрібні
> `CLOUDFLARE_API_TOKEN` / `CLOUDFLARE_ACCOUNT_ID` від акаунта зони
> `rent.if.ua` (НЕ `sparkling-union-9e0a`) і Turnstile sitekey/secret.

## Параметри

| Параметр | Значення |
| --- | --- |
| Назва Worker-а | `add-rent-worker` |
| Адреса | `add-rent-worker.<rent-if-ua-account>.workers.dev` |
| Custom Domain | немає |
| To | `info@realestate.net.ua` |
| From / Reply-To | `noreply@sent.rent.if.ua` (`sent.rent.if.ua` — Email Routing, MX + SPF) |
| Turnstile hostnames | `rent.if.ua`, `www.rent.if.ua`, `localhost` |

## Routing

| Request | Обробник | Результат |
| --- | --- | --- |
| `OPTIONS` | CORS | preflight |
| `POST /?form=demo` | `src/index.js` → `verifyTurnstile(..., 'demo')` | `{success:true}`, без листа |
| `POST multipart/form-data` | `src/add-property.js` | лист із вкладеннями |
| інше | `src/index.js` | `405 / E_METHOD` |

Маніфест для валідації: `https://www.rent.if.ua/assets/data/form-config.json`.

## Секрети й деплой

1. `cd workers/add-rent && npm install` (wrangler окремо від сайту).
2. `npx wrangler secret put TURNSTILE_SECRET_KEY` — вводить користувач, у git не потрапляє.
3. `npx wrangler deploy --dry-run`, потім `npx wrangler deploy`.
4. Smoke: `OPTIONS`, демо з `action: demo`, реальний add-property з `www.rent.if.ua`.

Не створювати зону заново й не міняти NS — зона `rent.if.ua` уже активна.
