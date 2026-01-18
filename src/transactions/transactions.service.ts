import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere, Between } from 'typeorm';
import { Transaction, TransactionStatus } from './entities/transaction.entity';
import { FraudRule } from '../fraud-rules/entities/fraud-rule.entity';
import { RuleResult } from './entities/rule-result.entity';
import { User } from '../auth/entities/user.entity';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { CreateBatchTransactionsDto } from './dto/create-batch-transactions.dto';
import { FilterTransactionsDto } from './dto/filter-transactions.dto';
import { DslService } from '../dsl/dsl.service';
import { EvaluationContext } from '../dsl/types/evaluation-context.interface';
import { UserRole } from '../auth/types/jwt-payload.interface';

@Injectable()
export class TransactionsService {
  constructor(
    @InjectRepository(Transaction)
    private transactionRepository: Repository<Transaction>,
    @InjectRepository(FraudRule)
    private fraudRuleRepository: Repository<FraudRule>,
    @InjectRepository(RuleResult)
    private ruleResultRepository: Repository<RuleResult>,
    @InjectRepository(User)
    private userRepository: Repository<User>,
    private dslService: DslService,
  ) {}

  async createTransaction(
    createTransactionDto: CreateTransactionDto,
    currentUserId: string,
    userRole: UserRole,
  ) {
    let userId: string;
    if (userRole === UserRole.ADMIN) {
      if (!createTransactionDto.userId) {
        throw new BadRequestException('userId is required for ADMIN');
      }
      userId = createTransactionDto.userId;
    } else {
      if (createTransactionDto.userId && createTransactionDto.userId !== currentUserId) {
        throw new ForbiddenException(
          'USER cannot create transactions for other users',
        );
      }
      userId = currentUserId;
    }

    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException('User not found');
    }

    if (!user.isActive) {
      throw new ForbiddenException('User is deactivated');
    }

    const now = new Date();
    const transactionTime = new Date(createTransactionDto.timestamp);
    const diffMinutes = (transactionTime.getTime() - now.getTime()) / (1000 * 60);

    if (diffMinutes > 5) {
      throw new BadRequestException(
        'Transaction timestamp cannot be more than 5 minutes in the future',
      );
    }

    const activeRules = await this.fraudRuleRepository.find({
      where: { enabled: true },
      order: { priority: 'ASC', id: 'ASC' },
    });

    const evaluationContext: EvaluationContext = {
      transaction: {
        amount: createTransactionDto.amount,
        currency: createTransactionDto.currency,
        merchantId: createTransactionDto.merchantId || undefined,
        ipAddress: createTransactionDto.ipAddress || undefined,
        deviceId: createTransactionDto.deviceId || undefined,
      },
      user: {
        age: user.age,
        region: user.region,
      },
      metadata: createTransactionDto.metadata,
      timestamp: createTransactionDto.timestamp.toISOString(),
    };

    const ruleResults: Array<{
      ruleId: string;
      ruleName: string;
      priority: number;
      enabled: boolean;
      matched: boolean;
      description: string;
    }> = [];

    let isFraud = false;

    for (const rule of activeRules) {
      try {
        const evaluationResult = this.dslService.evaluate(
          rule.dslExpression,
          evaluationContext,
        );

        ruleResults.push({
          ruleId: rule.id,
          ruleName: rule.name,
          priority: rule.priority,
          enabled: rule.enabled,
          matched: evaluationResult.matched,
          description: evaluationResult.description,
        });

        if (evaluationResult.matched) {
          isFraud = true;
        }
      } catch (error) {
        const errorMessage =
          error instanceof Error ? error.message : 'Unknown error';
        ruleResults.push({
          ruleId: rule.id,
          ruleName: rule.name,
          priority: rule.priority,
          enabled: rule.enabled,
          matched: false,
          description: `Rule evaluation failed: ${errorMessage}`,
        });
      }
    }

    const status = isFraud ? TransactionStatus.DECLINED : TransactionStatus.APPROVED;

    const transaction = this.transactionRepository.create({
      userId,
      amount: createTransactionDto.amount,
      currency: createTransactionDto.currency,
      timestamp: createTransactionDto.timestamp,
      merchantId: createTransactionDto.merchantId || null,
      merchantCategoryCode: createTransactionDto.merchantCategoryCode || null,
      ipAddress: createTransactionDto.ipAddress || null,
      deviceId: createTransactionDto.deviceId || null,
      channel: createTransactionDto.channel || null,
      location: createTransactionDto.location || null,
      metadata: createTransactionDto.metadata || null,
      status,
      isFraud,
    });

    const savedTransaction = await this.transactionRepository.save(transaction);

    const ruleResultEntities = ruleResults.map((result) =>
      this.ruleResultRepository.create({
        transactionId: savedTransaction.id,
        ruleId: result.ruleId,
        matched: result.matched,
        description: result.description,
      }),
    );

    await this.ruleResultRepository.save(ruleResultEntities);

