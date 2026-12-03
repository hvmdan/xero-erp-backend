import { isProductionEnvironment, validateEnvironment } from './env.validation';

describe('validateEnvironment', () => {
  const original = { ...process.env };

  beforeEach(() => {
    process.env = { ...original, NODE_ENV: 'development' };
    process.env.DATABASE_URL = 'postgresql://erp:secret@localhost:5433/erp?schema=public';
    process.env.JWT_ACCESS_SECRET = 'a'.repeat(40);
    process.env.JWT_REFRESH_SECRET = 'b'.repeat(40);
    delete process.env.REDIS_PORT;
    delete process.env.THROTTLE_STORAGE;
  });

  afterEach(() => {
    process.env = { ...original };
  });

  it('accepts a valid development configuration', () => {
    expect(() => validateEnvironment()).not.toThrow();
  });

  it('throws when a required variable is missing', () => {
    delete process.env.DATABASE_URL;
    expect(() => validateEnvironment()).toThrow(/DATABASE_URL/);
  });

  it('rejects a non-numeric REDIS_PORT', () => {
    process.env.REDIS_PORT = 'not-a-port';
    expect(() => validateEnvironment()).toThrow(/REDIS_PORT/);
  });

  it('rejects an out-of-range WORKER_CONCURRENCY', () => {
    process.env.WORKER_CONCURRENCY = '0';
    expect(() => validateEnvironment()).toThrow(/WORKER_CONCURRENCY/);
  });

  it('rejects an unknown THROTTLE_STORAGE', () => {
    process.env.THROTTLE_STORAGE = 'memcached';
    expect(() => validateEnvironment()).toThrow(/THROTTLE_STORAGE/);
  });

  describe('in production', () => {
    beforeEach(() => {
      process.env.NODE_ENV = 'production';
      process.env.REDIS_HOST = 'redis';
      process.env.FRONTEND_URL = 'https://erp.example.com';
    });

    it('requires REDIS_HOST', () => {
      delete process.env.REDIS_HOST;
      expect(() => validateEnvironment()).toThrow(/REDIS_HOST/);
    });

    it('requires FRONTEND_URL', () => {
      delete process.env.FRONTEND_URL;
      expect(() => validateEnvironment()).toThrow(/FRONTEND_URL/);
    });

    it('rejects development JWT secrets', () => {
      process.env.JWT_ACCESS_SECRET = 'dev-access-secret-change-me';
      expect(() => validateEnvironment()).toThrow(/JWT_ACCESS_SECRET/);
    });

    it('rejects identical access and refresh secrets', () => {
      process.env.JWT_REFRESH_SECRET = process.env.JWT_ACCESS_SECRET;
      expect(() => validateEnvironment()).toThrow(/different/);
    });

    it('rejects the development database password', () => {
      process.env.DATABASE_URL = 'postgresql://erp:erp@localhost:5433/erp?schema=public';
      expect(() => validateEnvironment()).toThrow(/database password/);
    });

    it('rejects a wildcard FRONTEND_URL', () => {
      process.env.FRONTEND_URL = 'https://*.example.com';
      expect(() => validateEnvironment()).toThrow(/wildcard/);
    });

    it('accepts a fully valid production configuration', () => {
      expect(() => validateEnvironment()).not.toThrow();
    });
  });
});

describe('isProductionEnvironment', () => {
  const original = process.env.NODE_ENV;

  afterEach(() => {
    process.env.NODE_ENV = original;
  });

  it('matches production case-insensitively', () => {
    process.env.NODE_ENV = 'Production';
    expect(isProductionEnvironment()).toBe(true);
  });

  it('treats an undefined NODE_ENV as development', () => {
    delete process.env.NODE_ENV;
    expect(isProductionEnvironment()).toBe(false);
  });
});
