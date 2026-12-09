import { HttpStatus } from '@nestjs/common';
import {
  AccAccountType,
  AccEntryStatus,
  AccPeriodStatus,
  FinInvoiceStatus,
  Prisma,
} from '@prisma/client';
import {
  ACCOUNTING_ERROR_CODES,
  DEFAULT_GL_CODES,
} from './accounting.constants';
import { AccountingService } from './accounting.service';
import { FinanceGlPostingService } from './finance-gl-posting.service';

jest.mock('../load-env', () => ({}));

describe('AccountingService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const accountBankId = '22222222-2222-2222-2222-222222222222';
  const accountSalesId = '33333333-3333-3333-3333-333333333333';
  const journalId = '44444444-4444-4444-4444-444444444444';
  const periodId = '55555555-5555-5555-5555-555555555555';
  const yearId = '66666666-6666-6666-6666-666666666666';
  const entryId = '77777777-7777-7777-7777-777777777777';

  function build(opts?: {
    periodStatus?: AccPeriodStatus;
    entryStatus?: AccEntryStatus;
  }) {
    const bank = {
      id: accountBankId,
      companyId,
      code: '512',
      name: 'Banque',
      type: AccAccountType.ASSET,
      active: true,
      version: 0,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      deletedAt: null as Date | null,
    };
    const sales = {
      id: accountSalesId,
      companyId,
      code: '701',
      name: 'Ventes',
      type: AccAccountType.REVENUE,
      active: true,
      version: 0,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      deletedAt: null as Date | null,
    };
    const journal = {
      id: journalId,
      companyId,
      code: 'VEN',
      name: 'Ventes',
      active: true,
      version: 0,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      deletedAt: null as Date | null,
    };
    const period = {
      id: periodId,
      companyId,
      fiscalYearId: yearId,
      code: '2026-01',
      startDate: new Date('2026-01-01T00:00:00.000Z'),
      endDate: new Date('2026-01-31T00:00:00.000Z'),
      status: opts?.periodStatus ?? AccPeriodStatus.OPEN,
      version: 0,
      createdAt: new Date('2026-01-01T00:00:00.000Z'),
      updatedAt: new Date('2026-01-01T00:00:00.000Z'),
      deletedAt: null as Date | null,
    };

    let entry = {
      id: entryId,
      companyId,
      journalId,
      periodId,
      number: 'JE-2026-0001',
      status: opts?.entryStatus ?? AccEntryStatus.DRAFT,
      entryDate: new Date('2026-01-15T00:00:00.000Z'),
      description: 'Vente démo',
      sourceType: null as string | null,
      sourceId: null as string | null,
      postedAt: null as Date | null,
      version: 0,
      createdAt: new Date('2026-01-15T00:00:00.000Z'),
      updatedAt: new Date('2026-01-15T00:00:00.000Z'),
      deletedAt: null as Date | null,
      lines: [
        {
          id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          companyId,
          entryId,
          accountId: accountBankId,
          debit: new Prisma.Decimal(100),
          credit: new Prisma.Decimal(0),
          memo: null as string | null,
          lineNo: 1,
          version: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
          account: bank,
        },
        {
          id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
          companyId,
          entryId,
          accountId: accountSalesId,
          debit: new Prisma.Decimal(0),
          credit: new Prisma.Decimal(100),
          memo: null as string | null,
          lineNo: 2,
          version: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
          account: sales,
        },
      ],
      journal,
      period,
    };

    const outbox = { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) };

    const prisma: Record<string, any> = {
      $queryRaw: jest
        .fn<Promise<{ sequence: string }[]>, [Prisma.Sql]>()
        .mockResolvedValue([{ sequence: '1' }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      finInvoice: { findFirst: jest.fn().mockResolvedValue(null) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([bank, sales]),
        create: jest
          .fn()
          .mockImplementation(({ data }: { data: Record<string, unknown> }) =>
            Promise.resolve({
              ...bank,
              ...data,
              id: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
              createdAt: new Date(),
              updatedAt: new Date(),
            }),
          ),
      },
      accJournal: {
        findMany: jest.fn().mockResolvedValue([journal]),
        findFirst: jest.fn().mockResolvedValue(journal),
        create: jest
          .fn()
          .mockImplementation(({ data }: { data: Record<string, unknown> }) =>
            Promise.resolve({
              ...journal,
              ...data,
              id: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
              createdAt: new Date(),
              updatedAt: new Date(),
            }),
          ),
      },
      accFiscalYear: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue({
          id: yearId,
          companyId,
          code: '2026',
          deletedAt: null,
        }),
        findFirstOrThrow: jest.fn(),
        create: jest.fn(),
      },
      accFiscalPeriod: {
        findMany: jest.fn().mockResolvedValue([period]),
        findFirst: jest
          .fn()
          .mockImplementation(({ where }: { where: { id?: string } }) => {
            if (where?.id && where.id !== periodId)
              return Promise.resolve(null);
            return Promise.resolve({ ...period });
          }),
        create: jest.fn(),
        update: jest
          .fn()
          .mockImplementation(({ data }: { data: Record<string, unknown> }) =>
            Promise.resolve({
              ...period,
              status: (data.status as AccPeriodStatus) ?? period.status,
              version: period.version + 1,
            }),
          ),
      },
      accJournalEntry: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest
          .fn()
          .mockImplementation(({ where }: { where: { id?: string } }) => {
            if (where?.id && where.id !== entryId) return Promise.resolve(null);
            return Promise.resolve({
              ...entry,
              lines: [...entry.lines],
              journal,
              period: { ...period },
            });
          }),
        findFirstOrThrow: jest.fn().mockImplementation(() =>
          Promise.resolve({
            ...entry,
            lines: [...entry.lines],
            journal,
            period: { ...period },
          }),
        ),
        count: jest.fn().mockResolvedValue(0),
        create: jest
          .fn()
          .mockImplementation(({ data }: { data: Record<string, unknown> }) => {
            const created = {
              ...entry,
              ...data,
              id: entryId,
              status: (data.status as AccEntryStatus) ?? AccEntryStatus.DRAFT,
              lines: entry.lines,
              journal,
              period: { ...period },
            };
            entry = created;
            return Promise.resolve(created);
          }),
        update: jest.fn(),
        updateMany: jest
          .fn()
          .mockImplementation(({ data }: { data: Record<string, unknown> }) => {
            entry = {
              ...entry,
              status: (data.status as AccEntryStatus) ?? entry.status,
              postedAt: (data.postedAt as Date) ?? entry.postedAt,
              version: entry.version + 1,
            };
            return Promise.resolve({ count: 1 });
          }),
      },
      accJournalLine: {
        groupBy: jest.fn().mockResolvedValue([
          {
            accountId: accountBankId,
            _sum: {
              debit: new Prisma.Decimal(100),
              credit: new Prisma.Decimal(0),
            },
          },
          {
            accountId: accountSalesId,
            _sum: {
              debit: new Prisma.Decimal(0),
              credit: new Prisma.Decimal(100),
            },
          },
        ]),
        findMany: jest.fn().mockResolvedValue([
          {
            accountId: accountBankId,
            debit: new Prisma.Decimal(100),
            credit: new Prisma.Decimal(0),
            account: bank,
          },
          {
            accountId: accountSalesId,
            debit: new Prisma.Decimal(0),
            credit: new Prisma.Decimal(100),
            account: sales,
          },
        ]),
      },
    };
    prisma.$transaction = jest.fn(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
    );

    const service = new AccountingService(prisma as never, outbox as never);
    return {
      service,
      prisma,
      outbox,
      getEntry: () => entry,
      period,
      bank,
      sales,
    };
  }

  it('creates an account and emits outbox event', async () => {
    const { service, outbox } = build();
    const row = await service.createAccount(companyId, {
      code: '411',
      name: 'Clients',
      type: AccAccountType.ASSET,
    });
    expect(row.code).toBe('411');
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        eventType: 'accounting.account.created.v1',
      }),
    );
  });

  it('rejects unbalanced draft lines', async () => {
    const { service } = build();
    await expect(
      service.createEntry(companyId, {
        journalId,
        periodId,
        entryDate: '2026-01-15',
        lines: [
          { accountId: accountBankId, debit: 100, credit: 0, lineNo: 1 },
          { accountId: accountSalesId, debit: 0, credit: 50, lineNo: 2 },
        ],
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: expect.objectContaining({
        code: ACCOUNTING_ERROR_CODES.UNBALANCED,
      }),
    });
  });

  it('posts a draft when period is OPEN', async () => {
    const { service, outbox, getEntry } = build();
    const posted = await service.postEntry(companyId, entryId);
    expect(posted.status).toBe(AccEntryStatus.POSTED);
    expect(getEntry().status).toBe(AccEntryStatus.POSTED);
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        eventType: 'accounting.entry.posted.v1',
      }),
    );
  });

  it('refuses post when period is CLOSED', async () => {
    const { service } = build({ periodStatus: AccPeriodStatus.CLOSED });
    await expect(service.postEntry(companyId, entryId)).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: expect.objectContaining({
        code: ACCOUNTING_ERROR_CODES.PERIOD_CLOSED,
      }),
    });
  });

  it('refuses post when period is SOFT_CLOSED (V0 OPEN only)', async () => {
    const { service } = build({ periodStatus: AccPeriodStatus.SOFT_CLOSED });
    await expect(service.postEntry(companyId, entryId)).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: expect.objectContaining({
        code: ACCOUNTING_ERROR_CODES.PERIOD_CLOSED,
      }),
    });
  });

  it('creates and posts using only the supplied transaction', async () => {
    const h = build();
    const root = {
      $transaction: jest
        .fn()
        .mockRejectedValue(new Error('nested transaction')),
    };
    const service = new AccountingService(root as never, h.outbox as never);
    const draft = await service.createEntry(
      companyId,
      {
        journalId,
        periodId,
        entryDate: '2026-01-15',
        lines: [
          { accountId: accountBankId, debit: 100, credit: 0, lineNo: 1 },
          { accountId: accountSalesId, debit: 0, credit: 100, lineNo: 2 },
        ],
      },
      h.prisma as never,
    );
    const posted = await service.postEntry(
      companyId,
      draft.id,
      h.prisma as never,
    );
    expect(posted.status).toBe(AccEntryStatus.POSTED);
    expect(root.$transaction).not.toHaveBeenCalled();
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
    expect(h.outbox.enqueue.mock.calls[0][0]).toBe(h.prisma);
    expect(h.prisma.$queryRaw.mock.calls[1][0].text).toContain(
      'FOR UPDATE OF e FOR SHARE OF j, p',
    );
    expect(h.prisma.$queryRaw.mock.calls[2][0].text).toContain(
      'FOR SHARE OF a',
    );
    expect(h.prisma.$queryRaw.mock.invocationCallOrder[2]).toBeLessThan(
      h.prisma.accJournalEntry.findFirst.mock.invocationCallOrder[0],
    );
    expect(h.prisma.accJournalEntry.count).not.toHaveBeenCalled();
  });

  it.each([
    'inactive journal',
    'deleted journal',
    'other company journal',
    'inactive account',
    'deleted account',
    'other company account',
    'deleted period',
    'other company period',
    'outside period',
  ])('revalidates %s before posting', async (state) => {
    const h = build();
    const entry = h.getEntry();
    if (state === 'inactive journal') entry.journal.active = false;
    if (state === 'deleted journal') entry.journal.deletedAt = new Date();
    if (state === 'other company journal') entry.journal.companyId = 'other';
    if (state === 'inactive account') h.bank.active = false;
    if (state === 'deleted account') h.bank.deletedAt = new Date();
    if (state === 'other company account') h.bank.companyId = 'other';
    if (state === 'deleted period') h.period.deletedAt = new Date();
    if (state === 'other company period') h.period.companyId = 'other';
    if (state === 'outside period') entry.entryDate = new Date('2026-02-01');
    await expect(h.service.postEntry(companyId, entryId)).rejects.toMatchObject(
      { status: HttpStatus.CONFLICT },
    );
    expect(h.prisma.accJournalEntry.updateMany).not.toHaveBeenCalled();
    expect(h.outbox.enqueue).not.toHaveBeenCalled();
  });

  it.each([Number.NaN, Number.POSITIVE_INFINITY, Number.NEGATIVE_INFINITY])(
    'refuses non-finite journal amount %s',
    async (debit) => {
      const h = build();
      await expect(
        h.service.createEntry(companyId, {
          journalId,
          periodId,
          entryDate: '2026-01-15',
          lines: [
            { accountId: accountBankId, debit, credit: 0, lineNo: 1 },
            { accountId: accountSalesId, debit: 0, credit: 100, lineNo: 2 },
          ],
        }),
      ).rejects.toMatchObject({
        response: expect.objectContaining({
          code: ACCOUNTING_ERROR_CODES.INVALID_LINE,
        }),
      });
      expect(h.prisma.accJournalEntry.create).not.toHaveBeenCalled();
    },
  );

  it('propagates outbox failure to the caller transaction', async () => {
    const h = build();
    h.outbox.enqueue.mockRejectedValue(new Error('outbox failed'));
    await expect(
      h.service.postEntry(companyId, entryId, h.prisma as never),
    ).rejects.toThrow('outbox failed');
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
  });

  describe('écritures de source facture et pesée', () => {
    const invoiceId = '88888888-8888-8888-8888-888888888888';
    const eventId = '99999999-9999-9999-9999-999999999999';
    const dto = {
      journalId,
      periodId,
      entryDate: '2026-01-15',
      sourceType: ' fin_invoice ',
      sourceId: eventId,
      description: `invoice:${invoiceId}`,
      lines: [
        { accountId: accountBankId, debit: 100, credit: 0, lineNo: 1 },
        { accountId: accountSalesId, debit: 0, credit: 100, lineNo: 2 },
      ],
    };
    const weightError = {
      status: HttpStatus.CONFLICT,
      response: expect.objectContaining({
        code: 'FINANCE.INVOICE_WEIGHT_REQUIRED',
      }),
    };

    function line(
      weighedQty: Prisma.Decimal | number | string | null | undefined = null,
    ) {
      return {
        id: 'line-1',
        companyId,
        lineType: 'PRODUCT',
        qty: new Prisma.Decimal(2),
        amountHt: new Prisma.Decimal(100),
        product: { companyId, weighAtInvoicing: true },
        weighedQty,
        weighedAt: new Date('2026-01-15T10:00:00Z') as Date | null,
        weighedByUserId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa' as
          string | null,
      };
    }

    function setup(lines: Array<Record<string, any>> = [line()]) {
      const h = build();
      const invoice = {
        id: invoiceId,
        companyId,
        status: FinInvoiceStatus.ISSUED as FinInvoiceStatus,
        deletedAt: null,
        salesOrderId: null,
        lines,
      };
      h.prisma.finInvoice.findFirst.mockImplementation(
        ({
          where,
        }: {
          where: { id: string; companyId: string; deletedAt: Date | null };
        }) =>
          Promise.resolve(
            where.id === invoiceId &&
              where.companyId === companyId &&
              where.deletedAt === null
              ? invoice
              : null,
          ),
      );
      Object.assign(h.getEntry(), {
        sourceType: dto.sourceType,
        sourceId: dto.sourceId,
        description: dto.description,
      });
      return { ...h, invoice };
    }

    function expectNoMutation(h: ReturnType<typeof setup>) {
      expect(h.prisma.accJournalEntry.create).not.toHaveBeenCalled();
      expect(h.prisma.accJournalEntry.updateMany).not.toHaveBeenCalled();
      expect(h.prisma.accJournalEntry.update).not.toHaveBeenCalled();
      expect(h.outbox.enqueue).not.toHaveBeenCalled();
    }

    describe.each(['createEntry', 'postEntry'] as const)('%s', (method) => {
      const invoke = (h: ReturnType<typeof setup>) =>
        method === 'createEntry'
          ? h.service.createEntry(companyId, dto)
          : h.service.postEntry(companyId, entryId);

      it.each([
        { nom: 'absent', lines: [{ ...line(), weighedQty: undefined }] },
        { nom: 'null', lines: [line(null)] },
        { nom: 'vide', lines: [line('')] },
        { nom: 'zéro', lines: [line(0)] },
        { nom: 'partiel', lines: [line(3), { ...line(), id: 'line-2' }] },
        { nom: 'sans date', lines: [{ ...line(3), weighedAt: null }] },
        {
          nom: 'sans opérateur',
          lines: [{ ...line(3), weighedByUserId: null }],
        },
      ])('bloque le poids $nom sans effet de bord', async ({ lines }) => {
        const h = setup(lines);
        await expect(invoke(h)).rejects.toMatchObject(weightError);
        expectNoMutation(h);
        expect(h.prisma.$executeRaw).not.toHaveBeenCalled();
        const queries = h.prisma.$queryRaw.mock.calls.map(
          ([query]: [Prisma.Sql]) => query.text,
        );
        expect(
          queries.some(
            (text: string) =>
              text.includes('FROM fin_invoice') && text.includes('FOR UPDATE'),
          ),
        ).toBe(true);
        expect(
          queries.some(
            (text: string) =>
              text.includes('FROM prd_product') &&
              text.includes('FOR SHARE OF p'),
          ),
        ).toBe(true);
        expect(
          queries.some((text: string) => text.includes('AS sequence')),
        ).toBe(false);
      });

      it.each(['complet', 'non pesable'])(
        'autorise %s sans recalcul financier',
        async (state) => {
          const h = setup(
            state === 'complet'
              ? [
                  line(new Prisma.Decimal('3.125')),
                  { ...line(new Prisma.Decimal('0.250')), id: 'line-2' },
                ]
              : [
                  {
                    ...line(),
                    product: { companyId, weighAtInvoicing: false },
                  },
                ],
          );
          const before = JSON.stringify(h.invoice);
          const result = await invoke(h);
          expect(result.status).toBe(
            method === 'createEntry'
              ? AccEntryStatus.DRAFT
              : AccEntryStatus.POSTED,
          );
          expect(
            result.lines.map(({ debit, credit }) => ({ debit, credit })),
          ).toEqual([
            { debit: '100.000', credit: '0.000' },
            { debit: '0.000', credit: '100.000' },
          ]);
          expect(JSON.stringify(h.invoice)).toBe(before);
          expect(h.prisma.finInvoice.findFirst).toHaveBeenCalledWith(
            expect.objectContaining({
              where: { id: invoiceId, companyId, deletedAt: null },
            }),
          );
          const reads = h.prisma.finInvoice.findFirst.mock.invocationCallOrder;
          const mutation =
            method === 'createEntry'
              ? h.prisma.accJournalEntry.create
              : h.prisma.accJournalEntry.updateMany;
          expect(reads[0]).toBeLessThan(mutation.mock.invocationCallOrder[0]);
        },
      );

      it.each([
        { nom: 'absente', sourceId: undefined, description: undefined },
        {
          nom: 'invalide',
          sourceId: 'pas-un-uuid',
          description: 'invoice:invalide',
        },
      ])('refuse une référence $nom', async ({ sourceId, description }) => {
        const h = setup([line(2)]);
        Object.assign(h.getEntry(), {
          sourceId: sourceId ?? null,
          description: description ?? null,
        });
        const result =
          method === 'createEntry'
            ? h.service.createEntry(companyId, {
                ...dto,
                sourceId,
                description,
              })
            : h.service.postEntry(companyId, entryId);
        await expect(result).rejects.toMatchObject({
          status: HttpStatus.CONFLICT,
        });
        expectNoMutation(h);
      });

      it('ne confond pas UUID événement et facture existante', async () => {
        const h = setup([line(2)]);
        h.getEntry().description = 'Libellé libre historique';
        const result =
          method === 'createEntry'
            ? h.service.createEntry(companyId, {
                ...dto,
                description: 'Libellé libre historique',
              })
            : h.service.postEntry(companyId, entryId);
        await expect(result).rejects.toMatchObject({
          status: HttpStatus.NOT_FOUND,
        });
        expect(h.prisma.finInvoice.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: eventId, companyId, deletedAt: null },
          }),
        );
        expectNoMutation(h);
      });

      it('accepte un sourceId historique désignant réellement une facture', async () => {
        const h = setup([line(2)]);
        Object.assign(h.getEntry(), {
          sourceId: invoiceId,
          description: 'Libellé historique conservé',
        });
        const result =
          method === 'createEntry'
            ? await h.service.createEntry(companyId, {
                ...dto,
                sourceId: invoiceId,
                description: 'Libellé historique conservé',
              })
            : await h.service.postEntry(companyId, entryId);
        expect(result.description).toBe('Libellé historique conservé');
      });

      it('refuse une facture absente, supprimée ou hors société', async () => {
        const h = setup([line(2)]);
        h.prisma.finInvoice.findFirst.mockResolvedValue(null);
        await expect(invoke(h)).rejects.toMatchObject({
          status: HttpStatus.NOT_FOUND,
        });
        expectNoMutation(h);
      });

      it.each([FinInvoiceStatus.DRAFT, FinInvoiceStatus.CANCELLED])(
        'refuse la facture %s',
        async (status) => {
          const h = setup([line(2)]);
          h.invoice.status = status;
          await expect(invoke(h)).rejects.toMatchObject({
            status: HttpStatus.CONFLICT,
          });
          expectNoMutation(h);
        },
      );

      it('utilise uniquement la transaction fournie pour la garde', async () => {
        const h = setup([line(2)]);
        const root = {
          $transaction: jest.fn(),
          finInvoice: { findFirst: jest.fn() },
        };
        const service = new AccountingService(root as never, h.outbox as never);
        if (method === 'createEntry')
          await service.createEntry(companyId, dto, h.prisma as never);
        else await service.postEntry(companyId, entryId, h.prisma as never);
        expect(root.finInvoice.findFirst).not.toHaveBeenCalled();
        expect(root.$transaction).not.toHaveBeenCalled();
        expect(h.prisma.$transaction).not.toHaveBeenCalled();
        expect(h.prisma.finInvoice.findFirst).toHaveBeenCalledTimes(1);
      });

      it.each([undefined, 'manual', 'fin_payment_alloc'])(
        'ne garde pas la source %s sans facture',
        async (sourceType) => {
          const h = setup();
          h.getEntry().sourceType = sourceType ?? null;
          if (method === 'createEntry')
            await h.service.createEntry(companyId, { ...dto, sourceType });
          else await h.service.postEntry(companyId, entryId);
          expect(h.prisma.finInvoice.findFirst).not.toHaveBeenCalled();
        },
      );
    });

    it('applique la garde avant le statut déjà POSTED', async () => {
      const h = setup();
      h.getEntry().status = AccEntryStatus.POSTED;
      await expect(
        h.service.postEntry(companyId, entryId),
      ).rejects.toMatchObject(weightError);
      expectNoMutation(h);
    });

    it('revérifie la pesée entre création du brouillon et comptabilisation', async () => {
      const h = setup([line(2)]);
      await h.service.createEntry(companyId, dto);
      h.invoice.lines[0].weighedQty = null;
      await expect(
        h.service.postEntry(companyId, entryId),
      ).rejects.toMatchObject(weightError);
      expect(h.getEntry().status).toBe(AccEntryStatus.DRAFT);
      expect(h.prisma.accJournalEntry.updateMany).not.toHaveBeenCalled();
      expect(h.outbox.enqueue).not.toHaveBeenCalled();
    });

    it('comptabilise automatiquement avec le vrai service comptable et le vrai helper', async () => {
      const h = setup([line(new Prisma.Decimal('3.125'))]);
      h.prisma.accJournalEntry.findFirst.mockImplementation(
        async ({ where }: { where: { id?: string } }) =>
          where.id === entryId ? h.getEntry() : null,
      );
      const mapping = {
        resolve: jest.fn().mockResolvedValue({
          ...DEFAULT_GL_CODES,
          ar: '512',
          revenue: '701',
          fodec: '',
          timbre: '',
        }),
      };
      const gl = new FinanceGlPostingService(
        h.prisma as never,
        h.service,
        mapping as never,
      );
      await expect(
        gl.postInvoiceIssued(companyId, {
          invoiceId,
          sourceId: eventId,
          amount: 100,
          entryDate: '2026-01-15',
          description: 'Ancien libellé arbitraire',
        }),
      ).resolves.toMatchObject({ outcome: 'posted' });
      expect(h.getEntry().description).toBe(`invoice:${invoiceId}`);
      expect(h.getEntry().lines[0].debit.toString()).toBe('100');
      expect(h.invoice.lines[0].qty.toString()).toBe('2');
      expect(h.prisma.accJournalEntry.create).toHaveBeenCalledTimes(1);
      expect(h.prisma.accJournalEntry.updateMany).toHaveBeenCalledTimes(1);
      expect(h.outbox.enqueue).toHaveBeenCalledTimes(1);
      expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
    });
  });

  it('aggregates trial balance from posted lines', async () => {
    const { service } = build();
    const tb = await service.trialBalance(companyId, { periodId });
    expect(tb.items).toHaveLength(2);
    expect(tb.items.find((r) => r.accountCode === '512')?.debit).toBe(
      '100.000',
    );
    expect(tb.items.find((r) => r.accountCode === '701')?.credit).toBe(
      '100.000',
    );
  });

  it('keeps reversed originals in the trial balance so their counter-entry nets to zero', async () => {
    const { service, prisma } = build();
    await service.trialBalance(companyId, { periodId });
    expect(
      prisma.accJournalLine.groupBy.mock.calls.at(-1)[0].where.entry.status,
    ).toEqual({
      in: [AccEntryStatus.POSTED, AccEntryStatus.REVERSED],
    });
  });

  it('reverses a posted entry atomically before numbering the counter-entry', async () => {
    const { service, prisma, outbox } = build({
      entryStatus: AccEntryStatus.POSTED,
    });
    await service.reverseEntry(companyId, entryId);
    const claim = prisma.accJournalEntry.updateMany.mock.calls[0][0];
    expect(claim.where).toMatchObject({
      id: entryId,
      companyId,
      status: AccEntryStatus.POSTED,
      version: 0,
    });
    expect(claim.data).toEqual({
      status: AccEntryStatus.REVERSED,
      version: { increment: 1 },
    });
    expect(
      prisma.accJournalEntry.updateMany.mock.invocationCallOrder[0],
    ).toBeLessThan(prisma.accJournalEntry.create.mock.invocationCallOrder[0]);
    expect(prisma.accJournalEntry.update).not.toHaveBeenCalled();
    expect(outbox.enqueue).toHaveBeenCalledTimes(1);
  });

  it('refuses a concurrent reversal that lost the claim without writing a counter-entry', async () => {
    const { service, prisma, outbox } = build({
      entryStatus: AccEntryStatus.POSTED,
    });
    prisma.accJournalEntry.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      service.reverseEntry(companyId, entryId),
    ).rejects.toMatchObject({
      response: { code: ACCOUNTING_ERROR_CODES.INVALID_STATUS },
      status: HttpStatus.CONFLICT,
    });
    expect(prisma.accJournalEntry.create).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });
});
