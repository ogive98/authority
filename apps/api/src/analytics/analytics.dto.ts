import {
  IsDateString,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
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
