import {
  Body,
  Controller,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
  Put,
  Query,
  Req,
  Res,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Request, Response } from 'express';
import { CurrentUser } from '../identity/identity.decorators';
import { SessionGuard } from '../identity/session.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { RequireModule } from '../modules-registry/modules.decorators';
import { CurrentTenancy } from '../organization/organization.decorators';
import type { TenancyContext } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import { PERMISSION_KEYS } from '../permissions/permission.constants';
import { RequirePermission } from '../permissions/permission.decorators';
import { PermissionGuard } from '../permissions/permission.guard';
import { SHIELD_MODULE_KEY } from './shield.constants';
import { ShieldAuditIntegrityService } from './audit/audit-integrity.service';
import { ShieldRecoveryDrillService } from './recovery/recovery-drill.service';
import { ShieldKeyringService } from './core/keyring.service';
import { shieldHttpError } from './core/shield-errors';
import {
  EncryptVaultItemDto,
  RequestShieldScanDto,
  RunRecoveryDrillDto,
  SetProtectionPolicyDto,
  ShieldChangePassphraseDto,
  ShieldPassphraseDto,
  ShieldRecoverKeyringDto,
  ShieldRotateKeysDto,
} from './shield.dto';
import { ShieldService } from './shield.service';
import { ShieldProtectionService } from './protection/protection.service';
import { ShieldVaultService } from './vault/vault.service';

@Controller('api/v1/shield')
@UseGuards(SessionGuard, ModuleGuard, TenancyGuard, PermissionGuard)
@RequireModule(SHIELD_MODULE_KEY)
export class ShieldController {
  constructor(
    private readonly shield: ShieldService,
    private readonly keyring: ShieldKeyringService,
    private readonly auditIntegrity: ShieldAuditIntegrityService,
    private readonly recovery: ShieldRecoveryDrillService,
    private readonly vault: ShieldVaultService,
    private readonly protection: ShieldProtectionService,
  ) {}

  @Get('dashboard')
  @RequirePermission(PERMISSION_KEYS.shieldRead)
  dashboard(@CurrentTenancy() tenancy: TenancyContext) {
    return this.shield.dashboard(tenancy.companyId);
  }

  @Get('health')
  @RequirePermission(PERMISSION_KEYS.shieldHealth)
  health(@CurrentTenancy() tenancy: TenancyContext) {
    return this.shield.health(tenancy.companyId);
  }

  @Get('scans/latest')
  @RequirePermission(PERMISSION_KEYS.shieldRepair)
  latestScan(@CurrentTenancy() tenancy: TenancyContext) {
    return this.shield.latestScan(tenancy.companyId);
  }

  @Post('scans')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  requestScan(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: RequestShieldScanDto,
    @Req() req: Request,
  ) {
    const correlation =
      req.headers['x-authority-correlation-id'] ??
      req.headers['x-correlation-id'];
    return this.shield.requestHealthScan({
      companyId: tenancy.companyId,
      userId: user.id,
      idempotencyKey: dto.idempotencyKey,
      correlationId: typeof correlation === 'string' ? correlation : undefined,
    });
  }

  @Get('keys/status')
  @RequirePermission(PERMISSION_KEYS.shieldRead)
  keyringStatus(@CurrentTenancy() tenancy: TenancyContext) {
    return this.keyring.status(tenancy.companyId);
  }

  @Post('keys/bootstrap')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  async bootstrapKeyring(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: ShieldPassphraseDto,
  ) {
    try {
      return await this.keyring.bootstrap({
        companyId: tenancy.companyId,
        passphrase: dto.passphrase,
        actorUserId: user.id,
      });
    } catch (error) {
      shieldHttpError(error);
    }
  }

  @Post('keys/unlock')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  async unlockKeyring(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: ShieldPassphraseDto,
  ) {
    try {
      return await this.keyring.unlock({
        companyId: tenancy.companyId,
        passphrase: dto.passphrase,
        userId: user.id,
      });
    } catch (error) {
      shieldHttpError(error);
    }
  }

  @Post('keys/lock')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  async lockKeyring(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    return this.keyring.lock(tenancy.companyId, user.id);
  }

