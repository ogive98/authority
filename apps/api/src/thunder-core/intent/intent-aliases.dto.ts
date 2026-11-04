import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  IsArray,
  IsInt,
  IsString,
  Length,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class IntentAliasDto {
  /** One word, no spaces: the shorthand typed in AUTHORITY X. */
  @IsString()
  @Length(2, 24)
  @Matches(/^[\p{L}\p{N}][\p{L}\p{N}_.-]*$/u, {
    message: 'Le raccourci tient en un mot (lettres, chiffres, _ . -).',
  })
  alias!: string;

  @IsString()
  @Length(2, 512)
  raw!: string;
}

export class IntentAliasesDto {
  @IsArray()
  @ArrayMaxSize(20)
  @ValidateNested({ each: true })
  @Type(() => IntentAliasDto)
  aliases!: IntentAliasDto[];

  @IsInt()
  @Min(0)
  @Max(2147483646)
  version!: number;
}
