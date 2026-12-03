# Configuration

Configuration is read from `.env` (and `.env.local`) by `src/config/configuration.ts` and validated by `src/config/env.validation.ts`, which runs from both `main.ts` and `worker.ts` before Nest boots. Production (`NODE_ENV=production`) enables fail-fast checks.

Copy `.env.example` to `.env` and replace every `replace-with-...` value.

## Application

| Variable | Default | Meaning |
|---|---|---|
| `NODE_ENV` | `development` | `development` \| `test` \| `production`. Matched case-insensitively; production enables strict validation and JSON logging. |
| `APP_NAME` | `Xero ERP` | Application name, used in the Swagger title. |
| `API_PREFIX` | `api/v1` | Global REST prefix mounted by NestJS. |
| `PORT` | `3001` | HTTP API port. |
| `FRONTEND_URL` | `http://localhost:5174` | Comma-separated browser origins allowed by CORS. Required in production; wildcard is rejected. |
| `ENABLE_SWAGGER` | `true` (dev) / `false` (prod) | Serves Swagger UI at `/api/docs`. |
| `METRICS_ENABLED` | `true` | Serves Prometheus metrics at `GET /api/v1/metrics`. Restrict access at the network/reverse-proxy layer. |
| `LOG_FORMAT` | `text` (dev) / `json` (prod) | `json` emits one JSON object per line; `text` keeps the human-readable Nest format. |

## Security

| Variable | Default | Meaning |
|---|---|---|
| `JWT_ACCESS_SECRET` | — | HMAC secret for access tokens. Required everywhere. Production requires ≥32 chars, not a placeholder, and different from the refresh secret. |
| `JWT_REFRESH_SECRET` | — | HMAC secret for refresh tokens. Required everywhere; must differ from the access secret. |
| `JWT_ACCESS_TTL` | `900s` | Access-token lifetime (`<number><s\|m\|h\|d>`). |
| `JWT_REFRESH_TTL` | `7d` | Refresh-token/session lifetime. |
| `BCRYPT_ROUNDS` | `12` | bcrypt cost factor (integer 4–31). |

Secret generation:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Generate a **different** value for each secret. In development the app falls back to built-in `dev-*-change-me` values; production validation rejects those fallbacks.

## Database

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | — | Prisma PostgreSQL connection string. Required everywhere. Inside Compose the host is `postgres`, not `localhost`. |
| `DB_USER` | `erp` | PostgreSQL role, used by `docker-compose.yml` to create the container and to build a container-safe `DATABASE_URL` for `migrate`/`app`/`worker`. |
| `DB_PASSWORD` | `erp_password` | PostgreSQL password (Compose only). |
| `DB_NAME` | `erp` | PostgreSQL database name (Compose only). |
| `DB_PORT` | `5433` | Host port mapped to PostgreSQL `5432` (Compose only). |

Production validation rejects a `DATABASE_URL` containing the development password `erp:erp`.

## Redis / BullMQ

| Variable | Default | Meaning |
|---|---|---|
| `REDIS_HOST` | `localhost` | Redis hostname. Required in production. |
| `REDIS_PORT` | `6379` | Redis port (integer 1–65535). |
| `REDIS_PASSWORD` | (empty) | Redis password. Leave empty only for a local Redis without authentication. |
| `REDIS_DB` | `0` | Redis logical database (integer 0–15). |
| `REDIS_TLS` | `false` | Set `true` to enable TLS on the Redis connection. |

BullMQ requires **Redis 6.2 or newer**; Compose uses `redis:7-alpine`.

## Rate limiting

| Variable | Default | Meaning |
|---|---|---|
| `THROTTLE_TTL` | `60` | Rate-limit window in seconds. |
| `THROTTLE_LIMIT` | `120` | Maximum requests per window (default throttle). |
| `THROTTLE_STORAGE` | `memory` | `memory` (per-process, single instance) or `redis` (shared across instances). `redis` **fails closed with HTTP 503** when Redis is unavailable. |
| `TRUST_PROXY` | `false` | Express `trust proxy`: `false` \| `true` (one hop) \| hop count \| comma-separated IPs/CIDRs. Set only behind a trusted reverse proxy. |

Auth endpoints apply stricter per-route limits regardless of `THROTTLE_LIMIT` (see [API.md](API.md)).

## Background worker

| Variable | Default | Meaning |
|---|---|---|
| `WORKER_CONCURRENCY` | `10` | BullMQ jobs processed in parallel per worker process (integer ≥1). |

## Email (SMTP)

| Variable | Default | Meaning |
|---|---|---|
| `SMTP_ENABLED` | `false` | When `false`, outbound messages are persisted to the database and logged instead of delivered — ideal for local development and CI. |
| `SMTP_HOST` | — | SMTP server host. |
| `SMTP_PORT` | `587` | SMTP port. |
| `SMTP_SECURE` | `false` | `true` for implicit TLS (port 465); `false` for STARTTLS (port 587). |
| `SMTP_USER` | (empty) | SMTP username, when the server requires authentication. |
| `SMTP_PASSWORD` | (empty) | SMTP password. |
| `SMTP_FROM` | `Xero ERP <no-reply@localhost>` | RFC 5322 `From` header for outbound mail. |

