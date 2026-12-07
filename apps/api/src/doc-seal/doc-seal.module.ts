import { Global, Module } from '@nestjs/common';
import { IdentityModule } from '../identity/identity.module';
import { PermissionsModule } from '../permissions/permissions.module';
import { DocSealController } from './doc-seal.controller';
import { DocSealService } from './doc-seal.service';
import { SealedPdfService } from './sealed-pdf.service';

/**
 * Scellement documentaire : QR signé + n° unique sur chaque PDF émis,
 * vérification publique et chaînage des sceaux. Global car tous les
 * services PDF métier consomment SealedPdfService.
 */
@Global()
@Module({
  imports: [IdentityModule, PermissionsModule],
  providers: [DocSealService, SealedPdfService],
  controllers: [DocSealController],
  exports: [DocSealService, SealedPdfService],
})
export class DocSealModule {}
