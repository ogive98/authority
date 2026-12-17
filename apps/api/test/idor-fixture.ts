import type { PrismaService } from '../src/prisma/prisma.service';

export interface OtherCompanyFixture {
  id: string;
  code: string;
  created: boolean;
}

/**
 * E2E IDOR fixture: the OTHER company is created only for the spec that needs
 * it, when the seeded database does not provide it (seed is mono-société by
 * default; AUTHORITY_SEED_IDOR_COMPANY=1 opts back into seeding OTHER).
 */
export async function ensureOtherCompanyFixture(
  prisma: PrismaService,
): Promise<OtherCompanyFixture> {
  const existing = await prisma.orgCompany.findUnique({
    where: { code: 'OTHER' },
  });
  if (existing) {
    return { id: existing.id, code: existing.code, created: false };
  }
  const company = await prisma.orgCompany.create({
    data: {
      code: 'OTHER',
      legalName: 'Autre Fromagerie (IDOR test)',
      country: 'TN',
      currency: 'TND',
      timezone: 'Africa/Tunis',
      status: 'ACTIVE',
      sites: {
        create: {
          code: 'OTH',
          type: 'DEPOT',
          timezone: 'Africa/Tunis',
          status: 'ACTIVE',
        },
      },
    },
  });
  return { id: company.id, code: company.code, created: true };
}

export async function cleanupOtherCompanyFixture(
  prisma: PrismaService,
  fixture: OtherCompanyFixture | null,
): Promise<void> {
  if (!fixture?.created) {
    return;
  }
  await prisma.modModuleState.deleteMany({
    where: { companyId: fixture.id },
  });
  await prisma.iamDevice.deleteMany({ where: { companyId: fixture.id } });
  await prisma.orgSite.deleteMany({ where: { companyId: fixture.id } });
  await prisma.orgUserAssignment.deleteMany({
    where: { companyId: fixture.id },
  });
  await prisma.orgCompany.deleteMany({ where: { id: fixture.id } });
}
