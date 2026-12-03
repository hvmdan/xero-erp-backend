process.env.NODE_ENV = 'test';
// Matches docker-compose.yml defaults (erp / erp_password / erp).
process.env.DATABASE_URL =
  process.env.DATABASE_URL ?? 'postgresql://erp:erp_password@localhost:5433/erp?schema=public';
process.env.REDIS_HOST = process.env.REDIS_HOST ?? 'localhost';
process.env.REDIS_PORT = process.env.REDIS_PORT ?? '6379';
process.env.JWT_ACCESS_SECRET =
  process.env.JWT_ACCESS_SECRET ?? 'test-access-secret-at-least-32-characters-long';
process.env.JWT_REFRESH_SECRET =
  process.env.JWT_REFRESH_SECRET ?? 'test-refresh-secret-at-least-32-characters-long';
process.env.FRONTEND_URL = process.env.FRONTEND_URL ?? 'http://localhost:5174';
