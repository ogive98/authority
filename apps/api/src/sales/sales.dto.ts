import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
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

export class SalesOrderLineInputDto {
  @IsUUID()
  productId!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0.001)
  qty!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  unitPrice!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  discountPct?: number;
}

export class CreateSalesOrderDto {
  @IsUUID()
  customerId!: string;

  @IsUUID()
  warehouseId!: string;

  @IsOptional()
  @IsDateString()
  requestedDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  /** Preferred livreur name — Delivery module assigns for real later. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  preferredDriver?: string;

  /** Livreur (employé) réel, D333 — proposé depuis la fiche client / zone si absent. */
  @IsOptional()
  @IsUUID()
  preferredDriverId?: string | null;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SalesOrderLineInputDto)
  lines!: SalesOrderLineInputDto[];

  /** When true, run confirm+reserve after create. */
  @IsOptional()
  @IsBoolean()
  confirmAfter?: boolean;
}

export class UpdateSalesOrderDto {
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  warehouseId?: string;

  @IsOptional()
  @IsDateString()
  requestedDate?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(8)
  currency?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  preferredDriver?: string | null;

  @IsOptional()
  @IsUUID()
  preferredDriverId?: string | null;

  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => SalesOrderLineInputDto)
  lines?: SalesOrderLineInputDto[];

  @IsInt()
  @Min(0)
  version!: number;
}

/** D339 — envoi de la feuille de préparation d'un livreur par email (PDF joint). */
export class SendPreparationSheetDto {
  @IsOptional()
  @IsDateString()
  date?: string;

  @IsUUID()
  employeeId!: string;

  @IsOptional()
  @IsIn(['EMAIL'])
  channel?: 'EMAIL';
}
