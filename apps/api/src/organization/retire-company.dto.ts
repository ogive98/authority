import { IsOptional, IsString, MaxLength, MinLength } from 'class-validator';

export class RetireCompanyDto {
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  confirmCode!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  confirmPhrase!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(256)
  password!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;
}
