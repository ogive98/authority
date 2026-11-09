import {
  FinPaymentStatus,
  Prisma,
  TaxDecisionSource,
  TaxKind,
} from '@prisma/client';
import { ApBillService } from './ap-bill.service';
import { FINANCE_ERROR_CODES } from './finance.constants';

const financeGlStub = {
  postApBillPosted: jest.fn().mockResolvedValue({
    outcome: 'posted',
    entryId: 'gl-1',
    number: 'JE-1',
  }),
  reverseApBillPosted: jest.fn().mockResolvedValue({
    outcome: 'posted',
    entryId: 'gl-2',
    number: 'JE-2',
  }),
};

describe('ApBillService settled gross amount', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const date = new Date('2026-10-27');
  const payment = (
    amount: string,
    amountRas: string,
    status: FinPaymentStatus = FinPaymentStatus.POSTED,
  ) => ({
    id: 'payment',
    number: 'AP-1',
    amount: new Prisma.Decimal(amount),
    amountRas: new Prisma.Decimal(amountRas),
    status,
    currency: 'TND',
    method: 'BANK_TRANSFER',
    paymentDate: date,
    bankMatches: [],
  });

  it.each([
    { label: 'no payment', payments: [], expected: '0.000' },
    {
      label: 'net plus withholding',
      payments: [payment('950', '50')],
      expected: '1000.000',
    },
    {
      label: 'partial payments',
      payments: [payment('475', '25'), payment('100', '0')],
      expected: '600.000',
    },
    {
      label: 'draft and reversed do not settle debt',
      payments: [
        payment('950', '50', FinPaymentStatus.DRAFT),
        payment('950', '50', FinPaymentStatus.REVERSED),
      ],
      expected: '0.000',
    },
    {
      label: 'only posted contributes',
      payments: [
        payment('0.099', '0.001'),
        payment('1', '0', FinPaymentStatus.REVERSED),
        payment('0.2', '0'),
      ],
      expected: '0.300',
    },
    {
      label: 'decimal precision',
      payments: [
        payment('999999999999998.998', '0.001'),
        payment('0.002', '0'),
      ],
      expected: '999999999999999.001',
    },
  ])('$label', async ({ payments, expected }) => {
    const prisma = {
      finApBill: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'bill',
          companyId,
          number: 'APB-1',
          vendorName: 'Supplier',
          status: 'POSTED',
          billDate: date,
          dueDate: null,
          amountTotal: new Prisma.Decimal('999999999999999'),
          currency: 'TND',
          label: null,
          reference: null,
          notes: null,
          version: 1,
          postedAt: date,
          createdAt: date,
          updatedAt: date,
          payments,
        }),
      },
      $transaction: jest.fn(),
    };
    const outbox = { enqueue: jest.fn() };
    const svc = new ApBillService(
      prisma as never,
      outbox as never,
      {} as never,
      financeGlStub as never,
    );
    const result = await svc.get(companyId, 'bill');
    expect(result.amountPaid).toBe(expected);
    expect(result.payments?.map((p) => p.amount)).toEqual(
      payments.map((p) => p.amount.toFixed(3)),
    );
    expect(prisma.finApBill.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'bill', companyId, deletedAt: null },
        include: expect.objectContaining({
          payments: expect.objectContaining({
            where: { companyId, deletedAt: null },
          }),
        }),
      }),
    );
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });
});

