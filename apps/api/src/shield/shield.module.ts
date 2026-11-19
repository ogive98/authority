import { Module, forwardRef } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { BackupModule } from '../backup/backup.module';
import { DocumentsModule } from '../documents/documents.module';
import { IdentityModule } from '../identity/identity.module';
import { ModulesRegistryModule } from '../modules-registry/modules-registry.module';
import { OrganizationModule } from '../organization/organization.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { PlatformModule } from '../platform/platform.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RepairModule } from '../repair/repair.module';
import { ThunderModule } from '../thunder-core/thunder.module';
import { ShieldController } from './shield.controller';
import { ShieldService } from './shield.service';
import { ShieldThunderRegistrar } from './shield-thunder.registrar';
import { ShieldAuditIntegrityService } from './audit/audit-integrity.service';
import { ShieldRecoveryDrillService } from './recovery/recovery-drill.service';
import { ShieldCryptoEngine } from './core/crypto-engine.service';
import { ShieldKeyringService } from './core/keyring.service';
import { ShieldProtectionService } from './protection/protection.service';
import { ShieldVaultService } from './vault/vault.service';

@Module({
  imports: [
    PrismaModule,
    AuditModule,
    IdentityModule,
    OrganizationModule,
    PermissionsModule,
    ModulesRegistryModule,
    PlatformModule,
    DocumentsModule,
    BackupModule,
    RepairModule,
    forwardRef(() => ThunderModule),
  ],
  controllers: [ShieldController],
  providers: [
    ShieldService,
    ShieldThunderRegistrar,
    ShieldCryptoEngine,
    ShieldKeyringService,
    ShieldAuditIntegrityService,
    ShieldRecoveryDrillService,
    ShieldVaultService,
    ShieldProtectionService,
  ],
  exports: [
    ShieldService,
    ShieldCryptoEngine,
    ShieldKeyringService,
    ShieldAuditIntegrityService,
    ShieldRecoveryDrillService,
    ShieldVaultService,
    ShieldProtectionService,
  ],
})
export class ShieldModule {}
