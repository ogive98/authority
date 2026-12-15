import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsString,
  MaxLength,
  Min,
  ValidateIf,
} from 'class-validator';
import { IntentPrepareDto } from './intent.dto';
import type { XPaymentMethod } from './intent-actions.dto';

export class IntentExecuteDto extends IntentPrepareDto {
  @IsString()
  @MaxLength(200)
  suggestionId!: string;

  /** Explicit operator validation from the X confirmation dialog. */
  @IsBoolean()
  confirmed!: boolean;

  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['transfer', 'cheque', 'cash'])
  paymentMethod?: XPaymentMethod;

  @ValidateIf((_object, value) => value !== undefined)
  @Type(() => Number)
  @IsNumber()
  @Min(0)
  odometerKm?: number;
}
