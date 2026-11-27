import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { RedisService } from '../infrastructure/redis.service';
import { PrismaService } from '../prisma/prisma.service';
import { verifyLicensePayload } from './license-crypto';
import {
  DEFAULT_LICENSE_CACHE_TTL_SECONDS,
  LICENSE_CACHE_KEY,
  LICENSE_ERROR_CODES,
  LICENSE_STATUSES,
  type LicensePayload,
  type LicenseStatus,
} from './license.constants';
import {
  LICENSE_ALWAYS_ON_MODULES,
  LICENSE_EDITIONS,
  LICENSE_SOURCES,
  editionModuleKeys,
  findLicenseEdition,
  type LicenseEdition,
} from './license-editions';
import { LicenseException } from './license.exception';

interface CachedLicense {
  payload: LicensePayload;
  signature: string;
  status: LicenseStatus;
  source: string;
}

interface LicenseRow {
  id: string;
  payloadJson: Prisma.JsonValue;
  signature: string;
  source: string;
}

export interface LicenseStatusResponse {
  status: LicenseStatus;
  plan: string;
  source: string;
  editionLabel: string;
  /** '*' = no module restriction. */
  moduleKeys: '*' | readonly string[];
  limits: { maxSites: number; maxUsers: number };
  usage: { sites: number; users: number };
  expiresAt: string;
  cached: boolean;
  companyId: string | null;
}

export interface LicenseAdminOverview {
  configured: boolean;
  status: LicenseStatus | 'invalid' | null;
  plan: string | null;
  source: string | null;
  editionLabel: string | null;
  moduleKeys: '*' | readonly string[] | null;
  limits: { maxSites: number; maxUsers: number } | null;
  usage: { sites: number; users: number };
  expiresAt: string | null;
  companyId: string | null;
  catalogue: readonly LicenseEdition[];
}

export interface LicenseHistoryEntry {
  id: string;
  plan: string;
  source: string;
  maxSites: number;
  maxUsers: number;
  issuedAt: string;
  expiresAt: string;
  activatedAt: string;
}

@Injectable()
export class LicenseService {
  private readonly cacheTtlSeconds = Number(
    process.env.AUTHORITY_LICENSE_CACHE_TTL_SECONDS ??
      DEFAULT_LICENSE_CACHE_TTL_SECONDS,
  );

  constructor(
    private readonly prisma: PrismaService,
    private readonly redis: RedisService,
  ) {}

  async getStatus(companyId?: string): Promise<LicenseStatusResponse> {
    const verified = await this.loadVerifiedLicense();
    const usage = await this.getUsage(companyId);
    return {
      ...this.buildStatusResponse(verified, companyId),
      usage,
    };
  }

  async getAdminOverview(companyId?: string): Promise<LicenseAdminOverview> {
    const usage = await this.getUsage(companyId);
    const row = await this.readCurrentRow();
    const base: LicenseAdminOverview = {
      configured: Boolean(row),
      status: null,
      plan: null,
      source: null,
      editionLabel: null,
      moduleKeys: null,
      limits: null,
      usage,
      expiresAt: null,
      companyId: companyId ?? null,
      catalogue: LICENSE_EDITIONS,
    };

    if (!row) {
      return base;
    }

    const payload = row.payloadJson as unknown as LicensePayload;
    if (!this.verifyRow(row, payload)) {
      return { ...base, status: 'invalid' };
    }

    const edition = findLicenseEdition(payload.plan);
    return {
      ...base,
      status: this.resolveStatus(payload),
      plan: payload.plan,
      source: row.source,
      editionLabel: edition?.label ?? payload.plan,
      moduleKeys: this.modulesForPayload(payload),
      limits: { maxSites: payload.maxSites, maxUsers: payload.maxUsers },
      expiresAt: payload.expiresAt,
    };
  }

  async listHistory(limit = 20): Promise<LicenseHistoryEntry[]> {
    const rows = await this.prisma.licHistory.findMany({
      orderBy: { activatedAt: 'desc' },
      take: Math.min(Math.max(limit, 1), 100),
    });

    return rows.map((row) => {
      const payload = row.payloadJson as unknown as LicensePayload;
      return {
        id: row.id,
        plan: payload.plan,
        source: row.source,
        maxSites: payload.maxSites,
        maxUsers: payload.maxUsers,
        issuedAt: payload.issuedAt,
        expiresAt: payload.expiresAt,
        activatedAt: row.activatedAt.toISOString(),
      };
    });
  }

