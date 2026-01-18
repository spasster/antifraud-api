import { IsArray, ArrayMinSize, ArrayMaxSize, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { CreateTransactionDto } from './create-transaction.dto';

export class CreateBatchTransactionsDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Batch must contain at least 1 transaction' })
  @ArrayMaxSize(100, { message: 'Batch must contain at most 100 transactions' })
  @ValidateNested({ each: true })
  @Type(() => CreateTransactionDto)
  transactions: CreateTransactionDto[];
}