describe('ApBillService posting and cancellation locks', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const date = new Date('2026-10-27');
  const billId = '44444444-4444-4444-4444-444444444444';
  const posted = {
    id: billId,
    companyId,
    number: 'APB-1',
    vendorName: 'S',
    supplierId: 'supplier',
    status: 'POSTED',
    billDate: date,
    dueDate: null,
    amountTotal: new Prisma.Decimal(100),
    amountHt: new Prisma.Decimal(100),
    amountTax: new Prisma.Decimal(0),
    currency: 'TND',
    label: null,
    reference: null,
    notes: null,
    version: 1,
    postedAt: date,
    createdAt: date,
    updatedAt: date,
  };

  function build(
    bill: Record<string, unknown> | null,
    payment: { id: string } | null = null,
  ) {
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      finApBill: {
        findFirst: jest.fn().mockResolvedValue(bill),
        update: jest
          .fn()
          .mockImplementation(({ data }) => ({ ...bill, ...data, lines: [] })),
      },
      finApPayment: { findFirst: jest.fn().mockResolvedValue(payment) },
    };
    const prisma = {
      finApBill: {
        findFirst: jest.fn().mockRejectedValue(new Error('outside read')),
      },
      finApPayment: {
        findFirst: jest.fn().mockRejectedValue(new Error('outside read')),
      },
      $transaction: jest.fn(async (fn: (client: unknown) => unknown) => fn(tx)),
    };
    const outbox = { enqueue: jest.fn() };
    return {
      tx,
      prisma,
      outbox,
      svc: new ApBillService(
        prisma as never,
        outbox as never,
        {} as never,
        financeGlStub as never,
      ),
    };
  }

  it('locks and posts the bill inside one transaction, then emits one event', async () => {
    const h = build({ ...posted, status: 'DRAFT', postedAt: null, lines: [] });
    const result = await h.svc.post(companyId, billId);
    expect(result.status).toBe('POSTED');
    const sql = h.tx.$queryRaw.mock.calls[0][0];
    expect(sql.text).toMatch(/FOR UPDATE/);
    expect(sql.values).toEqual([billId, companyId]);
    expect(
      h.tx.finApBill.findFirst.mock.invocationCallOrder[0],
    ).toBeGreaterThan(h.tx.$queryRaw.mock.invocationCallOrder[0]);
    expect(h.tx.finApBill.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: billId },
        data: expect.objectContaining({
          status: 'POSTED',
          version: { increment: 1 },
        }),
      }),
    );
    expect(h.outbox.enqueue).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['missing', null, 404, FINANCE_ERROR_CODES.AP_BILL_NOT_FOUND],
    [
      'already posted',
      { ...posted, lines: [] },
      409,
      FINANCE_ERROR_CODES.INVALID_STATUS,
    ],
  ])(
    'post rejects %s after the lock without writes',
    async (_label, bill, status, code) => {
      const h = build(bill as Record<string, unknown> | null);
      await expect(h.svc.post(companyId, billId)).rejects.toMatchObject({
        status,
        code,
      });
      expect(h.tx.$queryRaw).toHaveBeenCalledTimes(1);
      expect(h.tx.finApBill.update).not.toHaveBeenCalled();
      expect(h.outbox.enqueue).not.toHaveBeenCalled();
    },
  );

  it('cancels only an unpaid bill under the same lock and emits once', async () => {
    const h = build({ ...posted, lines: [] });
    const result = await h.svc.cancel(companyId, billId);
    expect(result.status).toBe('CANCELLED');
    expect(h.tx.finApPayment.findFirst).toHaveBeenCalledWith({
      where: {
        companyId,
        apBillId: billId,
        deletedAt: null,
        status: 'POSTED',
      },
      select: { id: true },
    });
    expect(
      h.tx.finApPayment.findFirst.mock.invocationCallOrder[0],
    ).toBeGreaterThan(h.tx.$queryRaw.mock.invocationCallOrder[0]);
    expect(h.outbox.enqueue).toHaveBeenCalledTimes(1);
  });

  it('refuses to cancel a bill with a posted payment', async () => {
    const h = build(posted, { id: 'payment' });
    await expect(h.svc.cancel(companyId, billId)).rejects.toMatchObject({
      status: 409,
      code: FINANCE_ERROR_CODES.INVALID_STATUS,
    });
    expect(h.tx.finApBill.update).not.toHaveBeenCalled();
    expect(h.outbox.enqueue).not.toHaveBeenCalled();
  });

  it.each([
    ['missing', null, 404],
    ['already cancelled', { ...posted, status: 'CANCELLED' }, 409],
  ])(
    'cancel rejects %s after the lock without writes',
    async (_label, bill, status) => {
      const h = build(bill as Record<string, unknown> | null);
      await expect(h.svc.cancel(companyId, billId)).rejects.toMatchObject({
        status,
      });
      expect(h.tx.$queryRaw).toHaveBeenCalledTimes(1);
      expect(h.tx.finApBill.update).not.toHaveBeenCalled();
    },
  );
});