  async activate(
    payload: LicensePayload,
    signature: string,
  ): Promise<LicenseStatusResponse> {
    if (!verifyLicensePayload(payload, signature)) {
      throw new LicenseException(
        LICENSE_ERROR_CODES.INVALID,
        'License signature is invalid.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const status = this.resolveStatus(payload);
    if (status === LICENSE_STATUSES.expired) {
      throw new LicenseException(
        LICENSE_ERROR_CODES.EXPIRED,
        'License has expired.',
        HttpStatus.BAD_REQUEST,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.licCurrent.findFirst({
        orderBy: { createdAt: 'asc' },
      });

      if (existing) {
        await tx.licCurrent.update({
          where: { id: existing.id },
          data: {
            payloadJson: payload as unknown as Prisma.InputJsonValue,
            signature,
            source: LICENSE_SOURCES.signed,
            cachedUntil: null,
            lastOnlineAt: new Date(),
            version: { increment: 1 },
          },
        });
      } else {
        await tx.licCurrent.create({
          data: {
            payloadJson: payload as unknown as Prisma.InputJsonValue,
            signature,
            source: LICENSE_SOURCES.signed,
            lastOnlineAt: new Date(),
          },
        });
      }

      await tx.licHistory.create({
        data: {
          payloadJson: payload as unknown as Prisma.InputJsonValue,
          signature,
          source: LICENSE_SOURCES.signed,
        },
      });
    });

    await this.redis.del(LICENSE_CACHE_KEY);
    return this.getStatus();
  }

  /** Self-service trial. One per instance, never reusable after a paid license. */
  async activateDemo(companyId?: string): Promise<LicenseStatusResponse> {
    const existing = await this.prisma.licCurrent.findFirst({
      orderBy: { createdAt: 'asc' },
    });
    const historyCount = await this.prisma.licHistory.count();
    if (existing || historyCount > 0) {
      throw new LicenseException(
        LICENSE_ERROR_CODES.DEMO_ALREADY_USED,
        'A license is already configured on this instance; the demo is no longer available.',
      );
    }

    const demo = LICENSE_EDITIONS.find((edition) => edition.id === 'demo')!;
    const issuedAt = new Date();
    const expiresAt = new Date(
      issuedAt.getTime() + demo.durationDays * 24 * 60 * 60 * 1000,
    );
    const payload: LicensePayload = {
      plan: demo.id,
      maxSites: demo.maxSites,
      maxUsers: demo.maxUsers,
      issuedAt: issuedAt.toISOString(),
      expiresAt: expiresAt.toISOString(),
    };

    await this.prisma.$transaction(async (tx) => {
      await tx.licCurrent.create({
        data: {
          payloadJson: payload as unknown as Prisma.InputJsonValue,
          signature: 'DEMO',
          source: LICENSE_SOURCES.demo,
          lastOnlineAt: new Date(),
        },
      });
      await tx.licHistory.create({
        data: {
          payloadJson: payload as unknown as Prisma.InputJsonValue,
          signature: 'DEMO',
          source: LICENSE_SOURCES.demo,
        },
      });
    });

    await this.redis.del(LICENSE_CACHE_KEY);
    return this.getStatus(companyId);
  }

  /**
   * Module keys granted by the active license. '*' when no license is
   * configured (legacy installs stay fully available) and for unknown plans.
   */
  async getAllowedModuleKeys(): Promise<'*' | readonly string[]> {
    const cached = await this.redis.getJson<CachedLicense>(LICENSE_CACHE_KEY);
    if (
      cached &&
      this.verifyPayload(cached.source, cached.payload, cached.signature)
    ) {
      return this.modulesForPayload(cached.payload);
    }

    const row = await this.readCurrentRow();
    if (!row) {
      return '*';
    }

    const payload = row.payloadJson as unknown as LicensePayload;
    if (!this.verifyRow(row, payload)) {
      return LICENSE_ALWAYS_ON_MODULES;
    }
    return this.modulesForPayload(payload);
  }

  private modulesForPayload(payload: LicensePayload): '*' | readonly string[] {
    const edition = findLicenseEdition(payload.plan);
    if (!edition) {
      return '*';
    }
    if (this.resolveStatus(payload) === LICENSE_STATUSES.expired) {
      return LICENSE_ALWAYS_ON_MODULES;
    }
    return editionModuleKeys(edition);
  }

  async isModuleAllowed(moduleKey: string): Promise<boolean> {
    const allowed = await this.getAllowedModuleKeys();
    return allowed === '*' || allowed.includes(moduleKey);
  }

  async assertCanAddSite(companyId: string): Promise<void> {
    const verified = await this.loadVerifiedLicense();
    const siteCount = await this.prisma.orgSite.count({
      where: { companyId, deletedAt: null },
    });

    if (siteCount >= verified.payload.maxSites) {
      throw new LicenseException(
        LICENSE_ERROR_CODES.LIMIT_SITES,
        `Site limit reached (${verified.payload.maxSites}).`,
      );
    }
  }

  async assertCanAddUser(): Promise<void> {
    const row = await this.readCurrentRow();
    if (!row) {
      return;
    }

    const payload = row.payloadJson as unknown as LicensePayload;
    if (!this.verifyRow(row, payload)) {
      throw new LicenseException(
        LICENSE_ERROR_CODES.TAMPER,
        'License signature mismatch (tamper detected).',
      );
    }

    const userCount = await this.prisma.iamUser.count({
      where: { deletedAt: null, status: { not: 'DISABLED' } },
    });

    if (userCount >= payload.maxUsers) {
      throw new LicenseException(
        LICENSE_ERROR_CODES.LIMIT_USERS,
        `User limit reached (${payload.maxUsers}).`,
      );
    }
  }

  private buildStatusResponse(
    verified: CachedLicense & { fromCache: boolean },
    companyId?: string,
  ): LicenseStatusResponse {
    const edition = findLicenseEdition(verified.payload.plan);
    return {
      status: verified.status,
      plan: verified.payload.plan,
      source: verified.source,
      editionLabel: edition?.label ?? verified.payload.plan,
      moduleKeys: this.modulesForPayload(verified.payload),
      limits: {
        maxSites: verified.payload.maxSites,
        maxUsers: verified.payload.maxUsers,
      },
      usage: { sites: 0, users: 0 },
      expiresAt: verified.payload.expiresAt,
      cached: verified.fromCache,
      companyId: companyId ?? null,
    };
  }

  private async loadVerifiedLicense(): Promise<
    CachedLicense & { fromCache: boolean }
  > {
    const cached = await this.redis.getJson<CachedLicense>(LICENSE_CACHE_KEY);
    if (
      cached &&
      this.verifyPayload(cached.source, cached.payload, cached.signature)
    ) {
      return { ...cached, fromCache: true };
    }

    const row = await this.readCurrentRow();
    if (!row) {
      throw new LicenseException(
        LICENSE_ERROR_CODES.NOT_CONFIGURED,
        'No license is configured on this instance.',
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }

    const payload = row.payloadJson as unknown as LicensePayload;
    if (!this.verifyRow(row, payload)) {
      throw new LicenseException(
        LICENSE_ERROR_CODES.TAMPER,
        'License signature mismatch (tamper detected).',
      );
    }

    const status = this.resolveStatus(payload);
    if (status === LICENSE_STATUSES.expired) {
      throw new LicenseException(
        LICENSE_ERROR_CODES.EXPIRED,
        'License has expired.',
      );
    }

    const verified: CachedLicense = {
      payload,
      signature: row.signature,
      status,
      source: row.source,
    };
    await this.redis.setJson(LICENSE_CACHE_KEY, verified, this.cacheTtlSeconds);

    await this.prisma.licCurrent.update({
      where: { id: row.id },
      data: {
        cachedUntil: new Date(Date.now() + this.cacheTtlSeconds * 1000),
        lastOnlineAt: new Date(),
      },
    });

    return { ...verified, fromCache: false };
  }
  private async readCurrentRow(): Promise<LicenseRow | null> {
    const row = await this.prisma.licCurrent.findFirst({
      orderBy: { createdAt: 'asc' },
      select: {
        id: true,
        payloadJson: true,
        signature: true,
        source: true,
      },
    });
    return row;
  }

  private verifyRow(row: LicenseRow, payload: LicensePayload): boolean {
    return this.verifyPayload(row.source, payload, row.signature);
  }

  private verifyPayload(
    source: string,
    payload: LicensePayload,
    signature: string,
  ): boolean {
    if (source === LICENSE_SOURCES.demo) {
      return this.isValidDemoPayload(payload, signature);
    }
    return verifyLicensePayload(payload, signature);
  }

  private isValidDemoPayload(
    payload: LicensePayload,
    signature: string,
  ): boolean {
    if (signature !== 'DEMO' || payload.plan !== 'demo') {
      return false;
    }
    const issuedAt = new Date(payload.issuedAt).getTime();
    const expiresAt = new Date(payload.expiresAt).getTime();
    const maxWindow = 31 * 24 * 60 * 60 * 1000;
    return (
      Number.isFinite(issuedAt) &&
      Number.isFinite(expiresAt) &&
      expiresAt > issuedAt &&
      expiresAt - issuedAt <= maxWindow &&
      payload.maxSites <= 1 &&
      payload.maxUsers <= 5
    );
  }

  private resolveStatus(payload: LicensePayload): LicenseStatus {
    const expiresAt = new Date(payload.expiresAt).getTime();
    const now = Date.now();
    if (expiresAt < now) {
      return LICENSE_STATUSES.expired;
    }
    return LICENSE_STATUSES.active;
  }

  private async getUsage(companyId?: string): Promise<{
    sites: number;
    users: number;
  }> {
    const sites = companyId
      ? await this.prisma.orgSite.count({
          where: { companyId, deletedAt: null },
        })
      : await this.prisma.orgSite.count({ where: { deletedAt: null } });

    const users = await this.prisma.iamUser.count({
      where: { deletedAt: null, status: { not: 'DISABLED' } },
    });

    return { sites, users };
  }
}
