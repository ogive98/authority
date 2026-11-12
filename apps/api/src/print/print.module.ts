import { Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { InventoryModule } from '../inventory/inventory.module';
import { ModulesRegistryModule } from '../modules-registry/modules-registry.module';
import { OrganizationModule } from '../organization/organization.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { PrismaModule } from '../prisma/prisma.module';
import { PrintAgentController } from './print-agent.controller';
import { PrintController } from './print.controller';
import { PrintService } from './print.service';

@Module({
  imports: [
    PrismaModule,
    IdentityModule,
    InventoryModule,
    OrganizationModule,
    PermissionsModule,
    ModulesRegistryModule,
  ],
  controllers: [PrintController, PrintAgentController],
  providers: [PrintService],
  exports: [PrintService],
})
export class PrintModule {}
