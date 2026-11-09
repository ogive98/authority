import {
  IsDateString,
  IsInt,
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
  @IsString()
  @MaxLength(500)
  notes?: string;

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
}

export class CreateCrateClientEntryDto {
  @IsDateString()
  date!: string;

  @IsUUID()
  customerId!: string;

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
