# Troubleshooting

## Readiness is 503

`/api/v1/health` checks PostgreSQL **and** Redis and reports which dependency is down. `/api/v1/health/live` confirms the process itself is alive. Start PostgreSQL/Redis or fix `DATABASE_URL`/`REDIS_*`.

## Redis is not running

- The API boots without Redis (the connection is optional at startup), but Queues, the shared throttler store and `erp_queue_jobs` metrics need it.
- Enqueueing a job while Redis is down throws `ServiceUnavailableException` ("Redis queue is unavailable"). The email path degrades gracefully: `EmailService` falls back to an inline persist-and-log when the queue is not ready.
- With `THROTTLE_STORAGE=redis` and Redis unavailable the throttler **fails closed with HTTP 503** — start Redis or switch to `memory` for local development.
- BullMQ requires Redis 6.2+. Use the Compose `redis:7-alpine` service or a local Redis 6.2+ install; Redis 5 is not a supported target.

## Prisma client errors after install

Run `npm run prisma:generate`, then `npm run prisma:migrate:deploy`. `npx prisma validate` confirms the schema and `npx prisma migrate status` shows applied vs pending migrations. Confirm `DATABASE_URL` points at the intended database.

## Prisma migration drift

Symptoms: `prisma migrate` complains about a drifted database, or `migrate deploy` fails because the migrations table does not match the schema.

1. Inspect: `npx prisma migrate status`.
2. For a disposable local database, the fastest reset is to drop and recreate the schema/database, then `npm run prisma:migrate:deploy`.
3. For a shared database, **do not** reset. Reconcile by creating a new migration (`npm run prisma:migrate`) against the current schema and review the SQL before applying.
4. Never edit an already-applied migration in `prisma/migrations/`.

## Port conflicts

| Port | Used by |
|---|---|
| `3001` | API (`PORT`) and the `app` Compose service |
| `5174` | Frontend dev server (Vite) |
| `5433` | PostgreSQL host port (`DB_PORT`), mapped to container `5432` |
| `6379` | Redis (`REDIS_PORT`) |
| `8080` | Frontend `web` Compose profile (`WEB_PORT`) |

If a port is taken, change the corresponding variable in `.env` (`PORT`, `DB_PORT`, `REDIS_PORT`, `WEB_PORT`) and restart. On Windows, find the owner with `Get-NetTCPConnection -LocalPort 3001` / `netstat -ano | findstr :3001`.

## Requests return 429

The default throttle is `THROTTLE_LIMIT` requests per `THROTTLE_TTL` seconds. Auth endpoints are stricter (5/min for register/login/forgot/reset/resend, 10/min for refresh/verify-email). Wait for the window to clear. Do not disable the limiter; on a shared deployment prefer `THROTTLE_STORAGE=redis` so limits are consistent across replicas.

## CORS failures

`FRONTEND_URL` must match the browser origin exactly, e.g. `http://localhost:5174` (comma-separated values are trimmed). The frontend's `VITE_API_BASE_URL` must be the API origin plus `/api/v1`. If the SPA is served by the Compose `web` profile, add that origin (`http://localhost:8080`) to `FRONTEND_URL` as well. A wildcard is rejected in production.

## Login fails for a newly created user

Email verification is required. Check the persisted `EmailMessage` row / logs, or call `POST /auth/resend-verification`. The seed administrator is created already verified (`emailVerifiedAt` set).

## Account is locked

After 5 failed logins the account is locked for 15 minutes. The lock clears automatically once it expires, or on a successful login/reset. See [AUTHENTICATION.md](AUTHENTICATION.md).

## Building the Docker image fails during `npm ci`

The Dockerfile upgrades to `npm@11` deliberately — the lockfile-backed install fails under npm 10 (`EUSAGE` / out-of-sync lockfile). Use Node 20 with npm 11, or regenerate the lockfile with a compatible npm if you build outside the provided Dockerfile.

## `RUN_E2E` tests are skipped

End-to-end tests are gated on `RUN_E2E=true` and need live PostgreSQL + Redis. Set it for the run:

```bash
# Linux/macOS
RUN_E2E=true npm run test:e2e
# Windows PowerShell
$env:RUN_E2E='true'; npm run test:e2e
```

## Re-seeding resets the admin password

`npm run prisma:seed` always overwrites the admin password hash. Set `SEED_ADMIN_PASSWORD` explicitly and do not rerun the seed against a database you want to preserve.
