import { MiddlewareConsumer, Module, NestModule, OnApplicationBootstrap } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { TypeOrmModule } from '@nestjs/typeorm';
import { ModuleRef, APP_INTERCEPTOR } from '@nestjs/core';
import { DataSource } from 'typeorm';
import { PingModule } from './ping/ping.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { FraudRulesModule } from './fraud-rules/fraud-rules.module';
import { TransactionsModule } from './transactions/transactions.module';
import { StatsModule } from './stats/stats.module';
import { AuthService } from './auth/auth.service';
import { User } from './auth/entities/user.entity';
import { LastSeenAtInterceptor } from './common/interceptors/last-seen-at.interceptor';
import { RequireJsonMiddleware } from './common/middleware/require-json.middleware';
import databaseConfig from './config/database.config';
import jwtConfig from './config/jwt.config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      load: [databaseConfig, jwtConfig],
    }),
    TypeOrmModule.forRootAsync({
      imports: [ConfigModule],
      useFactory: (configService: ConfigService) => ({
        type: 'postgres',
        host: configService.get('database.host'),
        port: configService.get('database.port'),
        username: configService.get('database.username'),
        password: configService.get('database.password'),
        database: configService.get('database.database'),
        autoLoadEntities: true,
        synchronize: true,
      }),
      inject: [ConfigService],
    }),
    TypeOrmModule.forFeature([User]),
    PingModule,
    AuthModule,
    UsersModule,
    FraudRulesModule,
    TransactionsModule,
    StatsModule,
  ],
  controllers: [],
  providers: [
    {
      provide: APP_INTERCEPTOR,
      useClass: LastSeenAtInterceptor,
    },
  ],
})
export class AppModule implements OnApplicationBootstrap, NestModule {
  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
  ) {}

  async onApplicationBootstrap() {
    await this.dataSource.synchronize();

    const adminEmail = process.env.ADMIN_EMAIL;
    const adminPassword = process.env.ADMIN_PASSWORD;
    const adminFullName = process.env.ADMIN_FULLNAME;

    if (adminEmail && adminPassword && adminFullName) {
      const authService = this.moduleRef.get(AuthService, { strict: false });
      await authService.createAdmin(adminEmail, adminPassword, adminFullName);
    }
  }

  configure(consumer: MiddlewareConsumer) {
    consumer.apply(RequireJsonMiddleware).forRoutes('*');
  }
}
