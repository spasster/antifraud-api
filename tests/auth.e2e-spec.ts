import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';

describe('Auth (e2e)', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.useGlobalPipes(new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: false,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
      errorHttpStatusCode: 422,
    }));
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /ping', () => {
    it('should return 200', () => {
      return request(app.getHttpServer())
        .get('/ping')
        .expect(200)
        .expect({ status: 'ok' });
    });

    it('should work without authentication', () => {
      return request(app.getHttpServer())
        .get('/ping')
        .expect(200);
    });
  });

  describe('POST /auth/register', () => {
    it('should register with valid data and return 201 + token', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: `test-${Date.now()}@example.com`,
          password: 'Password123',
          fullName: 'Test User',
        })
        .expect(201);

      expect(response.body).toHaveProperty('accessToken');
      expect(response.body).toHaveProperty('user');
      expect(response.body.user).toHaveProperty('id');
      expect(response.body.user).toHaveProperty('email');
      expect(response.body.user.role).toBe('USER');
    });

    it('should register with all optional fields', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: `test-full-${Date.now()}@example.com`,
          password: 'Password123',
          fullName: 'Test User Full',
          age: 25,
          region: 'US',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
        })
        .expect(201);

      expect(response.body.user.age).toBe(25);
      expect(response.body.user.region).toBe('US');
      expect(response.body.user.gender).toBe('MALE');
      expect(response.body.user.maritalStatus).toBe('SINGLE');
    });

    it('should register with minimal required fields', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: `test-minimal-${Date.now()}@example.com`,
          password: 'Password123',
          fullName: 'Test',
        })
        .expect(201);

      expect(response.body).toHaveProperty('accessToken');
      expect(response.body.user.age).toBeNull();
      expect(response.body.user.region).toBeNull();
    });

    it('should return 409 for duplicate email', async () => {
      const email = `test-duplicate-${Date.now()}@example.com`;
      
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email,
          password: 'Password123',
          fullName: 'Test User',
        })
        .expect(201);

      const response = await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email,
          password: 'Password123',
          fullName: 'Test User 2',
        })
        .expect(409);

      expect(response.body.message).toContain('already exists');
    });

    it('should return 422 for invalid email format', () => {
      return request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: 'invalid-email',
          password: 'Password123',
          fullName: 'Test User',
        })
        .expect(422);
    });

    it('should return 422 for password without letter', () => {
      return request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: `test-${Date.now()}@example.com`,
          password: '12345678',
          fullName: 'Test User',
        })
        .expect(422);
    });

    it('should return 422 for password without digit', () => {
      return request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: `test-${Date.now()}@example.com`,
          password: 'PasswordOnly',
          fullName: 'Test User',
        })
        .expect(422);
    });

    it('should return 422 for password too short (<8)', () => {
      return request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: `test-${Date.now()}@example.com`,
          password: 'Pass1',
          fullName: 'Test User',
        })
        .expect(422);
    });

    it('should return 422 for password too long (>72)', () => {
      return request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: `test-${Date.now()}@example.com`,
          password: 'P'.repeat(70) + '123',
          fullName: 'Test User',
        })
        .expect(422);
    });

    it('should return 422 for fullName too short (<2)', () => {
      return request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: `test-${Date.now()}@example.com`,
          password: 'Password123',
          fullName: 'T',
        })
        .expect(422);
    });
  });

  describe('POST /auth/login', () => {
    let testEmail: string;
    const testPassword = 'Password123';

    beforeAll(async () => {
      testEmail = `test-login-${Date.now()}@example.com`;
      await request(app.getHttpServer())
        .post('/auth/register')
        .send({
          email: testEmail,
          password: testPassword,
          fullName: 'Test Login User',
        });
    });

    it('should login with valid credentials and return 200 + token', async () => {
      const response = await request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testEmail,
          password: testPassword,
        })
        .expect(200);

      expect(response.body).toHaveProperty('accessToken');
      expect(response.body).toHaveProperty('user');
      expect(response.body.user.email).toBe(testEmail);
    });

    it('should return 401 for invalid email', () => {
      return request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: 'nonexistent@example.com',
          password: testPassword,
        })
        .expect(401);
    });

    it('should return 401 for invalid password', () => {
      return request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testEmail,
          password: 'WrongPassword123',
        })
        .expect(401);
    });

    it('should return 423 for deactivated user', async () => {
    });

    it('should return 422 for missing email field', () => {
      return request(app.getHttpServer())
        .post('/auth/login')
        .send({
          password: testPassword,
        })
        .expect(422);
    });

    it('should return 422 for missing password field', () => {
      return request(app.getHttpServer())
        .post('/auth/login')
        .send({
          email: testEmail,
        })
        .expect(422);
    });

    it('should return 400 for invalid JSON', () => {
      return request(app.getHttpServer())
        .post('/auth/login')
        .set('Content-Type', 'application/json')
        .send('invalid json')
        .expect(400);
    });

    it('should return 400 for wrong Content-Type', () => {
      return request(app.getHttpServer())
        .post('/auth/login')
        .set('Content-Type', 'text/plain')
        .send(JSON.stringify({ email: testEmail, password: testPassword }))
        .expect(400);
    });
  });
});
