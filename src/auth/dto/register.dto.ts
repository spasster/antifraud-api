import {
  IsEmail,
  IsString,
  IsOptional,
  IsInt,
  MinLength,
  MaxLength,
  Matches,
  Min,
  Max,
  IsEnum,
} from 'class-validator';
import { Transform } from 'class-transformer';
import { Gender, MaritalStatus } from '../entities/user.entity';

export class RegisterDto {
  @Transform(({ obj }) => obj['e-mail'] ?? obj.email)
  @IsEmail({}, { message: 'Invalid email format' })
  @MaxLength(254, { message: 'Email must be at most 254 characters' })
  email: string;

  @IsString()
  @MinLength(8, { message: 'Password must be at least 8 characters' })
  @MaxLength(72, { message: 'Password must be at most 72 characters' })
  @Matches(/^(?=.*[A-Za-z])(?=.*\d)/, {
    message: 'Password must contain at least 1 letter and 1 digit',
  })
  password: string;

  @IsString()
  @MinLength(2, { message: 'Full name must be at least 2 characters' })
  @MaxLength(200, { message: 'Full name must be at most 200 characters' })
  fullName: string;

  @IsOptional()
  @IsInt({ message: 'Age must be an integer' })
  @Min(18, { message: 'Age must be at least 18' })
  @Max(120, { message: 'Age must be at most 120' })
  age?: number;

  @IsOptional()
  @IsString()
  @MaxLength(32, { message: 'Region must be at most 32 characters' })
  region?: string;

  @IsOptional()
  @IsEnum(Gender, { message: 'Gender must be MALE or FEMALE' })
  gender?: Gender;

  @IsOptional()
  @IsEnum(MaritalStatus, {
    message: 'Marital status must be SINGLE, MARRIED, DIVORCED, or WIDOWED',
  })
  maritalStatus?: MaritalStatus;
}
