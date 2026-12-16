import { Global, Module } from '@nestjs/common';
import { PdfRendererModule } from '../common/pdf-renderer.module';
import { IdentityModule } from '../identity/identity.module';
import { ModulesRegistryModule } from '../modules-registry/modules-registry.module';
import { OrganizationModule } from '../organization/organization.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { PrismaModule } from '../prisma/prisma.module';
import { DocTemplateController } from './doc-template.controller';
import { DocTemplateService } from './doc-template.service';

@Global()
@Module({
  imports: [
    PrismaModule,
    PdfRendererModule,
    IdentityModule,
    OrganizationModule,
    PermissionsModule,
    ModulesRegistryModule,
  ],
  controllers: [DocTemplateController],
  providers: [DocTemplateService],
  exports: [DocTemplateService],
})
export class DocTemplatesModule {}
