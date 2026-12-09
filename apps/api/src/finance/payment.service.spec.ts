import {
  FinAllocationPolicy,
  FinOpenItemSide,
  FinOpenItemStatus,
  FinPaymentStatus,
  Prisma,
} from '@prisma/client';
import { AllocationEngineService } from './allocation-engine.service';
import { FINANCE_ERROR_CODES, FINANCE_EVENT_TYPES } from './finance.constants';
import { PaymentService } from './payment.service';

describe('PaymentService.reverse (D187)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const paymentId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const openItemId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const customerId = '22222222-2222-2222-2222-222222222222';

  it('restores AR, marks REVERSED, emits payment.reversed', async () => {
    const now = new Date();
    const payment = {
      id: paymentId,
      companyId,
      customerId,
      number: 'PAY-1',
      status: FinPaymentStatus.POSTED,
      amount: { toFixed: () => '100.000', toString: () => '100' },
      amountUnallocated: { toFixed: () => '0.000' },
      currency: 'TND',
      method: 'CASH',
      paymentDate: now,
      accountingDate: now,
      reference: null,
      notes: null,
      version: 1,
      createdAt: now,
      updatedAt: now,
    };
    const reversed = {
      ...payment,
      status: FinPaymentStatus.REVERSED,
      amountUnallocated: { toFixed: () => '100.000' },
      instruments: [],
      allocations: [],
    };
    const prisma = {
      finPayment: {
        findFirst: jest.fn().mockResolvedValue(payment),
        update: jest.fn().mockResolvedValue(null),
        findFirstOrThrow: jest.fn().mockResolvedValue(reversed),
      },
      finAllocation: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'alloc-1', openItemId, amount: 100, paymentId },
          ]),
        delete: jest.fn().mockResolvedValue(null),
      },
      finOpenItem: {
        findFirst: jest.fn().mockResolvedValue({
          id: openItemId,
          amountOpen: 0,
          amountTotal: 100,
        }),
        update: jest.fn().mockResolvedValue(null),
      },
      finPaymentInstrument: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
      cusCustomer: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      $transaction: jest.fn(
        async (fn: (tx: unknown) => Promise<unknown>): Promise<unknown> =>
          fn(prisma),
      ),
    };
    const outbox = { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) };
    const service = new PaymentService(
      prisma as never,
      outbox as never,
      { confirm: jest.fn() } as never,
      { markKeptForClosedOpenItem: jest.fn() } as never,
      {
        postPaymentAllocated: jest.fn().mockResolvedValue({
          outcome: 'posted',
          entryId: 'gl-1',
          number: 'JE-1',
        }),
        reversePaymentOnInstrumentReject: jest.fn().mockResolvedValue({
          outcome: 'posted',
          entryId: 'gl-2',
          number: 'JE-2',
        }),
      } as never,
    );

    const dto = await service.reverse(companyId, paymentId);
    expect(dto.status).toBe(FinPaymentStatus.REVERSED);
    expect(prisma.finOpenItem.update).toHaveBeenCalled();
    expect(outbox.enqueue).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        eventType: 'finance.payment.reversed.v1',
        payloadJson: expect.objectContaining({ paymentId }),
      }),
    );
  });
});

