import { Module, OnApplicationBootstrap } from '@nestjs/common';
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
export class AppModule implements OnApplicationBootstrap {
  constructor(
    private readonly moduleRef: ModuleRef,
    private readonly configService: ConfigService,
    private readonly dataSource: DataSource,
  ) {}

  async onApplicationBootstrap() {
    await this.dataSource.synchronize();

    const adminEmail = this.configService.get<string>('ADMIN_EMAIL');
    const adminPassword = this.configService.get<string>('ADMIN_PASSWORD');
    const adminFullName = this.configService.get<string>('ADMIN_FULLNAME');

    if (adminEmail && adminPassword && adminFullName) {
      const authService = this.moduleRef.get(AuthService, { strict: false });
      await authService.createAdmin(adminEmail, adminPassword, adminFullName);
    }
  }
}
