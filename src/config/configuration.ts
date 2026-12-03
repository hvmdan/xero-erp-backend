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
  };
};
