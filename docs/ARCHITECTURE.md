# Architecture

## Repositories

Xero ERP uses two independent Git repositories:

- `backend/` — this repository (NestJS + Prisma + PostgreSQL). Published as `xero-erp-backend`.
- `../frontend/` — React/Vite SPA.

They are kept separate to preserve history and independent release cycles. The optional `web` Compose profile builds the SPA from the sibling `../frontend` directory, but the two repositories version and release independently.

## Backend modules

| Area | Modules (`src/`) |
|---|---|
| Identity & access | `auth`, `users`, `roles`, `departments` |
| Partners | `partners` (customers, suppliers) |
| Catalog | `catalog` (categories, units of measure, products) |
| Inventory | `inventory` (warehouses, stock, stock movements, adjustments) |
| Sales | `sales` (sales orders, deliveries, sales invoices, customer payments) |
| Purchasing | `purchasing` (purchase orders, goods receipts, purchase invoices, supplier payments) |
| Finance | `finance` (chart of accounts, journals, expenses) |
| Manufacturing | `manufacturing` (bills of materials, work orders) |
| HR & payroll | `hr` (employees, attendance, leave, payroll) |
| Reporting | `dashboard`, `reports` |
| Administration | `audit-logs` |
| Communication | `email` (persists messages; no SMTP transport) |
| Infrastructure | `prisma`, `redis`, `queue`, `health`, `common`, `config` |

`src/main.ts` is the only HTTP entry point. `src/worker.ts` bootstraps a **separate** BullMQ application context (`NestFactory.createApplicationContext`) that never listens on HTTP.

## Request pipeline

1. Express/Nest global prefix `/api/v1` (configurable via `API_PREFIX`), Helmet, CORS allow-list derived from `FRONTEND_URL`.
2. `RequestContextMiddleware` assigns a correlation id, sets response headers and starts request timing for HTTP metrics.
3. Global guards run in this order (registered in `src/app.module.ts`):
   1. `JwtAuthGuard` — validates the Bearer access token (skipped for `@Public()` routes).
   2. `EmailVerificationGuard` — rejects unverified users unless `@AllowUnverified()` or `@Public()`.
   3. `RbacGuard` — enforces `@Roles()` / `@Permissions()` metadata; `ADMIN`/`SUPER_ADMIN` bypass.
   4. `ThrottlerGuard` — rate limiting (`memory` or shared `redis` storage).
4. Global `ValidationPipe` with `whitelist`, `forbidNonWhitelisted` and implicit conversion.
5. Controller methods read `@TenantId()` and `@CurrentUser()` from the validated JWT and delegate to services.
6. `ResponseInterceptor` wraps successful responses as `{ success, data, meta?, timestamp, path }`.
7. `AllExceptionsFilter` maps `HttpException` and Prisma errors to safe messages; Prisma internals are never returned to clients.

## Data model

Prisma schema: `prisma/schema.prisma`. Every tenant-scoped table carries `tenantId`. `Tenant`, `User`, `Role`, `Department`, `AuditLog`, `Session` and the token tables relate to `Tenant`; the ERP domain tables (partners, catalog, inventory, sales, purchasing, finance, manufacturing, HR) are all tenant-scoped and cascade from their parent records. Money is stored as `Decimal` and JSON columns (`Tenant.settings`, `Customer.address`, `Payslip.items`, etc.) hold structured payloads.

See [DATABASE.md](DATABASE.md) for the full model and enum catalogue.

## Multi-tenancy

Tenant isolation is enforced by carrying `tenantId` from the validated JWT (`@TenantId()`) into every scoped query — never from the request body. `JwtStrategy.validate` re-reads the user, the active session row, the tenant status (`TRIAL`/`ACTIVE`) and the user's role permissions on every request, so role and session changes take effect immediately. See [MULTI_TENANCY.md](MULTI_TENANCY.md).

## Background jobs

`QueueService` (`src/queue/`) owns two BullMQ queues and a shared Redis connection:

| Queue | Job | Producer | Processor |
|---|---|---|---|
| `erp-email` | `send-email` | `EmailService.enqueue` | `EmailService.processSendEmail` |
| `erp-reports` | `generate-report` | `ReportsService.requestExport` | `ReportsService.processReport` |

The default job policy is **5 attempts** with **exponential backoff** (5s base). The worker process (`node dist/src/worker.js`) registers both processors with `WORKER_CONCURRENCY` parallel jobs.

The ERP **does not send SMTP mail**. Outbound messages are persisted to the `EmailMessage` table and logged; delivery is queued through Redis and falls back to an inline persist-and-log when the queue is unavailable, so no message is silently lost. There are no webhooks, WhatsApp, AI or push-notification gateways.

## Observability

Observability lives in `src/common/observability/`:

- `MetricsService` — dependency-free Prometheus registry (counters, gauges, histograms).
- `MetricsController` — `GET /api/v1/metrics` (excluded from Swagger, gated by `METRICS_ENABLED`).
- `JsonLoggerService` — JSON-lines logger enabled by `LOG_FORMAT=json`.
- `RequestContextMiddleware` — `x-request-id`, W3C `traceparent` → `x-trace-id`, access log and HTTP metrics.

See [OBSERVABILITY.md](OBSERVABILITY.md).

## Configuration & validation

`src/config/configuration.ts` builds the typed config tree; `src/config/env.validation.ts` is called from both `main.ts` and `worker.ts` before Nest boots and fails fast on missing/weak/misparsed settings in production. See [CONFIGURATION.md](CONFIGURATION.md).
