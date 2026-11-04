import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { FinanceModule } from '../finance/finance.module';
import { IdentityModule } from '../identity/identity.module';
import { OrganizationModule } from '../organization/organization.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { ModulesRegistryModule } from '../modules-registry/modules-registry.module';
import { FleetController } from './fleet.controller';
import { FleetService } from './fleet.service';
import { FleetFuelAccountingService } from './fleet-fuel-accounting.service';

@Module({
  imports: [
    IdentityModule,
    OrganizationModule,
    PermissionsModule,
    ModulesRegistryModule,
    AuditModule,
    FinanceModule,
  ],
  controllers: [FleetController],
  providers: [FleetService, FleetFuelAccountingService],
  exports: [FleetService],
})
export class FleetModule {}
