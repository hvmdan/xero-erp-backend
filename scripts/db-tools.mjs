#!/usr/bin/env node
/**
 * Database backup, restore and restore-drill tooling.
 *
 * Wraps the PostgreSQL client tools (pg_dump / pg_restore / psql / createdb /
 * dropdb) so backups and — critically — restores are a single, repeatable
 * command instead of copy-pasted shell. Requires the PostgreSQL client tools on
 * PATH.
 *
 *   node scripts/db-tools.mjs backup  [--out <dir>]
 *   node scripts/db-tools.mjs restore <dump-file> [--target <db>] [--keep-existing]
 *   node scripts/db-tools.mjs drill   [--keep]
 *
 * Connection is read from DATABASE_URL, falling back to the PG* / DB_* variables.
 */
import { spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

function fail(message) {
  console.error(`db-tools: ${message}`);
  process.exit(1);
}

function timestamp() {
  const now = new Date();
  const pad = (value) => String(value).padStart(2, '0');
  return (
    `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}` +
    `_${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}${pad(now.getUTCSeconds())}`
  );
}

function parseTarget() {
  const url = process.env.DATABASE_URL;
  if (url) {
    const parsed = new URL(url);
    return {
      host: parsed.hostname,
      port: parsed.port || '5432',
      user: decodeURIComponent(parsed.username) || 'postgres',
      password: decodeURIComponent(parsed.password),
      database: decodeURIComponent(parsed.pathname.replace(/^\//, '')),
    };
  }
  const database = process.env.PGDATABASE || process.env.DB_NAME;
  if (!database) {
    fail('set DATABASE_URL (or PGDATABASE / DB_NAME) so the tool knows which database to use.');
  }
  return {
    host: process.env.PGHOST || 'localhost',
    port: process.env.PGPORT || process.env.DB_PORT || '5432',
    user: process.env.PGUSER || process.env.DB_USER || 'postgres',
    password: process.env.PGPASSWORD || process.env.DB_PASSWORD || '',
    database,
  };
}

function connectionEnv(conn, database = conn.database) {
  return {
    ...process.env,
    PGHOST: conn.host,
    PGPORT: conn.port,
    PGUSER: conn.user,
    PGPASSWORD: conn.password,
    PGDATABASE: database,
  };
}

function run(command, args, { env, capture = false } = {}) {
  const result = spawnSync(command, args, {
    env,
    encoding: 'utf8',
    stdio: capture ? ['ignore', 'pipe', 'pipe'] : 'inherit',
  });
  if (result.error) {
    if (result.error.code === 'ENOENT') {
      fail(`'${command}' was not found on PATH. Install the PostgreSQL client tools first.`);
    }
    fail(result.error.message);
  }
  if (result.status !== 0) {
    const detail = capture && result.stderr ? `: ${result.stderr.trim()}` : '';
    fail(`'${command} ${args.join(' ')}' exited with code ${result.status}${detail}`);
  }
  return result.stdout ?? '';
}

function psqlQuery(conn, database, sql) {
  return run('psql', ['-v', 'ON_ERROR_STOP=1', '-t', '-A', '-c', sql], {
    env: connectionEnv(conn, database),
    capture: true,
  }).trim();
}

function parseArgs(argv) {
  const positionals = [];
  const flags = {};
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg.startsWith('--')) {
      const key = arg.slice(2);
      const next = argv[i + 1];
      if (next && !next.startsWith('--')) {
        flags[key] = next;
        i += 1;
      } else {
        flags[key] = true;
      }
    } else {
      positionals.push(arg);
    }
  }
  return { positionals, flags };
}

function databaseExists(conn, database) {
  return psqlQuery(conn, 'postgres', `SELECT 1 FROM pg_database WHERE datname = '${database}'`) === '1';
}

function dropDatabase(conn, database) {
  if (!databaseExists(conn, database)) return;
  run('dropdb', ['--if-exists', '--force', database], { env: connectionEnv(conn, 'postgres') });
}

function createDatabase(conn, database) {
  run('createdb', [database], { env: connectionEnv(conn, 'postgres') });
}

function backup(argv) {
  const { flags } = parseArgs(argv);
  const outDir = resolve(flags.out && flags.out !== true ? flags.out : 'backups');
  mkdirSync(outDir, { recursive: true });
  const conn = parseTarget();
  const file = join(outDir, `${conn.database}_${timestamp()}.dump`);

  run('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', `--file=${file}`], {
    env: connectionEnv(conn),
  });
  console.log(`db-tools: backup written to ${file}`);
  return file;
}

