import { AccAccountType, AccPeriodStatus, Prisma } from '@prisma/client';
import { ACCOUNTING_ERROR_CODES } from './accounting.constants';
import { AccountingService } from './accounting.service';

jest.mock('../load-env', () => ({}));

describe('AccountingService — ouverture / clôture', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const yearId = '66666666-6666-6666-6666-666666666666';
  const nextYearId = '88888888-8888-8888-8888-888888888888';
  const periodId = '55555555-5555-5555-5555-555555555555';
  const entryId = '77777777-7777-7777-7777-777777777777';
  const journalId = '44444444-4444-4444-4444-444444444444';

  const now = new Date('2026-11-09T00:00:00.000Z');
  const year = {
    id: yearId,
    companyId,
    code: '2026',
    startDate: new Date('2026-01-01T00:00:00.000Z'),
    endDate: new Date('2026-12-31T00:00:00.000Z'),
    version: 0,
    createdAt: now,
    updatedAt: now,
    deletedAt: null as Date | null,
  };
  const period = {
    id: periodId,
    companyId,
    fiscalYearId: yearId,
    code: '2026-12',
    startDate: new Date('2026-12-01T00:00:00.000Z'),
    endDate: new Date('2026-12-31T00:00:00.000Z'),
    status: AccPeriodStatus.OPEN,
    version: 0,
    createdAt: now,
    updatedAt: now,
    deletedAt: null as Date | null,
  };

  function account(
    id: string,
    code: string,
    name: string,
    type: AccAccountType,
  ) {
    return { id, companyId, code, name, type, active: true };
  }

  const ar = account(
    'aaaaaaaa-0000-0000-0000-000000000001',
    '411',
    'Clients',
    AccAccountType.ASSET,
  );
  const revenue = account(
    'aaaaaaaa-0000-0000-0000-000000000002',
    '701',
    'Ventes',
    AccAccountType.REVENUE,
  );
  const expense = account(
    'aaaaaaaa-0000-0000-0000-000000000003',
    '601',
    'Achats',
    AccAccountType.EXPENSE,
  );
  const resultAccount = account(
    'aaaaaaaa-0000-0000-0000-000000000004',
    '12',
    "Résultat de l'exercice",
    AccAccountType.EQUITY,
  );
  const retained = account(
    'aaaaaaaa-0000-0000-0000-000000000005',
    '13',
    'Résultats reportés',
    AccAccountType.EQUITY,
  );

  function build(opts?: {
    existingEntry?: boolean;
    drafts?: number;
    balances?: Array<{
      accountId: string;
      debit: number;
      credit: number;
    }>;
  }) {
    const balances = (opts?.balances ?? []).map((b) => ({
      accountId: b.accountId,
      _sum: {
        debit: new Prisma.Decimal(b.debit),
        credit: new Prisma.Decimal(b.credit),
      },
    }));
    const allAccounts = [ar, revenue, expense, resultAccount, retained];

    const prisma: Record<string, any> = {
      accFiscalYear: {
        findFirst: jest
          .fn()
          .mockImplementation(({ where }: { where?: { code?: string } }) =>
            Promise.resolve(where?.code === '2027' ? null : year),
          ),
        create: jest.fn().mockResolvedValue({
          ...year,
          id: nextYearId,
          code: '2027',
          startDate: new Date('2027-01-01T00:00:00.000Z'),
          endDate: new Date('2027-12-31T00:00:00.000Z'),
        }),
      },
      accJournalEntry: {
        findFirst: jest
          .fn()
          .mockResolvedValue(
            opts?.existingEntry
              ? { id: entryId, number: 'AN-2026-0001' }
              : null,
          ),
        count: jest.fn().mockResolvedValue(opts?.drafts ?? 0),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({
          id: journalId,
          companyId,
          code: 'AN',
          name: 'À-nouveaux',
          active: true,
        }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({ ...period }),
        updateMany: jest.fn().mockResolvedValue({ count: 12 }),
        create: jest.fn().mockResolvedValue({}),
      },
      accJournalLine: {
        groupBy: jest.fn().mockResolvedValue(balances),
      },
      accAccount: {
        findMany: jest
          .fn()
          .mockImplementation(
            ({ where }: { where?: { type?: { in?: AccAccountType[] } } }) => {
              const types = where?.type?.in;
              return Promise.resolve(
                types?.length
                  ? allAccounts.filter((a) => types.includes(a.type))
                  : allAccounts,
              );
            },
          ),
        findFirst: jest
          .fn()
          .mockImplementation(({ where }: { where: { code?: string } }) =>
            Promise.resolve(where?.code === '13' ? retained : resultAccount),
          ),
      },
    };
    prisma.$transaction = jest.fn(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
    );

    const service = new AccountingService(
      prisma as never,
      { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) } as never,
    );
    const createEntry = jest.spyOn(service, 'createEntry').mockResolvedValue({
      id: entryId,
      number: 'AN-2026-0001',
    } as never);
    const postEntry = jest.spyOn(service, 'postEntry').mockResolvedValue({
      id: entryId,
      number: 'AN-2026-0001',
    } as never);

    return { service, prisma, createEntry, postEntry };
  }

  it('opening: reports balance-sheet balances, ignores P&L and account 12, plugs to 13', async () => {
    const { service, createEntry, postEntry } = build({
      balances: [
        { accountId: ar.id, debit: 1000, credit: 0 },
        { accountId: revenue.id, debit: 0, credit: 300 },
        { accountId: resultAccount.id, debit: 0, credit: 600 },
        { accountId: retained.id, debit: 0, credit: 100 },
      ],
    });

    const res = await service.generateOpeningEntry(companyId, yearId);

    expect(res.outcome).toBe('posted');
    expect(res.entryNumber).toBe('AN-2026-0001');
    expect(postEntry).toHaveBeenCalledTimes(1);
    const dto = createEntry.mock.calls[0][1];
    expect(dto.sourceType).toBe('acc_opening');
    expect(dto.sourceId).toBe(yearId);
    expect(dto.entryDate).toBe('2026-01-01');
    expect(dto.lines.map((l) => l.accountId)).toEqual([
      ar.id,
      retained.id,
      retained.id,
    ]);
    const debit = dto.lines.reduce((s, l) => s + l.debit, 0);
    const credit = dto.lines.reduce((s, l) => s + l.credit, 0);
    expect(debit).toBe(1000);
    expect(credit).toBe(1000);
    expect(res.profit).toBe('900.000');
  });

  it('opening: skips when no prior balance exists', async () => {
    const { service, createEntry } = build({ balances: [] });

    const res = await service.generateOpeningEntry(companyId, yearId);

    expect(res.outcome).toBe('skipped');
    expect(createEntry).not.toHaveBeenCalled();
  });

  it('opening: is idempotent when the entry already exists', async () => {
    const { service, createEntry } = build({ existingEntry: true });

    const res = await service.generateOpeningEntry(companyId, yearId);

    expect(res.outcome).toBe('existing');
    expect(createEntry).not.toHaveBeenCalled();
  });

  it('closing: zeroes P&L to account 12, locks periods and creates next year', async () => {
    const { service, prisma, createEntry } = build({
      balances: [
        { accountId: ar.id, debit: 1000, credit: 0 },
        { accountId: revenue.id, debit: 0, credit: 1000 },
        { accountId: expense.id, debit: 400, credit: 0 },
      ],
    });

    const res = await service.closeFiscalYear(companyId, yearId);

    expect(res.outcome).toBe('posted');
    expect(res.profit).toBe('600.000');
    expect(res.nextYearCode).toBe('2027');
    const dto = createEntry.mock.calls[0][1];
    expect(dto.sourceType).toBe('acc_closing');
    expect(dto.entryDate).toBe('2026-12-31');
    const pnlLines = dto.lines.map((l) => l.accountId);
    expect(pnlLines).toEqual([revenue.id, expense.id, resultAccount.id]);
    const debit = dto.lines.reduce((s, l) => s + l.debit, 0);
    const credit = dto.lines.reduce((s, l) => s + l.credit, 0);
    expect(debit).toBe(1000);
    expect(credit).toBe(1000);
    expect(prisma.accFiscalPeriod.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: AccPeriodStatus.LOCKED }),
      }),
    );
    expect(prisma.accFiscalYear.create).toHaveBeenCalledTimes(1);
    expect(prisma.accFiscalPeriod.create).toHaveBeenCalledTimes(12);
  });

  it('closing: refuses while draft entries remain', async () => {
    const { service, createEntry } = build({ drafts: 2 });

    await expect(
      service.closeFiscalYear(companyId, yearId),
    ).rejects.toMatchObject({ code: ACCOUNTING_ERROR_CODES.INVALID_STATUS });
    expect(createEntry).not.toHaveBeenCalled();
  });
});
