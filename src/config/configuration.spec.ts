import configuration, { isJsonLogging } from './configuration';

describe('configuration', () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
  });

  it('returns sane defaults for application and infrastructure settings', () => {
    delete process.env.REDIS_HOST;
    delete process.env.REDIS_PORT;
    delete process.env.PORT;
    delete process.env.WORKER_CONCURRENCY;
    delete process.env.THROTTLE_STORAGE;
    const config = configuration();
    expect(config.app.port).toBe(3001);
    expect(config.app.apiPrefix).toBe('api/v1');
    expect(config.redis.host).toBe('localhost');
    expect(config.redis.port).toBe(6379);
    expect(config.redis.db).toBe(0);
    expect(config.worker.concurrency).toBe(10);
    expect(config.throttle.storage).toBe('memory');
  });

  it('parses the throttle window from seconds to milliseconds', () => {
    process.env.THROTTLE_TTL = '30';
    process.env.THROTTLE_LIMIT = '50';
    const config = configuration();
    expect(config.throttle.ttl).toBe(30000);
    expect(config.throttle.limit).toBe(50);
  });

  it('selects redis throttler storage and reads connection settings from env', () => {
    process.env.THROTTLE_STORAGE = 'redis';
    process.env.REDIS_HOST = 'redis';
    process.env.REDIS_PORT = '6380';
    process.env.REDIS_PASSWORD = 'secret';
    process.env.REDIS_TLS = 'true';
    const config = configuration();
    expect(config.throttle.storage).toBe('redis');
    expect(config.redis).toMatchObject({
      host: 'redis',
      port: 6380,
      password: 'secret',
      tls: true,
    });
  });

  it('toggles metrics and swagger from the environment', () => {
    process.env.METRICS_ENABLED = 'false';
    process.env.ENABLE_SWAGGER = 'true';
    const config = configuration();
    expect(config.app.metricsEnabled).toBe(false);
    expect(config.app.swaggerEnabled).toBe(true);
  });
});

describe('isJsonLogging', () => {
  const original = { ...process.env };
  afterEach(() => {
    process.env = { ...original };
  });

  it('honours an explicit LOG_FORMAT=json', () => {
    process.env.LOG_FORMAT = 'json';
    expect(isJsonLogging()).toBe(true);
  });

  it('defaults to text logging outside production', () => {
    delete process.env.LOG_FORMAT;
    process.env.NODE_ENV = 'development';
    expect(isJsonLogging()).toBe(false);
  });

  it('defaults to json logging in production', () => {
    delete process.env.LOG_FORMAT;
    process.env.NODE_ENV = 'production';
    expect(isJsonLogging()).toBe(true);
  });
});
