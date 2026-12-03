import { isProductionEnvironment } from './env.validation';

/**
 * Structured JSON logging is the production default; set LOG_FORMAT=text to opt out.
 */
export function isJsonLogging(): boolean {
  return (process.env.LOG_FORMAT ?? (isProductionEnvironment() ? 'json' : 'text')) === 'json';
}

export default () => {
  const isProd = isProductionEnvironment();
  return {
    app: {
      name: process.env.APP_NAME ?? 'Xero ERP',
      env: process.env.NODE_ENV ?? 'development',
      port: parseInt(process.env.PORT ?? '3001', 10),
      apiPrefix: process.env.API_PREFIX ?? 'api/v1',
      frontendUrl: process.env.FRONTEND_URL ?? 'http://localhost:5174',
      // Explicit proxy trust; never inferred from forwarded headers.
      trustProxy: process.env.TRUST_PROXY ?? 'false',
      // Swagger UI is disabled by default in production (opt in with ENABLE_SWAGGER=true).
      swaggerEnabled: (process.env.ENABLE_SWAGGER ?? (isProd ? 'false' : 'true')) === 'true',
      // Prometheus scrape endpoint at GET /api/v1/metrics.
      metricsEnabled: (process.env.METRICS_ENABLED ?? 'true') === 'true',
      // When set, /metrics requires `Authorization: Bearer <token>`. Prefer
      // network-level restriction, but this defends the endpoint in-app too.
      metricsAuthToken: process.env.METRICS_AUTH_TOKEN || undefined,
      // Structured logging format: 'json' (production default) or 'text'.
      logFormat: process.env.LOG_FORMAT ?? (isProd ? 'json' : 'text'),
    },
    auth: {
      // Development-only fallbacks. validateEnvironment() rejects these in production.
      accessSecret:
        process.env.JWT_ACCESS_SECRET ?? (isProd ? undefined : 'dev-access-secret-change-me'),
      refreshSecret:
        process.env.JWT_REFRESH_SECRET ?? (isProd ? undefined : 'dev-refresh-secret-change-me'),
      accessTtl: process.env.JWT_ACCESS_TTL ?? '900s',
      refreshTtl: process.env.JWT_REFRESH_TTL ?? '7d',
      bcryptRounds: parseInt(process.env.BCRYPT_ROUNDS ?? '12', 10),
    },
    database: {
      url: process.env.DATABASE_URL ?? '',
    },
    redis: {
      host: process.env.REDIS_HOST ?? 'localhost',
      port: parseInt(process.env.REDIS_PORT ?? '6379', 10),
      password: process.env.REDIS_PASSWORD || undefined,
      db: parseInt(process.env.REDIS_DB ?? '0', 10),
      tls: process.env.REDIS_TLS === 'true',
    },
    throttle: {
      ttl: parseInt(process.env.THROTTLE_TTL ?? '60', 10) * 1000,
      limit: parseInt(process.env.THROTTLE_LIMIT ?? '120', 10),
      storage: process.env.THROTTLE_STORAGE === 'redis' ? 'redis' : 'memory',
    },
    worker: {
      concurrency: parseInt(process.env.WORKER_CONCURRENCY ?? '10', 10),
    },
    email: {
      // When disabled, messages are persisted and logged instead of delivered.
      enabled: process.env.SMTP_ENABLED === 'true',
      host: process.env.SMTP_HOST ?? '',
      port: parseInt(process.env.SMTP_PORT ?? '587', 10),
      secure: process.env.SMTP_SECURE === 'true',
      user: process.env.SMTP_USER || undefined,
      password: process.env.SMTP_PASSWORD || undefined,
      from: process.env.SMTP_FROM ?? 'Xero ERP <no-reply@localhost>',
    },
    ai: {
      // 'heuristic' runs a dependency-free analytics engine; 'openai' calls an
      // OpenAI-compatible chat-completions endpoint when AI_API_KEY is set.
      provider: process.env.AI_PROVIDER ?? 'heuristic',
      baseUrl: process.env.AI_BASE_URL ?? 'https://api.openai.com/v1',
      apiKey: process.env.AI_API_KEY || undefined,
      model: process.env.AI_MODEL ?? 'gpt-4o-mini',
      maxTokens: parseInt(process.env.AI_MAX_TOKENS ?? '1024', 10),
    },
    storage: {
      driver: process.env.STORAGE_DRIVER ?? 'local',
      localPath: process.env.STORAGE_LOCAL_PATH ?? './storage',
      maxUploadMb: parseInt(process.env.STORAGE_MAX_UPLOAD_MB ?? '25', 10),
      s3: {
        // Works with AWS S3 and S3-compatible services (MinIO, R2, …) via endpoint.
        bucket: process.env.STORAGE_S3_BUCKET ?? '',
        region: process.env.STORAGE_S3_REGION ?? 'us-east-1',
        endpoint: process.env.STORAGE_S3_ENDPOINT || undefined,
        accessKeyId: process.env.STORAGE_S3_ACCESS_KEY_ID || undefined,
        secretAccessKey: process.env.STORAGE_S3_SECRET_ACCESS_KEY || undefined,
        // Required by MinIO and most non-AWS providers.
        forcePathStyle: process.env.STORAGE_S3_FORCE_PATH_STYLE === 'true',
      },
    },
    twoFactor: {
      issuer: process.env.TWO_FACTOR_ISSUER ?? 'Xero ERP',
    },
    cache: {
      // Redis-backed read caching for expensive aggregates (dashboard, reports).
      enabled: (process.env.CACHE_ENABLED ?? 'true') === 'true',
      ttlSeconds: parseInt(process.env.CACHE_TTL_SECONDS ?? '60', 10),
    },
  };
};
