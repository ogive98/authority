import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const ANALYTICS_GRANULARITIES = ['day', 'week', 'month'] as const;
export type AnalyticsGranularity = (typeof ANALYTICS_GRANULARITIES)[number];

/** Shared range query — defaults to the last 30 days, capped at 366 days. */
export class AnalyticsRangeQueryDto {
  @IsOptional()
  @IsDateString()
  from?: string;

  @IsOptional()
  @IsDateString()
  to?: string;

  @IsOptional()
  @IsIn(ANALYTICS_GRANULARITIES)
  granularity?: AnalyticsGranularity;
}

/** Domain range + shared dimensions (supplier / product family / customer / driver). */
export class AnalyticsDomainQueryDto extends AnalyticsRangeQueryDto {
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  driverId?: string;

  @IsOptional()
  @IsUUID()
  supplierId?: string;

  /** Product family = PrdProduct.typeKey (MdRefKind.product_type code). */
  @IsOptional()
  @IsString()
  @MaxLength(64)
  productTypeKey?: string;
}

export class FuelStatsQueryDto extends AnalyticsRangeQueryDto {
  @IsOptional()
  @IsUUID()
  vehicleId?: string;

  @IsOptional()
  @IsUUID()
  driverId?: string;
}

export class SalesStatsQueryDto extends AnalyticsDomainQueryDto {}

export class OrderStatsQueryDto extends AnalyticsDomainQueryDto {
  @IsOptional()
  @IsUUID()
  productId?: string;
}

export const PAYMENT_METHODS = [
  'CASH',
  'BANK_TRANSFER',
  'CARD',
  'CHEQUE',
  'BILL_OF_EXCHANGE',
  'OTHER',
] as const;

/** Customer receipts (and supplier disbursements) by method over a period. */
export class PaymentsStatsQueryDto extends AnalyticsRangeQueryDto {
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsIn(PAYMENT_METHODS)
  method?: (typeof PAYMENT_METHODS)[number];
}

/** Customer × product purchase matrix. */
export class CustomerProductStatsQueryDto extends AnalyticsRangeQueryDto {
  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsUUID()
  productId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  productTypeKey?: string;

  @IsOptional()
  @IsIn(['qty', 'amount'])
  sortBy?: 'qty' | 'amount';

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(500)
  limit?: number;
}

/** Consumable purchase stats (products configured on the company). */
export class ConsumablesQueryDto extends AnalyticsRangeQueryDto {
  @IsOptional()
  @IsUUID()
  productId?: string;
}

export class ConsumablesConfigDto {
  @IsArray()
  @ArrayMaxSize(100)
  @IsUUID(undefined, { each: true })
  productIds!: string[];
}
