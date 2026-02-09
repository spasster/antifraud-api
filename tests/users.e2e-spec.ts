import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TestHelpers } from './helpers/test-utils';

describe('Users (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let adminUserId: string;
  let userToken: string;
  let userId: string;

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

    const admin = await TestHelpers.createUserAndLogin(app, 'ADMIN');
    adminToken = admin.token;
    adminUserId = admin.userId;

    const user = await TestHelpers.createUserAndLogin(app, 'USER');
    userToken = user.token;
    userId = user.userId;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /users', () => {
    it('should allow ADMIN to list all users (200)', async () => {
      const response = await request(app.getHttpServer())
        .get('/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
      expect(response.body).toHaveProperty('total');
      expect(response.body).toHaveProperty('page');
      expect(response.body).toHaveProperty('size');
      expect(Array.isArray(response.body.items)).toBe(true);
    });

    it('should return 403 for USER', () => {
      return request(app.getHttpServer())
        .get('/users')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('should support pagination (page, size)', async () => {
      const response = await request(app.getHttpServer())
        .get('/users?page=0&size=10')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.page).toBe(0);
      expect(response.body.size).toBe(10);
    });

    it('should return users sorted by createdAt ASC', async () => {
      const response = await request(app.getHttpServer())
        .get('/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      if (response.body.items.length > 1) {
        const dates = response.body.items.map((u: any) => new Date(u.createdAt).getTime());
        for (let i = 1; i < dates.length; i++) {
          expect(dates[i]).toBeGreaterThanOrEqual(dates[i - 1]);
        }
      }
    });

    it('should return 422 for invalid page', () => {
      return request(app.getHttpServer())
        .get('/users?page=-1')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(422);
    });

    it('should return 422 for invalid size', () => {
      return request(app.getHttpServer())
        .get('/users?size=0')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(422);
    });

    it('should return 401 without auth', () => {
      return request(app.getHttpServer())
        .get('/users')
        .expect(401);
    });

    it('should return 422 for size > 100', () => {
      return request(app.getHttpServer())
        .get('/users?size=101')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(422);
    });
  });

  describe('POST /users', () => {
    it('should allow ADMIN to create user (201)', async () => {
      const response = await request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: `new-user-${Date.now()}@example.com`,
          password: 'Password123',
          fullName: 'New User',
          role: 'USER',
        })
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.role).toBe('USER');
    });

    it('should return 403 for USER', () => {
      return request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          email: `new-user-${Date.now()}@example.com`,
          password: 'Password123',
          fullName: 'New User',
          role: 'USER',
        })
        .expect(403);
    });

    it('should create user with all fields', async () => {
      const response = await request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: `full-user-${Date.now()}@example.com`,
          password: 'Password123',
          fullName: 'Full User',
          role: 'USER',
          age: 30,
          region: 'EU',
          gender: 'FEMALE',
          maritalStatus: 'MARRIED',
        })
        .expect(201);

      expect(response.body.age).toBe(30);
      expect(response.body.region).toBe('EU');
    });

    it('should create user with minimal fields', async () => {
      const response = await request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: `minimal-user-${Date.now()}@example.com`,
          password: 'Password123',
          fullName: 'Minimal User',
          role: 'USER',
        })
        .expect(201);

      expect(response.body).toHaveProperty('id');
    });

    it('should return 409 for duplicate email', async () => {
      const email = `duplicate-${Date.now()}@example.com`;

      await request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email,
          password: 'Password123',
          fullName: 'First User',
          role: 'USER',
        })
        .expect(201);

      return request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email,
          password: 'Password123',
          fullName: 'Second User',
          role: 'USER',
        })
        .expect(409);
    });

    it('should allow creating ADMIN user', async () => {
      const response = await request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: `admin-${Date.now()}@example.com`,
          password: 'Password123',
          fullName: 'Admin User',
          role: 'ADMIN',
        })
        .expect(201);

      expect(response.body.role).toBe('ADMIN');
    });

    it('should allow creating USER user', async () => {
      const response = await request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: `user-${Date.now()}@example.com`,
          password: 'Password123',
          fullName: 'User User',
          role: 'USER',
        })
        .expect(201);

      expect(response.body.role).toBe('USER');
    });

    it('should return 422 for invalid role', () => {
      return request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: `user-${Date.now()}@example.com`,
          password: 'Password123',
          fullName: 'User',
          role: 'INVALID',
        })
        .expect(422);
    });

    it('should return 422 for missing required fields', () => {
      return request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          email: `user-${Date.now()}@example.com`,
        })
        .expect(422);
    });

    it('should return 401 without auth', () => {
      return request(app.getHttpServer())
        .post('/users')
        .send({
          email: `user-${Date.now()}@example.com`,
          password: 'Password123',
          fullName: 'User',
          role: 'USER',
        })
        .expect(401);
    });
  });

  describe('GET /users/me', () => {
    it('should allow USER to get own profile (200)', async () => {
      const response = await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body.id).toBe(userId);
    });

    it('should allow ADMIN to get own profile (200)', async () => {
      const response = await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.id).toBe(adminUserId);
    });

    it('should return 401 without auth', () => {
      return request(app.getHttpServer())
        .get('/users/me')
        .expect(401);
    });
  });

  describe('PUT /users/me', () => {
    it('should allow USER to update own profile (200)', async () => {
      const response = await request(app.getHttpServer())
        .put('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          fullName: 'Updated User Name',
          age: 25,
          region: 'US',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
        })
        .expect(200);

      expect(response.body.fullName).toBe('Updated User Name');
    });

    it('should allow ADMIN to update own profile (200)', async () => {
      const response = await request(app.getHttpServer())
        .put('/users/me')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Updated Admin Name',
          age: 35,
          region: 'EU',
          gender: 'FEMALE',
          maritalStatus: 'MARRIED',
        })
        .expect(200);

      expect(response.body.fullName).toBe('Updated Admin Name');
    });

    it('should return 403 when USER tries to change role', () => {
      return request(app.getHttpServer())
        .put('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          fullName: 'User Name',
          age: 25,
          region: 'US',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
          role: 'ADMIN',
        })
        .expect(403);
    });

    it('should return 403 when USER tries to change isActive', () => {
      return request(app.getHttpServer())
        .put('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          fullName: 'User Name',
          age: 25,
          region: 'US',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
          isActive: false,
        })
        .expect(403);
    });

    it('should allow ADMIN to change role', async () => {
      const response = await request(app.getHttpServer())
        .put('/users/me')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Admin Name',
          age: 35,
          region: 'EU',
          gender: 'FEMALE',
          maritalStatus: 'MARRIED',
          role: 'ADMIN',
        })
        .expect(200);

      expect(response.body.role).toBe('ADMIN');
    });

    it('should allow ADMIN to change isActive', async () => {
      const response = await request(app.getHttpServer())
        .put('/users/me')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Admin Name',
          age: 35,
          region: 'EU',
          gender: 'FEMALE',
          maritalStatus: 'MARRIED',
          isActive: true,
        })
        .expect(200);

      expect(response.body.isActive).toBe(true);
    });

    it('should return 422 when fullName is null', () => {
      return request(app.getHttpServer())
        .put('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          fullName: null,
          age: 25,
          region: 'US',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
        })
        .expect(422);
    });

    it('should allow age to be null (200)', async () => {
      const response = await request(app.getHttpServer())
        .put('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          fullName: 'User Name',
          age: null,
          region: 'US',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
        })
        .expect(200);

      expect(response.body.age).toBeNull();
    });

    it('should allow region to be null (200)', async () => {
      const response = await request(app.getHttpServer())
        .put('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          fullName: 'User Name',
          age: 25,
          region: null,
          gender: 'MALE',
          maritalStatus: 'SINGLE',
        })
        .expect(200);

      expect(response.body.region).toBeNull();
    });

    it('should ignore email field (not updated)', async () => {
      const originalEmail = (await request(app.getHttpServer())
        .get('/users/me')
        .set('Authorization', `Bearer ${userToken}`)).body.email;

      const response = await request(app.getHttpServer())
        .put('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          email: 'newemail@example.com',
          fullName: 'User Name',
          age: 25,
          region: 'US',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
        })
        .expect(200);

      expect(response.body.email).toBe(originalEmail);
    });

    it('should return 422 for missing required key', () => {
      return request(app.getHttpServer())
        .put('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          age: 25,
          region: 'US',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
        })
        .expect(422);
    });

    it('should ignore extra fields (200)', async () => {
      const response = await request(app.getHttpServer())
        .put('/users/me')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          fullName: 'User Name',
          age: 25,
          region: 'US',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
          extraField: 'should be ignored',
        })
        .expect(200);

      expect(response.body).not.toHaveProperty('extraField');
    });
  });

  describe('GET /users/{id}', () => {
    it('should allow ADMIN to get any user (200)', async () => {
      const response = await request(app.getHttpServer())
        .get(`/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.id).toBe(userId);
    });

    it('should allow USER to get own profile (200)', async () => {
      const response = await request(app.getHttpServer())
        .get(`/users/${userId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body.id).toBe(userId);
    });

    it('should return 403 when USER tries to get another user (even if not exists)', () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      return request(app.getHttpServer())
        .get(`/users/${fakeId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('should return 404 for non-existent user (ADMIN)', () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      return request(app.getHttpServer())
        .get(`/users/${fakeId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
    });

    it('should return 401 without auth', () => {
      return request(app.getHttpServer())
        .get(`/users/${userId}`)
        .expect(401);
    });
  });

  describe('PUT /users/{id}', () => {
    it('should allow ADMIN to update any user (200)', async () => {
      const response = await request(app.getHttpServer())
        .put(`/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'Admin Updated User',
          age: 30,
          region: 'EU',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
        })
        .expect(200);

      expect(response.body.fullName).toBe('Admin Updated User');
    });

    it('should allow USER to update own profile only (200)', async () => {
      const response = await request(app.getHttpServer())
        .put(`/users/${userId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          fullName: 'User Self Update',
          age: 28,
          region: 'US',
          gender: 'FEMALE',
          maritalStatus: 'SINGLE',
        })
        .expect(200);

      expect(response.body.fullName).toBe('User Self Update');
    });

    it('should return 403 when USER tries to update another user', () => {
      return request(app.getHttpServer())
        .put(`/users/${adminUserId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          fullName: 'Trying to Update Admin',
          age: 30,
          region: 'EU',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
        })
        .expect(403);
    });

    it('should allow ADMIN to change role and isActive', async () => {
      const response = await request(app.getHttpServer())
        .put(`/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'User Name',
          age: 30,
          region: 'EU',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
          role: 'USER',
          isActive: true,
        })
        .expect(200);

      expect(response.body.role).toBe('USER');
      expect(response.body.isActive).toBe(true);
    });

    it('should return 422 when ADMIN passes null for role or isActive', () => {
      return request(app.getHttpServer())
        .put(`/users/${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          fullName: 'User Name',
          age: 30,
          region: 'EU',
          gender: 'MALE',
          maritalStatus: 'SINGLE',
          role: null,
        })
        .expect(422);
    });
  });

  describe('DELETE /users/{id}', () => {
    it('should allow ADMIN to deactivate user (204)', async () => {
      const newUser = await TestHelpers.createUserAndLogin(app, 'USER');

      return request(app.getHttpServer())
        .delete(`/users/${newUser.userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(204);
    });

    it('should allow ADMIN to deactivate self (204)', async () => {
      const tempAdmin = await TestHelpers.createUserAndLogin(app, 'ADMIN');

      return request(app.getHttpServer())
        .delete(`/users/${tempAdmin.userId}`)
        .set('Authorization', `Bearer ${tempAdmin.token}`)
        .expect(204);
    });
  });
});
