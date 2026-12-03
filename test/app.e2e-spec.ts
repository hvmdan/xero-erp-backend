import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { AppModule } from '../src/app.module';

/**
 * These tests require a running PostgreSQL + Redis (docker compose up -d).
 * Set RUN_E2E=true to enable them; otherwise they are skipped for unit runs.
 */
const describeE2E = process.env.RUN_E2E === 'true' ? describe : describe.skip;

describeE2E('ERP API (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({ imports: [AppModule] }).compile();
    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.enableCors();
    app.useGlobalPipes(
      new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }),
    );
    await app.init();
  });

  afterAll(async () => {
    await app?.close();
  });

  it('GET /api/v1/health returns a success envelope', async () => {
    const response = await request(app.getHttpServer()).get('/api/v1/health').expect(200);
    expect(response.body.success).toBe(true);
    expect(response.body.data.status).toBe('ok');
    expect(response.body.data.database).toBe('up');
    expect(response.body.data.redis).toBe('up');
  });

  it('registers a tenant, logs in and returns a protected profile', async () => {
    const suffix = Date.now();
    const email = `admin${suffix}@example.com`;
    const slug = `e2e-${suffix}`;
    const register = await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({
        tenantName: 'E2E Manufacturing',
        tenantSlug: slug,
        email,
        password: 'Str0ngPass!', // secret-scan:allow static e2e test fixture, not a real credential
        firstName: 'E2E',
        lastName: 'Admin',
      })
      .expect(201);
    expect(register.body.data.accessToken).toBeDefined();

    const login = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ email, password: 'Str0ngPass!' }) // secret-scan:allow static e2e test fixture, not a real credential
      .expect(201);
    const token = login.body.data.accessToken as string;
    expect(token).toBeDefined();

    const profile = await request(app.getHttpServer())
      .get('/api/v1/auth/profile')
      .set('Authorization', `Bearer ${token}`)
      .expect(200);
    expect(profile.body.data.email).toBe(email);
    expect(profile.body.data.roles).toContain('ADMIN');
  });

  it('rejects invalid registration payloads', async () => {
    await request(app.getHttpServer())
      .post('/api/v1/auth/register')
      .send({ email: 'not-an-email', password: 'weak' })
      .expect(400);
  });

  it('rejects unauthenticated access to customers', async () => {
    await request(app.getHttpServer()).get('/api/v1/customers').expect(401);
  });
});
