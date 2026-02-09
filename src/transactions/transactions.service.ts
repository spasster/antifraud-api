import {
  Injectable,
  NotFoundException,
  ForbiddenException,
  BadRequestException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, FindOptionsWhere, Between } from 'typeorm';
import { validate, ValidationError } from 'class-validator';
import { plainToInstance } from 'class-transformer';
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
      userId = createTransactionDto.userId;
    } else {
      userId = currentUserId;
    }

    const user = await this.userRepository.findOne({
      where: { id: userId },
    });

    if (!user) {
      throw new NotFoundException({
        message: 'User not found',
        details: { userId },
      });
    }

    if (!user.isActive) {
      throw new ForbiddenException('User is deactivated');
    }

    const transactionTime = new Date(createTransactionDto.timestamp);
    
    if (isNaN(transactionTime.getTime())) {
      throw new BadRequestException('Invalid timestamp format');
    }

    const now = new Date();
    const diffMinutes = (transactionTime.getTime() - now.getTime()) / (1000 * 60);

    if (diffMinutes > 5) {
      throw new UnprocessableEntityException({
        message: 'Validation failed',
        code: 'VALIDATION_FAILED',
        fieldErrors: [
          {
            field: 'timestamp',
            issue: 'Transaction timestamp cannot be more than 5 minutes in the future',
            rejectedValue: createTransactionDto.timestamp,
          },
        ],
      });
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
      timestamp: transactionTime.toISOString(),
    };

    const ruleResults: Array<{
      ruleId: string;
      ruleName: string;
      priority: number;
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
      timestamp: transactionTime,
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
        ruleName: result.ruleName,
        priority: result.priority,
        matched: result.matched,
        description: result.description,
      }),
    );

    await this.ruleResultRepository.save(ruleResultEntities);

    try {
      await this.userRepository
        .createQueryBuilder()
        .update(User)
        .set({ lastSeenAt: transactionTime })
        .where('id = :userId', { userId })
        .andWhere('(lastSeenAt IS NULL OR lastSeenAt < :transactionTime)', { transactionTime })
        .execute();
    } catch (error) {
    }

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
      ruleName: result.ruleName,
      priority: result.priority,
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
    } else if (userRole === UserRole.ADMIN) {
      if (userId) {
        where.userId = userId;
      }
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

      if (fromDate && toDate && fromDate >= toDate) {
        throw new UnprocessableEntityException({
          message: 'from must be less than to',
          code: 'VALIDATION_FAILED',
          fieldErrors: [
            {
              field: 'from',
              issue: 'from must be less than to',
              rejectedValue: from,
            },
          ],
        });
      }

      if (fromDate && toDate) {
        where.timestamp = Between(fromDate, toDate);
      } else if (fromDate) {
        where.timestamp = Between(fromDate, new Date());
      } else if (toDate) {
        const calculatedFromDate = new Date(toDate.getTime() - 90 * 24 * 60 * 60 * 1000);
        where.timestamp = Between(calculatedFromDate, toDate);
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
      ruleName: result.ruleName,
      priority: result.priority,
      matched: result.matched,
      description: result.description,
    }));

    return {
      ...base,
      ruleResults,
    };
  }

  async createBatchTransactions(
    body: any,
    currentUserId: string,
    userRole: UserRole,
  ) {
    if (!body || typeof body !== 'object') {
      throw new BadRequestException('Request body must be an object');
    }

    if (!body.items || !Array.isArray(body.items)) {
      throw new BadRequestException('Request body must contain an "items" array');
    }

    if (body.items.length === 0) {
      throw new UnprocessableEntityException({
        message: 'Validation failed',
        code: 'VALIDATION_FAILED',
        fieldErrors: [
          {
            field: 'items',
            issue: 'Batch must contain at least 1 transaction',
            rejectedValue: body.items.length,
          },
        ],
      });
    }

    if (body.items.length > 500) {
      throw new UnprocessableEntityException({
        message: 'Validation failed',
        code: 'VALIDATION_FAILED',
        fieldErrors: [
          {
            field: 'items',
            issue: 'Batch must contain at most 500 transactions',
            rejectedValue: body.items.length,
          },
        ],
      });
    }

    const results: Array<{
      index: number;
      decision?: {
        transaction: any;
        ruleResults: Array<{
          ruleId: string;
          ruleName: string;
          priority: number;
          matched: boolean;
          description: string;
        }>;
      };
      error?: {
        code: string;
        message?: string;
        fieldErrors?: Array<{
          field: string;
          issue: string;
          rejectedValue: any;
        }>;
      };
    }> = [];

    for (let i = 0; i < body.items.length; i++) {
      const item = body.items[i];
      
      const dto = plainToInstance(CreateTransactionDto, item, {
        enableImplicitConversion: true,
      });
      const validationErrors = await validate(dto, {
        whitelist: true,
        forbidNonWhitelisted: true,
      });

      if (validationErrors.length > 0) {
        const fieldErrors = this.formatValidationErrorsFromClassValidator(
          validationErrors,
          item,
        );
        results.push({
          index: i,
          error: {
            code: 'VALIDATION_FAILED',
            fieldErrors,
          },
        });
        continue;
      }

      try {
        const transactionResult = await this.createTransaction(
          dto,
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
        let errorMessage: string | undefined = 'Unknown error';
        let fieldErrors: Array<{
          field: string;
          issue: string;
          rejectedValue: any;
        }> | undefined;

        if (error instanceof UnprocessableEntityException) {
          const response = error.getResponse();
          if (typeof response === 'object' && response !== null) {
            const errorData = response as any;
            if (errorData.fieldErrors) {
              errorCode = 'VALIDATION_FAILED';
              fieldErrors = errorData.fieldErrors;
            } else if (errorData.errors && Array.isArray(errorData.errors)) {
              errorCode = 'VALIDATION_FAILED';
              fieldErrors = this.formatValidationErrorsFromClassValidator(
                errorData.errors,
                item,
              );
            } else {
              errorCode = 'VALIDATION_FAILED';
              const messages = Array.isArray(errorData.message)
                ? errorData.message
                : [errorData.message || 'Validation failed'];
              fieldErrors = this.formatValidationErrorsFromMessages(
                messages,
                item,
              );
            }
          } else {
            errorCode = 'VALIDATION_FAILED';
            errorMessage = error.message;
          }
        } else if (error instanceof BadRequestException) {
          const response = error.getResponse();
          if (typeof response === 'object' && response !== null) {
            const errorData = response as any;
            if (errorData.fieldErrors) {
              errorCode = 'VALIDATION_FAILED';
              fieldErrors = errorData.fieldErrors;
            } else {
              errorCode = 'BAD_REQUEST';
              errorMessage = errorData.message || error.message;
            }
          } else {
            errorCode = 'BAD_REQUEST';
            errorMessage = error.message;
          }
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
            ...(errorMessage && { message: errorMessage }),
            ...(fieldErrors && { fieldErrors }),
          },
        });
      }
    }

    const userTimestamps = new Map<string, Date>();
    for (const result of results) {
      if (result.decision && result.decision.transaction) {
        const txUserId = result.decision.transaction.userId;
        const txTimestamp = new Date(result.decision.transaction.timestamp);
        const existing = userTimestamps.get(txUserId);
        if (!existing || txTimestamp > existing) {
          userTimestamps.set(txUserId, txTimestamp);
        }
      }
    }

    for (const [userId, timestamp] of userTimestamps.entries()) {
      try {
        await this.userRepository
          .createQueryBuilder()
          .update(User)
          .set({ lastSeenAt: timestamp })
          .where('id = :userId', { userId })
          .andWhere('(lastSeenAt IS NULL OR lastSeenAt < :timestamp)', { timestamp })
          .execute();
      } catch (error) {
      }
    }

    return results;
  }

  private formatValidationErrorsFromClassValidator(
    errors: any[],
    item: any,
  ): Array<{
    field: string;
    issue: string;
    rejectedValue: any;
  }> {
    const fieldErrors: Array<{
      field: string;
      issue: string;
      rejectedValue: any;
    }> = [];

    for (const error of errors) {
      const property = error.property || 'unknown';
      const constraints = error.constraints || {};
      const nestedErrors = error.children || [];

      for (const constraintKey in constraints) {
        const constraintMessage = constraints[constraintKey];
        let rejectedValue: any = undefined;

        if (item && item[property] !== undefined) {
          rejectedValue = item[property];
        }

        fieldErrors.push({
          field: property,
          issue: constraintMessage,
          rejectedValue: rejectedValue !== undefined ? rejectedValue : null,
        });
      }

      for (const nestedError of nestedErrors) {
        const nestedProperty = nestedError.property || 'unknown';
        const nestedConstraints = nestedError.constraints || {};
        const fullField = `${property}.${nestedProperty}`;

        for (const constraintKey in nestedConstraints) {
          const constraintMessage = nestedConstraints[constraintKey];
          let rejectedValue: any = undefined;

          if (item && item[property] && item[property][nestedProperty] !== undefined) {
            rejectedValue = item[property][nestedProperty];
          }

          fieldErrors.push({
            field: fullField,
            issue: constraintMessage,
            rejectedValue: rejectedValue !== undefined ? rejectedValue : null,
          });
        }
      }
    }

    return fieldErrors;
  }

  private formatValidationErrorsFromMessages(
    messages: string[],
    item: any,
  ): Array<{
    field: string;
    issue: string;
    rejectedValue: any;
  }> {
    return messages.map((message) => {
      let field = 'unknown';
      let rejectedValue: any = undefined;

      const propertyMatch = message.match(/property ([\w.]+)/i);
      const fieldMatch = message.match(/([\w.]+) must/i);
      const nestedPropertyMatch = message.match(/property (\w+)\.(\w+)/i);

      if (nestedPropertyMatch) {
        field = `${nestedPropertyMatch[1]}.${nestedPropertyMatch[2]}`;
        if (item && item[nestedPropertyMatch[1]] && item[nestedPropertyMatch[1]][nestedPropertyMatch[2]] !== undefined) {
          rejectedValue = item[nestedPropertyMatch[1]][nestedPropertyMatch[2]];
        }
      } else if (propertyMatch) {
        field = propertyMatch[1];
        if (field.includes('.')) {
          const [parent, child] = field.split('.');
          if (item && item[parent] && item[parent][child] !== undefined) {
            rejectedValue = item[parent][child];
          }
        } else if (item && item[field] !== undefined) {
          rejectedValue = item[field];
        }
      } else if (fieldMatch) {
        field = fieldMatch[1].toLowerCase();
        if (field.includes('.')) {
          const [parent, child] = field.split('.');
          if (item && item[parent] && item[parent][child] !== undefined) {
            rejectedValue = item[parent][child];
          }
        } else if (item && item[field] !== undefined) {
          rejectedValue = item[field];
        }
      }

      return {
        field,
        issue: message,
        rejectedValue: rejectedValue !== undefined ? rejectedValue : null,
      };
    });
  }
}
