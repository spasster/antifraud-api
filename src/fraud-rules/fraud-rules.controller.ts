import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  UseGuards,
  HttpCode,
  HttpStatus,
} from '@nestjs/common';
import { FraudRulesService } from './fraud-rules.service';
import { ValidateDslDto } from './dto/validate-dsl.dto';
import { CreateFraudRuleDto } from './dto/create-fraud-rule.dto';
import { UpdateFraudRuleDto } from './dto/update-fraud-rule.dto';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { UserRole } from '../auth/types/jwt-payload.interface';

@Controller('fraud-rules')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
export class FraudRulesController {
  constructor(private readonly fraudRulesService: FraudRulesService) {}

  @Get()
  async getAll() {
    const rules = await this.fraudRulesService.getAll();
    return rules.map((rule) => this.formatRuleResponse(rule));
  }

  @Post('validate')
  @HttpCode(HttpStatus.OK)
  async validate(@Body() validateDslDto: ValidateDslDto) {
    return this.fraudRulesService.validateDsl(validateDslDto.dslExpression);
  }

  @Get(':id')
  async getById(@Param('id') id: string) {
    const rule = await this.fraudRulesService.getById(id);
    return this.formatRuleResponse(rule);
  }

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async create(@Body() createDto: CreateFraudRuleDto) {
    const rule = await this.fraudRulesService.create(createDto);
    return this.formatRuleResponse(rule);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() updateDto: UpdateFraudRuleDto,
  ) {
    const rule = await this.fraudRulesService.update(id, updateDto);
    return this.formatRuleResponse(rule);
  }

  @Delete(':id')
  @HttpCode(HttpStatus.NO_CONTENT)
  async delete(@Param('id') id: string) {
    await this.fraudRulesService.delete(id);
  }

  private formatRuleResponse(rule: any) {
    return {
      id: rule.id,
      name: rule.name,
      description: rule.description,
      dslExpression: rule.dslExpression,
      priority: rule.priority,
      enabled: rule.enabled,
      createdAt: rule.createdAt.toISOString(),
      updatedAt: rule.updatedAt.toISOString(),
    };
  }
}
