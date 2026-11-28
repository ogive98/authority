import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Length,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const ISSUABLE_PLANS = [
  'demo',
  'starter',
  'pro',
  'enterprise',
] as const;

export class IssueLicenseKeyDto {
  @IsIn([...ISSUABLE_PLANS])
  edition!: (typeof ISSUABLE_PLANS)[number];

  /** Defaults to the edition's duration when omitted. */
  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(3650)
  durationDays?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(10000)
  maxSites?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(100000)
  maxUsers?: number;

  @IsString()
  @MinLength(2)
  @MaxLength(160)
  customerName!: string;

  @IsOptional()
  @IsEmail({ require_tld: false, allow_utf8_local_part: true })
  customerEmail?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(1_000_000_000)
  priceCents?: number;

  @IsOptional()
  @IsString()
  @Length(3, 3)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  note?: string;

  @IsOptional()
  @IsString()
  stepUpCode?: string;
}

export class KeyActionDto {
  @IsOptional()
  @IsString()
  stepUpCode?: string;
}

export class CompanyStatusDto {
  @IsIn(['ACTIVE', 'SUSPENDED'])
  status!: 'ACTIVE' | 'SUSPENDED';

  @IsOptional()
  @IsString()
  stepUpCode?: string;
}