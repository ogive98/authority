import {
  IsEmail,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
} from 'class-validator';

/** D338 — commercial invoice emitter block (FATTURA model). */
export class UpdateCompanyDto {
  @IsOptional()
  @IsString()
  @MaxLength(160)
  addressLine1?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  addressLine2?: string;

  @IsOptional()
  @IsString()
  @MaxLength(80)
  city?: string;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  phone?: string;

  @IsOptional()
  @IsEmail()
  @MaxLength(120)
  email?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  website?: string;

  /** Tunisian fiscal matricule, e.g. 1327082/N/A/M/000. */
  @IsOptional()
  @IsString()
  @MaxLength(40)
  fiscalMatricule?: string;

  /** Free text, e.g. "SANHAJA KM 8 Route de Bizerte". */
  @IsOptional()
  @IsString()
  @MaxLength(160)
  factorySite?: string;

  /** GED document id used as the company logo on invoice PDFs. */
  @IsOptional()
  @IsUUID()
  logoDocumentId?: string | null;
}
