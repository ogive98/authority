import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { FinanceModule } from '../finance/finance.module';
import { IdentityModule } from '../identity/identity.module';
import { InventoryModule } from '../inventory/inventory.module';
import { OrganizationModule } from '../organization/organization.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { ModulesRegistryModule } from '../modules-registry/modules-registry.module';
import { FleetModule } from '../fleet/fleet.module';
import { DeliveryController } from './delivery.controller';
import { DeliveryCratesController } from './delivery-crates.controller';
import { DeliveryCratesService } from './delivery-crates.service';
import { DeliveryService } from './delivery.service';

@Module({
  imports: [
    IdentityModule,
    OrganizationModule,
    PermissionsModule,
    ModulesRegistryModule,
    AuditModule,
    InventoryModule,
    FinanceModule,
    FleetModule,
  ],
  controllers: [DeliveryController, DeliveryCratesController],
  providers: [DeliveryService, DeliveryCratesService],
  exports: [DeliveryService, DeliveryCratesService],
})
export class DeliveryModule {}
