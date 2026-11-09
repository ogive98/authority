import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ApPaymentService, assertPositiveApAmount } from './ap-payment.service';
import { FINANCE_ERROR_CODES } from './finance.constants';
import { FinanceException } from './finance.exception';

describe('assertPositiveApAmount', () => {
  it('accepts a positive TND amount', () => {
    expect(() => assertPositiveApAmount(12.5)).not.toThrow();
  });

  it('rejects zero and negative', () => {
    for (const n of [0, -1, Number.NaN]) {
      try {
        assertPositiveApAmount(n);
        fail(`expected throw for ${n}`);
      } catch (error) {
        expect(error).toBeInstanceOf(FinanceException);
        const ex = error as FinanceException;
        expect(ex.code).toBe(FINANCE_ERROR_CODES.INVALID_AMOUNT);
        expect(ex.getStatus()).toBe(HttpStatus.BAD_REQUEST);
      }
    }
  });
});

describe('ApPaymentService RAS auto (D264/D283)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const billId = '22222222-2222-2222-2222-222222222222';

  function build(opts?: {
    ras?: { applied: boolean; amount: number; rateBps: number | null };
  }) {
    const created: Record<string, unknown> = {
      id: 'pay-1',
      companyId,
      number: 'AP-2026-0001',
      vendorName: 'Fournisseur',
      amount: 950,
      amountRas: 50,
      rasRateBps: 500,
      rasApplied: true,
      currency: 'TND',
      method: 'BANK_TRANSFER',
      status: 'POSTED',
      paymentDate: new Date('2026-09-15'),
      accountingDate: new Date('2026-09-15'),
      reference: null,
      notes: null,
      apBillId: billId,
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      bankMatches: [],
      apBill: { number: 'APB-1' },
    };

    const prisma = {
      $queryRaw: jest.fn().mockResolvedValue([{ sequence: '1' }]),
      $executeRaw: jest.fn().mockResolvedValue(1),
      finApBill: {
        findFirst: jest.fn().mockResolvedValue({
          id: billId,
          vendorName: 'Fournisseur',
          status: 'POSTED',
          supplierId: null,
          currency: 'TND',
          amountTotal: new Prisma.Decimal(1000),
        }),
      },
      finApPayment: {
        aggregate: jest
          .fn()
          .mockResolvedValue({ _sum: { amount: null, amountRas: null } }),
        count: jest.fn().mockResolvedValue(0),
        create: jest
          .fn()
          .mockImplementation(({ data }: { data: Record<string, unknown> }) => {
            Object.assign(created, data, {
              bankMatches: [],
              apBill: { number: 'APB-1' },
            });
            return Promise.resolve(created);
          }),
      },
      taxWithholding: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn(),
    };
    prisma.$transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(prisma),
    );
    const outbox = { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) };
    const expertise = {
      previewRas: jest
        .fn()
        .mockResolvedValue(
          opts?.ras ?? { applied: true, amount: 50, rateBps: 500, ras: {} },
        ),
    };
    const ras = {
      createFromApPayment: jest.fn().mockResolvedValue({ id: 'wh-1' }),
    };
    const service = new ApPaymentService(
      prisma as never,
      outbox as never,
      expertise as never,
      ras as never,
      {
        postApPaymentPosted: jest.fn().mockResolvedValue({
          outcome: 'posted',
          entryId: 'gl-1',
          number: 'JE-1',
        }),
      } as never,
    );
    return { service, prisma, expertise, created, outbox, ras };
  }

  it.each([
    { paid: '475', rasPaid: '25', amount: 500, allowed: true },
    { paid: '475', rasPaid: '25', amount: 500.001, allowed: false },
    { paid: '950', rasPaid: '50', amount: 0.001, allowed: false },
    { paid: '1000', rasPaid: '50', amount: 1, allowed: false },
    { paid: '0.099', rasPaid: '0.001', amount: 999.9, allowed: true },
  ])(
    'checks gross balance under the bill lock: %j',
    async ({ paid, rasPaid, amount, allowed }) => {
      const h = build();
      h.prisma.finApPayment.aggregate.mockResolvedValue({
        _sum: {
          amount: new Prisma.Decimal(paid),
          amountRas: new Prisma.Decimal(rasPaid),
        },
      });
      const run = h.service.create(companyId, {
        apBillId: billId,
        amount,
        method: 'CASH',
        paymentDate: '2026-10-27',
        applyRas: false,
      });
      if (allowed)
        await expect(run).resolves.toMatchObject({
          amountGross: amount.toFixed(3),
        });
      else {
        await expect(run).rejects.toMatchObject({
          code: FINANCE_ERROR_CODES.OVER_ALLOCATE,
          status: 409,
        });
        expect(h.prisma.finApPayment.create).not.toHaveBeenCalled();
        expect(h.prisma.finApPayment.count).not.toHaveBeenCalled();
        expect(h.ras.createFromApPayment).not.toHaveBeenCalled();
        expect(h.outbox.enqueue).not.toHaveBeenCalled();
      }
      expect(h.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      });
      const sql = h.prisma.$queryRaw.mock.calls[0][0];
      expect(sql.text).toMatch(/FOR UPDATE/);
      expect(sql.values).toEqual([billId, companyId]);
      expect(h.prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        h.prisma.finApBill.findFirst.mock.invocationCallOrder[0],
      );
      expect(
        h.prisma.finApBill.findFirst.mock.invocationCallOrder[0],
      ).toBeLessThan(
        h.prisma.finApPayment.aggregate.mock.invocationCallOrder[0],
      );
      expect(h.prisma.finApPayment.aggregate).toHaveBeenCalledWith({
        where: {
          companyId,
          apBillId: billId,
          deletedAt: null,
          status: 'POSTED',
        },
        _sum: { amount: true, amountRas: true },
      });
    },
  );

  it.each(['missing', 'DRAFT', 'CANCELLED', 'currency'])(
    'rejects %s after locking and before any payment effects',
    async (state) => {
      const h = build();
      const bill = await h.prisma.finApBill.findFirst();
      h.prisma.finApBill.findFirst.mockClear();
      h.prisma.finApBill.findFirst.mockResolvedValue(
        state === 'missing'
          ? null
          : {
              ...bill,
              ...(state === 'currency'
                ? { currency: 'EUR' }
                : { status: state }),
            },
      );
      await expect(
        h.service.create(companyId, {
          apBillId: billId,
          amount: 10,
          method: 'CASH',
          paymentDate: '2026-10-27',
        }),
      ).rejects.toMatchObject({ status: state === 'missing' ? 404 : 409 });
      expect(h.prisma.$queryRaw).toHaveBeenCalledTimes(1);
      expect(h.prisma.finApPayment.aggregate).not.toHaveBeenCalled();
      expect(h.prisma.finApPayment.create).not.toHaveBeenCalled();
      expect(h.expertise.previewRas).not.toHaveBeenCalled();
      expect(h.outbox.enqueue).not.toHaveBeenCalled();
    },
  );

  it('uses the transaction client to read the bill, not a stale outside snapshot', async () => {
    const h = build();
    const bill = await h.prisma.finApBill.findFirst();
    const findFirst = jest.fn().mockResolvedValue(bill);
    h.prisma.finApBill.findFirst.mockRejectedValue(new Error('outside read'));
    h.prisma.$transaction.mockImplementation(
      async (fn: (client: unknown) => unknown) =>
        fn({ ...h.prisma, finApBill: { findFirst } }),
    );
    await expect(
      h.service.create(companyId, {
        apBillId: billId,
        amount: 100,
        method: 'CASH',
        paymentDate: '2026-10-27',
        applyRas: false,
      }),
    ).resolves.toMatchObject({ amountGross: '100.000' });
    expect(findFirst).toHaveBeenCalledWith({
      where: { id: billId, companyId, deletedAt: null },
    });
  });

  it('keeps unlinked disbursements without locking a bill', async () => {
    const h = build();
    await h.service.create(companyId, {
      vendorName: 'Supplier',
      amount: 100,
      method: 'CASH',
      paymentDate: '2026-10-27',
      applyRas: false,
    });
    expect(h.prisma.$queryRaw).toHaveBeenCalledTimes(1);
    expect(h.prisma.$queryRaw.mock.calls[0][0].text).not.toContain(
      'FOR UPDATE',
    );
    expect(h.prisma.$executeRaw).toHaveBeenCalledTimes(1);
    expect(h.prisma.finApBill.findFirst).not.toHaveBeenCalled();
    expect(h.prisma.finApPayment.aggregate).not.toHaveBeenCalled();
  });

  it.each(['1', '43', '10000', '10001'])(
    'allocates sequence %s under a company/year lock in the payment transaction',
    async (sequence) => {
      const h = build();
      const tx = {
        ...h.prisma,
        $executeRaw: jest.fn().mockResolvedValue(1),
        $queryRaw: jest.fn().mockResolvedValue([{ sequence }]),
      };
      h.prisma.$transaction.mockImplementation(async (work) => work(tx));
      h.prisma.$queryRaw.mockRejectedValue(new Error('outside read'));
      h.prisma.$executeRaw.mockRejectedValue(new Error('outside lock'));
      const result = await h.service.create(companyId, {
        vendorName: 'Supplier',
        amount: 1,
        method: 'CASH',
        paymentDate: '2026-10-27',
        applyRas: false,
      });
      const prefix = `AP-${new Date().getFullYear()}-`;
      expect(result.number).toBe(`${prefix}${sequence.padStart(4, '0')}`);
      expect(tx.$executeRaw.mock.calls[0][0].text).toContain(
        'pg_advisory_xact_lock',
      );
      expect(tx.$executeRaw.mock.calls[0][0].values).toEqual([
        `${companyId}:${prefix}`,
      ]);
      const query = tx.$queryRaw.mock.calls[0][0];
      expect(query.text).toContain("MAX(split_part(number, '-', 3)::numeric)");
      expect(query.values).toEqual([companyId, `^${prefix}[0-9]+$`]);
      expect(query.text).not.toContain('deleted_at');
      expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
        tx.$queryRaw.mock.invocationCallOrder[0],
      );
      expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        tx.finApPayment.create.mock.invocationCallOrder[0],
      );
      expect(h.prisma.finApPayment.count).not.toHaveBeenCalled();
      expect(h.outbox.enqueue.mock.calls[0][0]).toBe(tx);
    },
  );

  it('deducts RAS when Prefs VALIDATED (net stored in amount)', async () => {
    const { service, prisma, expertise, created, outbox, ras } = build();
    const dto = await service.create(companyId, {
      apBillId: billId,
      amount: 1000,
      method: 'BANK_TRANSFER' as never,
      paymentDate: '2026-09-15',
    });
    expect(expertise.previewRas).toHaveBeenCalledWith(companyId, 1000);
    expect(prisma.finApPayment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amount: 950,
          amountRas: 50,
          rasRateBps: 500,
          rasApplied: true,
        }),
      }),
    );
    expect(dto.amount).toBe('950.000');
    expect(dto.amountRas).toBe('50.000');
    expect(dto.amountGross).toBe('1000.000');
    expect(dto.rasApplied).toBe(true);
    expect(dto.taxWithholdingId).toBe('wh-1');
    expect(created.amount).toBe(950);
    expect(ras.createFromApPayment).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        apPaymentId: 'pay-1',
        baseAmount: 1000,
        withholdingAmount: 50,
        netPayable: 950,
      }),
      prisma,
    );
    expect(outbox.enqueue).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        payloadJson: expect.objectContaining({
          amount: '950.000',
          amountRas: '50.000',
          rasApplied: true,
        }),
      }),
    );
  });

  it('skips RAS when applyRas=false', async () => {
    const { service, prisma, expertise, ras } = build();
    await service.create(companyId, {
      apBillId: billId,
      amount: 1000,
      method: 'BANK_TRANSFER' as never,
      paymentDate: '2026-09-15',
      applyRas: false,
    });
    expect(expertise.previewRas).not.toHaveBeenCalled();
    expect(ras.createFromApPayment).not.toHaveBeenCalled();
    expect(prisma.finApPayment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amount: 1000,
          amountRas: 0,
          rasApplied: false,
        }),
      }),
    );
  });

  it('does not invent RAS when Prefs PENDING', async () => {
    const { service, prisma, expertise, ras } = build({
      ras: { applied: false, amount: 0, rateBps: null },
    });
    await service.create(companyId, {
      apBillId: billId,
      amount: 1000,
      method: 'BANK_TRANSFER' as never,
      paymentDate: '2026-09-15',
    });
    expect(expertise.previewRas).toHaveBeenCalled();
    expect(ras.createFromApPayment).not.toHaveBeenCalled();
    expect(prisma.finApPayment.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          amount: 1000,
          amountRas: 0,
          rasApplied: false,
        }),
      }),
    );
  });
});
