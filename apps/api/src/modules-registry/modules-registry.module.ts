import { Module } from '@nestjs/common';
import { AuditModule } from '../audit/audit.module';
import { EntitlementsModule } from '../entitlements/entitlements.module';
import { IdentityModule } from '../identity/identity.module';
import { LicenseModule } from '../license/license.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { PrismaModule } from '../prisma/prisma.module';
import { CapabilityGuard } from './capability.guard';
import { CapabilityResolverService } from './catalog/capability-resolver.service';
import { ModuleCatalogService } from './catalog/module-catalog.service';
import { ModuleHookRegistry } from './catalog/module-hook.registry';
import { ModuleLifecycleService } from './catalog/module-lifecycle.service';
import { AuthorityIndexService } from './catalog/authority-index.service';
import { CapabilitiesController } from './capabilities.controller';
import { CoreRegistryController } from './core-registry.controller';
import { FeatureFlagService } from './feature-flag.service';
import { FlagGuard } from './flag.guard';
import { MeFieldAclService } from './me-field-acl.service';
import { MeRegistryController } from './me-registry.controller';
import { MeRegistryService } from './me-registry.service';
import { ModuleActivationService } from './module-activation.service';
import { ModuleGuard } from './module.guard';
import { ModuleRegistryService } from './module-registry.service';
import { ModulesController } from './modules.controller';
import { SalesSurfaceController } from './sales-surface.controller';

@Module({
  imports: [
    IdentityModule,
    PermissionsModule,
    PrismaModule,
    AuditModule,
    EntitlementsModule,
    LicenseModule,
  ],
  controllers: [
    ModulesController,
    CapabilitiesController,
    CoreRegistryController,
    SalesSurfaceController,
    MeRegistryController,
  ],
  providers: [
    ModuleRegistryService,
    ModuleCatalogService,
    AuthorityIndexService,
    ModuleLifecycleService,
    ModuleHookRegistry,
    ModuleActivationService,
    CapabilityResolverService,
    FeatureFlagService,
    MeFieldAclService,
    MeRegistryService,
    ModuleGuard,
    FlagGuard,
    CapabilityGuard,
  ],
  exports: [
    ModuleRegistryService,
    ModuleCatalogService,
    AuthorityIndexService,
    ModuleLifecycleService,
    ModuleHookRegistry,
    ModuleActivationService,
    CapabilityResolverService,
    FeatureFlagService,
    MeFieldAclService,
    MeRegistryService,
    ModuleGuard,
    FlagGuard,
    CapabilityGuard,
    // ModuleGuard injects LicenseService; consumer modules import this module.
    LicenseModule,
  ],
})
export class ModulesRegistryModule {}
