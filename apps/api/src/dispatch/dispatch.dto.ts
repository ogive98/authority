import {
  ArrayNotEmpty,
  IsArray,
  IsIn,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MaxLength,
} from 'class-validator';

export const DISPATCH_CHANNELS = ['MESSAGING', 'EMAIL', 'WHATSAPP'] as const;
export type DispatchChannel = (typeof DISPATCH_CHANNELS)[number];

export class DispatchChannelsDto {
  @IsArray()
  @ArrayNotEmpty()
  @IsIn([...DISPATCH_CHANNELS], { each: true })
  channels!: DispatchChannel[];

  /** Free-text note added to the message / email / WhatsApp text. */
  @IsOptional()
  @IsString()
  @MaxLength(2000)
  message?: string;
}

export class DispatchSalubritaDto extends DispatchChannelsDto {
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  packDate!: string;

  @IsArray()
  @ArrayNotEmpty()
  @IsUUID(undefined, { each: true })
  customerIds!: string[];
}

/** D349 — relevé de compte client (période facultative). */
export class DispatchStatementDto extends DispatchChannelsDto {
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  from?: string;

  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  to?: string;

  /** Restreint le PDF à un tableau du relevé (défaut : relevé complet). */
  @IsOptional()
  @IsIn(['MOUVEMENTS', 'INVOICES'])
  section?: 'MOUVEMENTS' | 'INVOICES';
}
