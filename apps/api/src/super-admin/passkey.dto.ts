import {
  IsObject,
  IsOptional,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';

export class CreatePasskeyEnrollmentDto {
  /** Code TOTP de confirmation (obligatoire en production). */
  @IsOptional()
  @IsString()
  @MaxLength(8)
  stepUpCode?: string;
}

export class PasskeyEnrollmentOptionsDto {
  @IsString()
  @Length(6, 32)
  code!: string;
}

export class PasskeyEnrollmentVerifyDto {
  @IsString()
  @MaxLength(64)
  challengeId!: string;

  @IsObject()
  response!: Record<string, unknown>;

  @IsString()
  @Length(1, 64)
  label!: string;
}

export class PasskeyLoginVerifyDto {
  @IsString()
  @MaxLength(64)
  challengeId!: string;

  @IsObject()
  response!: Record<string, unknown>;
}
