import { IsOptional, IsDateString, IsString, Matches } from 'class-validator';
import { Type } from 'class-transformer';

export class OverviewStatsDto {
  @IsOptional()
  @IsDateString({}, { message: 'from must be a valid ISO 8601 date' })
  from?: string;

  @IsOptional()
  @IsDateString({}, { message: 'to must be a valid ISO 8601 date' })
  to?: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z_/]+$/, {
    message: 'Timezone must be a valid IANA timezone identifier',
  })
  timezone?: string;
}