  @Get('keys/sessions')
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  keyringSessions(@CurrentTenancy() tenancy: TenancyContext) {
    return { sessions: this.keyring.sessions(tenancy.companyId) };
  }

  @Post('keys/rotate')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  async rotateKeyring(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: ShieldRotateKeysDto,
  ) {
    try {
      return await this.keyring.rotateKeys({
        companyId: tenancy.companyId,
        passphrase: dto.passphrase,
        actorUserId: user.id,
      });
    } catch (error) {
      shieldHttpError(error);
    }
  }

  @Post('keys/recovery')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  async createRecoveryKey(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    try {
      return await this.keyring.createRecoveryKey({
        companyId: tenancy.companyId,
        actorUserId: user.id,
      });
    } catch (error) {
      shieldHttpError(error);
    }
  }

  @Post('keys/recover')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  async recoverKeyring(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: ShieldRecoverKeyringDto,
  ) {
    try {
      return await this.keyring.recover({
        companyId: tenancy.companyId,
        code: dto.recoveryCode,
        nextPassphrase: dto.nextPassphrase,
        userId: user.id,
      });
    } catch (error) {
      shieldHttpError(error);
    }
  }

  @Get('audit/verify')
  @RequirePermission(PERMISSION_KEYS.shieldAudit)
  auditVerify(@CurrentTenancy() tenancy: TenancyContext) {
    return this.auditIntegrity.verify(tenancy.companyId);
  }

  @Get('audit/checkpoints')
  @RequirePermission(PERMISSION_KEYS.shieldAudit)
  async auditCheckpoints(@CurrentTenancy() tenancy: TenancyContext) {
    const [checkpoints, status] = await Promise.all([
      this.auditIntegrity.listCheckpoints(tenancy.companyId),
      this.auditIntegrity.chainStatus(tenancy.companyId),
    ]);
    return { checkpoints, status };
  }

  @Post('audit/checkpoints')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  async createAuditCheckpoint(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
  ) {
    try {
      return await this.auditIntegrity.createCheckpoint({
        companyId: tenancy.companyId,
        actorUserId: user.id,
      });
    } catch (error) {
      shieldHttpError(error);
    }
  }

  @Get('recovery/drills')
  @RequirePermission(PERMISSION_KEYS.shieldBackup)
  async recoveryDrills(@CurrentTenancy() tenancy: TenancyContext) {
    const [drills, summary] = await Promise.all([
      this.recovery.listDrills(tenancy.companyId),
      this.recovery.summary(tenancy.companyId),
    ]);
    return { drills, summary };
  }

  @Post('recovery/drills')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission(PERMISSION_KEYS.shieldBackup)
  async runRecoveryDrill(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: RunRecoveryDrillDto,
  ) {
    try {
      return await this.recovery.runDrill({
        companyId: tenancy.companyId,
        actorUserId: user.id,
        backupId: dto.backupId,
      });
    } catch (error) {
      shieldHttpError(error);
    }
  }

  @Get('vault/items')
  @RequirePermission(PERMISSION_KEYS.shieldRead)
  async vaultItems(
    @CurrentTenancy() tenancy: TenancyContext,
    @Query('limit') limit?: string,
  ) {
    const parsed = limit ? Number(limit) : 50;
    return this.vault.list(
      tenancy.companyId,
      Number.isFinite(parsed) ? parsed : 50,
    );
  }

  @Get('protection/policy')
  @RequirePermission(PERMISSION_KEYS.shieldRead)
  getProtectionPolicy(@CurrentTenancy() tenancy: TenancyContext) {
    return this.protection.getPolicy(tenancy.companyId);
  }

  @Put('protection/policy')
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  setProtectionPolicy(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: SetProtectionPolicyDto,
    @Req() req: Request,
  ) {
    return this.protection.setPolicy({
      companyId: tenancy.companyId,
      actorUserId: user.id,
      mode: dto.mode,
      correlationId: correlationOf(req),
    });
  }

  @Get('protection/pending')
  @RequirePermission(PERMISSION_KEYS.shieldRead)
  listPendingProtection(@CurrentTenancy() tenancy: TenancyContext) {
    return this.protection.pending(tenancy.companyId);
  }

