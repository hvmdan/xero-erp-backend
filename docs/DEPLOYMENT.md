# Deployment

This repository ships production-oriented tooling: a multi-stage `Dockerfile`, `docker-compose.yml`, liveness/readiness probes, Prometheus metrics and fail-fast production configuration validation. Docker images were **not built or started** in the preparation environment; the Compose topology and Dockerfile were reviewed statically. Re-confirm on the target host.

## Docker image

`Dockerfile` is a three-stage `node:20-alpine` build:

| Stage | Purpose |
|---|---|
| `deps` | Installs `openssl`/`libc6-compat`, upgrades to `npm@11` (the lockfile-backed install fails under npm 10), copies `package*.json` + `prisma/`, runs `npm ci` and `npx prisma generate`. |
| `builder` | Copies source and runs `npm run build` (`nest build`). |
| `runner` | Adds `curl` for the healthcheck, copies `dist`, `node_modules` and `prisma`, runs as the non-root `nodejs` user, `EXPOSE 3001`, and defines a `HEALTHCHECK` against `/api/v1/health`. Default command: `node dist/src/main.js`. |

The same image runs both the API and the worker (the worker overrides the command with `node dist/src/worker.js`).

## Compose topology

| Service | Image / build | Notes |
|---|---|---|
| `postgres` | `postgres:16-alpine` | Named `pgdata` volume; `pg_isready` healthcheck; host port `${DB_PORT:-5433}` → 5432. |
| `redis` | `redis:7-alpine` | Named `redisdata` volume; `--appendonly yes`; `--requirepass` from `REDIS_PASSWORD`; `redis-cli ping` healthcheck (via `REDISCLI_AUTH` when a password is set). |
| `migrate` | built from `Dockerfile` | One-shot `npx prisma migrate deploy`; gated on `postgres` being healthy. |
| `app` | built from `Dockerfile` | `env_file: .env`; `DATABASE_URL`/`REDIS_HOST`/`REDIS_PORT` overridden for the Compose network; exposes `${PORT:-3001}:3001`; depends on `postgres`+`redis` healthy and `migrate` completed successfully; `curl` healthcheck with a 40s start period. |
| `worker` | built from `Dockerfile` | `command: node dist/src/worker.js`; same env as `app`; depends on `postgres`+`redis` healthy and `migrate` completed; healthcheck explicitly disabled. |
| `web` | built from `../frontend` (`web` profile only) | Nginx serves the SPA on `${WEB_PORT:-8080}`; `VITE_API_BASE_URL` is baked in via a build arg; depends on `app` healthy. |

Start backend-only:

```bash
docker compose up -d postgres redis
docker compose run --rm migrate
docker compose run --rm app npm run prisma:seed   # first run only
docker compose up -d app worker
```

Start with the SPA:

```bash
docker compose --profile web up -d
```

## Environment and secrets

- Compose reads `.env`. Provide strong secrets there; never bake them into images or the Compose file.
- `DATABASE_URL` for `migrate`/`app`/`worker` is rebuilt from `DB_USER`/`DB_PASSWORD`/`DB_NAME` with host `postgres` — the `.env` `DATABASE_URL` (which targets `localhost`) is used only for native runs.
- Do not publish PostgreSQL (`DB_PORT`) or Redis (`REDIS_PORT`) on untrusted networks. If you do expose the API, terminate TLS at a reverse proxy.
- Recommended production values: `NODE_ENV=production`, `THROTTLE_STORAGE=redis` (shared limits across replicas), an explicit `TRUST_PROXY` when behind a load balancer, `ENABLE_SWAGGER=false`, and `METRICS_ENABLED=true` with network-restricted access.

## Health checks

| Probe | Endpoint | Use |
|---|---|---|
| Liveness | `GET /api/v1/health/live` | Process only; always `200` while running. Use for k8s `livenessProbe`. |
| Readiness | `GET /api/v1/health` | `200` when PostgreSQL **and** Redis respond, `503` otherwise. Use for `readinessProbe` and container health. |

The Dockerfile uses a `curl` healthcheck on the readiness endpoint; the Compose `app` service also uses it with a 40s start period.

## Scaling

- **API (`app`)** is stateless. Scale replicas horizontally behind a load balancer. When running more than one replica, set `THROTTLE_STORAGE=redis` so rate-limit counters are shared; otherwise each replica enforces the limit independently. Redis being unavailable makes the `redis` storage fail closed (HTTP 503).
- **Worker (`worker`)** is a separate process per queue. Scale by adding replicas to increase throughput; tune `WORKER_CONCURRENCY` per process. Workers need the same Redis and PostgreSQL access as the API.
- **Migrations** run once via the one-shot `migrate` service (or `npm run prisma:migrate:deploy`) before new API/worker images start.

## Graceful shutdown

`main.ts` and `worker.ts` register idempotent `SIGTERM`/`SIGINT` handlers via `registerShutdownSignals`, closing HTTP, BullMQ workers/queues and the Prisma/Redis connections without calling `process.exit`, so in-flight work and logs can flush.
