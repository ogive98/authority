import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Matches,
  Min,
  ValidateNested,
} from 'class-validator';
import { PRINT_MAX_COPIES, PRINT_MAX_ORDER_COPIES } from './print.constants';

export class InstallPresetDto {
  /** Reinstall over an existing template with the same code. */
  @IsOptional()
  @IsBoolean()
  force?: boolean;
}

export class CreatePrintJobDto {
  @IsUUID()
  templateId!: string;

  @IsOptional()
  @IsUUID()
  lotId?: string;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PRINT_MAX_COPIES)
  copies?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  printerName?: string;

  @IsOptional()
  @IsUUID()
  agentId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  lotCode?: string;

  @IsOptional()
  @IsDateString()
  productionDate?: string;

  @IsOptional()
  @IsDateString()
  packDate?: string;

  @IsOptional()
  @IsDateString()
  dlc?: string;

  /** Extra placeholder values (lotCode / productName / productSku). */
  @IsOptional()
  @IsObject()
  data?: Record<string, string>;
}

export class ReprintJobDto {
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PRINT_MAX_COPIES)
  copies?: number;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  printerName?: string;

  @IsOptional()
  @IsUUID()
  agentId?: string;
}

export class ListJobsQueryDto {
  @IsOptional()
  @IsIn(['QUEUED', 'CLAIMED', 'PRINTED', 'FAILED'])
  status?: string;

  @IsOptional()
  @IsUUID()
  agentId?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  limit?: number;
}

export class RegisterAgentDto {
  @IsString()
  @MaxLength(120)
  hostname!: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  printers?: Array<{ name: string; driver?: string; isDefault?: boolean }>;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  appVersion?: string;
}

export class HeartbeatAgentDto {
  @IsOptional()
  @IsIn(['ONLINE', 'OFFLINE'])
  status?: string;

  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  printers?: Array<{ name: string; driver?: string; isDefault?: boolean }>;

  @IsOptional()
  @IsString()
  @MaxLength(40)
  appVersion?: string;
}

export class PrintAgentRouteDto {
  @IsUUID()
  templateId!: string;

  @IsString()
  @MaxLength(120)
  printerName!: string;
}

export class UpdatePrintAgentDto {
  @IsOptional()
  @IsString()
  @MaxLength(80)
  name?: string | null;

  /** Empty string or null clears the default printer. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  defaultPrinter?: string | null;

  /** Full replacement of the per-template routing table. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @ValidateNested({ each: true })
  @Type(() => PrintAgentRouteDto)
  routes?: PrintAgentRouteDto[];
}

export class AckJobDto {
  @IsIn(['PRINTED', 'FAILED'])
  status!: 'PRINTED' | 'FAILED';

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  error?: string;
}

export class OrderJobLineDto {
  @IsUUID()
  orderLineId!: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(PRINT_MAX_ORDER_COPIES)
  copies?: number;

  @IsOptional()
  @IsUUID()
  templateId?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  productionDate?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  dlc?: string;
}

export class OrderJobsDto {
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  orderIds?: string[];

  /** Product family filter (PrdProduct.typeKey). */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(50)
  @IsString({ each: true })
  typeKeys?: string[];

  @IsOptional()
  @IsUUID()
  templateId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  printerName?: string;

  @IsOptional()
  @IsUUID()
  agentId?: string;

  @IsOptional()
  @IsDateString()
  packDate?: string;

  /** Per-line edits made on the confirmation screen before queueing. */
  @IsOptional()
  @IsArray()
  @ArrayMaxSize(200)
  @ValidateNested({ each: true })
  @Type(() => OrderJobLineDto)
  lines?: OrderJobLineDto[];
}
