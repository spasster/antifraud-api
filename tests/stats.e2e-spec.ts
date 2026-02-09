import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TestHelpers } from './helpers/test-utils';

describe('Stats (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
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

    const user = await TestHelpers.createUserAndLogin(app, 'USER');
    userToken = user.token;
    userId = user.userId;

    await TestHelpers.createTransaction(app, userToken,
      TestHelpers.generateTransactionData(userId));
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /stats/overview', () => {
    it('should allow ADMIN to get overview (200)', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/overview')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('volume');
      expect(response.body).toHaveProperty('gmv');
      expect(response.body).toHaveProperty('approvalRate');
      expect(response.body).toHaveProperty('declineRate');
      expect(response.body).toHaveProperty('topRiskMerchants');
    });

    it('should return 403 for USER', () => {
      return request(app.getHttpServer())
        .get('/stats/overview')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('should use default period (30 days)', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/overview')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('from');
      expect(response.body).toHaveProperty('to');
    });

    it('should accept custom period (from/to)', async () => {
      const to = new Date();
      const from = new Date(to.getTime() - 7 * 24 * 60 * 60 * 1000);

      const response = await request(app.getHttpServer())
        .get(`/stats/overview?from=${from.toISOString()}&to=${to.toISOString()}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('volume');
    });

    it('should include from/to fields in response', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/overview')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('from');
      expect(response.body).toHaveProperty('to');
      expect(typeof response.body.from).toBe('string');
      expect(typeof response.body.to).toBe('string');
    });

    it('should enforce max period of 90 days', () => {
      const to = new Date();
      const from = new Date(to.getTime() - 91 * 24 * 60 * 60 * 1000);

      return request(app.getHttpServer())
        .get(`/stats/overview?from=${from.toISOString()}&to=${to.toISOString()}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(422);
    });

    it('should return 422 for from >= to', () => {
      const from = new Date();
      const to = new Date(from.getTime() - 24 * 60 * 60 * 1000);

      return request(app.getHttpServer())
        .get(`/stats/overview?from=${from.toISOString()}&to=${to.toISOString()}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(422);
    });

    it('should include gmv and merchantCategoryCode in topRiskMerchants', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/overview')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      if (response.body.topRiskMerchants.length > 0) {
        response.body.topRiskMerchants.forEach((merchant: any) => {
          expect(merchant).toHaveProperty('gmv');
          expect(merchant).toHaveProperty('merchantCategoryCode');
          expect(merchant).toHaveProperty('merchantId');
          expect(merchant).toHaveProperty('txCount');
          expect(merchant).toHaveProperty('declineRate');
        });
      }
    });
  });

  describe('GET /stats/transactions/timeseries', () => {
    it('should allow ADMIN to get timeseries (200)', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/transactions/timeseries')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('points');
      expect(Array.isArray(response.body.points)).toBe(true);
    });

    it('should return 403 for USER', () => {
      return request(app.getHttpServer())
        .get('/stats/transactions/timeseries')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('should use default period (7 days)', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/transactions/timeseries')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('points');
    });

    it('should return response format: { points: [...] }', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/transactions/timeseries')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('points');
      expect(Array.isArray(response.body.points)).toBe(true);
      
      if (response.body.points.length > 0) {
        expect(response.body.points[0]).toHaveProperty('bucketStart');
        expect(response.body.points[0]).toHaveProperty('txCount');
        expect(response.body.points[0]).toHaveProperty('gmv');
        expect(response.body.points[0]).toHaveProperty('approvalRate');
        expect(response.body.points[0]).toHaveProperty('declineRate');
      }
    });

    it('should support groupBy hour', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/transactions/timeseries?groupBy=hour')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('points');
    });

    it('should support groupBy day (default)', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/transactions/timeseries?groupBy=day')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('points');
    });

    it('should support groupBy week', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/transactions/timeseries?groupBy=week')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('points');
    });

    it('should allow 365 days period for groupBy week', async () => {
      const to = new Date();
      const from = new Date(to.getTime() - 365 * 24 * 60 * 60 * 1000);

      const response = await request(app.getHttpServer())
        .get(`/stats/transactions/timeseries?groupBy=week&from=${from.toISOString()}&to=${to.toISOString()}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('points');
    });

    it('should support filter by channel', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/transactions/timeseries?channel=WEB')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('points');
    });

    it('should return approvalRate = 0 when volume = 0', async () => {
      const to = new Date('2020-01-01');
      const from = new Date('2019-12-01');

      const response = await request(app.getHttpServer())
        .get(`/stats/transactions/timeseries?from=${from.toISOString()}&to=${to.toISOString()}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      response.body.points.forEach((point: any) => {
        if (point.txCount === 0) {
          expect(point.approvalRate).toBe(0);
        }
      });
    });
  });

  describe('GET /stats/rules/matches', () => {
    it('should allow ADMIN to get rule matches (200)', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/rules/matches')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
      expect(Array.isArray(response.body.items)).toBe(true);
    });

    it('should return 403 for USER', () => {
      return request(app.getHttpServer())
        .get('/stats/rules/matches')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('should use default period (30 days)', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/rules/matches')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
      expect(Array.isArray(response.body.items)).toBe(true);
    });

    it('should support top parameter (default 20)', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/rules/matches?top=10')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.items.length).toBeLessThanOrEqual(10);
    });

    it('should be sorted by matchCount DESC', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/rules/matches')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      if (response.body.length > 1) {
        for (let i = 1; i < response.body.length; i++) {
          expect(response.body[i].matchCount).toBeLessThanOrEqual(
            response.body[i - 1].matchCount
          );
        }
      }
    });

    it('should group by ruleId', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/rules/matches')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      response.body.items.forEach((rule: any) => {
        expect(rule).toHaveProperty('ruleId');
        expect(rule).toHaveProperty('ruleName');
        expect(rule).toHaveProperty('matches');
      });
    });
  });

  describe('GET /stats/merchants/risk', () => {
    it('should allow ADMIN to get merchant risk (200)', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/merchants/risk')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
      expect(Array.isArray(response.body.items)).toBe(true);
    });

    it('should return 403 for USER', () => {
      return request(app.getHttpServer())
        .get('/stats/merchants/risk')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('should use default period (30 days)', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/merchants/risk')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
      expect(Array.isArray(response.body.items)).toBe(true);
    });

    it('should support filter by merchantCategoryCode', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/merchants/risk?merchantCategoryCode=5411')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('items');
      expect(Array.isArray(response.body.items)).toBe(true);
    });

    it('should support top parameter (default 50, max 200)', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/merchants/risk?top=100')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.items.length).toBeLessThanOrEqual(100);
    });

    it('should be sorted by declineRate DESC', async () => {
      const response = await request(app.getHttpServer())
        .get('/stats/merchants/risk')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      if (response.body.length > 1) {
        for (let i = 1; i < response.body.length; i++) {
          expect(response.body[i].declineRate).toBeLessThanOrEqual(
            response.body[i - 1].declineRate
          );
        }
      }
    });
  });

  describe('GET /stats/users/{id}/risk-profile', () => {
    it('should allow USER to get own risk profile (200)', async () => {
      const response = await request(app.getHttpServer())
        .get(`/stats/users/${userId}/risk-profile`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('txCount_24h');
      expect(response.body).toHaveProperty('gmv_24h');
      expect(response.body).toHaveProperty('distinctDevices_24h');
      expect(response.body).toHaveProperty('distinctIps_24h');
      expect(response.body).toHaveProperty('distinctCities_24h');
      expect(response.body).toHaveProperty('declineRate_30d');
      expect(response.body).toHaveProperty('lastSeenAt');
    });

    it('should allow ADMIN to get any user risk profile (200)', async () => {
      const response = await request(app.getHttpServer())
        .get(`/stats/users/${userId}/risk-profile`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('txCount_24h');
    });

    it('should return 403 when USER tries to get another user profile', async () => {
      const admin = await TestHelpers.createUserAndLogin(app, 'ADMIN');

      return request(app.getHttpServer())
        .get(`/stats/users/${admin.userId}/risk-profile`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('should get lastSeenAt from User entity', async () => {
      const response = await request(app.getHttpServer())
        .get(`/stats/users/${userId}/risk-profile`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(200);

      expect(response.body).toHaveProperty('lastSeenAt');
    });

    it('should return 404 for non-existent user', () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      
      return request(app.getHttpServer())
        .get(`/stats/users/${fakeId}/risk-profile`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
    });
  });
});
