import { Module } from '@nestjs/common';
import { CustomerPortalModule } from '../customer-portal/customer-portal.module';
import { DocumentsModule } from '../documents/documents.module';
import { EmployeePortalModule } from '../employee-portal/employee-portal.module';
import { IdentityModule } from '../identity/identity.module';
import { OrganizationModule } from '../organization/organization.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CustomerPortalMessagingController } from './customer-portal-messaging.controller';
import { EmployeePortalMessagingController } from './employee-portal-messaging.controller';
import { MessagingController } from './messaging.controller';
import { MessagingService } from './messaging.service';

@Module({
  imports: [
    PrismaModule,
    IdentityModule,
    OrganizationModule,
    PermissionsModule,
    EmployeePortalModule,
    CustomerPortalModule,
    DocumentsModule,
  ],
  controllers: [
    MessagingController,
    EmployeePortalMessagingController,
    CustomerPortalMessagingController,
  ],
  providers: [MessagingService],
  exports: [MessagingService],
})
export class MessagingModule {}
