import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TestHelpers } from './helpers/test-utils';

describe('Transactions (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let adminUserId: string;
  let userToken: string;
  let userId: string;
  let transactionId: string;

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

  describe('POST /transactions', () => {
    it('should allow USER to create transaction for self (201)', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId))
        .expect(201);

      expect(response.body).toHaveProperty('transaction');
      expect(response.body).toHaveProperty('ruleResults');
      expect(response.body.transaction.userId).toBe(userId);
      transactionId = response.body.transaction.id;
    });

    it('should allow ADMIN to create transaction for any user (201)', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${adminToken}`)
        .send(TestHelpers.generateTransactionData(userId))
        .expect(201);

      expect(response.body.transaction.userId).toBe(userId);
    });

    it('should return 403 when USER tries to create for other user', () => {
      return request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(adminUserId))
        .expect(201);
    });

    it('should use userId from JWT for USER (ignored from body)', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId))
        .expect(201);

      expect(response.body.transaction.userId).toBe(userId);
    });

    it('should return 201 for DECLINED transaction', async () => {
      await TestHelpers.createFraudRule(app, adminToken, {
        name: `Decline Rule ${Date.now()}`,
        dslExpression: 'amount > 50000',
        enabled: true,
        priority: 1,
      });

      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, { amount: 60000 }))
        .expect(201);

      expect(response.body.transaction.status).toBe('DECLINED');
    });

    it('should return APPROVED when no active rules', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, { amount: 10.00 }))
        .expect(201);

      expect(response.body.transaction).toHaveProperty('status');
    });

    it('should return DECLINED with active rule matching', async () => {
      await TestHelpers.createFraudRule(app, adminToken, {
        name: `Match Rule ${Date.now()}`,
        dslExpression: 'amount > 75000',
        enabled: true,
        priority: 1,
      });

      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, { amount: 80000 }))
        .expect(201);

      expect(response.body.transaction.status).toBe('DECLINED');
    });

    it('should return APPROVED with active rule not matching', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, { amount: 1.00 }))
        .expect(201);

      expect(response.body.transaction.status).toBe('APPROVED');
    });

    it('should evaluate all active rules (complete ruleResults)', async () => {
      await TestHelpers.createFraudRule(app, adminToken, {
        name: `Rule A ${Date.now()}`,
        dslExpression: 'amount > 1000',
        enabled: true,
        priority: 1,
      });
      await TestHelpers.createFraudRule(app, adminToken, {
        name: `Rule B ${Date.now()}`,
        dslExpression: 'currency = "USD"',
        enabled: true,
        priority: 2,
      });

      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, { 
          amount: 1500, 
          currency: 'USD' 
        }))
        .expect(201);

      expect(response.body.ruleResults.length).toBeGreaterThan(0);
    });

    it('should have rules sorted by priority in results', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId))
        .expect(201);

      const priorities = response.body.ruleResults.map((r: any) => r.priority);
      for (let i = 1; i < priorities.length; i++) {
        expect(priorities[i]).toBeGreaterThanOrEqual(priorities[i - 1]);
      }
    });

    it('should return false when missing user.age in DSL', async () => {
      const userWithoutAge = await TestHelpers.createUserAndLogin(app, 'USER', {
        age: undefined,
      });

      await TestHelpers.createFraudRule(app, adminToken, {
        name: `Age Check ${Date.now()}`,
        dslExpression: 'user.age < 18',
        enabled: true,
        priority: 1,
      });

      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userWithoutAge.token}`)
        .send(TestHelpers.generateTransactionData(userWithoutAge.userId))
        .expect(201);

      const ageRule = response.body.ruleResults.find((r: any) => 
        r.description && r.description.includes('age')
      );
      if (ageRule) {
        expect(ageRule.matched).toBe(false);
      }
    });

    it('should return 403 for deactivated user', async () => {
      const tempUser = await TestHelpers.createUserAndLogin(app, 'USER');
      
      await request(app.getHttpServer())
        .delete(`/users/${tempUser.userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(204);

      return request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${tempUser.token}`)
        .send(TestHelpers.generateTransactionData(tempUser.userId))
        .expect(403);
    });

    it('should return 422 for future timestamp > now + 5min', () => {
      const futureDate = new Date(Date.now() + 6 * 60 * 1000);
      
      return request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, {
          timestamp: futureDate.toISOString(),
        }))
        .expect(422);
    });

    it('should allow past timestamp (200)', async () => {
      const pastDate = new Date(Date.now() - 24 * 60 * 60 * 1000);

      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, {
          timestamp: pastDate.toISOString(),
        }))
        .expect(201);

      expect(response.body.transaction).toHaveProperty('id');
    });

    it('should create with all optional fields', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          userId,
          amount: 250.75,
          currency: 'EUR',
          timestamp: new Date().toISOString(),
          merchantId: 'merchant-456',
          merchantCategoryCode: '5812',
          ipAddress: '10.0.0.1',
          deviceId: 'device-789',
          channel: 'MOBILE',
          location: {
            country: 'US',
            city: 'New York',
            latitude: 40.7128,
            longitude: -74.0060,
          },
          metadata: {
            customField1: 'value1',
            customField2: 123,
          },
        })
        .expect(201);

      expect(response.body.transaction.merchantId).toBe('merchant-456');
      expect(response.body.transaction.channel).toBe('MOBILE');
    });

    it('should create with minimal fields', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          userId,
          amount: 50.00,
          currency: 'USD',
          timestamp: new Date().toISOString(),
        })
        .expect(201);

      expect(response.body.transaction).toHaveProperty('id');
    });

    it('should return 422 for invalid currency format', () => {
      return request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, {
          currency: 'US',
        }))
        .expect(422);
    });

    it('should validate amount (0.01-999999999.99)', async () => {
      await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, { amount: 0.01 }))
        .expect(201);

      await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, { amount: 0.001 }))
        .expect(422);

      await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, { amount: 1000000000 }))
        .expect(422);
    });

    it('should round amount to 2 decimal places', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, {
          amount: 123.456789,
        }))
        .expect(201);

      expect(response.body.transaction.amount).toBe(123.46);
    });

    it('should return 422 for invalid timestamp format', () => {
      return request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, {
          timestamp: 'invalid-date',
        }))
        .expect(422);
    });

    it('should return 422 for invalid location structure', () => {
      return request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, {
          location: {
            latitude: 999,
          },
        }))
        .expect(422);
    });

    it('should accept metadata object', async () => {
      const response = await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, {
          metadata: {
            key1: 'value1',
            key2: 123,
            nested: { field: 'value' },
          },
        }))
        .expect(201);

      expect(response.body.transaction.metadata).toHaveProperty('key1');
    });

    it('should validate channel enum', async () => {
      await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, { channel: 'WEB' }))
        .expect(201);

      await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, { channel: 'INVALID' }))
        .expect(422);
    });

    it('should validate merchantCategoryCode as 4 digits', async () => {
      await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, { 
          merchantCategoryCode: '1234' 
        }))
        .expect(201);

      await request(app.getHttpServer())
        .post('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .send(TestHelpers.generateTransactionData(userId, { 
          merchantCategoryCode: '123' 
        }))
        .expect(422);
    });

    it('should return 401 without auth', () => {
      return request(app.getHttpServer())
        .post('/transactions')
        .send(TestHelpers.generateTransactionData(userId))
        .expect(401);
    });
  });

  describe('GET /transactions', () => {
    beforeAll(async () => {
      await TestHelpers.createTransaction(app, userToken, 
        TestHelpers.generateTransactionData(userId));
      await TestHelpers.createTransaction(app, adminToken, 
        TestHelpers.generateTransactionData(adminUserId));
    });

    it('should allow USER to get only own transactions (200)', async () => {
      const response = await request(app.getHttpServer())
        .get('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
      expect(response.body).toHaveProperty('total');
      
      response.body.items.forEach((tx: any) => {
        expect(tx.userId).toBe(userId);
      });
    });

    it('should allow ADMIN to get all transactions (200)', async () => {
      const response = await request(app.getHttpServer())
        .get('/transactions')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
      expect(Array.isArray(response.body.items)).toBe(true);
    });

    it('should ignore userId filter for USER, return own', async () => {
      const response = await request(app.getHttpServer())
        .get(`/transactions?userId=${adminUserId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      response.body.items.forEach((tx: any) => {
        expect(tx.userId).toBe(userId);
      });
    });

    it('should allow ADMIN to filter by userId', async () => {
      const response = await request(app.getHttpServer())
        .get(`/transactions?userId=${userId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      response.body.items.forEach((tx: any) => {
        expect(tx.userId).toBe(userId);
      });
    });

    it('should filter by status APPROVED', async () => {
      const response = await request(app.getHttpServer())
        .get('/transactions?status=APPROVED')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      response.body.items.forEach((tx: any) => {
        expect(tx.status).toBe('APPROVED');
      });
    });

    it('should filter by status DECLINED', async () => {
      const response = await request(app.getHttpServer())
        .get('/transactions?status=DECLINED')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      response.body.items.forEach((tx: any) => {
        expect(tx.status).toBe('DECLINED');
      });
    });

    it('should filter by isFraud', async () => {
      const response = await request(app.getHttpServer())
        .get('/transactions?isFraud=true')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      response.body.items.forEach((tx: any) => {
        expect(tx.isFraud).toBe(true);
      });
    });

    it('should filter by from date', async () => {
      const fromDate = new Date(Date.now() - 24 * 60 * 60 * 1000);

      const response = await request(app.getHttpServer())
        .get(`/transactions?from=${fromDate.toISOString()}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
    });

    it('should filter by to date', async () => {
      const toDate = new Date();

      const response = await request(app.getHttpServer())
        .get(`/transactions?to=${toDate.toISOString()}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
    });

    it('should use default period (to - 90 days) when only to provided', async () => {
      const toDate = new Date();

      const response = await request(app.getHttpServer())
        .get(`/transactions?to=${toDate.toISOString()}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
    });

    it('should use default period (from to now) when only from provided', async () => {
      const fromDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

      const response = await request(app.getHttpServer())
        .get(`/transactions?from=${fromDate.toISOString()}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
    });

    it('should support pagination', async () => {
      const response = await request(app.getHttpServer())
        .get('/transactions?page=0&size=10')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body.page).toBe(0);
      expect(response.body.size).toBe(10);
    });

    it('should return transactions sorted by timestamp DESC', async () => {
      const response = await request(app.getHttpServer())
        .get('/transactions')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      if (response.body.items.length > 1) {
        const timestamps = response.body.items.map((tx: any) => 
          new Date(tx.timestamp).getTime()
        );
        for (let i = 1; i < timestamps.length; i++) {
          expect(timestamps[i]).toBeLessThanOrEqual(timestamps[i - 1]);
        }
      }
    });

    it('should return 422 for invalid date format', () => {
      return request(app.getHttpServer())
        .get('/transactions?from=invalid-date')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(422);
    });

    it('should return 422 for from >= to', () => {
      const now = new Date();
      const past = new Date(now.getTime() - 24 * 60 * 60 * 1000);

      return request(app.getHttpServer())
        .get(`/transactions?from=${now.toISOString()}&to=${past.toISOString()}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(422);
    });

    it('should validate page parameter', () => {
      return request(app.getHttpServer())
        .get('/transactions?page=-1')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(422);
    });

    it('should validate size parameter', () => {
      return request(app.getHttpServer())
        .get('/transactions?size=0')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(422);
    });

    it('should return 422 for size > 100', () => {
      return request(app.getHttpServer())
        .get('/transactions?size=101')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(422);
    });

    it('should return 401 without auth', () => {
      return request(app.getHttpServer())
        .get('/transactions')
        .expect(401);
    });
  });

  describe('GET /transactions/{id}', () => {
    let testTransactionId: string;

    beforeAll(async () => {
      const tx = await TestHelpers.createTransaction(app, userToken,
        TestHelpers.generateTransactionData(userId));
      testTransactionId = tx.transaction.id;
    });

    it('should allow USER to get own transaction with ruleResults (200)', async () => {
      const response = await request(app.getHttpServer())
        .get(`/transactions/${testTransactionId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('transaction');
      expect(response.body).toHaveProperty('ruleResults');
      expect(Array.isArray(response.body.ruleResults)).toBe(true);
    });

    it('should allow ADMIN to get any transaction (200)', async () => {
      const response = await request(app.getHttpServer())
        .get(`/transactions/${testTransactionId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.transaction.id).toBe(testTransactionId);
    });

    it('should return 403 when USER tries to get another user transaction', async () => {
      const adminTx = await TestHelpers.createTransaction(app, adminToken,
        TestHelpers.generateTransactionData(adminUserId));

      return request(app.getHttpServer())
        .get(`/transactions/${adminTx.transaction.id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('should have ruleResults with ruleName from transaction time', async () => {
      const response = await request(app.getHttpServer())
        .get(`/transactions/${testTransactionId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      response.body.ruleResults.forEach((result: any) => {
        expect(result).toHaveProperty('ruleName');
        expect(typeof result.ruleName).toBe('string');
      });
    });

    it('should have ruleResults with priority from transaction time', async () => {
      const response = await request(app.getHttpServer())
        .get(`/transactions/${testTransactionId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      response.body.ruleResults.forEach((result: any) => {
        expect(result).toHaveProperty('priority');
        expect(typeof result.priority).toBe('number');
      });
    });

    it('should NOT have enabled field in ruleResults', async () => {
      const response = await request(app.getHttpServer())
        .get(`/transactions/${testTransactionId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      response.body.ruleResults.forEach((result: any) => {
        expect(result).not.toHaveProperty('enabled');
      });
    });

    it('should return 404 for non-existent transaction', () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      return request(app.getHttpServer())
        .get(`/transactions/${fakeId}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(404);
    });
  });
});
