import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { IntentPrepareDto } from './intent.dto';

export const X_OPERATIONS = [
  'purchase',
  'sale',
  'ap_payment',
  'ar_payment',
  'salary_payment',
  'transfer',
  'expense',
  'journal',
] as const;
export type XOperation = (typeof X_OPERATIONS)[number];
export const X_ACTIONS = [
  'receive_purchase',
  'record_sale',
  'record_payment',
  'post_accounting',
  'transfer_order',
  'withholding_attestation',
  'export_pdf',
  'export_excel',
  'print_preview',
] as const;
export type XAction = (typeof X_ACTIONS)[number];
export type XPaymentMethod = 'transfer' | 'cheque' | 'cash';

export class IntentActionsPreviewDto extends IntentPrepareDto {
  @IsString()
  @MaxLength(200)
  suggestionId!: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsArray()
  @ArrayMaxSize(X_ACTIONS.length)
  @ArrayUnique()
  @IsIn(X_ACTIONS, { each: true })
  actions?: XAction[];

  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['transfer', 'cheque', 'cash'])
  paymentMethod?: XPaymentMethod;
}

export class IntentActionProfileDto {
  @IsIn(X_OPERATIONS)
  operation!: XOperation;

  @IsArray()
  @ArrayMaxSize(X_ACTIONS.length)
  @ArrayUnique()
  @IsIn(X_ACTIONS, { each: true })
  actions!: XAction[];

  @IsInt()
  @Min(0)
  @Max(2147483646)
  version!: number;
}
