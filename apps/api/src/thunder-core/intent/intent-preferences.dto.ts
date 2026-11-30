import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  Max,
  Min,
  ValidateIf,
} from 'class-validator';
import {
  X_ACTIONS,
  type XAction,
  type XPaymentMethod,
} from './intent-actions.dto';

export class IntentPreferencesDto {
  /** null means no default payment method. */
  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['transfer', 'cheque', 'cash', null])
  defaultPaymentMethod?: XPaymentMethod | null;

  @IsArray()
  @ArrayMaxSize(X_ACTIONS.length)
  @ArrayUnique()
  @IsIn(X_ACTIONS, { each: true })
  autoActions!: XAction[];

  @IsInt()
  @Min(0)
  @Max(2147483646)
  version!: number;
}
