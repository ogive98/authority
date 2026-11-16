import { IsOptional, IsString, MaxLength } from 'class-validator';

export class RequestShieldScanDto {
  /** Optional client idempotency key (replayed scan if reused). */
  @IsOptional()
  @IsString()
  @MaxLength(160)
  idempotencyKey?: string;
}
