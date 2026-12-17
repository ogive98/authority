import { validate } from 'class-validator';
import { TenancyService } from './tenancy.service';
import { OrganizationException } from './organization.exception';
import { ORG_ERROR_CODES } from './organization.constants';
import { UpdateCompanyDto } from './update-company.dto';

// Keep these unit tests independent of environment loading and runtime services.
jest.mock('../prisma/prisma.service', () => ({ PrismaService: jest.fn() }));
jest.mock('../license/license.service', () => ({ LicenseService: jest.fn() }));
jest.mock('../audit/audit.service', () => ({ AuditService: jest.fn() }));
jest.mock('../audit/outbox.service', () => ({ OutboxService: jest.fn() }));

const contactFields = [
  'addressLine1',
  'addressLine2',
  'city',
  'phone',
  'email',
  'website',
  'fiscalMatricule',
  'factorySite',
] as const;

function contacts(value: string | null | undefined): UpdateCompanyDto {
  return Object.fromEntries(contactFields.map((field) => [field, value]));
}

describe('TenancyService', () => {
  let service: TenancyService;
  let prisma: {
    orgUserAssignment: { findMany: jest.Mock; findFirst: jest.Mock };
    orgCompany: { update: jest.Mock };
    orgSite: {
      findFirst: jest.Mock;
      findMany: jest.Mock;
      count: jest.Mock;
      create: jest.Mock;
    };
  };

  beforeEach(() => {
    prisma = {
      orgUserAssignment: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
      },
      orgCompany: { update: jest.fn() },
      orgSite: {
        findFirst: jest.fn(),
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
      },
    };

    const licenseService = {
      assertCanAddSite: jest.fn().mockResolvedValue(undefined),
    };
    const auditService = { append: jest.fn().mockResolvedValue(undefined) };
    const outboxService = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const authService = {
      verifyCurrentPassword: jest.fn().mockResolvedValue(undefined),
    };

    service = new TenancyService(
      prisma as never,
      licenseService as never,
      auditService as never,
      outboxService as never,
      authService as never,
    );
  });

  it('denies access to unassigned company', async () => {
    prisma.orgUserAssignment.findFirst.mockResolvedValue(null);

    await expect(
      service.assertCompanyAccess('user-1', 'company-other'),
    ).rejects.toMatchObject({
      code: ORG_ERROR_CODES.CONTEXT_FORBIDDEN,
    });
  });

  it('allows access to assigned company', async () => {
    prisma.orgUserAssignment.findFirst.mockResolvedValue({
      company: { id: 'company-1', deletedAt: null },
    });

    await expect(
      service.assertCompanyAccess('user-1', 'company-1'),
    ).resolves.toBeUndefined();
  });

  describe('updateCompany', () => {
    beforeEach(() => {
      prisma.orgUserAssignment.findFirst.mockResolvedValue({
        company: { id: 'company-1', deletedAt: null },
      });
    });

    it('trims the legal name and contacts and increments the version', async () => {
      const updated = { id: 'company-1', legalName: 'Société réelle' };
      prisma.orgCompany.update.mockResolvedValue(updated);

      await expect(
        service.updateCompany('user-1', 'company-1', {
          ...contacts('  valeur  '),
          legalName: '  Société réelle  ',
        }),
      ).resolves.toBe(updated);
      expect(prisma.orgUserAssignment.findFirst).toHaveBeenCalledWith({
        where: { userId: 'user-1', companyId: 'company-1', deletedAt: null },
        include: { company: true },
      });
      expect(prisma.orgCompany.update).toHaveBeenCalledWith({
        where: { id: 'company-1' },
        data: {
          ...contacts('valeur'),
          legalName: 'Société réelle',
          logoDocumentId: undefined,
          version: { increment: 1 },
        },
      });
    });

    it.each([null, '', ' \t\n '])(
      'clears contacts passed as %p without changing the omitted legal name',
      async (value) => {
        await service.updateCompany('user-1', 'company-1', contacts(value));

        expect(prisma.orgCompany.update).toHaveBeenCalledWith({
          where: { id: 'company-1' },
          data: {
            ...contacts(null),
            legalName: undefined,
            logoDocumentId: undefined,
            version: { increment: 1 },
          },
        });
      },
    );

    it.each([{}, contacts(undefined)])(
      'preserves omitted or undefined fields for input %p',
      async (input) => {
        await service.updateCompany('user-1', 'company-1', input);

        expect(prisma.orgCompany.update).toHaveBeenCalledWith({
          where: { id: 'company-1' },
          data: {
            ...contacts(undefined),
            legalName: undefined,
            logoDocumentId: undefined,
            version: { increment: 1 },
          },
        });
      },
    );

    it.each([null, '76df31c2-5f92-45fd-9b6b-f71758062927'])(
      'preserves the logo document contract for %p',
      async (logoDocumentId) => {
        await service.updateCompany('user-1', 'company-1', { logoDocumentId });

        expect(prisma.orgCompany.update).toHaveBeenCalledWith({
          where: { id: 'company-1' },
          data: expect.objectContaining({ logoDocumentId }),
        });
      },
    );

    it('refuses updates to an unassigned company', async () => {
      prisma.orgUserAssignment.findFirst.mockResolvedValue(null);

      await expect(
        service.updateCompany('user-1', 'company-other', {
          legalName: 'Société réelle',
          phone: null,
        }),
      ).rejects.toMatchObject({ code: ORG_ERROR_CODES.CONTEXT_FORBIDDEN });
      expect(prisma.orgCompany.update).not.toHaveBeenCalled();
    });
  });

  it('rejects site outside company', async () => {
    prisma.orgUserAssignment.findFirst
      .mockResolvedValueOnce({
        company: { id: 'company-1', deletedAt: null },
      })
      .mockResolvedValueOnce({ siteId: null });
    prisma.orgSite.findFirst.mockResolvedValue(null);

    await expect(
      service.assertCompanyAccess('user-1', 'company-1', 'site-x'),
    ).rejects.toBeInstanceOf(OrganizationException);
  });
});

