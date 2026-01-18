import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { FraudRulesController } from './fraud-rules.controller';
import { FraudRulesService } from './fraud-rules.service';
import { FraudRule } from './entities/fraud-rule.entity';
import { DslModule } from '../dsl/dsl.module';

@Module({
  imports: [TypeOrmModule.forFeature([FraudRule]), DslModule],
  controllers: [FraudRulesController],
  providers: [FraudRulesService],
  exports: [FraudRulesService],
})
export class FraudRulesModule {}
