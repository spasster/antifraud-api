import {
  Injectable,
  NotFoundException,
  ConflictException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { FraudRule } from './entities/fraud-rule.entity';
import { DslService } from '../dsl/dsl.service';
import { CreateFraudRuleDto } from './dto/create-fraud-rule.dto';
import { UpdateFraudRuleDto } from './dto/update-fraud-rule.dto';

@Injectable()
export class FraudRulesService {
  constructor(
    @InjectRepository(FraudRule)
    private fraudRuleRepository: Repository<FraudRule>,
    private dslService: DslService,
  ) {}

  validateDsl(dslExpression: string) {
    return this.dslService.validate(dslExpression);
  }

  async getAll(): Promise<FraudRule[]> {
    return this.fraudRuleRepository.find({
      order: { createdAt: 'ASC', id: 'ASC' },
    });
  }

  async getById(id: string): Promise<FraudRule> {
    const rule = await this.fraudRuleRepository.findOne({
      where: { id },
    });

    if (!rule) {
      throw new NotFoundException('Fraud rule not found');
    }

    return rule;
  }

  async create(createDto: CreateFraudRuleDto): Promise<FraudRule> {
    const existingRule = await this.fraudRuleRepository.findOne({
      where: { name: createDto.name },
    });

    if (existingRule) {
      throw new ConflictException('Rule with this name already exists');
    }

    const validationResult = this.dslService.validate(createDto.dslExpression);
    if (!validationResult.isValid) {
      throw new UnprocessableEntityException({
        message: 'DSL expression is invalid',
        errors: validationResult.errors,
      });
    }

    const rule = this.fraudRuleRepository.create({
      name: createDto.name,
      description: createDto.description || null,
      dslExpression: createDto.dslExpression,
      priority: createDto.priority,
      enabled: createDto.enabled !== undefined ? createDto.enabled : true,
    });

    return this.fraudRuleRepository.save(rule);
  }

  async update(id: string, updateDto: UpdateFraudRuleDto): Promise<FraudRule> {
    const rule = await this.fraudRuleRepository.findOne({
      where: { id },
    });

    if (!rule) {
      throw new NotFoundException('Fraud rule not found');
    }

    if (updateDto.name && updateDto.name !== rule.name) {
      const existingRule = await this.fraudRuleRepository.findOne({
        where: { name: updateDto.name },
      });

      if (existingRule) {
        throw new ConflictException('Rule with this name already exists');
      }
    }

    if (updateDto.dslExpression) {
      const validationResult = this.dslService.validate(updateDto.dslExpression);
      if (!validationResult.isValid) {
        throw new UnprocessableEntityException({
          message: 'DSL expression is invalid',
          errors: validationResult.errors,
        });
      }
    }

    if (updateDto.name !== undefined) {
      rule.name = updateDto.name;
    }
    if (updateDto.description !== undefined) {
      rule.description = updateDto.description;
    }
    if (updateDto.dslExpression !== undefined) {
      rule.dslExpression = updateDto.dslExpression;
    }
    if (updateDto.priority !== undefined) {
      rule.priority = updateDto.priority;
    }
    if (updateDto.enabled !== undefined) {
      rule.enabled = updateDto.enabled;
    }

    return this.fraudRuleRepository.save(rule);
  }

  async delete(id: string): Promise<void> {
    const rule = await this.fraudRuleRepository.findOne({
      where: { id },
    });

    if (!rule) {
      throw new NotFoundException('Fraud rule not found');
    }

    if (rule.enabled) {
      rule.enabled = false;
      await this.fraudRuleRepository.save(rule);
    }
  }
}
