# Xero ERP

[![Backend CI](https://github.com/hvmdan/xero-erp-backend/actions/workflows/ci.yml/badge.svg)](https://github.com/hvmdan/xero-erp-backend/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-yellow.svg)](LICENSE)
[![Node.js >= 20](https://img.shields.io/badge/node-%3E%3D20-brightgreen.svg)](package.json)
[![NestJS 11](https://img.shields.io/badge/NestJS-11-ea2845.svg)](https://nestjs.com)

Xero ERP is a full-stack, multi-tenant ERP you host yourself. The backend is NestJS, Prisma and PostgreSQL; the frontend is React and Vite. Together they cover the day-to-day work of a product business: customers and suppliers, a product catalogue and inventory, the sales and purchasing cycles, finance and journals, manufacturing, HR and payroll, dashboards, and reporting with role-based access.

> **Name and trademark:** "Xero ERP" is a working project name. Trademark clearance is required before any public release. This project is independent and is not affiliated with, endorsed by, or connected to Xero Limited or any other software company. Do not use another company's logo or visual identity.

This repository holds the backend. The frontend lives in a sibling repository (`../frontend`), and both should be cloned side by side for local development.

## Capabilities

- JWT access and refresh sessions, email verification, password reset and account lockout; RBAC with ADMIN/MANAGER/VIEWER roles over a `resource:action` permission catalogue.
- Multi-tenant data isolation on every tenant-scoped table.
- Partners (customers and suppliers), catalog (categories, units of measure, products) and inventory (warehouses, stock, movements, adjustments).
- Sales cycle: orders, deliveries, invoices and customer payments.
- Purchasing cycle: purchase orders, goods receipts, bills and supplier payments.
- Finance: chart of accounts, journal entries and expenses.
- Manufacturing: bills of materials and work orders.
- HR: employees, attendance, leave requests, payroll runs and payslips.
- Reports (sales, purchases, top products, inventory valuation, low stock, profit and loss) with asynchronous export through the job queue.
- AI copilot (grounded natural-language Q&A over live metrics; offline heuristic engine by default, optional OpenAI-compatible provider) and demand/inventory forecasting (trend + seasonality, reorder recommendations).
- Real-time in-app notifications over Server-Sent Events, and transactional email through SMTP (with a persisted, logged fallback when SMTP is disabled).
- Attachments and document management: local-disk uploads with generated PDF documents.
- Global search across partners, catalog, orders and people, plus a command palette in the web UI.
- Developer platform: scoped API keys, HMAC-signed webhooks with delivery logs, and CSV import/export.
- Enterprise administration: multi-company (multi-entity) records, multi-currency with exchange rates and conversion, and two-factor authentication (TOTP).
- Internationalisation (English and Spanish) in the web UI.
- A background job worker, Redis read-caching and BullMQ queues, and PostgreSQL persistence.
- Liveness and readiness health probes, Prometheus metrics and per-request correlation ids.

## Screenshots

Captured from a local run of the app against the seeded demo data; no real records are shown. Sources are stored in [`docs/screenshots/`](docs/screenshots/).

### Sign in

![Sign in screen](docs/screenshots/login.jpg)

### Dashboard

![Dashboard](docs/screenshots/dashboard.jpg)

### Sales orders

![Sales orders](docs/screenshots/sales-orders.jpg)

### Inventory and stock

![Inventory and stock](docs/screenshots/inventory.jpg)

### Finance / journals

![Finance and journals](docs/screenshots/finance.jpg)

### Reports

![Reports](docs/screenshots/reports.jpg)

## Stack

| Layer | Technology |
|---|---|
| Backend | NestJS 11, TypeScript, Prisma 5, PostgreSQL 16, Redis 6.2+, BullMQ, JWT/Passport, Swagger |
| Frontend | React 18, TypeScript, Vite 6, Tailwind CSS, React Router, TanStack Query, React Hook Form/Zod |
| Tests | Jest, Supertest, Vitest (frontend) |

## Architecture overview

```text
Browser (React SPA, memory-only access token)
  -> REST /api/v1 (NestJS, global guards: JWT -> email verification -> RBAC -> throttle)
      -> Prisma -> PostgreSQL (tenant-scoped rows)
      -> Redis cache + BullMQ queues -> separate worker process
```

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for module boundaries and [docs/MULTI_TENANCY.md](docs/MULTI_TENANCY.md) for isolation rules.

## Prerequisites

- Node.js **20 or newer** and npm **10 or newer** (`engines` is enforced by npm).
- PostgreSQL 16 or newer.
- Redis **6.2 or newer** (a BullMQ requirement).
- Git.

Docker is optional. `docker compose up` starts PostgreSQL, Redis, migrations, the API and the worker. `docker compose --profile web up` also builds and serves the frontend on port 8080.

## Quick start (native)

```bash
npm ci
cp .env.example .env
# Edit .env: set secrets, DATABASE_URL and FRONTEND_URL
npm run prisma:generate
npm run prisma:migrate:deploy
# Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD in .env first
npm run prisma:seed
```

In two terminals:

```bash
npm run start:dev        # API: http://localhost:3001/api/v1 ; docs: /api/docs
npm run start:worker:dev # BullMQ worker
```

Clone and start the frontend alongside this repository:

```bash
cd ../frontend
npm ci
cp .env.example .env
npm run dev              # http://localhost:5174
```

Full cross-platform instructions: [docs/INSTALLATION.md](docs/INSTALLATION.md). Configuration reference: [docs/CONFIGURATION.md](docs/CONFIGURATION.md).

## Initial administrator

Set `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` in `.env` before running `npm run prisma:seed`. The seed creates the demo tenant, the ADMIN/ACCOUNTANT/VIEWER roles, a starter chart of accounts, a main warehouse, units of measure and the administrator account. Re-running the seed resets the administrator password, so do not run it against a database you want to keep. Do not use the local development defaults outside an isolated local environment.

## Tests

```bash
npm test -- --runInBand
npm run build
npx prisma validate
RUN_E2E=true npm run test:e2e   # needs live PostgreSQL + Redis
```

In PowerShell use `$env:RUN_E2E='true'; npm run test:e2e`.

CI (`.github/workflows/ci.yml`) runs on every push and pull request against live `postgres:16` and `redis:7` service containers: a committed-secret scan, build, Prisma validation, unit tests, `prisma migrate deploy`, the E2E suite and a database restore drill. That means the schema, migrations and a real Postgres/Redis round-trip are checked on every change. A separate `security.yml` workflow runs CodeQL static analysis and a Trivy container-image scan, and `.github/dependabot.yml` keeps npm, Docker and Actions dependencies current.

## Maintenance scripts

```bash
npm run secret-scan      # scan git-tracked files for committed secrets
npm run db:backup        # pg_dump the configured database (custom format)
npm run db:restore -- <dump-file>  # restore a dump into the configured database
npm run db:drill         # end-to-end backup + restore into a throwaway database
```

`secret-scan` fails the build on a suspected credential and supports `// secret-scan:allow` line markers for test fixtures. The `db:*` scripts wrap `pg_dump`/`pg_restore`/`psql` via `DATABASE_URL` and are documented in [docs/BACKUP_RESTORE.md](docs/BACKUP_RESTORE.md) — the PostgreSQL client must match the server major version.

## Health, metrics and logging

- `GET /api/v1/health/live`: liveness probe; does not check dependencies.
- `GET /api/v1/health`: readiness probe; returns `503` when PostgreSQL or Redis is unavailable.
- `GET /api/v1/metrics`: Prometheus text exposition (request counters and histograms, BullMQ queue depth and failures, process metrics). Excluded from Swagger; expose it only to your monitoring system. Set `METRICS_ENABLED=false` to disable, and set `METRICS_AUTH_TOKEN` to require `Authorization: Bearer <token>` on the scrape.
- Every response carries an `x-request-id` header (an inbound value is honoured). An inbound W3C `traceparent` is honoured and reflected as `x-trace-id`.
- Structured logging: JSON lines in production (the default), human-readable text in development. Override with `LOG_FORMAT=json|text`.

Swagger UI at `/api/docs` is enabled in development and disabled in production unless `ENABLE_SWAGGER=true`. See [docs/OBSERVABILITY.md](docs/OBSERVABILITY.md) for the full metric list and the shipped alerting/dashboard artefacts under [`deploy/observability/`](deploy/observability/) (`prometheus.yml`, `alerts.yml`, `grafana-dashboard.json`).

## Documentation

- [Installation](docs/INSTALLATION.md)
- [Configuration](docs/CONFIGURATION.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Database](docs/DATABASE.md)
- [API](docs/API.md)
- [Authentication](docs/AUTHENTICATION.md)
- [Multi-tenancy](docs/MULTI_TENANCY.md)
- [Permissions](docs/PERMISSIONS.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Observability](docs/OBSERVABILITY.md)
- [Release process](docs/RELEASING.md)
- [Backup and restore](docs/BACKUP_RESTORE.md)
- [Troubleshooting](docs/TROUBLESHOOTING.md)
- [Administration guide](docs/ADMINISTRATION.md)
- [Support](SUPPORT.md)
- [Changelog](CHANGELOG.md)
- [Contributing](CONTRIBUTING.md)
- [Code of conduct](CODE_OF_CONDUCT.md)
- [Security policy](SECURITY.md)

## Known limitations

- Email delivery needs a reachable SMTP server. When `SMTP_ENABLED=false` (the local and CI default) messages are persisted to `EmailMessage` and logged instead of sent. Transactional email itself (verification, password reset, notifications) is implemented; two-factor authentication (TOTP) is implemented with enrolment and verification endpoints.
- The AI copilot defaults to a dependency-free heuristic engine; the OpenAI-compatible provider requires `AI_API_KEY` and is not exercised in CI (its request path is unit-tested against a mocked endpoint).
- File storage supports the local filesystem (`STORAGE_DRIVER=local`, default) and S3-compatible object storage (`STORAGE_DRIVER=s3`; AWS S3, MinIO, R2, …). Local storage is node-local, so use S3 when running more than one API replica.
- Redis 6.2+ compatibility is exercised in CI against `redis:7`; verify against your own Redis deployment.
- Background queue workers act as tenant-wide system actors when processing jobs.
- Section 19 of the production-readiness checklist (expand/contract migrations and a tested rollback plan) and the 🔎 items that need professional review (accounting/tax validation, security review, load testing) are not closed by this repository alone.

## Security and license

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md). Do not open public issues for security reports.

Licensed under the MIT License; see [LICENSE](LICENSE). Copyright (c) 2026 hvmdan1. Third-party dependencies remain subject to their own licenses, and this project does not grant rights to third-party trademarks.