  @Post('protection/pending/process')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  processPendingProtection(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Req() req: Request,
  ) {
    return this.protection.processPending({
      companyId: tenancy.companyId,
      actorUserId: user.id,
      correlationId: correlationOf(req),
    });
  }

  @Post('vault/items')
  @HttpCode(HttpStatus.CREATED)
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  async encryptVaultItem(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: EncryptVaultItemDto,
    @Req() req: Request,
  ) {
    try {
      return await this.vault.encrypt({
        companyId: tenancy.companyId,
        coreFileId: dto.coreFileId,
        documentId: dto.documentId,
        category: dto.category,
        actorUserId: user.id,
        correlationId: correlationOf(req),
      });
    } catch (error) {
      shieldHttpError(error);
    }
  }

  @Post('vault/items/:id/verify')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.shieldRead)
  async verifyVaultItem(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id') id: string,
    @Req() req: Request,
  ) {
    try {
      return await this.vault.verify({
        companyId: tenancy.companyId,
        vaultItemId: id,
        actorUserId: user.id,
        correlationId: correlationOf(req),
      });
    } catch (error) {
      shieldHttpError(error);
    }
  }

  @Get('vault/items/:id/download')
  @RequirePermission(PERMISSION_KEYS.shieldRead)
  async downloadVaultItem(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id') id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const result = await this.vault.decrypt({
        companyId: tenancy.companyId,
        vaultItemId: id,
        actorUserId: user.id,
        correlationId: correlationOf(req),
      });
      res.setHeader('Content-Type', result.mime);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="shield-${result.item.id}"`,
      );
      res.setHeader('X-Authority-Shield', 'authvault-v1');
      return new StreamableFile(result.buffer);
    } catch (error) {
      shieldHttpError(error);
    }
  }

  @Get('vault/items/:id/container')
  @RequirePermission(PERMISSION_KEYS.shieldRead)
  async exportVaultContainer(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Param('id') id: string,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      const result = await this.vault.exportContainer({
        companyId: tenancy.companyId,
        vaultItemId: id,
        actorUserId: user.id,
        correlationId: correlationOf(req),
      });
      res.setHeader('Content-Type', 'application/vnd.authority.authvault');
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="shield-${result.item.id}.authvault"`,
      );
      res.setHeader('X-Authority-Shield', 'authvault-v1');
      return new StreamableFile(result.buffer);
    } catch (error) {
      shieldHttpError(error);
    }
  }

  @Post('vault/containers/open')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.shieldRead)
  @UseInterceptors(
    FileInterceptor('file', { limits: { fileSize: 200 * 1024 * 1024 } }),
  )
  async openVaultContainer(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @UploadedFile() file: { buffer: Buffer } | undefined,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      if (!file?.buffer?.length) {
        throw new Error('SHIELD.VAULT_TRUNCATED');
      }
      const result = await this.vault.openContainer({
        companyId: tenancy.companyId,
        actorUserId: user.id,
        buffer: file.buffer,
        correlationId: correlationOf(req),
      });
      res.setHeader('Content-Type', result.mime);
      res.setHeader(
        'Content-Disposition',
        `attachment; filename="${result.filename}"`,
      );
      res.setHeader('X-Authority-Shield', 'authvault-v1');
      return new StreamableFile(result.buffer);
    } catch (error) {
      shieldHttpError(error);
    }
  }

  @Post('keys/passphrase')
  @HttpCode(HttpStatus.OK)
  @RequirePermission(PERMISSION_KEYS.shieldManage)
  async changePassphrase(
    @CurrentUser() user: { id: string },
    @CurrentTenancy() tenancy: TenancyContext,
    @Body() dto: ShieldChangePassphraseDto,
  ) {
    try {
      await this.keyring.changePassphrase({
        companyId: tenancy.companyId,
        currentPassphrase: dto.currentPassphrase,
        nextPassphrase: dto.nextPassphrase,
        userId: user.id,
      });
      return this.keyring.status(tenancy.companyId);
    } catch (error) {
      shieldHttpError(error);
    }
  }
}

function correlationOf(req: Request): string | undefined {
  const value =
    req.headers['x-authority-correlation-id'] ??
    req.headers['x-correlation-id'];
  return typeof value === 'string' ? value : undefined;
}
