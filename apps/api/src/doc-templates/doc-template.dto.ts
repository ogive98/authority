import {
  IsBoolean,
  IsObject,
  IsOptional,
  IsString,
  MaxLength,
} from 'class-validator';

export class SaveDocTemplateDto {
  @IsObject()
  layoutJson!: Record<string, unknown>;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  name?: string;

  @IsOptional()
  @IsBoolean()
  active?: boolean;
}

export class PreviewDocTemplateDto {
  @IsOptional()
  @IsObject()
  layoutJson?: Record<string, unknown>;
}
