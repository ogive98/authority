import { Module } from '@nestjs/common';
import { PdfRendererModule } from '../common/pdf-renderer.module';
import { DocumentsModule } from '../documents/documents.module';
import { FinanceModule } from '../finance/finance.module';
import { IdentityModule } from '../identity/identity.module';
import { InventoryModule } from '../inventory/inventory.module';
import { MailModule } from '../mail/mail.module';
import { MessagingModule } from '../messaging/messaging.module';
import { OrganizationModule } from '../organization/organization.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { PrismaModule } from '../prisma/prisma.module';
import { DispatchController } from './dispatch.controller';
import { DispatchService } from './dispatch.service';

@Module({
  imports: [
    PrismaModule,
    IdentityModule,
    OrganizationModule,
    PermissionsModule,
    DocumentsModule,
    FinanceModule,
    MessagingModule,
    InventoryModule,
    MailModule,
    PdfRendererModule,
  ],
  controllers: [DispatchController],
  providers: [DispatchService],
})
export class DispatchModule {}
