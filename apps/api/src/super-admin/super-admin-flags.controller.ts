import {
  Body,
  Controller,
  Get,
  HttpCode,
  NotFoundException,
  Post,
  Query,
  Req,
  UseGuards,
} from '@nestjs/common';
import { IsBoolean, IsOptional, IsString, IsUUID } from 'class-validator';
import { AuditService } from '../audit/audit.service';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/audit.constants';
import type { AuthenticatedRequest } from '../identity/session.guard';
import {
  FLAG_KEYS,
  moduleKeyForFlag,
} from '../modules-registry/modules.constants';
import { PrismaService } from '../prisma/prisma.service';
import { SuperAdminAuthService } from './super-admin-auth.service';
import { SuperAdminSessionGuard } from './super-admin-session.guard';

interface FlagDefinition {
  key: string;
  label: string;
  description: string;
}

/** Platform-level flags only — not the business registry. */
const FLAG_CATALOGUE: FlagDefinition[] = [
  {
    key: FLAG_KEYS.platformSearch,
    label: 'Recherche plateforme',
    description:
      'Palette de recherche globale (raccourci Command-K) sur les données visibles.',
  },
];

class SetFlagDto {
  @IsUUID()
  companyId!: string;

  @IsString()
  flagKey!: string;

  @IsBoolean()
  enabled!: boolean;

  @IsOptional()
  @IsString()
  stepUpCode?: string;
}

@Controller('api/super-admin/v1/flags')
@UseGuards(SuperAdminSessionGuard)
export class SuperAdminFlagsController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auth: SuperAdminAuthService,
    private readonly audit: AuditService,
  ) {}

  @Get()
  async list(@Query('companyId') companyIdRaw?: string) {
    const companyId = companyIdRaw || (await this.firstCompanyId());
    if (!companyId) throw new NotFoundException('Company not found.');

    const company = await this.prisma.orgCompany.findUnique({
      where: { id: companyId },
      select: { id: true, code: true, legalName: true, status: true },
    });
    if (!company) throw new NotFoundException('Company not found.');

    const [rows, moduleStates] = await Promise.all([
      this.prisma.modFlag.findMany({ where: { companyId } }),
      this.prisma.modModuleState.findMany({
        where: { companyId },
        select: { moduleKey: true, status: true },
      }),
    ]);
    const rowByKey = new Map(rows.map((r) => [r.flagKey, r]));
    const moduleByKey = new Map(
      moduleStates.map((m) => [m.moduleKey, m.status]),
    );

    const known = FLAG_CATALOGUE.map((def) => {
      const row = rowByKey.get(def.key);
      const moduleKey = moduleKeyForFlag(def.key);
      return {
        key: def.key,
        label: def.label,
        description: def.description,
        moduleKey,
        moduleEnabled: moduleByKey.get(moduleKey) === 'ENABLED',
        enabled: row?.enabled === true,
        stored: row != null,
        updatedAt: row?.updatedAt?.toISOString() ?? null,
      };
    });
    const knownKeys = new Set(FLAG_CATALOGUE.map((d) => d.key));
    const unknown = rows
      .filter((r) => !knownKeys.has(r.flagKey))
      .map((r) => ({
        key: r.flagKey,
        moduleKey: moduleKeyForFlag(r.flagKey),
        moduleEnabled:
          moduleByKey.get(moduleKeyForFlag(r.flagKey)) === 'ENABLED',
        enabled: r.enabled,
        stored: true,
        updatedAt: r.updatedAt.toISOString(),
      }));

    return { company, items: known, unknown };
  }

  @Post()
  @HttpCode(200)
  async set(@Body() dto: SetFlagDto, @Req() req: AuthenticatedRequest) {
    const actorUserId = req.user!.id;
    await this.auth.verifyStepUp(actorUserId, dto.stepUpCode);

    const def = FLAG_CATALOGUE.find((d) => d.key === dto.flagKey);
    if (!def) throw new NotFoundException('Unknown platform flag.');

    const company = await this.prisma.orgCompany.findUnique({
      where: { id: dto.companyId },
      select: { id: true },
    });
    if (!company) throw new NotFoundException('Company not found.');

    const before = await this.prisma.modFlag.findUnique({
      where: {
        companyId_flagKey: { companyId: dto.companyId, flagKey: dto.flagKey },
      },
    });

    const row = await this.prisma.modFlag.upsert({
      where: {
        companyId_flagKey: { companyId: dto.companyId, flagKey: dto.flagKey },
      },
      create: {
        companyId: dto.companyId,
        flagKey: dto.flagKey,
        enabled: dto.enabled,
      },
      update: { enabled: dto.enabled },
    });

    if ((before?.enabled ?? false) !== dto.enabled) {
      await this.prisma.$transaction((tx) =>
        this.audit.append(tx, {
          companyId: dto.companyId,
          actorUserId,
          action: AUDIT_ACTIONS.superAdminFlagSet,
          entityType: AUDIT_ENTITY_TYPES.modFlag,
          entityId: row.id,
          afterJson: { flagKey: dto.flagKey, enabled: dto.enabled },
        }),
      );
    }

    return {
      ok: true,
      item: {
        key: row.flagKey,
        enabled: row.enabled,
        updatedAt: row.updatedAt.toISOString(),
      },
    };
  }

  private async firstCompanyId(): Promise<string | null> {
    const company = await this.prisma.orgCompany.findFirst({
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    return company?.id ?? null;
  }
}
