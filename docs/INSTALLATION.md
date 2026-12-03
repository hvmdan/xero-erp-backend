# Installation

This guide assumes the backend is at `backend/` and the frontend at `frontend/` side by side.

## Prerequisites

- Node.js >= 20 and npm >= 10 (declared in `package.json` `engines`). The Docker build uses npm 11 because the lockfile-backed install fails under npm 10.
- PostgreSQL 16+.
- Redis 6.2+ (BullMQ requirement).
- Optional: Docker with Compose for local infrastructure.

## Environment files

Copy the templates and edit them before starting anything:

```bash
# backend
cp .env.example .env
# frontend
cd ../frontend && cp .env.example .env && cd ../backend
```

On Windows PowerShell use `Copy-Item .env.example .env`. Set at minimum:

- `DATABASE_URL` (and matching `DB_USER`, `DB_PASSWORD`, `DB_NAME`, `DB_PORT` for Compose)
- `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET` (≥32 chars, distinct)
- `FRONTEND_URL=http://localhost:5174`
- `SEED_ADMIN_EMAIL`, `SEED_ADMIN_PASSWORD`
- `VITE_API_BASE_URL=http://localhost:3001/api/v1` in the frontend `.env`

Secret generation:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"
```

Never commit `.env` (it is gitignored). `replace-with-...` placeholders are not valid production secrets.

## Native setup (any OS)

From `backend/`:

```bash
npm ci
cp .env.example .env          # Windows PowerShell: Copy-Item .env.example .env
npm run prisma:generate
npm run prisma:migrate:deploy
npm run prisma:seed
```

Then run the API and the worker in **separate terminals**:

```bash
npm run start:dev            # terminal 1 — API on http://localhost:3001
npm run start:worker:dev     # terminal 2 — BullMQ worker
```

### Windows (PowerShell)

```powershell
Copy-Item .env.example .env
npm run prisma:generate
npm run prisma:migrate:deploy
npm run prisma:seed
# terminal 1
npm run start:dev
# terminal 2
npm run start:worker:dev
```

Set environment variables for one-off commands with `$env:NAME='value'; npm run ...`.

### Linux

```bash
npm ci
cp .env.example .env
npm run prisma:generate
npm run prisma:migrate:deploy
npm run prisma:seed
npm run start:dev          # terminal 1
npm run start:worker:dev   # terminal 2
```

### macOS

Commands are identical to Linux. Install dependencies with Homebrew if needed:

```bash
brew install postgresql@16 redis
brew services start postgresql@16 redis
```

## Docker Compose setup

From `backend/`, with a `.env` present (`docker compose` reads it):

```bash
cp .env.example .env
docker compose up -d postgres redis
docker compose run --rm migrate
docker compose run --rm app npm run prisma:seed
docker compose up -d app worker
```

Compose starts a one-shot `migrate` service (`npx prisma migrate deploy`) before `app` and `worker`; `app` and `worker` also wait for `postgres` and `redis` to be healthy. The `app` service maps `${PORT:-3001}:3001`.

To build and run the SPA alongside the API using the optional `web` profile (builds `../frontend`):

```bash
docker compose --profile web up -d
```

`web` serves on `${WEB_PORT:-8080}` and depends on `app` being healthy. Add the web origin to the backend `FRONTEND_URL` for CORS.

Stop everything with `docker compose down` (add the `--profile web` flag if the SPA is running). Volumes `pgdata` and `redisdata` are preserved unless removed explicitly.

> Docker runtime was not exercised in the preparation environment; the Compose topology was reviewed statically against the Dockerfile. Re-confirm on the target host.

## Verify

| Endpoint | URL |
|---|---|
| Liveness | `http://localhost:3001/api/v1/health/live` |
| Readiness | `http://localhost:3001/api/v1/health` |
| Swagger | `http://localhost:3001/api/docs` |
| Frontend | `http://localhost:5174` |

The readiness endpoint returns HTTP 503 when PostgreSQL or Redis is down; `/api/v1/health/live` is a process-only liveness probe.

## Tests

```bash
npm test -- --runInBand              # unit tests (jest.config.js)
npm run test:cov                     # coverage
npm run build                        # tsc build
npx prisma validate
```

End-to-end tests require live PostgreSQL and Redis and `RUN_E2E=true`:

```bash
# Linux/macOS
RUN_E2E=true npm run test:e2e
# Windows PowerShell
$env:RUN_E2E='true'; npm run test:e2e
```

`test/setup-env.ts` provides default `DATABASE_URL`/`REDIS_*`/JWT values matching the Compose defaults so unit runs work without a database.

## Stopping services

- Native dev: `Ctrl+C` in each API, worker and Vite terminal.
- Docker: `docker compose down`.
- Native PostgreSQL: `pg_ctl -D <data-dir> -w stop`.

## Initial administrator safety

`SEED_ADMIN_PASSWORD` should be set explicitly. The seed **resets the admin password hash on every run** and prints the email only, never the password. Use a unique disposable email locally and change the password immediately after first login. Never use the built-in demo defaults outside an isolated local machine.
