import { Injectable } from '@nestjs/common';
import { ModModuleStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import {
  TENANCY_COOKIES,
  TENANCY_HEADERS,
} from '../organization/organization.constants';

type HeaderBag = Record<string, string | string[] | undefined>;
type CookieBag = Record<string, string | undefined>;

@Injectable()
export class ModuleRegistryService {
  constructor(private readonly prisma: PrismaService) {}

  async resolveCompanyId(
    userId: string,
    headers: HeaderBag,
    cookies: CookieBag,
  ): Promise<string | null> {
    const requested = readId(headers, cookies, 'company');
    if (requested) {
      const assignment = await this.prisma.orgUserAssignment.findFirst({
        where: { userId, companyId: requested, deletedAt: null },
      });
      return assignment ? requested : null;
    }

    const first = await this.prisma.orgUserAssignment.findFirst({
      where: { userId, deletedAt: null },
      orderBy: { createdAt: 'asc' },
    });
    return first?.companyId ?? null;
  }

  async isEnabled(companyId: string, moduleKey: string): Promise<boolean> {
    const row = await this.prisma.modModuleState.findUnique({
      where: {
        companyId_moduleKey: { companyId, moduleKey },
      },
    });
    return row?.status === ModModuleStatus.ENABLED;
  }

  /** One read for every module gate of a hot request (AUTHORITY X typing). */
  async isEnabledMany(
    companyId: string,
    moduleKeys: readonly string[],
  ): Promise<Map<string, boolean>> {
    const keys = [...new Set(moduleKeys)];
    const enabled = new Map<string, boolean>(keys.map((key) => [key, false]));
    if (keys.length === 0) return enabled;
    const rows = await this.prisma.modModuleState.findMany({
      where: { companyId, moduleKey: { in: keys } },
      select: { moduleKey: true, status: true },
    });
    for (const row of rows) {
      if (row.status === ModModuleStatus.ENABLED)
        enabled.set(row.moduleKey, true);
    }
    return enabled;
  }

  async listStates(companyId: string) {
    return this.prisma.modModuleState.findMany({
      where: { companyId },
      orderBy: { moduleKey: 'asc' },
    });
  }
}

function readId(
  headers: HeaderBag,
  cookies: CookieBag,
  kind: 'company' | 'site',
): string | undefined {
  const headerKey =
    kind === 'company' ? TENANCY_HEADERS.companyId : TENANCY_HEADERS.siteId;
  const cookieKey =
    kind === 'company' ? TENANCY_COOKIES.companyId : TENANCY_COOKIES.siteId;
  const headerValue = headers[headerKey] ?? headers[headerKey.toLowerCase()];
  if (typeof headerValue === 'string' && headerValue.length > 0) {
    return headerValue;
  }
  const cookieValue = cookies[cookieKey];
  return cookieValue && cookieValue.length > 0 ? cookieValue : undefined;
}
