import { IsString, MinLength, MaxLength } from 'class-validator';

export class ValidateDslDto {
  @IsString()
  @MinLength(3, { message: 'DSL expression must be at least 3 characters' })
  @MaxLength(2000, { message: 'DSL expression must be at most 2000 characters' })
  dslExpression: string;
}
