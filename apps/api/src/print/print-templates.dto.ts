import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsObject,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export class UpdatePrintTemplateDto {
  @IsOptional()
  @IsUUID()
  productId?: string | null;

  /** Client variant: bind (or unbind with null) the model to a customer. */
  @IsOptional()
  @IsUUID()
  customerId?: string | null;

  @IsOptional()
  @IsBoolean()
  active?: boolean;

  /** TSC calibration, applied to every job created from this template. */
  @IsOptional()
  @Type(() => Number)
  @IsIn([0, 90, 180, 270])
  rotationDeg?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-20)
  @Max(20)
  offsetXmm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsNumber()
  @Min(-20)
  @Max(20)
  offsetYmm?: number;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(50)
  @Max(150)
  scalePercent?: number;

  /** Visual editor layout — absolute-mm elements. */
  @IsOptional()
  @IsObject()
  layoutJson?: Record<string, unknown>;
}

export class CreatePrintTemplateDto {
  @IsString()
  @MaxLength(40)
  @Matches(/^[A-Za-z0-9][A-Za-z0-9-]*$/, {
    message: 'code must be letters, digits and dashes.',
  })
  code!: string;

  @IsString()
  @MaxLength(120)
  name!: string;

  @Type(() => Number)
  @IsInt()
  @Min(20)
  @Max(300)
  widthMm!: number;

  @Type(() => Number)
  @IsInt()
  @Min(20)
  @Max(300)
  heightMm!: number;
}

export class BindProductTemplateDto {
  @IsUUID()
  templateId!: string;
}

export class CreateTemplateVariantDto {
  @IsUUID()
  customerId!: string;
}
