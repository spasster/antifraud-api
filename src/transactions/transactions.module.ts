import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TransactionsController } from './transactions.controller';
import { TransactionsService } from './transactions.service';
import { Transaction } from './entities/transaction.entity';
import { RuleResult } from './entities/rule-result.entity';
import { FraudRule } from '../fraud-rules/entities/fraud-rule.entity';
import { User } from '../auth/entities/user.entity';
import { DslModule } from '../dsl/dsl.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Transaction, RuleResult, FraudRule, User]),
    DslModule,
  ],
  controllers: [TransactionsController],
  providers: [TransactionsService],
  exports: [TransactionsService],
})
export class TransactionsModule {}
