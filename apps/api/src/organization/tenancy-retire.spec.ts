import { HttpStatus } from '@nestjs/common';
import { validate } from 'class-validator';
import { AUDIT_ACTIONS } from '../audit/audit.constants';
import {
  COMPANY_RETIRE_CONFIRM_PHRASE,
  COMPANY_RETIRE_ENV_FLAG,
  ORG_ERROR_CODES,
} from './organization.constants';
import { OrganizationException } from './organization.exception';
import { RetireCompanyDto } from './retire-company.dto';
import { TenancyService } from './tenancy.service';

jest.mock('../prisma/prisma.service', () => ({ PrismaService: jest.fn() }));
jest.mock('../license/license.service', () => ({ LicenseService: jest.fn() }));
jest.mock('../audit/audit.service', () => ({ AuditService: jest.fn() }));
jest.mock('../audit/outbox.service', () => ({ OutboxService: jest.fn() }));
jest.mock('../identity/auth.service', () => ({ AuthService: jest.fn() }));

const ACTING_COMPANY_ID = '11111111-1111-4111-8111-111111111111';
const OTHER_COMPANY_ID = '22222222-2222-4222-8222-222222222222';
const ACTOR_ID = '33333333-3333-4333-8333-333333333333';

type RetireInput = Parameters<TenancyService['retireCompany']>[0];

function retireInput(overrides: Partial<RetireInput> = {}): RetireInput {
  return {
    actorUserId: ACTOR_ID,
    actingCompanyId: ACTING_COMPANY_ID,
    targetCompanyId: OTHER_COMPANY_ID,
    confirmCode: 'OTHER',
    confirmPhrase: COMPANY_RETIRE_CONFIRM_PHRASE,
    password: 'secret',
    reason: 'retrait société de test',
    ...overrides,
  };
}

