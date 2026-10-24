import { Module } from '@nestjs/common';
import { AttendanceModule } from '../attendance/attendance.module';
import { DeliveryModule } from '../delivery/delivery.module';
import { HrModule } from '../hr/hr.module';
import { IdentityModule } from '../identity/identity.module';
import { ModulesRegistryModule } from '../modules-registry/modules-registry.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ProductionModule } from '../production/production.module';
import { SalesModule } from '../sales/sales.module';
import { EmployeePortalAuthService } from './employee-portal-auth.service';
import { EmployeePortalController } from './employee-portal.controller';
import { EmployeePortalModuleGuard } from './employee-portal-module.guard';
import { EmployeePortalPreparationService } from './employee-portal-preparation.service';
import { EmployeePortalSessionGuard } from './employee-portal-session.guard';

@Module({
  imports: [
    IdentityModule,
    PrismaModule,
    ModulesRegistryModule,
    AttendanceModule,
    HrModule,
    DeliveryModule,
    SalesModule,
    ProductionModule,
  ],
  controllers: [EmployeePortalController],
  providers: [
    EmployeePortalAuthService,
    EmployeePortalSessionGuard,
    EmployeePortalModuleGuard,
    EmployeePortalPreparationService,
  ],
  exports: [EmployeePortalAuthService, EmployeePortalSessionGuard],
})
export class EmployeePortalModule {}