describe('UpdateCompanyDto validation', () => {
  it.each([
    ['null', null],
    ['empty', ''],
    ['blank', ' \t\n '],
    ['not a string', 123],
    ['over 200 characters', 'a'.repeat(201)],
  ])('rejects a legal name that is %s', async (_label, legalName) => {
    const dto = Object.assign(new UpdateCompanyDto(), { legalName });

    const errors = await validate(dto);

    expect(errors).toEqual([
      expect.objectContaining({ property: 'legalName' }),
    ]);
  });

  it.each([undefined, 'Société réelle', '  Société réelle  ', 'a'.repeat(200)])(
    'accepts an omitted or valid legal name: %p',
    async (legalName) => {
      const dto = Object.assign(new UpdateCompanyDto(), { legalName });

      await expect(validate(dto)).resolves.toEqual([]);
    },
  );

  it('accepts a completely omitted payload', async () => {
    await expect(validate(new UpdateCompanyDto())).resolves.toEqual([]);
  });

  it('accepts null for all optional contacts and the logo', async () => {
    const dto = Object.assign(new UpdateCompanyDto(), {
      ...contacts(null),
      logoDocumentId: null,
    });

    await expect(validate(dto)).resolves.toEqual([]);
  });

  it.each(['Tél 12345678/Fax 23456789/GSM 34567890', '1'.repeat(40)])(
    'accepts free-text phone/fax/GSM within 40 characters: %p',
    async (phone) => {
      const dto = Object.assign(new UpdateCompanyDto(), { phone });

      await expect(validate(dto)).resolves.toEqual([]);
    },
  );

  it('rejects phone text over 40 characters', async () => {
    const dto = Object.assign(new UpdateCompanyDto(), {
      phone: '1'.repeat(41),
    });

    await expect(validate(dto)).resolves.toEqual([
      expect.objectContaining({ property: 'phone' }),
    ]);
  });
});