function restore(argv) {
  const { positionals, flags } = parseArgs(argv);
  const dump = positionals[0];
  if (!dump) fail('usage: node scripts/db-tools.mjs restore <dump-file> [--target <db>] [--keep-existing]');
  if (!existsSync(dump)) fail(`dump file not found: ${dump}`);

  const conn = parseTarget();
  const target = flags.target && flags.target !== true ? flags.target : `${conn.database}_restore`;
  if (target === conn.database) fail('refusing to restore over the source database; pass --target <db>.');

  if (databaseExists(conn, target)) {
    if (!flags['keep-existing']) {
      dropDatabase(conn, target);
      createDatabase(conn, target);
    }
  } else {
    createDatabase(conn, target);
  }

  run('pg_restore', ['--no-owner', '--no-privileges', '--exit-on-error', '-d', target, resolve(dump)], {
    env: connectionEnv(conn, target),
  });
  console.log(`db-tools: restored ${dump} into "${target}"`);
}

function drill(argv) {
  const { flags } = parseArgs(argv);
  const conn = parseTarget();
  const target = `${conn.database}_restore_drill`;
  const notes = ['golden-alpha', 'golden-beta', 'golden-gamma'];
  const dump = join(tmpdir(), `erp_drill_${timestamp()}.dump`);

  try {
    console.log(`db-tools: drilling backup/restore on "${conn.database}" -> "${target}"`);
    psqlQuery(conn, conn.database, 'CREATE TABLE IF NOT EXISTS "_restore_drill" (id serial PRIMARY KEY, note text NOT NULL)');
    psqlQuery(conn, conn.database, 'TRUNCATE "_restore_drill"');
    psqlQuery(
      conn,
      conn.database,
      `INSERT INTO "_restore_drill" (note) VALUES ${notes.map((note) => `('${note}')`).join(', ')}`,
    );

    run('pg_dump', ['--format=custom', '--no-owner', '--no-privileges', `--file=${dump}`], {
      env: connectionEnv(conn),
    });

    dropDatabase(conn, target);
    createDatabase(conn, target);
    run('pg_restore', ['--no-owner', '--no-privileges', '--exit-on-error', '-d', target, dump], {
      env: connectionEnv(conn, target),
    });

    const count = psqlQuery(conn, target, 'SELECT count(*) FROM "_restore_drill"');
    const rows = psqlQuery(conn, target, `SELECT string_agg(note, ',' ORDER BY id) FROM "_restore_drill"`);
    const expected = notes.join(',');
    if (count !== String(notes.length) || rows !== expected) {
      fail(`drill failed: expected ${notes.length} rows (${expected}) but found ${count} (${rows}).`);
    }
    console.log(`db-tools: drill OK — ${notes.length} rows round-tripped into "${target}".`);
  } finally {
    try {
      psqlQuery(conn, conn.database, 'DROP TABLE IF EXISTS "_restore_drill"');
    } catch {
      /* best-effort cleanup */
    }
    if (!flags.keep) {
      dropDatabase(conn, target);
      rmSync(dump, { force: true });
    } else {
      console.log(`db-tools: kept ${dump} and database "${target}" (--keep).`);
    }
  }
}

const [command, ...rest] = process.argv.slice(2);
switch (command) {
  case 'backup':
    backup(rest);
    break;
  case 'restore':
    restore(rest);
    break;
  case 'drill':
    drill(rest);
    break;
  default:
    fail('usage: node scripts/db-tools.mjs <backup|restore|drill> [options]');
}
