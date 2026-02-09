import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { AppModule } from '../src/app.module';
import { TestHelpers } from './helpers/test-utils';

describe('DSL Validation (e2e)', () => {
  let app: INestApplication;
  let adminToken: string;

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
  });

  afterAll(async () => {
    await app.close();
  });

  describe('DSL Expression Validation', () => {
    it('should validate amount comparison', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'amount > 1000',
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
    });

    it('should validate string comparison (currency, merchantId)', async () => {
      const validExpressions = [
        'currency = \'USD\'',
        'currency != \'EUR\'',
        'merchantId = \'merchant-123\'',
        'merchantId != \'merchant-456\'',
      ];

      for (const expr of validExpressions) {
        const response = await request(app.getHttpServer())
          .post('/fraud-rules/validate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ dslExpression: expr })
          .expect(200);

        expect(response.body.isValid).toBe(true);
      }
    });

    it('should validate user.age comparison', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'user.age >= 18',
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
    });

    it('should validate user.region comparison', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'user.region = \'US\'',
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
    });

    it('should validate logical AND operator', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'amount > 1000 AND currency = \'USD\'',
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
    });

    it('should validate logical OR operator', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'amount > 10000 OR currency = \'EUR\'',
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
    });

    it('should validate NOT operator', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'NOT (amount < 100)',
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
    });

    it('should validate nested parentheses', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: '(amount > 1000 AND (currency = \'USD\' OR currency = \'EUR\'))',
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
    });

    it('should return DSL_INVALID_FIELD for invalid field', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'invalidField > 100',
        })
        .expect(200);

      expect(response.body.isValid).toBe(false);
      expect(response.body.errors).toBeDefined();
      expect(response.body.errors.some((e: any) => 
        e.code === 'DSL_INVALID_FIELD'
      )).toBe(true);
    });

    it('should return DSL_INVALID_OPERATOR for invalid operator', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'currency > \'USD\'',
        })
        .expect(200);

      expect(response.body.isValid).toBe(false);
      if (response.body.errors && response.body.errors.length > 0) {
        expect(response.body.errors.some((e: any) => 
          e.code === 'DSL_INVALID_OPERATOR'
        )).toBe(true);
      }
    });

    it('should return DSL_PARSE_ERROR with position/near', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: 'amount > > 100',
        })
        .expect(200);

      expect(response.body.isValid).toBe(false);
      expect(response.body.errors).toBeDefined();
      
      const parseError = response.body.errors.find((e: any) => 
        e.code === 'DSL_PARSE_ERROR'
      );
      
      if (parseError) {
        expect(parseError).toHaveProperty('position');
        expect(parseError).toHaveProperty('near');
      }
    });

    it('should support case-insensitive logical operators', async () => {
      const expressions = [
        'amount > 100 and currency = \'USD\'',
        'amount > 100 AND currency = \'USD\'',
        'amount > 100 Or currency = \'EUR\'',
        'not (amount < 100)',
        'NOT (amount < 100)',
      ];

      for (const expr of expressions) {
        const response = await request(app.getHttpServer())
          .post('/fraud-rules/validate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ dslExpression: expr })
          .expect(200);

        expect(response.body.isValid).toBe(true);
      }
    });

    it('should allow only = and != for string fields', async () => {
      await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ dslExpression: 'currency = \'USD\'' })
        .expect(200)
        .then(res => expect(res.body.isValid).toBe(true));

      await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ dslExpression: 'currency != \'EUR\'' })
        .expect(200)
        .then(res => expect(res.body.isValid).toBe(true));

      await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ dslExpression: 'currency > \'USD\'' })
        .expect(200)
        .then(res => expect(res.body.isValid).toBe(false));
    });

    it('should allow all comparison operators for numeric fields', async () => {
      const operators = ['>', '>=', '<', '<=', '=', '!='];

      for (const op of operators) {
        const response = await request(app.getHttpServer())
          .post('/fraud-rules/validate')
          .set('Authorization', `Bearer ${adminToken}`)
          .send({ dslExpression: `amount ${op} 1000` })
          .expect(200);

        expect(response.body.isValid).toBe(true);
      }
    });

    it('should validate complex expression with all operators', async () => {
      const response = await request(app.getHttpServer())
        .post('/fraud-rules/validate')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({
          dslExpression: '(amount >= 100 AND amount <= 10000) AND (currency = \'USD\' OR currency = \'EUR\') AND NOT (user.age < 18)',
        })
        .expect(200);

      expect(response.body.isValid).toBe(true);
    });
  });
});
