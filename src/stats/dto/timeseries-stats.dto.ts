import {
  IsEnum,
  IsDateString,
  IsOptional,
  IsString,
  Matches,
} from 'class-validator';
import { Channel } from '../../transactions/entities/transaction.entity';

export enum GroupBy {
  HOUR = 'hour',
  DAY = 'day',
  WEEK = 'week',
}

export class TimeseriesStatsDto {
  @IsOptional()
  @IsEnum(GroupBy, { message: 'groupBy must be hour, day, or week' })
  groupBy?: GroupBy;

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

  @IsOptional()
  @IsEnum(Channel, { message: 'channel must be WEB, MOBILE, POS, or OTHER' })
  channel?: Channel;
}