describe('ApBillService tax lines (D276)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const taxCodeId = '33333333-3333-3333-3333-333333333333';

  it.each(['1', '43', '10000', '10001'])(
    'allocates bill sequence %s inside the creation transaction',
    async (sequence) => {
      const tx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        $queryRaw: jest.fn().mockResolvedValue([{ sequence }]),
        finApBill: {
          create: jest.fn().mockImplementation(({ data }) => ({
            ...data,
            id: 'bill',
            version: 0,
            postedAt: null,
            createdAt: new Date(),
            updatedAt: new Date(),
            lines: [],
          })),
        },
      };
      const prisma = {
        finApBill: {
          findFirst: jest.fn().mockRejectedValue(new Error('outside read')),
        },
        $transaction: jest.fn(async (work) => work(tx)),
      };
      const outbox = { enqueue: jest.fn() };
      const svc = new ApBillService(
        prisma as never,
        outbox as never,
        {} as never,
        financeGlStub as never,
      );
      const result = await svc.create(companyId, {
        vendorName: 'Supplier',
        amountTotal: 1,
        billDate: '2026-10-27',
      });
      const prefix = `APB-${new Date().getUTCFullYear()}-`;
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
        tx.finApBill.create.mock.invocationCallOrder[0],
      );
      expect(prisma.finApBill.findFirst).not.toHaveBeenCalled();
      expect(outbox.enqueue.mock.calls[0][0]).toBe(tx);
      expect(prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
        isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted,
      });
    },
  );

  it('creates a header-only bill without tax lines', async () => {
    const prisma = {
      supSupplier: { findFirst: jest.fn() },
      finApBill: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => unknown) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(1),
          $queryRaw: jest.fn().mockResolvedValue([{ sequence: '1' }]),
          finApBill: {
            create: jest.fn().mockResolvedValue({
              id: 'bill-1',
              companyId,
              number: 'APB-2026-0001',
              vendorName: 'Laiterie',
              supplierId: null,
              status: 'DRAFT',
              billDate: new Date('2026-09-16'),
              dueDate: null,
              amountTotal: 100,
              amountHt: 0,
              amountTax: 0,
              currency: 'TND',
              label: null,
              reference: null,
              notes: null,
              version: 0,
              postedAt: null,
              createdAt: new Date(),
              updatedAt: new Date(),
            }),
          },
        };
        return fn(tx);
      }),
    };
    const outbox = { enqueue: jest.fn() };
    const tax = {
      calculate: jest.fn(),
      resolveStubVat19: jest.fn(),
      freezeDocumentLines: jest.fn(),
    };
    const svc = new ApBillService(
      prisma as never,
      outbox as never,
      tax as never,
      financeGlStub as never,
    );
    const dto = await svc.create(companyId, {
      vendorName: 'Laiterie',
      amountTotal: 100,
      billDate: '2026-09-16',
    });
    expect(dto.amountTotal).toBe('100.000');
    expect(dto.amountTax).toBe('0.000');
    expect(tax.calculate).not.toHaveBeenCalled();
  });

  it('computes TTC from HT + engine VAT when lines provided', async () => {
    const prisma = {
      supSupplier: { findFirst: jest.fn() },
      finApBill: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => unknown) => {
        const tx = {
          $executeRaw: jest.fn().mockResolvedValue(1),
          $queryRaw: jest.fn().mockResolvedValue([{ sequence: '1' }]),
          finApBill: {
            create: jest.fn().mockImplementation(({ data }) => ({
              id: 'bill-2',
              companyId,
              number: 'APB-2026-0002',
              vendorName: data.vendorName,
              supplierId: null,
              status: 'DRAFT',
              billDate: data.billDate,
              dueDate: null,
              amountTotal: data.amountTotal,
              amountHt: data.amountHt,
              amountTax: data.amountTax,
              currency: 'TND',
              label: null,
              reference: null,
              notes: null,
              version: 0,
              postedAt: null,
              createdAt: new Date(),
              updatedAt: new Date(),
              lines: [
                {
                  id: 'ln-1',
                  lineNo: 1,
                  description: 'Lait',
                  amountHt: 100,
                  amountTax: 19,
                  amountTtc: 119,
                  taxCodeId,
                  taxLineId: null,
                  taxCode: { code: 'TVA19' },
                },
              ],
            })),
          },
        };
        return fn(tx);
      }),
    };
    const outbox = { enqueue: jest.fn() };
    const tax = {
      resolveStubVat19: jest.fn().mockResolvedValue(taxCodeId),
      freezeDocumentLines: jest.fn(),
      calculate: jest.fn().mockResolvedValue({
        decisions: [
          {
            kind: TaxKind.VAT,
            applicable: true,
            calculatedAmount: 19,
            ruleId: taxCodeId,
            source: TaxDecisionSource.SYSTEM_RULE,
          },
        ],
      }),
    };
    const svc = new ApBillService(
      prisma as never,
      outbox as never,
      tax as never,
      financeGlStub as never,
    );
    const dto = await svc.create(companyId, {
      vendorName: 'Laiterie',
      billDate: '2026-09-16',
      lines: [{ amountHt: 100, description: 'Lait' }],
    });
    expect(dto.amountTotal).toBe('119.000');
    expect(dto.amountHt).toBe('100.000');
    expect(dto.amountTax).toBe('19.000');
    expect(tax.calculate).toHaveBeenCalled();
  });

  it('rejects a tax line without VAT code and without stub', async () => {
    const prisma = {
      supSupplier: { findFirst: jest.fn() },
      finApBill: { findFirst: jest.fn() },
      $transaction: jest.fn(),
    };
    const tax = {
      resolveStubVat19: jest.fn().mockResolvedValue(null),
      calculate: jest.fn(),
      freezeDocumentLines: jest.fn(),
    };
    const svc = new ApBillService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      tax as never,
      financeGlStub as never,
    );
    await expect(
      svc.create(companyId, {
        vendorName: 'X',
        billDate: '2026-09-16',
        lines: [{ amountHt: 10 }],
      }),
    ).rejects.toMatchObject({ code: FINANCE_ERROR_CODES.INVALID_AMOUNT });
  });
});
