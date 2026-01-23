import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  ManyToOne,
  JoinColumn,
} from 'typeorm';
import { Transaction } from './transaction.entity';
import { FraudRule } from '../../fraud-rules/entities/fraud-rule.entity';

@Entity('rule_results')
export class RuleResult {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  transactionId: string;

  @ManyToOne(() => Transaction, (transaction) => transaction.ruleResults, {
    onDelete: 'CASCADE',
  })
  @JoinColumn({ name: 'transactionId' })
  transaction: Transaction;

  @Column({ type: 'uuid' })
  ruleId: string;

  @ManyToOne(() => FraudRule)
  @JoinColumn({ name: 'ruleId' })
  rule: FraudRule;

  @Column({ type: 'varchar', length: 120 })
  ruleName: string;

  @Column({ type: 'integer' })
  priority: number;

  @Column({ type: 'boolean' })
  matched: boolean;

  @Column({ type: 'text' })
  description: string;
}
