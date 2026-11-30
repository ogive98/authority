import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  StreamableFile,
  UseGuards,
} from '@nestjs/common';
import { BckBackupStatus, BckRestoreStatus } from '@prisma/client';
import { IsOptional, IsString } from 'class-validator';
import type { Response } from 'express';
import { AuditService } from '../audit/audit.service';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/audit.constants';
import { BackupService } from '../backup/backup.service';
import { BackupSpecificFoldersService } from '../backup/backup-specific-folders.service';
import type { AuthenticatedRequest } from '../identity/session.guard';
import { PrismaService } from '../prisma/prisma.service';
import { SuperAdminAuthService } from './super-admin-auth.service';
import { SuperAdminSessionGuard } from './super-admin-session.guard';

const PENDING_RESTORE_STATUSES: BckRestoreStatus[] = [
  BckRestoreStatus.REQUESTED,
  BckRestoreStatus.PENDING_SECOND_APPROVAL,
  BckRestoreStatus.AUTHORIZED,
  BckRestoreStatus.DRY_VALIDATED,
  BckRestoreStatus.APPLYING,
];

class VerifyBackupDto {
  @IsOptional()
  @IsString()
  stepUpCode?: string;
}

@Controller('api/super-admin/v1/backups')
@UseGuards(SuperAdminSessionGuard)
export class SuperAdminBackupsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: SuperAdminAuthService,
    private readonly audit: AuditService,
    private readonly backup: BackupService,
    private readonly specificFolders: BackupSpecificFoldersService,
  ) {}

  @Get()
  async overview(@Query('limit') limitRaw?: string) {
    const parsed = Number(limitRaw);
    const take = Number.isFinite(parsed)
      ? Math.min(Math.max(parsed, 1), 200)
      : 100;
    const since30d = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [
      rows,
      totalBackups,
      restorable,
      locked,
      failed30d,
      pendingRestores,
      bytesAgg,
      destinations,
      restoreRequests,
      companies,
    ] = await Promise.all([
      this.prisma.bckBackup.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'desc' },
        take,
        include: {
          destination: { select: { id: true, name: true, healthStatus: true } },
        },
      }),
      this.prisma.bckBackup.count({ where: { deletedAt: null } }),
      this.prisma.bckBackup.count({
        where: { deletedAt: null, restorable: true },
      }),
      this.prisma.bckBackup.count({ where: { deletedAt: null, locked: true } }),
      this.prisma.bckBackup.count({
        where: {
          deletedAt: null,
          status: { in: [BckBackupStatus.FAILED, BckBackupStatus.CORRUPTED] },
          createdAt: { gte: since30d },
        },
      }),
      this.prisma.bckRestoreRequest.count({
        where: { status: { in: PENDING_RESTORE_STATUSES } },
      }),
      this.prisma.bckBackup.aggregate({
        where: { deletedAt: null },
        _sum: { sizeBytes: true },
      }),
      this.prisma.bckDestination.findMany({
        where: { deletedAt: null },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.bckRestoreRequest.findMany({
        orderBy: { requestedAt: 'desc' },
        take: 20,
        include: {
          backup: {
            select: { id: true, label: true, scope: true, status: true },
          },
        },
      }),
      this.prisma.orgCompany.findMany({
        select: { id: true, code: true, legalName: true },
      }),
    ]);

    const companyById = new Map(companies.map((c) => [c.id, c]));
    const companyOf = (id: string) => ({
      id,
      code: companyById.get(id)?.code ?? '—',
      legalName: companyById.get(id)?.legalName ?? 'Société inconnue',
    });

    const items = rows.map((row) => ({
      id: row.id,
      company: companyOf(row.companyId),
      label: row.label,
      type: row.type,
      scope: row.scope,
      status: row.status,
      restorable: row.restorable,
      locked: row.locked,
      sizeBytes: row.sizeBytes != null ? Number(row.sizeBytes) : null,
      checksumPrefix: row.checksumSha256
        ? row.checksumSha256.slice(0, 12)
        : null,
      hasArtifact: row.artifactPath != null,
      destination: row.destination
        ? {
            id: row.destination.id,
            name: row.destination.name,
            healthStatus: row.destination.healthStatus,
          }
        : null,
      errorCode: row.errorCode,
      errorMessage: row.errorMessage,
      startedAt: row.startedAt?.toISOString() ?? null,
      completedAt: row.completedAt?.toISOString() ?? null,
      createdAt: row.createdAt.toISOString(),
      downloadable:
        row.scope === 'SPECIFIC_FOLDERS' &&
        row.status === BckBackupStatus.VERIFIED &&
        row.artifactPath != null,
    }));

    return {
      asOf: new Date().toISOString(),
      stats: {
        total: totalBackups,
        restorable,
        locked,
        failed30d,
        pendingRestores,
        totalBytes:
          bytesAgg._sum.sizeBytes != null ? Number(bytesAgg._sum.sizeBytes) : 0,
      },
      items,
      destinations: destinations.map((d) => ({
        id: d.id,
        company: companyOf(d.companyId),
        type: d.type,
        name: d.name,
        healthStatus: d.healthStatus,
        enabled: d.enabled,
        updatedAt: d.updatedAt.toISOString(),
      })),
      restoreRequests: restoreRequests.map((r) => ({
        id: r.id,
        company: companyOf(r.companyId),
        status: r.status,
        applied: r.applied,
        requestedAt: r.requestedAt.toISOString(),
        approvedAt: r.approvedAt?.toISOString() ?? null,
        backup: r.backup
          ? {
              id: r.backup.id,
              label: r.backup.label,
              scope: r.backup.scope,
              status: r.backup.status,
            }
          : null,
        errorCode: r.errorCode,
      })),
    };
  }

  @Get(':id/download')
  async download(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    const row = await this.prisma.bckBackup.findFirst({
      where: { id, deletedAt: null },
      select: { companyId: true },
    });
    if (!row) throw new NotFoundException('Backup not found.');

    const meta = await this.specificFolders.openDownloadStream(
      row.companyId,
      id,
    );
    await this.prisma.$transaction(async (tx) => {
      await this.audit.append(tx, {
        companyId: row.companyId,
        actorUserId: req.user!.id,
        action: AUDIT_ACTIONS.superAdminBackupDownload,
        entityType: AUDIT_ENTITY_TYPES.bckBackup,
        entityId: id,
        afterJson: {
          filename: meta.filename,
          sizeBytes: meta.sizeBytes ?? null,
        },
        ip: req.ip,
        device: req.headers['user-agent'],
      });
    });

    res.set({
      'Content-Type': 'application/gzip',
      'Content-Disposition': `attachment; filename="${meta.filename}"`,
    });
    return new StreamableFile(meta.stream);
  }

  @Post(':id/verify')
  @HttpCode(200)
  async verify(
    @Req() req: AuthenticatedRequest,
    @Param('id') id: string,
    @Body() dto: VerifyBackupDto,
  ) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);

    const row = await this.prisma.bckBackup.findFirst({
      where: { id, deletedAt: null },
      select: { companyId: true },
    });
    if (!row) throw new NotFoundException('Backup not found.');

    await this.backup.verify({
      companyId: row.companyId,
      backupId: id,
      actorUserId,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    const after = await this.prisma.bckBackup.findUnique({
      where: { id },
      select: {
        id: true,
        status: true,
        restorable: true,
        checksumSha256: true,
        completedAt: true,
      },
    });
    return {
      ok: true,
      item: after
        ? {
            id: after.id,
            status: after.status,
            restorable: after.restorable,
            checksumPrefix: after.checksumSha256
              ? after.checksumSha256.slice(0, 12)
              : null,
            completedAt: after.completedAt?.toISOString() ?? null,
          }
        : null,
    };
  }
}
