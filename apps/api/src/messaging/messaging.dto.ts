import { MsgThreadKind } from '@prisma/client';
import {
  IsEnum,
  IsNotEmpty,
  IsOptional,
  IsString,
  IsUUID,
  MaxLength,
  ValidateIf,
} from 'class-validator';

export class CreateThreadDto {
  @IsEnum(MsgThreadKind)
  kind!: MsgThreadKind;

  @ValidateIf((o: CreateThreadDto) => o.kind === MsgThreadKind.EMPLOYEE)
  @IsUUID()
  employeeId?: string;

  @ValidateIf((o: CreateThreadDto) => o.kind === MsgThreadKind.CUSTOMER)
  @IsUUID()
  customerId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  subject?: string;
}

export class PostMessageDto {
  @IsString()
  @MaxLength(4000)
  body!: string;

  /** D341 — pièce jointe GED (facultative ; texte alors optionnel). */
  @IsOptional()
  @IsUUID()
  attachmentDocumentId?: string;
}

export class PostAttachmentDto {
  /** Optional title override; defaults to the uploaded filename. */
  @IsOptional()
  @IsString()
  @IsNotEmpty()
  @MaxLength(200)
  title?: string;
}
