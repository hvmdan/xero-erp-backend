# API

## Base URL and conventions

REST prefix: `/api/v1` (configurable via `API_PREFIX`). Swagger UI: `/api/docs`. The API listens on port `3001` by default.

### Success envelope

`ResponseInterceptor` wraps every successful response:

```json
{
  "success": true,
  "data": {},
  "meta": {},
  "timestamp": "2026-12-03T10:00:00.000Z",
  "path": "/api/v1/customers"
}
```

`meta` is present only for paginated list endpoints. `data` is the response payload (an array for lists).

### Error envelope

`AllExceptionsFilter` returns:

```json
{
  "success": false,
  "statusCode": 400,
  "message": "Validation failed",
  "error": "BadRequest",
  "path": "/api/v1/customers",
  "timestamp": "2026-12-03T10:00:00.000Z"
}
```

`details` is added when available (for example Prisma error meta in development). Prisma `P2002` (conflict), `P2025` (not found), `P2003` and `P2014` (bad relation) are mapped to safe messages; internal Prisma details are never exposed outside development.

## Authentication

Send `Authorization: Bearer <accessToken>` on protected routes. Public routes: `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`, `/auth/2fa/verify`, `/health*` and `/metrics`. See [AUTHENTICATION.md](AUTHENTICATION.md).

When two-factor authentication is enabled for an account, `POST /auth/login` returns a `twoFactorRequired` challenge instead of tokens; complete it with `POST /auth/2fa/verify`. Enrolment and management use `GET /auth/2fa/status`, `POST /auth/2fa/setup`, `POST /auth/2fa/enable` (confirm a TOTP code) and `POST /auth/2fa/disable`.

## Pagination

List endpoints accept the shared `PaginationQueryDto` query parameters:

| Parameter | Default | Notes |
|---|---|---|
| `page` | `1` | Integer ≥ 1. |
| `limit` | `20` | Integer 1–100. |
| `sortBy` | endpoint-specific | Whitelisted per endpoint. |
| `sortOrder` | `desc` | `asc` or `desc`. |
| `search` | — | Free-text term where supported. |

List responses set `meta`:

```json
{
  "meta": { "total": 42, "page": 1, "limit": 20, "totalPages": 3, "hasNext": true, "hasPrevious": false }
}
```

Module-specific filter DTOs extend this base.

## Endpoint groups

| Prefix | Purpose | Permission |
|---|---|---|
| `/auth` | Register, login, refresh, logout, sessions, profile, password reset, email verification, two-factor authentication | public / authenticated |
| `/users` | Tenant user administration, self profile (`/users/me`) | `users:*` (self routes are unverified-allowed) |
| `/roles` | Roles and the permission catalogue (`/roles/permissions`) | `roles:read` / `roles:write` |
| `/departments` | Department tree management | `departments:*` |
| `/customers`, `/suppliers` | Business partners | `customers:*` / `suppliers:*` |
| `/categories`, `/units`, `/products` | Catalog | `categories:*` / `units:*` / `products:*` |
| `/warehouses`, `/stock`, `/inventory-adjustments` | Inventory | `warehouses:*` / `inventory:*` |
| `/sales-orders`, `/deliveries`, `/sales-invoices`, `/customer-payments` | Sales lifecycle | `sales-orders:*` / `deliveries:*` / `invoices:*` / `payments:*` |
| `/purchase-orders`, `/goods-receipts`, `/purchase-invoices`, `/supplier-payments` | Purchasing lifecycle | `purchase-orders:*` / `goods-receipts:*` / `purchase-invoices:*` / `supplier-payments:*` |
| `/accounts`, `/journals`, `/expenses` | Finance | `accounts:*` / `journals:*` / `expenses:*` |
| `/boms`, `/work-orders` | Manufacturing | `boms:*` / `work-orders:*` |
| `/employees`, `/attendance`, `/leave`, `/payroll-runs` | HR & payroll | `employees:*` / `attendance:*` / `leave:*` / `payroll:*` |
| `/dashboard` | Operational KPIs, receivables/payables, recent activity | authenticated |
| `/reports` | Sales, purchases, top products, inventory valuation, low stock, P&L, async export | `reports:read` |
| `/audit-logs` | Tenant-scoped audit trail | `audit:read` |
| `/notifications` | In-app notification centre and real-time SSE stream (`/notifications/stream`) | authenticated |
| `/attachments` | File uploads attached to entities | `attachments:read` / `attachments:write` / `attachments:delete` |
| `/documents` | Generated PDF documents for sales invoices and purchase orders | `invoices:read` / `purchase-orders:read` |
| `/search` | Cross-entity global search | authenticated |
| `/api-keys` | Scoped API keys for machine clients | `api-keys:*` |
| `/webhooks` | Webhook endpoints, event catalogue and delivery log | `webhooks:*` |
| `/import-export` | CSV templates, export and import | entity `:read` / `:write` |
| `/companies` | Multi-entity company records | `companies:*` |
| `/currencies` | Currencies, exchange rates and conversion | `currencies:*` |
| `/ai` | AI copilot chat/insights and demand/inventory forecasting | `ai:read` / `ai:write` |
| `/health` | Liveness and readiness probes | public |
| `/metrics` | Prometheus scrape endpoint | public (restrict at the network layer) |

