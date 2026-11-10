import { AttAbsenceType } from '@prisma/client';
import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsDateString,
  IsEnum,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
  ValidateNested,
} from 'class-validator';

export class PortalCreateAbsenceDto {
  @IsEnum(AttAbsenceType)
  type!: AttAbsenceType;

  @IsDateString()
  startDate!: string;

  @IsDateString()
  endDate!: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  reason?: string;

  @IsOptional()
  @IsString()
  @MaxLength(2000)
  notes?: string;
}

/** D232 — employee may update own bank coords (RIB validated). */
export class PortalPatchBankDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  bankName?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  bankAgency?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(34)
  bankAccount?: string | null;
}

/** D339 — ligne de confirmation préparateur (quantité préparée + observation). */
export class PortalConfirmPreparationLineDto {
  @IsUUID()
  orderId!: string;

  @IsUUID()
  productId!: string;

  /** Quantité réellement préparée — 0 = non disponible. */
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  qty!: number;

  @IsOptional()
  @IsString()
  @MaxLength(240)
  observation?: string;
}

/** D339 — confirmation de la feuille de préparation du jour par l'employé. */
export class PortalConfirmPreparationDto {
  @IsOptional()
  @IsDateString()
  date?: string;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => PortalConfirmPreparationLineDto)
  lines!: PortalConfirmPreparationLineDto[];
}

/** Caisses — saisie journalière du livreur (validée ensuite par l'opérateur). */
export class PortalCrateSheetDto {
  @IsDateString()
  date!: string;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  smallDeposited!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  smallLoaded!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  largeDeposited!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(9999)
  largeLoaded!: number;

  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(999999)
  kmDriven?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(99999)
  fuelLiters?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(9999999)
  fuelAmount?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
