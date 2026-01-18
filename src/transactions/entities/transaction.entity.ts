import {
  Entity,
  Column,
  PrimaryGeneratedColumn,
  CreateDateColumn,
  ManyToOne,
  JoinColumn,
  OneToMany,
} from 'typeorm';
import { User } from '../../auth/entities/user.entity';
import { RuleResult } from './rule-result.entity';

export enum TransactionStatus {
  APPROVED = 'APPROVED',
  DECLINED = 'DECLINED',
}

export enum Channel {
  WEB = 'WEB',
  MOBILE = 'MOBILE',
  POS = 'POS',
  OTHER = 'OTHER',
}

@Entity('transactions')
export class Transaction {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ type: 'uuid' })
  userId: string;

  @ManyToOne(() => User)
  @JoinColumn({ name: 'userId' })
  user: User;

  @Column({ type: 'decimal', precision: 12, scale: 2 })
  amount: number;

  @Column({ length: 3, type: 'varchar' })
  currency: string;

  @Column({ type: 'timestamp' })
  timestamp: Date;

  @Column({ length: 64, nullable: true, type: 'varchar' })
  merchantId: string | null;

  @Column({ length: 4, nullable: true, type: 'varchar' })
  merchantCategoryCode: string | null;

  @Column({ length: 64, nullable: true, type: 'varchar' })
  ipAddress: string | null;

  @Column({ length: 128, nullable: true, type: 'varchar' })
  deviceId: string | null;

  @Column({ type: 'enum', enum: Channel, nullable: true })
  channel: Channel | null;

  @Column({ type: 'jsonb', nullable: true })
  location: {
    country?: string;
    city?: string;
    latitude?: number;
    longitude?: number;
  } | null;

  @Column({ type: 'jsonb', nullable: true })
  metadata: Record<string, any> | null;

  @Column({ type: 'enum', enum: TransactionStatus })
  status: TransactionStatus;

  @Column({ type: 'boolean' })
  isFraud: boolean;

  @OneToMany(() => RuleResult, (ruleResult) => ruleResult.transaction, {
    cascade: true,
  })
  ruleResults: RuleResult[];

  @CreateDateColumn()
  createdAt: Date;
}