## Two-factor authentication

| Variable | Default | Meaning |
|---|---|---|
| `TWO_FACTOR_ISSUER` | `Xero ERP` | Issuer label shown in authenticator apps next to the account name. |

## File storage

| Variable | Default | Meaning |
|---|---|---|
| `STORAGE_DRIVER` | `local` | `local` (filesystem) or `s3` (AWS S3 or an S3-compatible service such as MinIO/R2). |
| `STORAGE_LOCAL_PATH` | `./storage` | Directory for uploads when `STORAGE_DRIVER=local`. |
| `STORAGE_MAX_UPLOAD_MB` | `25` | Maximum attachment size in megabytes. |
| `STORAGE_S3_BUCKET` | (empty) | Bucket name. **Required** when `STORAGE_DRIVER=s3` (validation fails fast otherwise). |
| `STORAGE_S3_REGION` | `us-east-1` | Bucket region. |
| `STORAGE_S3_ENDPOINT` | (empty) | Custom endpoint for S3-compatible providers; leave empty for AWS S3. |
| `STORAGE_S3_ACCESS_KEY_ID` | (empty) | Access key. When unset, the AWS default credential chain is used (instance role, env, shared config). |
| `STORAGE_S3_SECRET_ACCESS_KEY` | (empty) | Secret key. |
| `STORAGE_S3_FORCE_PATH_STYLE` | `false` | `true` for MinIO and most non-AWS providers (path-style addressing). |

With `STORAGE_DRIVER=s3` the same tenant-namespaced keys used locally become S3 object keys; the bucket must already exist and the credentials must allow `s3:PutObject`, `s3:GetObject` and `s3:DeleteObject`.

## AI copilot

| Variable | Default | Meaning |
|---|---|---|
| `AI_PROVIDER` | `heuristic` | `heuristic` (offline, dependency-free analytics engine, no key required) or `openai` (any OpenAI-compatible chat-completions endpoint; requires `AI_API_KEY`). |
| `AI_BASE_URL` | `https://api.openai.com/v1` | Base URL of the OpenAI-compatible API. |
| `AI_API_KEY` | (empty) | Provider API key. When unset with `AI_PROVIDER=openai`, the copilot falls back to the heuristic engine. |
| `AI_MODEL` | `gpt-4o-mini` | Chat-completions model name. |
| `AI_MAX_TOKENS` | `1024` | Maximum tokens in a copilot response. |

The copilot always grounds answers in live, tenant-scoped metrics; the heuristic engine needs no external service, and the provider request degrades gracefully to it on error.

## Read caching

| Variable | Default | Meaning |
|---|---|---|
| `CACHE_ENABLED` | `true` | Redis-backed caching of expensive aggregates (dashboard summary, report queries). When `false`, every request recomputes from the database. |
| `CACHE_TTL_SECONDS` | `60` | Cache time-to-live in seconds. |

Caches are invalidated automatically whenever a tenant records a mutation (domain events), and a Redis outage degrades to computing values rather than failing requests.

## Seed administrator

| Variable | Default | Meaning |
|---|---|---|
| `SEED_TENANT_NAME` | `Demo Company` | Tenant display name created by `npm run prisma:seed`. |
| `SEED_TENANT_SLUG` | `demo` | Tenant slug (unique). |
| `SEED_ADMIN_EMAIL` | `admin@demo.local` | Seed administrator email. |
| `SEED_ADMIN_PASSWORD` | `Admin123!` | Seed administrator password. Set this explicitly before seeding anything you intend to keep; the seed **resets the password hash on every run**. |

## Frontend (reference)

The SPA reads `VITE_API_BASE_URL` (its own `.env`), the API origin plus `/api/v1` with no trailing slash. It must be reachable from the browser, and the backend `FRONTEND_URL` must allow the browser origin. Compose passes `VITE_API_BASE_URL` as a build arg for the optional `web` service (default `http://localhost:3001/api/v1`).

## Production validation summary

With `NODE_ENV=production`, `validateEnvironment()` requires `DATABASE_URL`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`, `REDIS_HOST` and `FRONTEND_URL`, and rejects: access/refresh secrets shorter than 32 chars, placeholder or built-in dev secrets, identical access and refresh secrets, a wildcard in `FRONTEND_URL`, the development database password, out-of-range integers (`PORT`, `BCRYPT_ROUNDS`, `REDIS_PORT`, `REDIS_DB`, `THROTTLE_TTL`, `THROTTLE_LIMIT`, `WORKER_CONCURRENCY`) and unsupported `THROTTLE_STORAGE`/`TRUST_PROXY` values. It also requires `SMTP_HOST` when `SMTP_ENABLED=true`, `AI_API_KEY` when `AI_PROVIDER=openai`, and `STORAGE_S3_BUCKET` when `STORAGE_DRIVER=s3`.
