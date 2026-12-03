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

Send `Authorization: Bearer <accessToken>` on protected routes. Public routes: `/auth/register`, `/auth/login`, `/auth/refresh`, `/auth/forgot-password`, `/auth/reset-password`, `/auth/verify-email`, `/health*` and `/metrics`. See [AUTHENTICATION.md](AUTHENTICATION.md).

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
| `/auth` | Register, login, refresh, logout, sessions, profile, password reset, email verification | public / authenticated |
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

## Reports and async export

`GET /reports/{sales,purchases,top-products,inventory-valuation,low-stock,profit-and-loss}` return computed aggregates. `POST /reports/:report/export` (where `:report` is one of the report types) enqueues a `generate-report` job; the worker generates the report and delivers it as an email message.

## Rate limiting

The default throttle is window `THROTTLE_TTL` seconds and `THROTTLE_LIMIT` requests (defaults 60s / 120). Auth routes apply stricter limits: `register`, `login`, `forgot-password`, `reset-password`, `resend-verification` at 5/min; `refresh` and `verify-email` at 10/min. When `THROTTLE_STORAGE=redis` and Redis is unavailable the guard fails closed with HTTP 503.

## Swagger

Swagger UI is served at `/api/docs` when `ENABLE_SWAGGER=true` (default in development, disabled in production unless explicitly enabled). It documents the Bearer (`access-token`) security scheme and the `Authentication` and `Health` tags. The `/metrics` controller is excluded from Swagger.
