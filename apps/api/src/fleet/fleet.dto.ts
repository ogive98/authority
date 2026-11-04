import { Transform, Type } from 'class-transformer';
import {
  ArrayMaxSize,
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
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
  ValidateIf,
  ValidateNested,
} from 'class-validator';
import {
  FLEET_FUEL_FILL_TYPES,
  FLEET_FUEL_TYPES,
  FLEET_LOG_KINDS,
  FLEET_VEHICLE_STATUSES,
} from './fleet.constants';

export class FleetGaugeCalibrationPointDto {
  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  percent!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  liters!: number;
}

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
  @Type(() => Number)
  @IsNumber()
  @Min(0.001)
  @Max(2000)
  tankCapacityL?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.1)
  @Max(100)
  consumptionRefL100?: number;

  @IsOptional()
  @IsIn([...FLEET_FUEL_TYPES])
  fuelType?: (typeof FLEET_FUEL_TYPES)[number];

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(24)
  @ValidateNested({ each: true })
  @Type(() => FleetGaugeCalibrationPointDto)
  gaugeCalibration?: FleetGaugeCalibrationPointDto[];

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(50)
  reeferConsumptionLh?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(24)
  reeferHoursPerDay?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  fuelAlertThresholdPct?: number;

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
  @Type(() => Number)
  @IsNumber()
  @Min(0.001)
  @Max(2000)
  tankCapacityL?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0.1)
  @Max(100)
  consumptionRefL100?: number | null;

  @IsOptional()
  @IsIn([...FLEET_FUEL_TYPES])
  fuelType?: (typeof FLEET_FUEL_TYPES)[number] | null;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(24)
  @ValidateNested({ each: true })
  @Type(() => FleetGaugeCalibrationPointDto)
  gaugeCalibration?: FleetGaugeCalibrationPointDto[] | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(50)
  reeferConsumptionLh?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(24)
  reeferHoursPerDay?: number | null;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  fuelAlertThresholdPct?: number | null;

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
  @IsUUID()
  fuelCardId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fuelStation?: string;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(100)
  vatRatePct?: number;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class CreateFuelCardDto {
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  label!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  provider?: string;

  @IsString()
  @Matches(/^\d{4}$/, { message: 'last4 must contain exactly 4 digits.' })
  last4!: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class UpdateFuelCardDto {
  @IsOptional()
  @IsString()
  @MinLength(1)
  @MaxLength(80)
  label?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  provider?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'BLOCKED', 'ARCHIVED'])
  status?: 'ACTIVE' | 'BLOCKED' | 'ARCHIVED';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  notes?: string;
}

export class AssignFuelCardDto {
  @IsUUID()
  employeeId!: string;
}

export class FleetFuelCardQueryDto {
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  @IsOptional()
  @IsIn(['ACTIVE', 'BLOCKED', 'ARCHIVED'])
  status?: 'ACTIVE' | 'BLOCKED' | 'ARCHIVED';
}

export class FleetReadingItemDto {
  @IsUUID()
  vehicleId!: string;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  odometerKm!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0)
  @Max(100)
  gaugePercent!: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  litersInTank?: number;
}

export class SaveFleetReadingsDto {
  @IsDateString()
  readOn!: string;

  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => FleetReadingItemDto)
  items!: FleetReadingItemDto[];
}

export class FleetReadingQueryDto {
  @IsOptional()
  @IsDateString()
  readOn?: string;
}

export class FleetFuelRangeQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;
}
