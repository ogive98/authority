import {
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
  ValidateIf,
} from 'class-validator';

/** D338 — commercial invoice emitter block (FATTURA model). */
export class UpdateCompanyDto {
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/\S/)
  @MaxLength(200)
  legalName?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  addressLine1?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  addressLine2?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string | null;

  @IsOptional()
  @IsEmail()
  @MaxLength(120)
  email?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  website?: string | null;

  /** Tunisian fiscal matricule, e.g. 1327082/N/A/M/000. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  fiscalMatricule?: string | null;

  /** Free text, e.g. "SANHAJA KM 8 Route de Bizerte". */
  @IsOptional()
  @IsString()
  @MaxLength(160)
  factorySite?: string | null;

  /** GED document id used as the company logo on invoice PDFs. */
  @IsOptional()
  @IsUUID()
  logoDocumentId?: string | null;

  /** ISO 3166-1 alpha-2 country code, e.g. TN. */
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/^[A-Z]{2}$/)
  country?: string;

  /** ISO 4217 currency code, e.g. TND. */
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @Matches(/^[A-Z]{3}$/)
  currency?: string;

  /** IANA timezone, e.g. Africa/Tunis. */
  @ValidateIf((_object, value: unknown) => value !== undefined)
  @IsString()
  @MaxLength(64)
  @Matches(/^[A-Za-z][A-Za-z0-9_+\-/]*$/)
  timezone?: string;

  /** VAT registration number (may differ from the fiscal matricule). */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  vatNumber?: string | null;
}
