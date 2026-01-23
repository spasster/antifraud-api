import {
  Controller,
  Get,
  Post,
  Param,
  Query,
  Body,
  UseGuards,
  HttpCode,
  HttpStatus,
  Res,
} from '@nestjs/common';
import { TransactionsService } from './transactions.service';
import { CreateTransactionDto } from './dto/create-transaction.dto';
import { CreateBatchTransactionsDto } from './dto/create-batch-transactions.dto';
import { FilterTransactionsDto } from './dto/filter-transactions.dto';
import { JwtAuthGuard } from '../auth/jwt/jwt-auth.guard';
import { CurrentUser } from '../auth/decorators/current-user.decorator';
import type { JwtPayload } from '../auth/types/jwt-payload.interface';

@Controller('transactions')
@UseGuards(JwtAuthGuard)
export class TransactionsController {
  constructor(private readonly transactionsService: TransactionsService) {}

  @Post()
  @HttpCode(HttpStatus.CREATED)
  async createTransaction(
    @Body() createTransactionDto: CreateTransactionDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.transactionsService.createTransaction(
      createTransactionDto,
      user.sub,
      user.role,
    );
  }

  @Get()
  async getAllTransactions(
    @Query() filterDto: FilterTransactionsDto,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.transactionsService.getAllTransactions(
      filterDto,
      user.sub,
      user.role,
    );
  }

  @Get(':id')
  async getTransactionById(
    @Param('id') id: string,
    @CurrentUser() user: JwtPayload,
  ) {
    return this.transactionsService.getTransactionById(
      id,
      user.sub,
      user.role,
    );
  }

  @Post('batch')
  async createBatchTransactions(
    @Body() body: any,
    @CurrentUser() user: JwtPayload,
    @Res({ passthrough: false }) res: any,
  ) {
    const results = await this.transactionsService.createBatchTransactions(
      body,
      user.sub,
      user.role,
    );

    const hasErrors = results.some((r) => r.error);
    const allSuccess = results.every((r) => r.decision);
    const allFailed = results.every((r) => r.error);

    if (allFailed) {
      res.status(422);
      return res.json({ items: results });
    }

    if (hasErrors && !allSuccess) {
      res.status(207);
      return res.json({ items: results });
    }

    res.status(201);
    return res.json({ items: results });
  }
}
