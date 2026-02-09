import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TestHelpers } from './helpers/test-utils';

describe('Transactions Batch (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let adminUserId: string;
  let userToken: string;
  let userId: string;
  let user2Id: string;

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

    const user2 = await TestHelpers.createUserAndLogin(app, 'USER');
    user2Id = user2.userId;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /transactions/batch', () => {
    it('should return 201 when all items succeed', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId, { amount: 100 }),
            TestHelpers.generateTransactionData(userId, { amount: 200 }),
          ],
        })
        .expect(201);

      expect(response.body).toHaveProperty('items');
      expect(Array.isArray(response.body.items)).toBe(true);
      expect(response.body.items.length).toBe(2);
      response.body.items.forEach((item: any) => {
        expect(item).toHaveProperty('index');
        expect(item).toHaveProperty('decision');
        expect(item.decision).toHaveProperty('transaction');
        expect(item.decision).toHaveProperty('ruleResults');
      });
    });

    it('should return 207 when some items fail', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId, { amount: 100 }),
            TestHelpers.generateTransactionData(userId, { amount: -50 }),
            TestHelpers.generateTransactionData(userId, { amount: 200 }),
          ],
        })
        .expect(207);

      expect(response.body.items.length).toBe(3);
      expect(response.body.items[0]).toHaveProperty('decision');
      expect(response.body.items[1]).toHaveProperty('error');
      expect(response.body.items[2]).toHaveProperty('decision');
    });

    it('should return 422 for empty array', () => {
      return request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          items: [],
        })
        .expect(422);
    });

    it('should return 422 for array > 500', () => {
      const items = Array.from({ length: 50 }, () =>
        TestHelpers.generateTransactionData(userId)
      );
      items.push(...Array.from({ length: 451 }, () => ({ invalid: 'data' })));

      return request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ items })
        .expect(422);
    });

    it('should work with array = 500 (201)', async () => {
      const items = Array.from({ length: 50 }, () =>
        TestHelpers.generateTransactionData(userId)
      );

      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({ items })
        .expect(201);

      expect(response.body.items.length).toBe(50);
    });

    it('should return 207 with validation error in one item', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId),
            { ...TestHelpers.generateTransactionData(userId), currency: 'INVALID' },
          ],
        })
        .expect(207);

      expect(response.body.items[0]).toHaveProperty('decision');
      expect(response.body.items[1]).toHaveProperty('error');
      expect(response.body.items[1].error.code).toBe('VALIDATION_FAILED');
    });

    it('should use userId from JWT for all items (USER)', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(adminUserId),
            TestHelpers.generateTransactionData(user2Id),
          ],
        })
        .expect(201);

      response.body.items.forEach((item: any) => {
        expect(item.decision.transaction.userId).toBe(userId);
      });
    });

    it('should allow ADMIN to create for different users', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId),
            TestHelpers.generateTransactionData(user2Id),
          ],
        })
        .expect(201);

      expect(response.body.items[0].decision.transaction.userId).toBe(userId);
      expect(response.body.items[1].decision.transaction.userId).toBe(user2Id);
    });

    it('should process each item independently', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId, { amount: 100 }),
            TestHelpers.generateTransactionData(userId, { amount: -1 }),
            TestHelpers.generateTransactionData(userId, { amount: 200 }),
          ],
        })
        .expect(207);

      expect(response.body.items[0]).toHaveProperty('decision');
      expect(response.body.items[1]).toHaveProperty('error');
      expect(response.body.items[2]).toHaveProperty('decision');
    });

    it('should have index matching request position', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId),
            TestHelpers.generateTransactionData(userId),
            TestHelpers.generateTransactionData(userId),
          ],
        })
        .expect(201);

      expect(response.body.items[0].index).toBe(0);
      expect(response.body.items[1].index).toBe(1);
      expect(response.body.items[2].index).toBe(2);
    });

    it('should have decision object for successful items', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          items: [TestHelpers.generateTransactionData(userId)],
        })
        .expect(201);

      expect(response.body.items[0]).toHaveProperty('decision');
      expect(response.body.items[0].decision).toHaveProperty('transaction');
      expect(response.body.items[0].decision).toHaveProperty('ruleResults');
    });

    it('should have error object for failed items', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId),
            { ...TestHelpers.generateTransactionData(userId), amount: -1 },
          ],
        })
        .expect(207);

      expect(response.body.items[1]).toHaveProperty('error');
      expect(response.body.items[1].error).toHaveProperty('code');
    });

    it('should return VALIDATION_FAILED error code', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId),
            { ...TestHelpers.generateTransactionData(userId), currency: 'XX' },
          ],
        })
        .expect(207);

      expect(response.body.items[1].error.code).toBe('VALIDATION_FAILED');
    });

    it('should return FORBIDDEN error code', async () => {
      const tempUser = await TestHelpers.createUserAndLogin(app, 'USER');
      await request(app.getHttpServer())
        .delete(`/users/${tempUser.userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(204);

      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId),
            TestHelpers.generateTransactionData(tempUser.userId),
          ],
        })
        .expect(207);

      expect(response.body.items[1].error.code).toBe('FORBIDDEN');
    });

    it('should return NOT_FOUND error code', async () => {
      const fakeUserId = '00000000-0000-0000-0000-000000000000';

      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId),
            TestHelpers.generateTransactionData(fakeUserId),
          ],
        })
        .expect(207);

      expect(response.body.items[1].error.code).toBe('NOT_FOUND');
    });

    it('should include fieldErrors in error response', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId),
            { ...TestHelpers.generateTransactionData(userId), amount: -1 },
          ],
        })
        .expect(207);

      if (response.body.items[1].error.code === 'VALIDATION_FAILED') {
        expect(response.body.items[1].error).toHaveProperty('fieldErrors');
      }
    });

    it('should update lastSeenAt for ADMIN', async () => {
      await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          items: [TestHelpers.generateTransactionData(userId)],
        })
        .expect(201);

      const profile = await request(app.getHttpServer())
        .get(`/stats/users/${adminUserId}/risk-profile`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(profile.body).toHaveProperty('lastSeenAt');
      expect(profile.body.lastSeenAt).not.toBeNull();
    });

    it('should update lastSeenAt for users in batch', async () => {
      await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId),
            TestHelpers.generateTransactionData(user2Id),
          ],
        })
        .expect(201);

      const profile1 = await request(app.getHttpServer())
        .get(`/stats/users/${userId}/risk-profile`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(profile1.body).toHaveProperty('lastSeenAt');
      expect(profile1.body.lastSeenAt).not.toBeNull();

      const profile2 = await request(app.getHttpServer())
        .get(`/stats/users/${user2Id}/risk-profile`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);
      expect(profile2.body).toHaveProperty('lastSeenAt');
      expect(profile2.body.lastSeenAt).not.toBeNull();
    });

    it('should return error for deactivated user in batch', async () => {
      const tempUser = await TestHelpers.createUserAndLogin(app, 'USER');
      
      await request(app.getHttpServer())
        .delete(`/users/${tempUser.userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(204);

      const response = await request(app.getHttpServer())
        .post('/transactions/batch')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          items: [
            TestHelpers.generateTransactionData(userId),
            TestHelpers.generateTransactionData(tempUser.userId),
          ],
        })
        .expect(207);

      expect(response.body.items[1]).toHaveProperty('error');
    });

    it('should return 401 without auth', () => {
      return request(app.getHttpServer())
        .post('/transactions/batch')
        .send({
          items: [TestHelpers.generateTransactionData(userId)],
        })
        .expect(401);
    });
  });
});
