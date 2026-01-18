import {
  IsOptional,
  IsDateString,
  IsString,
  IsInt,
  Min,
  Max,
  Matches,
} from 'class-validator';
import { Type } from 'class-transformer';

export class MerchantsRiskStatsDto {
  @IsOptional()
  @IsString()
  @Matches(/^\d{4}$/, {
    message: 'Merchant category code must be 4 digits',
  })
  merchantCategoryCode?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt({ message: 'top must be an integer' })
  @Min(1, { message: 'top must be >= 1' })
  @Max(100, { message: 'top must be <= 100' })
  top?: number = 10;

  @IsOptional()
  @IsDateString({}, { message: 'from must be a valid ISO 8601 date' })
  from?: string;

  @IsOptional()
  @IsDateString({}, { message: 'to must be a valid ISO 8601 date' })
  to?: string;
}
