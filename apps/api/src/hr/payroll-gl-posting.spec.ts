import { Prisma } from '@prisma/client';
import { ACCOUNTING_ERROR_CODES } from '../accounting/accounting.constants';
import { AccountingException } from '../accounting/accounting.exception';
import { HR_ERROR_CODES } from './hr.constants';
import { PayrollGlPostingService } from './payroll-gl-posting.service';

const companyId = '11111111-1111-1111-1111-111111111111';
const bulletinId = '22222222-2222-2222-2222-222222222222';

function bulletinRow(overrides: { id?: string; number?: string } = {}) {
  return {
    id: overrides.id ?? bulletinId,
    companyId,
    periodYm: '2026-11',
    number: overrides.number ?? 'BUL-2026-11-0001',
    employeeId: 'employee-1',
    contractId: 'contract-1',
    wageBase: new Prisma.Decimal('1000.000'),
    cnssEmployeeAmount: new Prisma.Decimal('91.700'),
    cnssEmployerAmount: new Prisma.Decimal('165.700'),
    irppMonthly: new Prisma.Decimal('50.000'),
    netPay: new Prisma.Decimal('858.300'),
    advanceDeduction: new Prisma.Decimal('100.000'),
    netPaid: new Prisma.Decimal('758.300'),
    employee: { displayName: 'Amine Ben Ali' },
  };
}

type AccountSet = Record<string, { id: string } | null>;

function build(
  opts: {
    bulletin?: ReturnType<typeof bulletinRow> | null;
    existingEntry?: { id: string; number: string } | null;
    accounts?: AccountSet;
  } = {},
) {
  const accounts: AccountSet = opts.accounts ?? {
    '641': { id: 'acc-641' },
    '645': { id: 'acc-645' },
    '421': { id: 'acc-421' },
    '431': { id: 'acc-431' },
    '447': { id: 'acc-447' },
  };
  const tx = {
    hrBulletin: {
      findFirst: jest
        .fn()
        .mockResolvedValue(
          opts.bulletin === undefined ? bulletinRow() : opts.bulletin,
        ),
    },
    accJournalEntry: {
      findFirst: jest.fn().mockResolvedValue(opts.existingEntry ?? null),
    },
    accAccount: {
      findFirst: jest.fn(
        async ({ where }: { where: { code: string } }) =>
          accounts[where.code] ?? null,
      ),
    },
    accJournal: {
      findFirst: jest.fn().mockResolvedValue({ id: 'journal-sal' }),
    },
    accFiscalPeriod: {
      findFirst: jest.fn().mockResolvedValue({ id: 'period-1' }),
    },
    $executeRaw: jest.fn().mockResolvedValue(1),
  };
  const prisma = {
    hrBulletin: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    accJournalEntry: {
      findMany: jest.fn().mockResolvedValue([]),
    },
    $transaction: jest.fn(async (cb: (client: typeof tx) => Promise<unknown>) =>
      cb(tx),
    ),
  };
  const accounting = {
    createEntry: jest.fn().mockResolvedValue({ id: 'entry-1' }),
    postEntry: jest
      .fn()
      .mockResolvedValue({ id: 'entry-1', number: 'SAL-2026-000001' }),
  };
  const glMapping = {
    resolve: jest.fn().mockResolvedValue({
      payroll: '421',
      employeeAdvance: '425',
      payrollExpense: '641',
      payrollEmployerCharges: '645',
      payrollSocial: '431',
      payrollTax: '447',
    }),
  };
  const service = new PayrollGlPostingService(
    prisma as never,
    accounting as never,
    glMapping as never,
  );
  return { service, prisma, tx, accounting, glMapping };
}

describe('PayrollGlPostingService', () => {
  it('posts a balanced payroll entry with 641/645/421/431/447', async () => {
    const { service, accounting } = build();
    const result = await service.postBulletin(companyId, bulletinId);
    expect(result).toEqual({
      outcome: 'posted',
      bulletinId,
      bulletinNumber: 'BUL-2026-11-0001',
      entryId: 'entry-1',
      entryNumber: 'SAL-2026-000001',
    });
    expect(accounting.createEntry).toHaveBeenCalledTimes(1);
    const dto = accounting.createEntry.mock.calls[0][1] as {
      sourceType: string;
      sourceId: string;
      entryDate: string;
      lines: Array<{ accountId: string; debit: number; credit: number }>;
    };
    expect(dto.sourceType).toBe('hr_bulletin');
    expect(dto.sourceId).toBe(bulletinId);
    expect(dto.entryDate).toBe('2026-11-30');
    const debit = dto.lines.reduce((sum, l) => sum + l.debit, 0);
    const credit = dto.lines.reduce((sum, l) => sum + l.credit, 0);
    expect(debit).toBeCloseTo(1165.7, 3);
    expect(credit).toBeCloseTo(1165.7, 3);
    expect(dto.lines.map((l) => l.accountId)).toEqual([
      'acc-641',
      'acc-645',
      'acc-421',
      'acc-431',
      'acc-447',
    ]);
    expect(accounting.postEntry).toHaveBeenCalledWith(
      companyId,
      'entry-1',
      expect.anything(),
    );
  });

  it('returns existing when an entry already exists', async () => {
    const { service, accounting } = build({
      existingEntry: { id: 'entry-old', number: 'SAL-2026-000000' },
    });
    const result = await service.postBulletin(companyId, bulletinId);
    expect(result.outcome).toBe('existing');
    expect(result.entryId).toBe('entry-old');
    expect(accounting.createEntry).not.toHaveBeenCalled();
  });

  it('fails with ACCOUNT_NOT_FOUND when a payroll account is missing', async () => {
    const { service } = build({
      accounts: {
        '641': { id: 'acc-641' },
        '645': { id: 'acc-645' },
        '421': { id: 'acc-421' },
        '431': null,
        '447': { id: 'acc-447' },
      },
    });
    await expect(
      service.postBulletin(companyId, bulletinId),
    ).rejects.toMatchObject({
      code: ACCOUNTING_ERROR_CODES.ACCOUNT_NOT_FOUND,
    });
  });

  it('rejects invalid period for postPeriod', async () => {
    const { service } = build();
    await expect(
      service.postPeriod(companyId, '2026-13'),
    ).rejects.toMatchObject({ code: HR_ERROR_CODES.BULLETIN_INVALID_PERIOD });
  });

  it('isolates per-bulletin failures in postPeriod', async () => {
    const { service, prisma, accounting } = build();
    prisma.hrBulletin.findMany.mockResolvedValue([
      { id: 'b1', number: 'BUL-1' },
      { id: 'b2', number: 'BUL-2' },
    ]);
    accounting.createEntry
      .mockResolvedValueOnce({ id: 'entry-1' })
      .mockRejectedValueOnce(
        new AccountingException(
          ACCOUNTING_ERROR_CODES.PERIOD_NOT_FOUND,
          'Aucune période comptable ouverte.',
          409,
        ),
      );
    const out = await service.postPeriod(companyId, '2026-11');
    expect(out.posted).toHaveLength(1);
    expect(out.failed).toHaveLength(1);
    expect(out.failed[0]).toMatchObject({
      bulletinNumber: 'BUL-2',
      code: ACCOUNTING_ERROR_CODES.PERIOD_NOT_FOUND,
    });
  });
});
