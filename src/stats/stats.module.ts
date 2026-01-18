import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { StatsController } from './stats.controller';
import { StatsService } from './stats.service';
import { Transaction } from '../transactions/entities/transaction.entity';
import { RuleResult } from '../transactions/entities/rule-result.entity';
import { FraudRule } from '../fraud-rules/entities/fraud-rule.entity';
import { User } from '../auth/entities/user.entity';

@Module({
  imports: [TypeOrmModule.forFeature([Transaction, RuleResult, FraudRule, User])],
  controllers: [StatsController],
  providers: [StatsService],
  exports: [StatsService],
})
export class StatsModule {}
