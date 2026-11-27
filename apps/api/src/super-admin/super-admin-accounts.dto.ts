import {
  IsEmail,
  IsIn,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  MinLength,
} from 'class-validator';
import { BUSINESS_ROLE_CODES } from '../identity/business-roles';

const BUSINESS_ROLES = BUSINESS_ROLE_CODES.filter(
  (code) => code !== 'employee',
);

export class CreateManagedUserDto {
  @IsEmail({ require_tld: false, allow_utf8_local_part: true })
  email!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  displayName!: string;

  @IsIn([...BUSINESS_ROLES])
  roleCode!: string;

  @IsOptional()
  @IsUUID()
  companyId?: string;

  @IsOptional()
  @IsString()
  stepUpCode?: string;
}

export class ProvisionDefaultsDto {
  @IsOptional()
  @IsUUID()
  companyId?: string;

  @IsOptional()
  @IsString()
  stepUpCode?: string;
}

export class UpdateManagedUserStatusDto {
  @IsIn(['ACTIVE', 'DISABLED', 'LOCKED'])
  status!: 'ACTIVE' | 'DISABLED' | 'LOCKED';

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @IsString()
  stepUpCode?: string;
}

export class ResetManagedUserPasswordDto {
  @IsOptional()
  @IsString()
  stepUpCode?: string;
}

export class SetManagedUserRoleDto {
  @IsIn([...BUSINESS_ROLES])
  roleCode!: string;

  @IsOptional()
  @IsUUID()
  companyId?: string;

  @IsOptional()
  @IsString()
  stepUpCode?: string;
}

export class ActivateLicenseDto {
  @IsObject()
  payload!: {
    plan: string;
    maxSites: number;
    maxUsers: number;
    issuedAt: string;
    expiresAt: string;
  };

  @IsString()
  @MinLength(16)
  signature!: string;

  @IsOptional()
  @IsString()
  stepUpCode?: string;
}

export class StartDemoLicenseDto {
  @IsOptional()
  @IsUUID()
  companyId?: string;

  @IsOptional()
  @IsString()
  stepUpCode?: string;
}