    return {
      transaction: this.formatTransactionResponse(savedTransaction),
      ruleResults,
    };
  }

  async getTransactionById(
    transactionId: string,
    currentUserId: string,
    userRole: UserRole,
  ) {
    const transaction = await this.transactionRepository.findOne({
      where: { id: transactionId },
      relations: ['ruleResults', 'ruleResults.rule'],
    });

    if (!transaction) {
      throw new NotFoundException('Transaction not found');
    }

    if (userRole === UserRole.USER && transaction.userId !== currentUserId) {
      throw new ForbiddenException(
        'Недостаточно прав для доступа к этому ресурсу',
      );
    }

    const ruleResults = (transaction.ruleResults || []).map((result) => ({
      ruleId: result.ruleId,
      ruleName: result.rule?.name || 'Unknown',
      priority: result.rule?.priority || 0,
      enabled: result.rule?.enabled ?? true,
      matched: result.matched,
      description: result.description,
    }));

    return {
      transaction: this.formatTransactionResponse(transaction),
      ruleResults,
    };
  }

  async getAllTransactions(
    filterDto: FilterTransactionsDto,
    currentUserId: string,
    userRole: UserRole,
  ) {
    const { page = 0, size = 20, userId, status, isFraud, from, to } = filterDto;
    const skip = page * size;

    const where: FindOptionsWhere<Transaction> = {};

    if (userRole === UserRole.USER) {
      where.userId = currentUserId;
    } else if (userRole === UserRole.ADMIN && userId) {
      where.userId = userId;
    }

    if (status) {
      where.status = status;
    }

    if (isFraud !== undefined) {
      where.isFraud = isFraud;
    }

    if (from || to) {
      const fromDate = from ? new Date(from) : undefined;
      const toDate = to ? new Date(to) : undefined;

      if (fromDate && toDate) {
        where.timestamp = Between(fromDate, toDate);
      } else if (fromDate) {
        where.timestamp = Between(fromDate, new Date());
      } else if (toDate) {
        where.timestamp = Between(new Date(0), toDate);
      }
    }

    const [transactions, total] = await this.transactionRepository.findAndCount({
      where,
      skip,
      take: size,
      order: { timestamp: 'DESC' },
      relations: ['ruleResults', 'ruleResults.rule'],
    });

    return {
      items: transactions.map((t) => this.formatTransactionWithResults(t)),
      total,
      page,
      size,
    };
  }

  private formatTransactionResponse(transaction: Transaction) {
    return {
      id: transaction.id,
      userId: transaction.userId,
      amount: Number(transaction.amount),
      currency: transaction.currency,
      status: transaction.status,
      merchantId: transaction.merchantId,
      merchantCategoryCode: transaction.merchantCategoryCode,
      timestamp: transaction.timestamp.toISOString(),
      ipAddress: transaction.ipAddress,
      deviceId: transaction.deviceId,
      channel: transaction.channel,
      location: transaction.location,
      isFraud: transaction.isFraud,
      metadata: transaction.metadata,
      createdAt: transaction.createdAt.toISOString(),
    };
  }

  private formatTransactionWithResults(transaction: Transaction) {
    const base = this.formatTransactionResponse(transaction);

    const ruleResults = (transaction.ruleResults || []).map((result) => ({
      ruleId: result.ruleId,
      ruleName: result.rule?.name || 'Unknown',
      priority: result.rule?.priority || 0,
      enabled: result.rule?.enabled ?? true,
      matched: result.matched,
      description: result.description,
    }));

    return {
      ...base,
      ruleResults,
    };
  }

  async createBatchTransactions(
    batchDto: CreateBatchTransactionsDto,
    currentUserId: string,
    userRole: UserRole,
  ) {
    const results: Array<{
      index: number;
      decision?: {
        transaction: any;
        ruleResults: Array<{
          ruleId: string;
          ruleName: string;
          priority: number;
          enabled: boolean;
          matched: boolean;
          description: string;
        }>;
      };
      error?: {
        code: string;
        message: string;
      };
    }> = [];

    for (let i = 0; i < batchDto.transactions.length; i++) {
      try {
        const transactionResult = await this.createTransaction(
          batchDto.transactions[i],
          currentUserId,
          userRole,
        );

        results.push({
          index: i,
          decision: {
            transaction: transactionResult.transaction,
            ruleResults: transactionResult.ruleResults,
          },
        });
      } catch (error) {
        let errorCode = 'UNKNOWN_ERROR';
        let errorMessage = 'Unknown error';

        if (error instanceof BadRequestException) {
          errorCode = 'BAD_REQUEST';
          errorMessage = error.message;
        } else if (error instanceof NotFoundException) {
          errorCode = 'NOT_FOUND';
          errorMessage = error.message;
        } else if (error instanceof ForbiddenException) {
          errorCode = 'FORBIDDEN';
          errorMessage = error.message;
        } else if (error instanceof Error) {
          errorMessage = error.message;
        }

        results.push({
          index: i,
          error: {
            code: errorCode,
            message: errorMessage,
          },
        });
      }
    }

    return results;
  }
}
