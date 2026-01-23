import {
  IsString,
  IsOptional,
  IsInt,
  MinLength,
  MaxLength,
  Min,
  Max,
  IsEnum,
  IsBoolean,
  IsEnum as IsEnumValidator,
  ValidateIf,
} from 'class-validator';
import { Gender, MaritalStatus } from '../entities/user.entity';
import { UserRole } from '../types/jwt-payload.interface';

export class UpdateUserDto {
  @IsString()
  @MinLength(2, { message: 'Full name must be at least 2 characters' })
  @MaxLength(200, { message: 'Full name must be at most 200 characters' })
  fullName: string;

  @ValidateIf((o) => o.age !== null)
  @IsInt({ message: 'Age must be an integer or null' })
  @Min(18, { message: 'Age must be at least 18' })
  @Max(120, { message: 'Age must be at most 120' })
  age: number | null;

  @ValidateIf((o) => o.region !== null)
  @IsString()
  @MaxLength(32, { message: 'Region must be at most 32 characters' })
  region: string | null;

  @ValidateIf((o) => o.gender !== null)
  @IsEnum(Gender, { message: 'Gender must be MALE or FEMALE' })
  gender: Gender | null;

  @ValidateIf((o) => o.maritalStatus !== null)
  @IsEnum(MaritalStatus, {
    message: 'Marital status must be SINGLE, MARRIED, DIVORCED, or WIDOWED',
  })
  maritalStatus: MaritalStatus | null;

  @IsOptional()
  @ValidateIf((o) => o.role !== null)
  @IsEnumValidator(UserRole, { message: 'Role must be USER or ADMIN' })
  role?: UserRole;

  @IsOptional()
  @ValidateIf((o) => o.isActive !== null)
  @IsBoolean({ message: 'isActive must be a boolean' })
  isActive?: boolean;
}
