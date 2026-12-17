import { Module } from '@nestjs/common';
import { AuditQueryModule } from '../audit/audit-query.module';
import { AuditModule } from '../audit/audit.module';
import { BackupModule } from '../backup/backup.module';
import { LicenseModule } from '../license/license.module';
import { ModulesRegistryModule } from '../modules-registry/modules-registry.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PartnerController } from './partner.controller';
import { PartnerSignatureGuard } from './partner-signature.guard';
import { PartnerSignatureService } from './partner-signature.service';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    AuditQueryModule,
    LicenseModule,
    BackupModule,
    ModulesRegistryModule,
  ],
  controllers: [PartnerController],
  providers: [PartnerSignatureService, PartnerSignatureGuard],
})
export class PartnerModule {}
