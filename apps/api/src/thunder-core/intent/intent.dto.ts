import {
  IsIn,
  IsString,
  IsUUID,
  MaxLength,
  ValidateBy,
  ValidateIf,
} from 'class-validator';
import { isSupplierDate } from '../../suppliers/supplier-products.dto';

export class IntentPrepareDto {
  @IsString()
  @MaxLength(512)
  raw!: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsUUID()
  entityId?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsUUID()
  recentPurchaseId?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsIn(['supplier', 'customer', 'employee', 'contact', 'vehicle'])
  entityKind?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @ValidateBy({ name: 'intentDate', validator: { validate: isSupplierDate } })
  at?: string;
}
