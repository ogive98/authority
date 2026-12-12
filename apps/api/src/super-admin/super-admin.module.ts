import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { BackupModule } from '../backup/backup.module';
import { IdentityModule } from '../identity/identity.module';
import { LicenseModule } from '../license/license.module';
import { ModulesRegistryModule } from '../modules-registry/modules-registry.module';
import { PrismaModule } from '../prisma/prisma.module';
import { ShieldModule } from '../shield/shield.module';
import { ThunderModule } from '../thunder-core/thunder.module';
import { SuperAdminAccountsService } from './super-admin-accounts.service';
import { SuperAdminAccessController } from './super-admin-access.controller';
import { SuperAdminAuditController } from './super-admin-audit.controller';
import { SuperAdminAuthService } from './super-admin-auth.service';
import { SuperAdminBackupsController } from './super-admin-backups.controller';
import { SuperAdminCompaniesController } from './super-admin-companies.controller';
import { SuperAdminFlagsController } from './super-admin-flags.controller';
import { SuperAdminKeysController } from './super-admin-keys.controller';
import { SuperAdminLicenseController } from './super-admin-license.controller';
import { SuperAdminMetricsController } from './super-admin-metrics.controller';
import { SuperAdminSessionGuard } from './super-admin-session.guard';
import { SuperAdminController } from './super-admin.controller';
import { SuperAdminModulesController } from './super-admin-modules.controller';
import { SuperAdminRolesController } from './super-admin-roles.controller';
import { SuperAdminThunderController } from './super-admin-thunder.controller';
import { SuperAdminIndustryPacksController } from './super-admin-industry-packs.controller';
import { SuperAdminUsersController } from './super-admin-users.controller';
import { PasskeyController } from './passkey.controller';
import { PasskeyService } from './passkey.service';
import { TotpService } from './totp.service';
import { MasterDataModule } from '../master-data/master-data.module';

@Module({
  imports: [
    IdentityModule,
    ThunderModule,
    ModulesRegistryModule,
    MasterDataModule,
    AuditModule,
    PrismaModule,
    LicenseModule,
    BackupModule,
    ShieldModule,
  ],
  controllers: [
    SuperAdminController,
    SuperAdminThunderController,
    SuperAdminModulesController,
    SuperAdminCompaniesController,
    SuperAdminIndustryPacksController,
    SuperAdminRolesController,
    SuperAdminUsersController,
    SuperAdminLicenseController,
    SuperAdminKeysController,
    SuperAdminAccessController,
    SuperAdminMetricsController,
    SuperAdminFlagsController,
    SuperAdminBackupsController,
    SuperAdminAuditController,
    PasskeyController,
  ],
  providers: [
    SuperAdminAuthService,
    SuperAdminSessionGuard,
    SuperAdminAccountsService,
    PasskeyService,
    TotpService,
  ],
  exports: [SuperAdminAuthService, SuperAdminSessionGuard],
})
export class SuperAdminModule {}
