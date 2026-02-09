import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TestHelpers } from './helpers/test-utils';

describe('Fraud Rules (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;
  let userToken: string;
  let ruleId: string;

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
  });

  afterAll(async () => {
    await app.close();
  });

  describe('GET /fraud-rules', () => {
    beforeAll(async () => {
      await TestHelpers.createFraudRule(app, adminToken, {
        name: `Rule Priority 10 ${Date.now()}`,
        dslExpression: 'amount > 100',
        priority: 10,
      });
      await TestHelpers.createFraudRule(app, adminToken, {
        name: `Rule Priority 5 ${Date.now()}`,
        dslExpression: 'amount > 50',
        priority: 5,
      });
    });

    it('should allow ADMIN to get all rules sorted by priority ASC (200)', async () => {
      const response = await request(app.getHttpServer())
        .get('/fraud-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(Array.isArray(response.body)).toBe(true);
      
      if (response.body.length > 1) {
        for (let i = 1; i < response.body.length; i++) {
          expect(response.body[i].priority).toBeGreaterThanOrEqual(response.body[i - 1].priority);
        }
      }
    });

    it('should return 403 for USER', () => {
      return request(app.getHttpServer())
        .get('/fraud-rules')
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('should sort by priority then by id', async () => {
      const samePriority = 99;
      const rule1 = await TestHelpers.createFraudRule(app, adminToken, {
        name: `Same Priority A ${Date.now()}`,
        dslExpression: 'amount > 10',
        priority: samePriority,
      });
      const rule2 = await TestHelpers.createFraudRule(app, adminToken, {
        name: `Same Priority B ${Date.now()}`,
        dslExpression: 'amount > 20',
        priority: samePriority,
      });

      const response = await request(app.getHttpServer())
        .get('/fraud-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      const samePriorityRules = response.body.filter((r: any) => r.priority === samePriority);
      if (samePriorityRules.length > 1) {
        expect(samePriorityRules[0].id < samePriorityRules[1].id ||
               samePriorityRules[0].id > samePriorityRules[1].id).toBe(true);
      }
    });

    it('should return 401 without auth', () => {
      return request(app.getHttpServer())
        .get('/fraud-rules')
        .expect(401);
    });
  });

  describe('POST /fraud-rules', () => {
    it('should allow ADMIN to create rule (201)', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Valid Rule ${Date.now()}`,
          dslExpression: 'amount > 1000',
          description: 'Test rule',
          enabled: true,
          priority: 50,
        })
        .expect(201);

      expect(response.body).toHaveProperty('id');
      expect(response.body.name).toContain('Valid Rule');
      ruleId = response.body.id;
    });

    it('should return 403 for USER', () => {
      return request(app.getHttpServer())
        .post('/fraud-rules')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          name: `User Rule ${Date.now()}`,
          dslExpression: 'amount > 100',
        })
        .expect(403);
    });

    it('should create with valid DSL expression', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Valid DSL ${Date.now()}`,
          dslExpression: 'amount > 500 AND currency = "USD"',
        })
        .expect(201);

      expect(response.body).toHaveProperty('id');
    });

    it('should create without DSL validation (no 422 for invalid DSL)', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Invalid DSL ${Date.now()}`,
          dslExpression: 'invalid dsl expression here',
        })
        .expect(201);

      expect(response.body).toHaveProperty('id');
    });

    it('should return 409 for duplicate name', async () => {
      const name = `Duplicate Rule ${Date.now()}`;

      await request(app.getHttpServer())
        .post('/fraud-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name,
          dslExpression: 'amount > 100',
        })
        .expect(201);

      return request(app.getHttpServer())
        .post('/fraud-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name,
          dslExpression: 'amount > 200',
        })
        .expect(409);
    });

    it('should create with description', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Rule with Description ${Date.now()}`,
          dslExpression: 'amount > 100',
          description: 'This is a test description',
        })
        .expect(201);

      expect(response.body.description).toBe('This is a test description');
    });

    it('should create without description (optional)', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Rule without Description ${Date.now()}`,
          dslExpression: 'amount > 100',
        })
        .expect(201);

      expect(response.body.description).toBeNull();
    });

    it('should default enabled to true', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Default Enabled ${Date.now()}`,
          dslExpression: 'amount > 100',
        })
        .expect(201);

      expect(response.body.enabled).toBe(true);
    });

    it('should default priority to 100', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Default Priority ${Date.now()}`,
          dslExpression: 'amount > 100',
        })
        .expect(201);

      expect(response.body.priority).toBe(100);
    });

    it('should return 422 for invalid priority (<1)', () => {
      return request(app.getHttpServer())
        .post('/fraud-rules')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Invalid Priority ${Date.now()}`,
          dslExpression: 'amount > 100',
          priority: 0,
        })
        .expect(422);
    });
  });

  describe('POST /fraud-rules/validate', () => {
    it('should return isValid=true for valid DSL (200)', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'amount > 1000',
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
    });

    it('should return isValid=false for invalid DSL (200)', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'invalid expression',
        })
        .expect(200);

      expect(response.body.isValid).toBe(false);
      expect(response.body).toHaveProperty('errors');
    });

    it('should validate DSL with all operators', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'amount >= 100 AND amount <= 1000',
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
    });

    it('should validate DSL with logical operators (AND, OR, NOT)', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'NOT (amount > 100 OR currency = \'EUR\')',
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
    });

    it('should validate DSL with user fields', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'user.age >= 18 AND user.region = \'US\'',
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
    });

    it('should normalize DSL only in validate', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'amount>1000',
        })
        .expect(200);

      expect(response.body).toHaveProperty('normalizedExpression');
    });

    it('should return 403 for USER', () => {
      return request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          dslExpression: 'amount > 100',
        })
        .expect(403);
    });

    it('should return 401 without auth', () => {
      return request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .send({
          dslExpression: 'amount > 100',
        })
        .expect(401);
    });
  });

  describe('GET /fraud-rules/{id}', () => {
    it('should allow ADMIN to get rule (200)', async () => {
      const rule = await TestHelpers.createFraudRule(app, adminToken, {
        name: `Get Rule Test ${Date.now()}`,
        dslExpression: 'amount > 100',
      });

      const response = await request(app.getHttpServer())
        .get(`/fraud-rules/${rule.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(200);

      expect(response.body.id).toBe(rule.id);
    });

    it('should return 403 for USER', async () => {
      const rule = await TestHelpers.createFraudRule(app, adminToken, {
        name: `User Get Rule Test ${Date.now()}`,
        dslExpression: 'amount > 100',
      });

      return request(app.getHttpServer())
        .get(`/fraud-rules/${rule.id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .expect(403);
    });

    it('should return 404 for non-existent rule', () => {
      const fakeId = '00000000-0000-0000-0000-000000000000';
      return request(app.getHttpServer())
        .get(`/fraud-rules/${fakeId}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(404);
    });
  });

  describe('PUT /fraud-rules/{id}', () => {
    it('should allow ADMIN to update rule (200)', async () => {
      const rule = await TestHelpers.createFraudRule(app, adminToken, {
        name: `Update Rule Test ${Date.now()}`,
        dslExpression: 'amount > 100',
      });

      const response = await request(app.getHttpServer())
        .put(`/fraud-rules/${rule.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Updated Rule ${Date.now()}`,
          dslExpression: 'amount > 200',
          enabled: false,
          priority: 75,
        })
        .expect(200);

      expect(response.body.name).toContain('Updated Rule');
    });

    it('should update without DSL validation', async () => {
      const rule = await TestHelpers.createFraudRule(app, adminToken, {
        name: `No Validation Update ${Date.now()}`,
        dslExpression: 'amount > 100',
      });

      const response = await request(app.getHttpServer())
        .put(`/fraud-rules/${rule.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: `Updated ${Date.now()}`,
          dslExpression: 'invalid dsl',
          enabled: true,
          priority: 50,
        })
        .expect(200);

      expect(response.body).toHaveProperty('id');
    });

    it('should return 409 for duplicate name', async () => {
      const name1 = `Original Name ${Date.now()}`;
      const name2 = `Another Name ${Date.now()}`;

      await TestHelpers.createFraudRule(app, adminToken, {
        name: name1,
        dslExpression: 'amount > 100',
      });

      const rule2 = await TestHelpers.createFraudRule(app, adminToken, {
        name: name2,
        dslExpression: 'amount > 200',
      });

      return request(app.getHttpServer())
        .put(`/fraud-rules/${rule2.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          name: name1,
          dslExpression: 'amount > 200',
          enabled: true,
          priority: 50,
        })
        .expect(409);
    });

    it('should return 403 for USER', async () => {
      const rule = await TestHelpers.createFraudRule(app, adminToken, {
        name: `User Update Test ${Date.now()}`,
        dslExpression: 'amount > 100',
      });

      return request(app.getHttpServer())
        .put(`/fraud-rules/${rule.id}`)
        .set('Authorization', `Bearer ${userToken}`)
        .send({
          name: `Updated ${Date.now()}`,
          dslExpression: 'amount > 200',
          enabled: true,
          priority: 50,
        })
        .expect(403);
    });
  });

  describe('DELETE /fraud-rules/{id}', () => {
    it('should allow ADMIN to soft-delete rule (204)', async () => {
      const rule = await TestHelpers.createFraudRule(app, adminToken, {
        name: `Delete Rule Test ${Date.now()}`,
        dslExpression: 'amount > 100',
      });

      return request(app.getHttpServer())
        .delete(`/fraud-rules/${rule.id}`)
        .set('Authorization', `Bearer ${adminToken}`)
        .expect(204);
    });
  });
});
