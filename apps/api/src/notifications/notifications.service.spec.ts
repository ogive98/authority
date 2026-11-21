import { NotificationsService } from './notifications.service';

describe('NotificationsService', () => {
  const companyId = 'company-demo';

  function build(
    prisma: Record<string, unknown>,
    expertise?: { getSlot: jest.Mock },
  ) {
    return new NotificationsService(
      prisma as never,
      (expertise ?? {
        getSlot: jest
          .fn()
          .mockResolvedValueOnce({
            key: 'tax.ras',
            status: 'PENDING_EXPERT',
          })
          .mockResolvedValueOnce({
            key: 'tax.tej',
            status: 'VALIDATED',
            valueSummary: 'ok',
          }),
      }) as never,
    );
  }

  it('lists empty inbox without inventing alerts', async () => {
    const prisma = {
      coreInAppNotification: {
        findMany: jest.fn().mockResolvedValue([]),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const svc = build(prisma);
    const res = await svc.list(companyId);
    expect(res.items).toEqual([]);
    expect(res.unreadCount).toBe(0);
  });

  it('sync upserts portal declaration + RAS pending once', async () => {
    const created: unknown[] = [];
    const prisma = {
      ptlPaymentDeclaration: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'decl-1',
            number: 'PD-001',
            amount: 100,
            currency: 'TND',
            customerId: 'cus-1',
            createdAt: new Date(),
          },
        ]),
      },
      finPromiseToPay: { findMany: jest.fn().mockResolvedValue([]) },
      finDunningDraft: { findMany: jest.fn().mockResolvedValue([]) },
      thuSignal: { findMany: jest.fn().mockResolvedValue([]) },
      atmRunLog: { findMany: jest.fn().mockResolvedValue([]) },
      waInboundMessage: { findMany: jest.fn().mockResolvedValue([]) },
      finOpenItem: { findMany: jest.fn().mockResolvedValue([]) },
      finApBill: { findMany: jest.fn().mockResolvedValue([]) },
      finPaymentInstrument: { findMany: jest.fn().mockResolvedValue([]) },
      mntAsset: { findMany: jest.fn().mockResolvedValue([]) },
      cusCustomer: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'cus-1',
            code: 'C-001',
            party: { displayName: 'Fromagerie Demo' },
          },
        ]),
      },
      coreInAppNotification: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockImplementation(({ data }) => {
          created.push(...data);
          return Promise.resolve({ count: data.length });
        }),
        count: jest.fn().mockResolvedValue(0),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      },
    };
    const svc = build(prisma);
    const res = await svc.sync(companyId);
    expect(res.upserted).toBe(2);
    expect(res.reconciled).toBe(0);
    expect(created).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          dedupeKey: 'ptl_decl:decl-1',
          source: 'PORTAL_PAYMENT_DECL',
          body: expect.stringContaining('C-001'),
        }),
        expect.objectContaining({
          dedupeKey: `ras_pending:${companyId}`,
          source: 'RAS_PENDING',
        }),
      ]),
    );
  });

  it('sync reconciles stale unread when source cleared (D248)', async () => {
    const prisma = {
      ptlPaymentDeclaration: { findMany: jest.fn().mockResolvedValue([]) },
      finPromiseToPay: { findMany: jest.fn().mockResolvedValue([]) },
      finDunningDraft: { findMany: jest.fn().mockResolvedValue([]) },
      thuSignal: { findMany: jest.fn().mockResolvedValue([]) },
      atmRunLog: { findMany: jest.fn().mockResolvedValue([]) },
      waInboundMessage: { findMany: jest.fn().mockResolvedValue([]) },
      finOpenItem: { findMany: jest.fn().mockResolvedValue([]) },
      finApBill: { findMany: jest.fn().mockResolvedValue([]) },
      finPaymentInstrument: { findMany: jest.fn().mockResolvedValue([]) },
      mntAsset: { findMany: jest.fn().mockResolvedValue([]) },
      cusCustomer: { findMany: jest.fn().mockResolvedValue([]) },
      coreInAppNotification: {
        createMany: jest
          .fn()
          .mockImplementation(({ data }) =>
            Promise.resolve({ count: data.length }),
          ),
        // 1) known rows by dedupeKey, 2) unread rows to reconcile, 3) list()
        findMany: jest
          .fn()
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([
            { id: 'stale-1', dedupeKey: 'ptl_decl:gone' },
            { id: 'keep-ras', dedupeKey: `ras_pending:${companyId}` },
          ])
          .mockResolvedValueOnce([]),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(1),
      },
    };
    const svc = build(prisma, {
      getSlot: jest
        .fn()
        .mockResolvedValueOnce({
          key: 'tax.ras',
          status: 'PENDING_EXPERT',
        })
        .mockResolvedValueOnce({
          key: 'tax.tej',
          status: 'VALIDATED',
          valueSummary: 'ok',
        }),
    });
    const res = await svc.sync(companyId);
    expect(res.reconciled).toBe(1);
    expect(prisma.coreInAppNotification.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { in: ['stale-1'] },
        }),
      }),
    );
  });

  it('sync materializes due-date alerts (AR, AP, instrument, maintenance)', async () => {
    const created: Array<Record<string, unknown>> = [];
    const yesterday = new Date(Date.now() - 86_400_000);
    const inTwoDays = new Date(Date.now() + 2 * 86_400_000);
    const prisma = {
      ptlPaymentDeclaration: { findMany: jest.fn().mockResolvedValue([]) },
      finPromiseToPay: { findMany: jest.fn().mockResolvedValue([]) },
      finDunningDraft: { findMany: jest.fn().mockResolvedValue([]) },
      thuSignal: { findMany: jest.fn().mockResolvedValue([]) },
      atmRunLog: { findMany: jest.fn().mockResolvedValue([]) },
      waInboundMessage: { findMany: jest.fn().mockResolvedValue([]) },
      finOpenItem: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'oi-1',
            number: 'OI-001',
            customerId: 'cus-1',
            amountOpen: 120.5,
            currency: 'TND',
            dueDate: yesterday,
            invoiceId: 'inv-1',
          },
        ]),
      },
      finApBill: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'ap-1',
            number: 'AP-001',
            vendorName: 'Laiterie Nord',
            amountTotal: 80,
            currency: 'TND',
            dueDate: inTwoDays,
          },
        ]),
      },
      finPaymentInstrument: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'ins-1',
            type: 'CHEQUE',
            number: 'CHQ-9',
            bankName: 'BIAT',
            amount: 500,
            dueDate: inTwoDays,
            payment: { currency: 'TND' },
          },
        ]),
      },
      mntAsset: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'asset-1',
            code: 'CH-01',
            label: 'Chambre froide',
            nextPreventiveAt: yesterday,
          },
        ]),
      },
      cusCustomer: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'cus-1', code: 'C-001', party: { legalName: 'Client Demo' } },
          ]),
      },
      coreInAppNotification: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([])
          .mockResolvedValueOnce([]),
        createMany: jest.fn().mockImplementation(({ data }) => {
          created.push(...data);
          return Promise.resolve({ count: data.length });
        }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const svc = build(prisma, {
      getSlot: jest
        .fn()
        .mockResolvedValue({ status: 'VALIDATED', valueSummary: 'ok' }),
    });
    const res = await svc.sync(companyId);
    expect(res.upserted).toBe(4);
    expect(created).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          dedupeKey: 'ar_due:oi-1',
          source: 'AR_DUE',
          priority: 'p1',
          title: 'Créance OI-001 en retard',
        }),
        expect.objectContaining({
          dedupeKey: 'ap_due:ap-1',
          source: 'AP_DUE',
          priority: 'p2',
        }),
        expect.objectContaining({
          dedupeKey: 'instrument_due:ins-1',
          source: 'INSTRUMENT_DUE',
          body: expect.stringContaining('Chèque · BIAT'),
        }),
        expect.objectContaining({
          dedupeKey: 'maint_due:asset-1',
          source: 'MAINT_DUE',
          priority: 'p1',
        }),
      ]),
    );
  });

  it('sync coalesces repeated polls inside the window (Lot E)', async () => {
    const prisma = {
      ptlPaymentDeclaration: { findMany: jest.fn().mockResolvedValue([]) },
      finPromiseToPay: { findMany: jest.fn().mockResolvedValue([]) },
      finDunningDraft: { findMany: jest.fn().mockResolvedValue([]) },
      thuSignal: { findMany: jest.fn().mockResolvedValue([]) },
      atmRunLog: { findMany: jest.fn().mockResolvedValue([]) },
      waInboundMessage: { findMany: jest.fn().mockResolvedValue([]) },
      finOpenItem: { findMany: jest.fn().mockResolvedValue([]) },
      finApBill: { findMany: jest.fn().mockResolvedValue([]) },
      finPaymentInstrument: { findMany: jest.fn().mockResolvedValue([]) },
      mntAsset: { findMany: jest.fn().mockResolvedValue([]) },
      cusCustomer: { findMany: jest.fn().mockResolvedValue([]) },
      coreInAppNotification: {
        findMany: jest.fn().mockResolvedValue([]),
        createMany: jest.fn().mockResolvedValue({ count: 0 }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        count: jest.fn().mockResolvedValue(0),
      },
    };
    const svc = build(prisma, {
      getSlot: jest
        .fn()
        .mockResolvedValue({ status: 'VALIDATED', valueSummary: 'ok' }),
    });
    const [first, second] = await Promise.all([
      svc.sync(companyId),
      svc.sync(companyId),
    ]);
    expect(first).toBe(second);
    expect(prisma.finPromiseToPay.findMany).toHaveBeenCalledTimes(1);
    expect(prisma.finOpenItem.findMany).toHaveBeenCalledTimes(1);
  });

  it('markRead sets readAt', async () => {
    const prisma = {
      coreInAppNotification: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'n1',
          companyId,
          source: 'RAS_PENDING',
          sourceRefId: null,
          type: 'system',
          priority: 'p3',
          title: 'RAS',
          body: 'pending',
          href: '/settings#expertise',
          readAt: null,
          createdAt: new Date('2026-09-14T10:00:00.000Z'),
        }),
        update: jest.fn().mockResolvedValue({
          id: 'n1',
          companyId,
          source: 'RAS_PENDING',
          sourceRefId: null,
          type: 'system',
          priority: 'p3',
          title: 'RAS',
          body: 'pending',
          href: '/settings#expertise',
          readAt: new Date('2026-09-14T11:00:00.000Z'),
          createdAt: new Date('2026-09-14T10:00:00.000Z'),
        }),
      },
    };
    const svc = build(prisma);
    const item = await svc.markRead(companyId, 'n1');
    expect(item?.read).toBe(true);
  });
});
