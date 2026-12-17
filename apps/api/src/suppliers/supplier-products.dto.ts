import { tunisDateIso } from "../common/tunis-date";
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsString,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateBy,
  ValidateIf,
} from 'class-validator';

// No floats, signs, exponent notation, rounding, or trailing whitespace.
export const SUPPLIER_PRICE_PATTERN =
  /^(?=[0-9.]*[1-9])[0-9]{1,15}(?:\.[0-9]{1,3})?(?![\s\S])/;

export function isSupplierDate(value: unknown): value is string {
  if (
    typeof value !== 'string' ||
    value.length !== 10 ||
    !/^[0-9]{4}-[0-9]{2}-[0-9]{2}$/.test(value) ||
    value.startsWith('0000')
  ) {
    return false;
  }
  const date = new Date(`${value}T00:00:00.000Z`);
  return (
    Number.isFinite(date.getTime()) && tunisDateIso(date) === value
  );
}

function SupplierDate() {
  return ValidateBy({
    name: 'supplierDate',
    validator: {
      validate: isSupplierDate,
      defaultMessage: () =>
        'Date must be a real calendar date in YYYY-MM-DD format.',
    },
  });
}

export class SupplierProductsQueryDto {
  @ValidateIf((_object, value) => value !== undefined)
  @SupplierDate()
  at?: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsUUID()
  cursor?: string;
}

export class SupplierPriceInputDto {
  @IsString()
  @Matches(SUPPLIER_PRICE_PATTERN)
  unitPrice!: string;

  @IsIn(['HT', 'TTC'])
  priceBasis!: 'HT' | 'TTC';

  @IsString()
  @Matches(/\S/)
  uom!: string;

  @SupplierDate()
  validFrom!: string;

  @IsUUID()
  taxCodeId!: string;
}

export class CreateSupplierProductDto extends SupplierPriceInputDto {
  @IsUUID()
  productId!: string;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  preferred?: boolean;
}

export class AppendSupplierPriceDto extends SupplierPriceInputDto {
  @IsInt()
  @Min(0)
  @Max(2147483646)
  version!: number;
}

export class UpdateSupplierProductDto {
  @IsInt()
  @Min(0)
  @Max(2147483646)
  version!: number;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  preferred?: boolean;

  @ValidateIf((_object, value) => value !== undefined)
  @IsBoolean()
  active?: boolean;
}