describe('PaymentService allocation safety', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const paymentId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const customerId = '22222222-2222-2222-2222-222222222222';
  const openItemId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const now = new Date('2026-12-08T10:00:00.000Z');

  function paymentRow(overrides: Record<string, unknown> = {}) {
    return {
      id: paymentId,
      companyId,
      customerId,
      number: 'PAY-1',
      status: FinPaymentStatus.POSTED,
      amount: new Prisma.Decimal(100),
      amountUnallocated: new Prisma.Decimal(100),
      currency: 'TND',
      method: 'CASH',
      paymentDate: now,
      accountingDate: now,
      reference: null,
      notes: null,
      version: 3,
      createdAt: now,
      updatedAt: now,
      instruments: [],
      allocations: [],
      ...overrides,
    };
  }

  function openItemRow(overrides: Record<string, unknown> = {}) {
    return {
      id: openItemId,
      companyId,
      customerId,
      number: 'FA-1',
      amountOpen: new Prisma.Decimal(100),
      currency: 'TND',
      side: FinOpenItemSide.AR,
      status: FinOpenItemStatus.OPEN,
      dueDate: now,
      createdAt: now,
      version: 5,
      deletedAt: null,
      ...overrides,
    };
  }

  function build(options?: {
    payment?: Record<string, unknown>;
    openItem?: Record<string, unknown>;
    openItemLock?: { count: number };
    paymentLock?: { count: number };
  }) {
    const prisma = {
      finPayment: {
        findFirst: jest.fn().mockResolvedValue(paymentRow(options?.payment)),
        updateMany: jest
          .fn()
          .mockResolvedValue(options?.paymentLock ?? { count: 1 }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          ...paymentRow(options?.payment),
          amountUnallocated: new Prisma.Decimal(0),
        }),
      },
      finOpenItem: {
        findMany: jest.fn().mockResolvedValue([openItemRow(options?.openItem)]),
        findFirst: jest.fn().mockResolvedValue(openItemRow(options?.openItem)),
        updateMany: jest
          .fn()
          .mockResolvedValue(options?.openItemLock ?? { count: 1 }),
      },
      finAllocation: { create: jest.fn().mockResolvedValue({}) },
      cusCustomer: { findMany: jest.fn().mockResolvedValue([]) },
      $transaction: jest.fn(
        async (fn: (tx: unknown) => Promise<unknown>): Promise<unknown> =>
          fn(prisma),
      ),
    };
    const outbox = { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) };
    const service = new PaymentService(
      prisma as never,
      outbox as never,
      new AllocationEngineService(),
      { markKeptForClosedOpenItem: jest.fn() } as never,
      {
        postPaymentAllocated: jest.fn(),
        reversePaymentOnInstrumentReject: jest.fn(),
      } as never,
    );
    return { service, prisma, outbox };
  }

  const manual = {
    policy: FinAllocationPolicy.MANUAL,
    lines: [{ openItemId, amount: 100 }],
  };

  it('limits simulated candidates to the payment currency', async () => {
    const { service, prisma } = build();
    await service.simulate(companyId, paymentId, manual);
    expect(prisma.finOpenItem.findMany.mock.calls[0][0].where.currency).toBe(
      'TND',
    );
  });

  it('rejects an open item in another currency before writing anything', async () => {
    const { service, prisma } = build({
      openItem: { currency: 'EUR' },
    });
    await expect(
      service.confirm(companyId, paymentId, manual),
    ).rejects.toMatchObject({
      response: { code: FINANCE_ERROR_CODES.INVALID_STATUS },
      status: 409,
    });
    expect(prisma.finAllocation.create).not.toHaveBeenCalled();
    expect(prisma.finPayment.updateMany).not.toHaveBeenCalled();
  });

  it('rejects a stale plan whose open item belongs to another customer', async () => {
    const { service, prisma } = build({
      openItem: { customerId: 'cccccccc-cccc-cccc-cccc-cccccccccccc' },
    });
    await expect(
      service.confirm(companyId, paymentId, manual),
    ).rejects.toMatchObject({
      response: { code: FINANCE_ERROR_CODES.INVALID_STATUS },
    });
    expect(prisma.finOpenItem.updateMany).not.toHaveBeenCalled();
  });

  it('fails the whole allocation when the payment was concurrently consumed', async () => {
    const { service, prisma, outbox } = build({
      paymentLock: { count: 0 },
    });
    await expect(
      service.confirm(companyId, paymentId, manual),
    ).rejects.toMatchObject({
      response: { code: FINANCE_ERROR_CODES.VERSION_CONFLICT },
      status: 409,
    });
    expect(prisma.finPayment.updateMany.mock.calls[0][0].where).toMatchObject({
      id: paymentId,
      companyId,
      status: FinPaymentStatus.POSTED,
      version: 3,
    });
    expect(outbox.enqueue).not.toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        eventType: FINANCE_EVENT_TYPES.PAYMENT_ALLOCATED,
      }),
    );
  });

  it('updates the payment with its version and consumes the open item', async () => {
    const { service, prisma, outbox } = build();
    await service.confirm(companyId, paymentId, manual);
    expect(prisma.finAllocation.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ openItemId, paymentId, amount: 100 }),
    });
    expect(prisma.finPayment.updateMany.mock.calls[0][0]).toMatchObject({
      where: { id: paymentId, version: 3 },
      data: { amountUnallocated: 0, version: { increment: 1 } },
    });
    expect(outbox.enqueue).toHaveBeenCalledWith(
      prisma,
      expect.objectContaining({
        eventType: FINANCE_EVENT_TYPES.PAYMENT_ALLOCATED,
      }),
    );
  });
});
