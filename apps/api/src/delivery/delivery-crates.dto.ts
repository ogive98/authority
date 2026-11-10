import {
  IsDateString,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpsertCrateSheetDto {
  @IsDateString()
  date!: string;

  @IsUUID()
  employeeId!: string;

  @IsOptional()
  @IsUUID()
  roundId?: string;

  @IsOptional()
  @IsUUID()
  vehicleId?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999999)
  kmDriven?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(99999)
  fuelLiters?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(9999999)
  fuelAmount?: number;

  @IsInt()
  @Min(0)
  @Max(9999)
  smallDeposited!: number;

  @IsInt()
  @Min(0)
  @Max(9999)
  smallLoaded!: number;

  @IsInt()
  @Min(0)
  @Max(9999)
  largeDeposited!: number;

  @IsInt()
  @Min(0)
  @Max(9999)
  largeLoaded!: number;
}

export class PatchCrateSheetDto {
  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  smallDeposited?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  smallLoaded?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  largeDeposited?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(9999)
  largeLoaded?: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @IsOptional()
  @IsUUID()
  roundId?: string;

  @IsOptional()
  @IsUUID()
  vehicleId?: string | null;

  @IsOptional()
  @IsInt()
  @Min(0)
  @Max(999999)
  kmDriven?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(99999)
  fuelLiters?: number;

  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @Max(9999999)
  fuelAmount?: number;
}

export class CreateCrateClientEntryDto {
  @IsDateString()
  date!: string;

  @IsUUID()
  customerId!: string;

  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @IsInt()
  @Min(0)
  @Max(9999)
  smallDelivered!: number;

  @IsInt()
  @Min(0)
  @Max(9999)
  smallReturned!: number;

  @IsInt()
  @Min(0)
  @Max(9999)
  largeDelivered!: number;

  @IsInt()
  @Min(0)
  @Max(9999)
  largeReturned!: number;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;
}
