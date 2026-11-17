import {
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export class RequestShieldScanDto {
  /** Optional client idempotency key (replayed scan if reused). */
  @IsOptional()
  @IsString()
  @MaxLength(160)
  idempotencyKey?: string;
}

export class ShieldPassphraseDto {
  @IsString()
  @MinLength(12)
  @MaxLength(256)
  passphrase!: string;
}

export class ShieldChangePassphraseDto {
  @IsString()
  @MinLength(12)
  @MaxLength(256)
  currentPassphrase!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(256)
  nextPassphrase!: string;
}

export class EncryptVaultItemDto {
  @IsUUID()
  coreFileId!: string;

  @IsOptional()
  @IsUUID()
  documentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  category?: string;
}
