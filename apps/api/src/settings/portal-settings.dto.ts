import { IsObject, IsOptional } from 'class-validator';

/** PATCH partiel : seules les clés booléennes connues sont prises. */
export class UpdatePortalSettingsDto {
  @IsOptional()
  @IsObject()
  customer?: Record<string, unknown>;

  @IsOptional()
  @IsObject()
  employee?: Record<string, unknown>;
}
