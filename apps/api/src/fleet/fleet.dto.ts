import { Transform, Type } from 'class-transformer';
import {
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
  MinLength,
  ValidateIf,
} from 'class-validator';
import {
  FLEET_FUEL_FILL_TYPES,
  FLEET_LOG_KINDS,
  FLEET_VEHICLE_STATUSES,
} from './fleet.constants';

export class CreateVehicleDto {
  @IsString()
  @MinLength(1)
  @MaxLength(64)
  code!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(32)
  plate!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  capacityKg?: number;

  @IsOptional()
  @IsBoolean()
  cold?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  odometerKm?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  usualDriverLabel?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  nextServiceKm?: number;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsDateString()
  nextServiceAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateVehicleDto {
  @IsInt()
  @Min(0)
  version!: number;

  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(32)
  plate?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  capacityKg?: number | null;

  @IsOptional()
  @IsBoolean()
  cold?: boolean;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  odometerKm?: number | null;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  usualDriverLabel?: string | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  nextServiceKm?: number | null;

  @IsOptional()
  @ValidateIf((_, v) => v !== null && v !== undefined && v !== '')
  @IsDateString()
  nextServiceAt?: string | null;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string | null;

  @IsOptional()
  @IsIn([...FLEET_VEHICLE_STATUSES])
  status?: (typeof FLEET_VEHICLE_STATUSES)[number];
}

export class FleetDriverLookupQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsUUID()
  cursor?: string;
}

export class FleetDriverVehicleQueryDto extends FleetDriverLookupQueryDto {
  @IsOptional()
  @IsUUID()
  id?: string;
}

export class FleetDriverAssignmentsQueryDto {
  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @IsOptional()
  @IsIn(['0', '1'])
  currentOnly?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  limit?: number;

  @IsOptional()
  @IsUUID()
  cursor?: string;
}

export class UpdateVehicleDriverDto {
  @IsInt()
  @Min(0)
  version!: number;

  @ValidateIf((_, value) => value !== null)
  @IsUUID()
  employeeId!: string | null;
}

export class CreateAssignmentDto {
  @IsUUID()
  roundId!: string;

  @IsUUID()
  vehicleId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(120)
  driverLabel!: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  payloadKg?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class CreateVehicleLogDto {
  @IsIn([...FLEET_LOG_KINDS])
  kind!: (typeof FLEET_LOG_KINDS)[number];

  @ValidateIf(
    (dto: CreateVehicleLogDto, value: unknown) =>
      dto.kind === 'FUEL' || value !== undefined,
  )
  @IsIn([...FLEET_FUEL_FILL_TYPES])
  fuelFillType?: (typeof FLEET_FUEL_FILL_TYPES)[number];

  @IsDateString()
  occurredAt!: string;

  @ValidateIf(
    (dto: CreateVehicleLogDto, value: unknown) =>
      dto.kind === 'FUEL' || value != null,
  )
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() ? Number(value) : value,
  )
  @IsNumber()
  @Min(0)
  odometerKm?: number;

  @ValidateIf(
    (dto: CreateVehicleLogDto, value: unknown) =>
      dto.kind === 'FUEL' || value != null,
  )
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() ? Number(value) : value,
  )
  @IsNumber()
  @Min(0)
  liters?: number;

  @ValidateIf(
    (dto: CreateVehicleLogDto, value: unknown) =>
      dto.kind === 'FUEL' || value != null,
  )
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' && value.trim() ? Number(value) : value,
  )
  @IsNumber()
  @Min(0)
  amountTnd?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}
