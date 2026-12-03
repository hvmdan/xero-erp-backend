/**
 * Fails fast on missing/weak/misparsed configuration.
 * Called from main.ts and worker.ts before Nest boots.
 */
const DEV_SECRETS = new Set([
  'dev-access-secret-change-me',
  'dev-refresh-secret-change-me',
]);

const PLACEHOLDER_PATTERN = /(change[-_]?me|replace[-_]?with|placeholder|your[-_])/i;

/** Production is matched case-insensitively so a typo cannot silently enable dev fallbacks. */
export function isProductionEnvironment(): boolean {
  return (process.env.NODE_ENV ?? 'development').trim().toLowerCase() === 'production';
}

function assertInteger(name: string, min: number, max = Number.MAX_SAFE_INTEGER): void {
  const raw = process.env[name];
  if (raw === undefined || raw === '') return;
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < min || value > max) {
    throw new Error(`${name} must be an integer between ${min} and ${max}.`);
  }
}

function validateNumericSettings(): void {
  assertInteger('PORT', 1, 65535);
  assertInteger('BCRYPT_ROUNDS', 4, 31);
  assertInteger('REDIS_PORT', 1, 65535);
  assertInteger('REDIS_DB', 0, 15);
  assertInteger('THROTTLE_TTL', 1);
  assertInteger('THROTTLE_LIMIT', 1);
  assertInteger('WORKER_CONCURRENCY', 1);
  assertInteger('SMTP_PORT', 1, 65535);
  assertInteger('STORAGE_MAX_UPLOAD_MB', 1, 1024);
  assertInteger('AI_MAX_TOKENS', 1);
}

function validateProviderSelection(): void {
  const throttleStorage = (process.env.THROTTLE_STORAGE ?? 'memory').trim().toLowerCase();
  if (!['memory', 'redis'].includes(throttleStorage)) {
    throw new Error(`THROTTLE_STORAGE "${throttleStorage}" must be "memory" or "redis".`);
  }
  const trustProxy = (process.env.TRUST_PROXY ?? 'false').trim();
  if (!/^(false|true|\d+|[0-9a-fA-F.:,/]+)$/.test(trustProxy)) {
    throw new Error('TRUST_PROXY must be false, true, a hop count or a comma-separated proxy list.');
  }
}

function validateBackendFlags(): void {
  if ((process.env.SMTP_ENABLED ?? 'false').trim().toLowerCase() === 'true') {
    if (!process.env.SMTP_HOST) {
      throw new Error('SMTP_HOST is required when SMTP_ENABLED=true.');
    }
  }
  const storageDriver = (process.env.STORAGE_DRIVER ?? 'local').trim().toLowerCase();
  if (!['local', 's3'].includes(storageDriver)) {
    throw new Error(`STORAGE_DRIVER "${storageDriver}" must be "local" or "s3".`);
  }
  if (storageDriver === 's3' && !process.env.STORAGE_S3_BUCKET) {
    throw new Error('STORAGE_S3_BUCKET is required when STORAGE_DRIVER=s3.');
  }
  const aiProvider = (process.env.AI_PROVIDER ?? 'heuristic').trim().toLowerCase();
  if (!['heuristic', 'openai'].includes(aiProvider)) {
    throw new Error(`AI_PROVIDER "${aiProvider}" must be "heuristic" or "openai".`);
  }
  if (aiProvider === 'openai' && !process.env.AI_API_KEY) {
    throw new Error('AI_API_KEY is required when AI_PROVIDER=openai.');
  }
}

export function validateEnvironment(): void {
  const isProd = isProductionEnvironment();
  const required = ['DATABASE_URL', 'JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'];

  if (isProd) {
    required.push('REDIS_HOST', 'FRONTEND_URL');
  }

  const missing = required.filter((key) => !process.env[key]);
  if (missing.length) {
    throw new Error(`Missing required environment variables: ${missing.join(', ')}`);
  }

  validateNumericSettings();
  validateProviderSelection();
  validateBackendFlags();

  if (!isProd) return;

  const weak = ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'].filter((key) => {
    const value = process.env[key] ?? '';
    return value.length < 32 || DEV_SECRETS.has(value) || PLACEHOLDER_PATTERN.test(value);
  });
  if (weak.length) {
    throw new Error(
      `Insecure configuration: ${weak.join(', ')} must be at least 32 characters and not development or example defaults.`,
    );
  }
  if (process.env.JWT_ACCESS_SECRET === process.env.JWT_REFRESH_SECRET) {
    throw new Error('JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be different values.');
  }
  if ((process.env.FRONTEND_URL ?? '').includes('*')) {
    throw new Error('FRONTEND_URL must not contain a wildcard in production.');
  }
  if ((process.env.DATABASE_URL ?? '').includes('erp:erp')) {
    throw new Error('DATABASE_URL must not use the development database password in production.');
  }
}
