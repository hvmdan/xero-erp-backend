# Backup and restore

The repository ships backup/restore tooling in [`scripts/db-tools.mjs`](../scripts/db-tools.mjs), which wraps the standard PostgreSQL client tools. The manual commands below remain useful when you prefer to run the client tools directly.

> **Use client tools that match the server major version.** A newer `pg_dump`/`pg_restore` (e.g. v17+) emits statements such as `SET transaction_timeout = 0;` that an older server (v16) rejects. Install the client for the server you are backing up — for the Compose `postgres:16` service, use the PostgreSQL 16 client.

## Scripted backup, restore and drill

Connection details come from `DATABASE_URL`, falling back to the `PG*` / `DB_*` variables. The PostgreSQL client tools must be on `PATH`.

| Command | Purpose |
|---|---|
| `npm run db:backup` | Write a compressed custom-format dump to `./backups/<db>_<timestamp>.dump` (override with `-- --out <dir>`). |
| `npm run db:restore -- ./backups/<file>.dump` | Restore a dump into `<db>_restore` (override with `-- --target <db>`). Refuses to target the source database. |
| `npm run db:drill` | **Automated restore drill.** Seed a sentinel table, back up, restore into `<db>_restore_drill`, verify the rows round-tripped, then clean up. Exits non-zero on any failure. |

`db:drill` runs in CI on every push so a broken backup path is caught before it matters (see `.github/workflows/ci.yml`, job `restore-drill`). Run it yourself after changing migrations or the database image.

## Backing up

### Via Docker Compose

Dump the `erp` database to a compressed file on the host:

```bash
docker compose exec -T postgres \
  pg_dump -U "${DB_USER:-erp}" -d "${DB_NAME:-erp}" \
  --format=plain --no-owner --no-privileges \
  | gzip > "erp_$(date +%Y%m%d_%H%M%S).sql.gz"
```

For a custom-format archive that pairs with `pg_restore`:

```bash
docker compose exec -T postgres \
  pg_dump -U "${DB_USER:-erp}" -d "${DB_NAME:-erp}" \
  --format=custom --no-owner --no-privileges \
  > "erp_$(date +%Y%m%d_%H%M%S).dump"
```

Alternatively, back up the named volume directly (stop writers first for a consistent copy):

```bash
docker compose stop app worker
docker run --rm -v backend_pgdata:/data -v "$PWD:/backup" alpine \
  tar czf /backup/pgdata_$(date +%Y%m%d_%H%M%S).tgz -C /data .
docker compose start app worker
```

The volume name is `<compose-project>_pgdata` (default project name is the directory, e.g. `backend_pgdata`); confirm it with `docker volume ls`.

### Native (Windows PowerShell / Linux / macOS)

Set `DATABASE_URL` or pass explicit connection flags:

```bash
pg_dump "postgresql://erp:YOUR_PASSWORD@localhost:5433/erp?schema=public" \
  --format=plain --no-owner --no-privileges | gzip > erp_backup.sql.gz
```

## Restoring

> **Restore is destructive when reloading into an existing database.** Always test against a disposable database first. Restoring a plain dump produced with `--format=plain` does **not** drop objects for you — recreate the schema or database first if you need a clean load.

### Plain (`.sql.gz`) restore into a fresh database

```bash
# 1. Create an empty database
docker compose exec -T postgres createdb -U "${DB_USER:-erp}" erp_restore

# 2. Load the dump
gunzip -c erp_backup.sql.gz | docker compose exec -T postgres \
  psql -U "${DB_USER:-erp}" -d erp_restore

# 3. Ensure the schema is current
DATABASE_URL="postgresql://${DB_USER:-erp}:${DB_PASSWORD}@localhost:${DB_PORT:-5433}/erp_restore?schema=public" \
  npx prisma migrate deploy
```

### Custom-format (`.dump`) restore

```bash
docker compose exec -T postgres createdb -U "${DB_USER:-erp}" erp_restore
docker compose exec -T postgres pg_restore -U "${DB_USER:-erp}" -d erp_restore \
  --no-owner --no-privileges --clean --if-exists < erp_backup.dump
```

### Full-volume restore

With the stack stopped, empty the volume and untar the archive:

```bash
docker compose stop app worker
docker run --rm -v backend_pgdata:/data alpine sh -c "rm -rf /data/*"
docker run --rm -v backend_pgdata:/data -v "$PWD:/backup" alpine \
  tar xzf /backup/pgdata_YYYYMMDD_HHMMSS.tgz -C /data
docker compose start postgres redis app worker
```

## After restoring

- Run `npx prisma migrate deploy` to bring the schema up to the release you are running.
- Verify with `GET /api/v1/health` (expects PostgreSQL and Redis up) and a quick smoke test (`curl` a login or list endpoint).
- Store backups **outside** the repository and rotate them per your retention policy; `*.sql`, dumps and the Compose volumes are not tracked by Git.
