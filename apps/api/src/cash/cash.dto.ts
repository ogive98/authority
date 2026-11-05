import { Type } from 'class-transformer';
import {
  IsIn,
  IsISO8601,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  Min,
} from 'class-validator';

const COLLECTION_STATUSES = ['DRAFT', 'CONFIRMED'] as const;
const CLOSE_STATUSES = ['CLOSED', 'PENDING_APPROVAL', 'APPROVED'] as const;

export class CashPageQueryDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(200)
  take?: number;

  @IsOptional()
  @IsString()
  cursor?: string;
}

export class ListCollectionsQueryDto extends CashPageQueryDto {
  @IsOptional()
  @IsIn(COLLECTION_STATUSES)
  status?: (typeof COLLECTION_STATUSES)[number];

  @IsOptional()
  @IsUUID()
  driverId?: string;
}

export class ListClosesQueryDto extends CashPageQueryDto {
  @IsOptional()
  @IsIn(CLOSE_STATUSES)
  status?: (typeof CLOSE_STATUSES)[number];
}

export class CreateCollectionDto {
  @IsUUID()
  driverId!: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  amount!: number;

  @IsOptional()
  @IsISO8601()
  collectedAt?: string;
}

export class CreateCloseDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  expectedAmt!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  actualAmt!: number;

  @IsOptional()
  @IsISO8601()
  closedAt?: string;
}
