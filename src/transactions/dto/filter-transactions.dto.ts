import { IsOptional, IsInt, Min, Max, IsEnum, IsBoolean, IsUUID, IsDateString } from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { TransactionStatus } from '../entities/transaction.entity';

export class FilterTransactionsDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Page must be an integer' })
  @Min(0, { message: 'Page must be >= 0' })
  page?: number = 0;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'Size must be an integer' })
  @Min(1, { message: 'Size must be >= 1' })
  @Max(100, { message: 'Size must be <= 100' })
  size?: number = 20;

  @IsOptional()
  @IsUUID(undefined, { message: 'userId must be a valid UUID' })
  userId?: string;

  @IsOptional()
  @Transform(({ value }) => {
    if (value === 'APPROVED') {
      return TransactionStatus.APPROVED;
    }
    if (value === 'DECLINED') {
      return TransactionStatus.DECLINED;
    }
    return value;
  })
  @IsEnum(TransactionStatus, { message: 'Status must be APPROVED or DECLINED' })
  status?: TransactionStatus;

  @IsOptional()
  @Type(() => Boolean)
  @IsBoolean({ message: 'isFraud must be a boolean' })
  isFraud?: boolean;

  @IsOptional()
  @IsDateString({}, { message: 'from must be a valid ISO 8601 date' })
  from?: string;

  @IsOptional()
  @IsDateString({}, { message: 'to must be a valid ISO 8601 date' })
  to?: string;
}
