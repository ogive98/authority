import {
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';

export const SHIELD_PROTECTION_MODES = ['MANUAL', 'AUTO', 'HYBRID'] as const;

export class SetProtectionPolicyDto {
  @IsIn(SHIELD_PROTECTION_MODES)
  mode!: (typeof SHIELD_PROTECTION_MODES)[number];
}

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

export class ShieldRotateKeysDto {
  @IsString()
  @MinLength(12)
  @MaxLength(256)
  passphrase!: string;
}

export class ShieldRecoverKeyringDto {
  @IsString()
  @MinLength(20)
  @MaxLength(128)
  recoveryCode!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(256)
  nextPassphrase!: string;
}

export class RunRecoveryDrillDto {
  /** Sauvegarde ciblée ; par défaut la dernière sauvegarde vérifiée. */
  @IsOptional()
  @IsUUID()
  backupId?: string;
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
