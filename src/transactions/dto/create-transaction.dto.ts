import {
  IsString,
  IsOptional,
  IsNumber,
  IsEnum,
  IsObject,
  IsUUID,
  Min,
  Max,
  MaxLength,
  Matches,
  ValidateNested,
  IsNotEmpty,
  IsInt,
  MinLength,
  IsDateString,
  ValidateIf,
} from 'class-validator';
import { Type, Transform } from 'class-transformer';
import { Channel } from '../entities/transaction.entity';
import { LocationCoordinates } from './validators/location-validator';

class LocationDto {
  @IsOptional()
  @IsString()
  @Matches(/^[A-Z]{2}$/, { message: 'Country must be ISO 3166-1 alpha-2 code (2 uppercase letters)' })
  country?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128, { message: 'City must be at most 128 characters' })
  city?: string;

  @ValidateIf((o) => o.latitude !== undefined && o.latitude !== null)
  @IsNumber({}, { message: 'Latitude must be a number' })
  @Min(-90, { message: 'Latitude must be between -90 and 90' })
  @Max(90, { message: 'Latitude must be between -90 and 90' })
  latitude?: number;

  @ValidateIf((o) => o.longitude !== undefined && o.longitude !== null)
  @IsNumber({}, { message: 'Longitude must be a number' })
  @Min(-180, { message: 'Longitude must be between -180 and 180' })
  @Max(180, { message: 'Longitude must be between -180 and 180' })
  longitude?: number;
}

export class CreateTransactionDto {
  @IsUUID(undefined, { message: 'userId must be a valid UUID' })
  userId: string;

  @IsNumber()
  @Min(0.01, { message: 'Amount must be at least 0.01' })
  @Max(999999999.99, { message: 'Amount must be at most 999999999.99' })
  @Type(() => Number)
  @Transform(({ value }) => Math.round(value * 100) / 100)
  amount: number;

  @IsString()
  @Matches(/^[A-Z]{3}$/, { message: 'Currency must be ISO 4217 code (3 uppercase letters)' })
  currency: string;

  @IsString()
  @IsNotEmpty()
  @IsDateString({}, { message: 'Timestamp must be a valid ISO 8601 date string' })
  timestamp: string;

  @IsOptional()
  @IsString()
  @MaxLength(64, { message: 'Merchant ID must be at most 64 characters' })
  merchantId?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{4}$/, { message: 'Merchant category code must be 4 digits' })
  merchantCategoryCode?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64, { message: 'IP address must be at most 64 characters' })
  ipAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(128, { message: 'Device ID must be at most 128 characters' })
  deviceId?: string;

  @IsOptional()
  @IsEnum(Channel, { message: 'Channel must be WEB, MOBILE, POS, or OTHER' })
  channel?: Channel;

  @IsOptional()
  @ValidateNested()
  @Type(() => LocationDto)
  @LocationCoordinates({ message: 'If location is provided, both latitude and longitude must be present together' })
  location?: LocationDto;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}