describe('TenancyService.retireCompany', () => {
  let service: TenancyService;
  let previousFlag: string | undefined;
  let prisma: {
    orgCompany: { findUnique: jest.Mock; count: jest.Mock; delete: jest.Mock };
    orgUserAssignment: { deleteMany: jest.Mock };
    orgSite: { deleteMany: jest.Mock };
    iamDevice: { deleteMany: jest.Mock };
    $queryRaw: jest.Mock;
    $queryRawUnsafe: jest.Mock;
    $transaction: jest.Mock;
  };
  let tx: {
    iamDevice: { deleteMany: jest.Mock };
    orgUserAssignment: { deleteMany: jest.Mock };
    orgSite: { deleteMany: jest.Mock };
    orgCompany: { delete: jest.Mock };
  };
  let authService: { verifyCurrentPassword: jest.Mock };
  let auditService: { append: jest.Mock };

  beforeEach(() => {
    previousFlag = process.env[COMPANY_RETIRE_ENV_FLAG];
    process.env[COMPANY_RETIRE_ENV_FLAG] = '1';

    tx = {
      iamDevice: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      orgUserAssignment: {
        deleteMany: jest.fn().mockResolvedValue({ count: 2 }),
      },
      orgSite: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
      orgCompany: { delete: jest.fn().mockResolvedValue({}) },
    };

    prisma = {
      orgCompany: {
        findUnique: jest.fn().mockResolvedValue({
          id: OTHER_COMPANY_ID,
          code: 'OTHER',
          legalName: 'Autre Fromagerie (IDOR test)',
          status: 'ACTIVE',
          deletedAt: null,
        }),
        count: jest.fn().mockResolvedValue(1),
        delete: jest.fn(),
      },
      orgUserAssignment: { deleteMany: jest.fn() },
      orgSite: { deleteMany: jest.fn() },
      iamDevice: { deleteMany: jest.fn() },
      $queryRaw: jest.fn().mockResolvedValue([]),
      $queryRawUnsafe: jest.fn().mockResolvedValue([{ n: 0 }]),
      $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) =>
        fn(tx),
      ),
    };

    authService = {
      verifyCurrentPassword: jest.fn().mockResolvedValue(undefined),
    };
    auditService = { append: jest.fn().mockResolvedValue({ id: 'aud-1' }) };

    service = new TenancyService(
      prisma as never,
      { assertCanAddSite: jest.fn() } as never,
      auditService as never,
      { enqueue: jest.fn() } as never,
      authService as never,
    );
  });

  afterEach(() => {
    if (previousFlag === undefined) {
      delete process.env[COMPANY_RETIRE_ENV_FLAG];
    } else {
      process.env[COMPANY_RETIRE_ENV_FLAG] = previousFlag;
    }
  });

  async function expectRefusal(
    input: RetireInput,
    code: string,
    status: HttpStatus,
  ) {
    await expect(service.retireCompany(input)).rejects.toMatchObject({
      code,
      status,
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.orgCompany.delete).not.toHaveBeenCalled();
    expect(auditService.append).not.toHaveBeenCalled();
  }

  it('refuses when the runtime flag is absent or not strictly "1"', async () => {
    for (const value of [undefined, '0', 'true', 'yes', '']) {
      if (value === undefined) delete process.env[COMPANY_RETIRE_ENV_FLAG];
      else process.env[COMPANY_RETIRE_ENV_FLAG] = value;

      await expectRefusal(
        retireInput(),
        ORG_ERROR_CODES.RETIRE_DISABLED,
        HttpStatus.FORBIDDEN,
      );
    }
    expect(prisma.orgCompany.findUnique).not.toHaveBeenCalled();
  });

  it('refuses without an active company context', async () => {
    await expectRefusal(
      retireInput({ actingCompanyId: undefined }),
      ORG_ERROR_CODES.CONTEXT_FORBIDDEN,
      HttpStatus.FORBIDDEN,
    );
  });

  it('refuses to retire the active company context', async () => {
    await expectRefusal(
      retireInput({
        targetCompanyId: ACTING_COMPANY_ID,
        confirmCode: 'DEMO',
      }),
      ORG_ERROR_CODES.RETIRE_SELF,
      HttpStatus.CONFLICT,
    );
  });

  it('refuses an unknown or already deleted company', async () => {
    prisma.orgCompany.findUnique.mockResolvedValueOnce(null);
    await expectRefusal(
      retireInput(),
      ORG_ERROR_CODES.COMPANY_NOT_FOUND,
      HttpStatus.NOT_FOUND,
    );

    prisma.orgCompany.findUnique.mockResolvedValueOnce({
      id: OTHER_COMPANY_ID,
      code: 'OTHER',
      deletedAt: new Date(),
    });
    await expectRefusal(
      retireInput(),
      ORG_ERROR_CODES.COMPANY_NOT_FOUND,
      HttpStatus.NOT_FOUND,
    );
  });

  it('refuses a wrong confirmation phrase', async () => {
    await expectRefusal(
      retireInput({ confirmPhrase: 'CONFIRM' }),
      ORG_ERROR_CODES.RETIRE_CONFIRMATION,
      HttpStatus.BAD_REQUEST,
    );
    expect(authService.verifyCurrentPassword).not.toHaveBeenCalled();
  });

  it('refuses a mismatched company code', async () => {
    await expectRefusal(
      retireInput({ confirmCode: 'DEMO' }),
      ORG_ERROR_CODES.RETIRE_CONFIRMATION,
      HttpStatus.BAD_REQUEST,
    );
    expect(authService.verifyCurrentPassword).not.toHaveBeenCalled();
  });

  it('refuses to retire the last remaining company', async () => {
    prisma.orgCompany.count.mockResolvedValue(0);
    await expectRefusal(
      retireInput(),
      ORG_ERROR_CODES.LAST_COMPANY,
      HttpStatus.CONFLICT,
    );
    expect(authService.verifyCurrentPassword).not.toHaveBeenCalled();
  });

  it('refuses when the session password is wrong', async () => {
    authService.verifyCurrentPassword.mockRejectedValueOnce(new Error('bad'));
    await expect(
      service.retireCompany(retireInput({ password: 'wrong' })),
    ).rejects.toThrow('bad');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it('refuses when business rows still reference the company', async () => {
    prisma.$queryRaw.mockResolvedValue([
      { table_schema: 'public', table_name: 'sal_order' },
      { table_schema: 'public', table_name: 'set_value' },
    ]);
    prisma.$queryRawUnsafe
      .mockResolvedValueOnce([{ n: 3 }])
      .mockResolvedValueOnce([{ n: 0 }]);

    await expect(service.retireCompany(retireInput())).rejects.toMatchObject({
      code: ORG_ERROR_CODES.COMPANY_HAS_DATA,
      status: HttpStatus.CONFLICT,
      details: { tables: [{ table: 'sal_order', rows: 3 }] },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.orgCompany.delete).not.toHaveBeenCalled();
  });

  it('retires an empty test company and audits the acting company', async () => {
    const result = await service.retireCompany(retireInput());

    expect(result).toEqual({
      retired: {
        id: OTHER_COMPANY_ID,
        code: 'OTHER',
        legalName: 'Autre Fromagerie (IDOR test)',
      },
      deleted: { devices: 1, assignments: 2, sites: 1 },
    });
    expect(tx.iamDevice.deleteMany).toHaveBeenCalledWith({
      where: { companyId: OTHER_COMPANY_ID },
    });
    expect(tx.orgUserAssignment.deleteMany).toHaveBeenCalledWith({
      where: { companyId: OTHER_COMPANY_ID },
    });
    expect(tx.orgSite.deleteMany).toHaveBeenCalledWith({
      where: { companyId: OTHER_COMPANY_ID },
    });
    expect(tx.orgCompany.delete).toHaveBeenCalledWith({
      where: { id: OTHER_COMPANY_ID },
    });
    expect(auditService.append).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        companyId: ACTING_COMPANY_ID,
        actorUserId: ACTOR_ID,
        action: AUDIT_ACTIONS.organizationCompanyRetire,
        entityId: OTHER_COMPANY_ID,
      }),
    );
  });
});

describe('RetireCompanyDto validation', () => {
  it('accepts a complete payload with an optional reason', async () => {
    const dto = Object.assign(new RetireCompanyDto(), {
      confirmCode: 'OTHER',
      confirmPhrase: 'RETIRER',
      password: 'secret',
    });
    await expect(validate(dto)).resolves.toEqual([]);
  });

  it.each(['confirmCode', 'confirmPhrase', 'password'])(
    'rejects a missing or empty %s',
    async (field) => {
      const dto = Object.assign(new RetireCompanyDto(), {
        confirmCode: 'OTHER',
        confirmPhrase: 'RETIRER',
        password: 'secret',
        [field]: '',
      });
      const errors = await validate(dto);
      expect(errors).toEqual([expect.objectContaining({ property: field })]);
    },
  );
});

describe('OrganizationException details', () => {
  it('exposes the code, message and details in the payload', () => {
    const error = new OrganizationException(
      ORG_ERROR_CODES.COMPANY_HAS_DATA,
      'refused',
      HttpStatus.CONFLICT,
      { tables: [{ table: 'sal_order', rows: 3 }] },
    );
    expect(error.getResponse()).toEqual({
      code: ORG_ERROR_CODES.COMPANY_HAS_DATA,
      message: 'refused',
      tables: [{ table: 'sal_order', rows: 3 }],
    });
  });
});
