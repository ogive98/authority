import { formatDocumentNumber, NumberingService } from './numbering.service';

describe('formatDocumentNumber', () => {
  it('pads the sequence with the series padding', () => {
    expect(formatDocumentNumber('INV-', 2026, 42, 6)).toBe('INV-2026-000042');
  });
});

describe('NumberingService', () => {
  it.each([false, true])(
    'allocates and audits within the caller transaction: %s',
    async (shared) => {
      const tx = {
        coreNumberingSeries: {
          findFirst: jest.fn().mockResolvedValue({ id: 'series-id' }),
          update: jest.fn().mockResolvedValue({}),
        },
        $queryRaw: jest
          .fn()
          .mockResolvedValue([
            { id: 'series-id', prefix: 'INV-', padding: 4, next_value: 7 },
          ]),
      };
      const prisma = { $transaction: jest.fn(async (work) => work(tx)) };
      const audit = { append: jest.fn().mockResolvedValue({}) };
      const outbox = { enqueue: jest.fn().mockResolvedValue({}) };
      const service = new NumberingService(
        prisma as never,
        audit as never,
        outbox as never,
      );
      const result = await service.allocate(
        {
          companyId: 'company-id',
          siteId: 'site-id',
          docType: 'INVOICE',
          year: 2026,
          actorUserId: 'user-id',
        },
        shared ? (tx as never) : undefined,
      );
      expect(result.number).toBe('INV-2026-0007');
      expect(prisma.$transaction).toHaveBeenCalledTimes(shared ? 0 : 1);
      expect(tx.coreNumberingSeries.update).toHaveBeenCalledWith({
        where: { id: 'series-id' },
        data: { nextValue: 8, version: { increment: 1 } },
      });
      expect(audit.append.mock.calls[0][0]).toBe(tx);
      expect(outbox.enqueue.mock.calls[0][0]).toBe(tx);
      expect(tx.$queryRaw.mock.calls[0][0].text).toContain('FOR UPDATE');
    },
  );

  it('propagates audit failure to the owning transaction', async () => {
    const tx = {
      coreNumberingSeries: {
        findFirst: jest.fn().mockResolvedValue({ id: 'series-id' }),
        update: jest.fn().mockResolvedValue({}),
      },
      $queryRaw: jest
        .fn()
        .mockResolvedValue([
          { id: 'series-id', prefix: 'INV-', padding: 4, next_value: 7 },
        ]),
    };
    const prisma = { $transaction: jest.fn() };
    const audit = {
      append: jest.fn().mockRejectedValue(new Error('audit failed')),
    };
    const outbox = { enqueue: jest.fn() };
    const service = new NumberingService(
      prisma as never,
      audit as never,
      outbox as never,
    );
    await expect(
      service.allocate(
        {
          companyId: 'company-id',
          docType: 'INVOICE',
          year: 2026,
          actorUserId: 'user-id',
        },
        tx as never,
      ),
    ).rejects.toThrow('audit failed');
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  });

  it('throws PLT.SERIES_MISSING when the series does not exist', async () => {
    const prisma = {
      $transaction: jest.fn(),
    };
    const auditService = { append: jest.fn() };
    const outboxService = { enqueue: jest.fn() };
    const service = new NumberingService(
      prisma as never,
      auditService as never,
      outboxService as never,
    );

    prisma.$transaction.mockImplementation((fn: (tx: unknown) => unknown) => {
      const tx = {
        coreNumberingSeries: {
          findFirst: jest.fn().mockResolvedValue(null),
        },
      };
      return fn(tx);
    });

    await expect(
      service.allocate({
        companyId: 'company-id',
        docType: 'INVOICE',
        year: 2026,
        actorUserId: 'user-id',
      }),
    ).rejects.toMatchObject({
      response: { code: 'PLT.SERIES_MISSING' },
    });
  });
});
