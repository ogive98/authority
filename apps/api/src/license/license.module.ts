import { Module } from '@nestjs/common';
import { APP_INTERCEPTOR } from '@nestjs/core';
import { AuditModule } from '../audit/audit.module';
import { IdentityModule } from '../identity/identity.module';
import { InfrastructureModule } from '../infrastructure/infrastructure.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { LicenseAnchorService } from './license-anchor.service';
import { LicenseBootstrapController } from './license-bootstrap.controller';
import { LicenseController } from './license.controller';
import { LicenseService } from './license.service';
import { LicenseWriteGuardInterceptor } from './license-write-guard.interceptor';
import { UserProvisioningService } from './user-provisioning.service';

@Module({
  imports: [
    AuditModule,
    IdentityModule,
    InfrastructureModule,
    PermissionsModule,
  ],
  controllers: [LicenseController, LicenseBootstrapController],
  providers: [
    LicenseService,
    UserProvisioningService,
    LicenseAnchorService,
    { provide: APP_INTERCEPTOR, useClass: LicenseWriteGuardInterceptor },
  ],
  exports: [LicenseService, UserProvisioningService, LicenseAnchorService],
})
export class LicenseModule {}
