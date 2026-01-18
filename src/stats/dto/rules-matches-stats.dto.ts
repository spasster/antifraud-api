import { IsOptional, IsDateString } from 'class-validator';

export class RulesMatchesStatsDto {
  @IsOptional()
  @IsDateString({}, { message: 'from must be a valid ISO 8601 date' })
  from?: string;

  @IsOptional()
  @IsDateString({}, { message: 'to must be a valid ISO 8601 date' })
  to?: string;
}
