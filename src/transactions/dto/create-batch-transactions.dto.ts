import { IsArray, ArrayMinSize, ArrayMaxSize } from 'class-validator';

export class CreateBatchTransactionsDto {
  @IsArray()
  @ArrayMinSize(1, { message: 'Batch must contain at least 1 transaction' })
  @ArrayMaxSize(500, { message: 'Batch must contain at most 500 transactions' })
  items: any[];
}
