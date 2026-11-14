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
  MaxLength,
  Min,
} from 'class-validator';

const COLLECTION_STATUSES = ['DRAFT', 'CONFIRMED'] as const;
const CLOSE_STATUSES = ['CLOSED', 'PENDING_APPROVAL', 'APPROVED'] as const;
const PAYER_TYPES = ['CLIENT', 'DRIVER'] as const;
const COLLECTION_METHODS = [
  'CASH',
  'BANK_TRANSFER',
  'CARD',
  'CHEQUE',
  'BILL_OF_EXCHANGE',
  'OTHER',
] as const;

const DISBURSEMENT_STATUSES = ['DRAFT', 'CONFIRMED'] as const;
const DISBURSEMENT_CATEGORIES = [
  'SUPPLIER',
  'SALARY',
  'EXPENSE',
  'ADVANCE',
] as const;
const PAYEE_TYPES = ['SUPPLIER', 'EMPLOYEE', 'CUSTOMER', 'OTHER'] as const;
const DISBURSEMENT_SORTS = [
  'date_desc',
  'date_asc',
  'amount_desc',
  'amount_asc',
] as const;

export type PayerType = (typeof PAYER_TYPES)[number];
export type CollectionMethod = (typeof COLLECTION_METHODS)[number];
export type DisbursementCategory =
  (typeof DISBURSEMENT_CATEGORIES)[number];
export type DisbursementPayeeType = (typeof PAYEE_TYPES)[number];

/** Methods that must carry a documentary reference (cheque / traite number). */
export const INSTRUMENT_METHODS: readonly CollectionMethod[] = [
  'CHEQUE',
  'BILL_OF_EXCHANGE',
];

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

  @IsOptional()
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsIn(PAYER_TYPES)
  payerType?: PayerType;

  @IsOptional()
  @IsIn(COLLECTION_METHODS)
  method?: CollectionMethod;
}

export class ListClosesQueryDto extends CashPageQueryDto {
  @IsOptional()
  @IsIn(CLOSE_STATUSES)
  status?: (typeof CLOSE_STATUSES)[number];
}

export class CashStatsQueryDto {
  @IsOptional()
  @IsISO8601()
  from?: string;

  @IsOptional()
  @IsISO8601()
  to?: string;
}

export class CreateCollectionDto {
  /** CLIENT = direct customer payment; DRIVER = driver deposited for a customer. */
  @IsOptional()
  @IsIn(PAYER_TYPES)
  payerType?: PayerType;

  @IsUUID()
  customerId!: string;

  @IsOptional()
  @IsUUID()
  driverId?: string;

  @IsIn(COLLECTION_METHODS)
  method!: CollectionMethod;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  bank?: string;

  @IsOptional()
  @IsISO8601()
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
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

export class ListDisbursementsQueryDto extends CashPageQueryDto {
  @IsOptional()
  @IsIn(DISBURSEMENT_STATUSES)
  status?: (typeof DISBURSEMENT_STATUSES)[number];

  @IsOptional()
  @IsIn(DISBURSEMENT_CATEGORIES)
  category?: DisbursementCategory;

  @IsOptional()
  @IsIn(COLLECTION_METHODS)
  method?: CollectionMethod;

  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  /** Numéro, bénéficiaire, référence ou facture AP. */
  @IsOptional()
  @IsString()
  @MaxLength(120)
  q?: string;

  /** Ordre de l'historique (défaut : date_desc). */
  @IsOptional()
  @IsIn(DISBURSEMENT_SORTS)
  sort?: (typeof DISBURSEMENT_SORTS)[number];
}

export class CreateDisbursementDto {
  @IsIn(DISBURSEMENT_CATEGORIES)
  category!: DisbursementCategory;

  @IsOptional()
  @IsIn(PAYEE_TYPES)
  payeeType?: DisbursementPayeeType;

  @IsOptional()
  @IsUUID()
  supplierId?: string;

  @IsOptional()
  @IsUUID()
  employeeId?: string;

  @IsOptional()
  @IsUUID()
  customerId?: string;

  /** Required when no master record is linked. */
  @IsOptional()
  @IsString()
  @MaxLength(160)
  payeeName?: string;

  @IsOptional()
  @IsUUID()
  apBillId?: string;

  @IsOptional()
  @IsUUID()
  bulletinId?: string;

  @IsIn(COLLECTION_METHODS)
  method!: CollectionMethod;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  reference?: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  bank?: string;

  @IsOptional()
  @IsISO8601()
  dueDate?: string;

  @IsOptional()
  @IsString()
  @MaxLength(500)
  notes?: string;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  amount!: number;

  @IsOptional()
  @IsISO8601()
  paidAt?: string;
}
