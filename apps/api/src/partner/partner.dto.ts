import { IsUUID } from 'class-validator';
import { AuditQueryDto } from '../audit/audit.dto';

export class PartnerCompanyQueryDto {
  @IsUUID()
  companyId!: string;
}

export class PartnerAuditQueryDto extends AuditQueryDto {
  @IsUUID()
  companyId!: string;
}
