import { Module } from '@nestjs/common';
import { AccountingModule } from '../accounting/accounting.module';
import { AuditModule } from '../audit/audit.module';
import { DocumentsModule } from '../documents/documents.module';
import { FinanceModule } from '../finance/finance.module';
import { IdentityModule } from '../identity/identity.module';
import { MailModule } from '../mail/mail.module';
import { ModulesRegistryModule } from '../modules-registry/modules-registry.module';
import { OrganizationModule } from '../organization/organization.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CashController } from './cash.controller';
import { CashDisbursementService } from './cash-disbursement.service';
import { CashDocumentService } from './cash-document.service';
import { CashService } from './cash.service';

@Module({
  imports: [
    PrismaModule,
    IdentityModule,
    OrganizationModule,
    PermissionsModule,
    ModulesRegistryModule,
    AuditModule,
    FinanceModule,
    AccountingModule,
    MailModule,
    DocumentsModule,
  ],
  controllers: [CashController],
  providers: [CashService, CashDisbursementService, CashDocumentService],
  exports: [CashService, CashDisbursementService],
})
export class CashModule {}