Permissions are declared with `@Permissions('resource:action')` and enforced globally by `RbacGuard`. See [PERMISSIONS.md](PERMISSIONS.md).

## State-changing actions

Lifecycle transitions are explicit `POST` actions rather than free-form `PATCH`es:

- Sales: `POST /sales-orders/:id/confirm`, `POST /sales-orders/:id/cancel`, `POST /deliveries/:id/post` (issues stock), `POST /sales-invoices/:id/void`.
- Purchasing: `POST /purchase-orders/:id/confirm`, `POST /purchase-orders/:id/cancel`, `POST /goods-receipts/:id/post` (receives stock), `POST /purchase-invoices/:id/void`.
- Finance: `POST /journals/:id/post`, `POST /journals/:id/void`; expenses `submit`/`approve`/`reject`/`pay`.
- Manufacturing: work orders `release`/`start`/`complete`/`cancel`.
- HR: leave `approve`/`reject`; payroll runs `generate`/`approve`/`pay`.
- Two-factor: `POST /auth/2fa/setup`, `POST /auth/2fa/enable`, `POST /auth/2fa/disable`, `POST /auth/2fa/verify`.
- Notifications: `POST /notifications/:id/read`, `POST /notifications/read-all`.
- Developer platform: `POST /api-keys/:id/revoke`, `POST /webhooks/:id/rotate`, `POST /webhooks/:id/test`.
- Administration: `POST /companies/:id/default` (promote the tenant default company).

## Reports and async export

`GET /reports/{sales,purchases,top-products,inventory-valuation,low-stock,profit-and-loss}` return computed aggregates. `POST /reports/:report/export` (where `:report` is one of the report types) enqueues a `generate-report` job; the worker generates the report and delivers it as an email message.

## Files, documents and search

- `POST /attachments` (multipart `file` plus `entityType` and `entityId`) stores a file; `GET /attachments?entityType=&entityId=` lists, `GET /attachments/:id/download` streams and `DELETE /attachments/:id` removes it. Files are written to the configured storage backend — the local root (`STORAGE_LOCAL_PATH`) or the S3 bucket (`STORAGE_DRIVER=s3`).
- `GET /documents/sales-invoices/:id/pdf` and `GET /documents/purchase-orders/:id/pdf` return generated PDFs. Binary and file responses (downloads, PDFs, CSV exports) bypass the JSON envelope.
- `GET /search?q=` performs a cross-entity search, scoped to the caller's permissions.

## Developer platform

- **API keys:** `POST /api-keys` returns the secret once; `GET /api-keys` lists keys and `POST /api-keys/:id/revoke` / `DELETE /api-keys/:id` revoke or delete them. Machine clients authenticate with the `x-api-key` header.
- **Webhooks:** `GET /webhooks/events` lists the event catalogue; endpoints are managed with `POST`, `PATCH` and `DELETE /webhooks` and `POST /webhooks/:id/rotate`; `POST /webhooks/:id/test` sends a test delivery and `GET /webhooks/deliveries` lists recent deliveries. Payloads are HMAC-SHA256 signed.
- **Import/export:** `GET /import-export/entities`, `GET /import-export/:entity/template`, `GET /import-export/:entity/export` (CSV download) and `POST /import-export/:entity/import` (CSV upload).

## Enterprise administration

- **Multi-company (multi-entity):** `/companies` CRUD, with `POST /companies/:id/default` to promote the tenant default company.
- **Multi-currency:** `/currencies` and `/currencies/exchange-rates` CRUD, plus `GET /currencies/convert` for conversion at the latest rate.

## AI copilot and forecasting

- `POST /ai/chat` answers natural-language questions grounded in live tenant metrics; conversations are listed and fetched via `GET /ai/conversations` and `GET /ai/conversations/:id`, and removed with `DELETE /ai/conversations/:id`.
- `GET /ai/insights` returns the business snapshot and auto-generated insights.
- `GET /ai/forecast/demand` and `GET /ai/forecast/inventory` return demand forecasts (trend and seasonality) and reorder recommendations.

## Rate limiting

The default throttle is window `THROTTLE_TTL` seconds and `THROTTLE_LIMIT` requests (defaults 60s / 120). Auth routes apply stricter limits: `register`, `login`, `forgot-password`, `reset-password`, `resend-verification` at 5/min; `refresh` and `verify-email` at 10/min. When `THROTTLE_STORAGE=redis` and Redis is unavailable the guard fails closed with HTTP 503.

## Swagger

Swagger UI is served at `/api/docs` when `ENABLE_SWAGGER=true` (default in development, disabled in production unless explicitly enabled). It documents the Bearer (`access-token`) security scheme and the `Authentication` and `Health` tags. The `/metrics` controller is excluded from Swagger.
