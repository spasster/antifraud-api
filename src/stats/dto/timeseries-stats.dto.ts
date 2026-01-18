import {
  IsEnum,
  IsDateString,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';

export enum GroupBy {
  HOUR = 'hour',
  DAY = 'day',
  WEEK = 'week',
}

export class TimeseriesStatsDto {
  @IsEnum(GroupBy, { message: 'groupBy must be hour, day, or week' })
  groupBy: GroupBy;

  @IsDateString({}, { message: 'from must be a valid ISO 8601 date' })
  from: string;

  @IsDateString({}, { message: 'to must be a valid ISO 8601 date' })
  to: string;

  @IsOptional()
  @IsString()
  @Matches(/^[A-Za-z_/]+$/, {
    message: 'Timezone must be a valid IANA timezone identifier',
  })
  timezone?: string;
}
