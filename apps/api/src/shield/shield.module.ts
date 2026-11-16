import { Module, forwardRef } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { BackupModule } from '../backup/backup.module';
import { IdentityModule } from '../identity/identity.module';
import { ModulesRegistryModule } from '../modules-registry/modules-registry.module';
import { OrganizationModule } from '../organization/organization.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RepairModule } from '../repair/repair.module';
import { ThunderModule } from '../thunder-core/thunder.module';
import { ShieldController } from './shield.controller';
import { ShieldService } from './shield.service';
import { ShieldThunderRegistrar } from './shield-thunder.registrar';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    IdentityModule,
    OrganizationModule,
    PermissionsModule,
    ModulesRegistryModule,
    BackupModule,
    RepairModule,
    forwardRef(() => ThunderModule),
  ],
  controllers: [ShieldController],
  providers: [ShieldService, ShieldThunderRegistrar],
  exports: [ShieldService],
})
export class ShieldModule {}
