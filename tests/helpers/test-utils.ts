import { INestApplication } from '@nestjs/common';
import request from 'supertest';

export class TestHelpers {
  static async createUserAndLogin(
    app: INestApplication,
    role: 'USER' | 'ADMIN' = 'USER',
    userData?: Partial<{
      email: string;
      password: string;
      fullName: string;
      age: number;
      region: string;
      gender: string;
      maritalStatus: string;
    }>,
  ): Promise<{ token: string; userId: string; email: string }> {
    const email = userData?.email || `test-${Date.now()}-${Math.random()}@example.com`;
    const password = userData?.password || 'Password123';
    const fullName = userData?.fullName || 'Test User';

    const registerData = {
      email,
      password,
      fullName,
      ...(userData?.age && { age: userData.age }),
      ...(userData?.region && { region: userData.region }),
      ...(userData?.gender && { gender: userData.gender }),
      ...(userData?.maritalStatus && { maritalStatus: userData.maritalStatus }),
    };

    let response;
    if (role === 'ADMIN') {
      const adminToken = await this.getAdminToken(app);
      response = await request(app.getHttpServer())
        .post('/users')
        .set('Authorization', `Bearer ${adminToken}`)
        .send({ ...registerData, role: 'ADMIN' });
    } else {
      response = await request(app.getHttpServer())
        .post('/auth/register')
        .send(registerData);
    }

    if (response.status !== 201) {
      throw new Error(`Failed to create user: ${response.status} ${JSON.stringify(response.body)}`);
    }

    const { accessToken, user } = response.body;

    if (role === 'ADMIN' && !accessToken) {
      const loginResponse = await request(app.getHttpServer())
        .post('/auth/login')
        .send({ email, password });
      
      return {
        token: loginResponse.body.accessToken,
        userId: user?.id || loginResponse.body.user.id,
        email,
      };
    }

    return {
      token: accessToken,
      userId: user.id,
      email,
    };
  }

  private static adminToken: string | undefined;
  private static async getAdminToken(app: INestApplication): Promise<string> {
    if (this.adminToken) {
      return this.adminToken;
    }

    const email = process.env.ADMIN_EMAIL || 'admin@example.com';
    const password = process.env.ADMIN_PASSWORD || 'Admin123';

    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send({ email, password });

    if (response.status === 200) {
      const token: string = response.body.accessToken;
      this.adminToken = token;
      return token;
    }

    const registerResponse = await request(app.getHttpServer())
      .post('/auth/register')
      .send({
        email: `admin-${Date.now()}@example.com`,
        password: 'Admin123',
        fullName: 'Admin User',
      });

    const token: string = registerResponse.body.accessToken;
    this.adminToken = token;
    return token;
  }

  static async createFraudRule(
    app: INestApplication,
    token: string,
    rule: {
      name: string;
      dslExpression: string;
      description?: string;
      enabled?: boolean;
      priority?: number;
    },
  ): Promise<any> {
    const response = await request(app.getHttpServer())
      .post('/fraud-rules')
      .set('Authorization', `Bearer ${token}`)
      .send(rule);

    if (response.status !== 201) {
      throw new Error(`Failed to create rule: ${response.status} ${JSON.stringify(response.body)}`);
    }

    return response.body;
  }

  static async createTransaction(
    app: INestApplication,
    token: string,
    transaction: {
      userId: string;
      amount: number;
      currency: string;
      timestamp: string;
      merchantId?: string;
      merchantCategoryCode?: string;
      ipAddress?: string;
      deviceId?: string;
      channel?: string;
      location?: any;
      metadata?: any;
    },
  ): Promise<any> {
    const response = await request(app.getHttpServer())
      .post('/transactions')
      .set('Authorization', `Bearer ${token}`)
      .send(transaction);

    if (response.status !== 201) {
      throw new Error(`Failed to create transaction: ${response.status} ${JSON.stringify(response.body)}`);
    }

    return response.body;
  }

  static async sleep(ms: number): Promise<void> {
    return new Promise((resolve) => setTimeout(resolve, ms));
  }

  static generateTransactionData(userId: string, overrides?: any): any {
    return {
      userId,
      amount: 100.50,
      currency: 'USD',
      timestamp: new Date().toISOString(),
      merchantId: 'merchant-123',
      merchantCategoryCode: '5411',
      ipAddress: '192.168.1.1',
      deviceId: 'device-123',
      channel: 'WEB',
      ...overrides,
    };
  }

  static async cleanupTestData(app: INestApplication): Promise<void> {
  }
}
