import { HttpStatus, Logger } from '@nestjs/common';
import {
  AtmActionKind,
  AtmProfileMode,
  AtmRunStatus,
  AtmTriggerKind,
  Prisma,
} from '@prisma/client';
import { AUTOMATION_ERROR_CODES } from './automation.constants';
import { AutomationService } from './automation.service';

describe('AutomationService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const profileId = '22222222-2222-2222-2222-222222222222';
  const userId = '33333333-3333-3333-3333-333333333333';

  function profile(overrides: Record<string, unknown> = {}) {
    return {
      id: profileId,
      companyId,
      code: 'OVERDUE_HINT',
      name: 'Relances échues',
      description: null,
      mode: AtmProfileMode.ASSISTED,
      triggerKind: AtmTriggerKind.FINANCE_OVERDUE_OPEN_ITEMS,
      actionKind: AtmActionKind.PREPARE_DUNNING_HINT,
      enabled: true,
      shadowMode: false,
      configJson: {},
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      ...overrides,
    };
  }

  function build() {
    const row = profile();
    const run = {
      id: '44444444-4444-4444-4444-444444444444',
      companyId,
      profileId,
      number: 'ATM-2026-0001',
      status: AtmRunStatus.SUGGESTED,
      triggerRef: null,
      summary: '2 créance(s) AR échue(s)',
      payloadJson: { overdueCount: 2 },
      resultJson: { noMutation: true },
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      reviewedAt: null,
      reviewNote: null,
      createdByUserId: userId,
      profile: { code: row.code, name: row.name },
    };
    const prisma = {
      atmProfile: {
        findMany: jest.fn().mockResolvedValue([row]),
        findFirst: jest.fn().mockResolvedValue(row),
        findUniqueOrThrow: jest.fn().mockResolvedValue(row),
        create: jest.fn().mockResolvedValue(row),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      atmRunLog: {
        findMany: jest.fn().mockResolvedValue([run]),
        findFirst: jest.fn().mockResolvedValue(run),
        findUniqueOrThrow: jest.fn().mockResolvedValue(run),
        create: jest.fn().mockResolvedValue(run),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      finOpenItem: { count: jest.fn().mockResolvedValue(2) },
      ptlPaymentDeclaration: { count: jest.fn().mockResolvedValue(0) },
      salOrder: { count: jest.fn().mockResolvedValue(0) },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          atmProfile: {
            create: jest.fn().mockResolvedValue(row),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            findUniqueOrThrow: jest.fn().mockResolvedValue(row),
          },
          atmRunLog: {
            create: jest.fn().mockResolvedValue(run),
            updateMany: jest.fn().mockResolvedValue({ count: 1 }),
            findUniqueOrThrow: jest.fn().mockResolvedValue({
              ...run,
              status: AtmRunStatus.APPROVED,
              version: 1,
            }),
          },
        }),
      ),
    };
    const outbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const service = new AutomationService(prisma as never, outbox as never);
    return { service, prisma, outbox };
  }

  function runRow(overrides: Record<string, unknown> = {}) {
    return {
      id: '55555555-5555-5555-5555-555555555555',
      companyId,
      profileId,
      number: 'ATM-2026-0001',
      status: AtmRunStatus.SUGGESTED,
      triggerRef: null,
      summary: 'Suggestion',
      payloadJson: {},
      resultJson: { noMutation: true },
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      reviewedAt: null,
      reviewNote: null,
      createdByUserId: null,
      profile: { code: 'OVERDUE_HINT', name: 'Relances échues' },
      ...overrides,
    };
  }

  function persistPrisma(findMany: jest.Mock, transaction: jest.Mock) {
    return {
      atmProfile: { findFirst: jest.fn().mockResolvedValue(profile()) },
      finOpenItem: { count: jest.fn().mockResolvedValue(0) },
      ptlPaymentDeclaration: { count: jest.fn().mockResolvedValue(0) },
      salOrder: { count: jest.fn().mockResolvedValue(0) },
      atmRunLog: { findMany },
      $transaction: transaction,
    };
  }

  it('rejects FULL_AUTO mode', async () => {
    const { service } = build();
    await expect(
      service.createProfile(companyId, {
        code: 'FULL',
        name: 'Bad',
        mode: AtmProfileMode.FULL_AUTO,
        triggerKind: AtmTriggerKind.FINANCE_OVERDUE_OPEN_ITEMS,
        actionKind: AtmActionKind.NOTIFY,
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: { code: AUTOMATION_ERROR_CODES.FULL_AUTO_FORBIDDEN },
    });
  });

  it('runs ASSISTED profile as SUGGESTED without mutations', async () => {
    const { service, outbox } = build();
    const dto = await service.runProfile(companyId, profileId, userId);
    expect(dto.status).toBe(AtmRunStatus.SUGGESTED);
    expect(dto.resultJson.noMutation).toBe(true);
    expect(outbox.enqueue).toHaveBeenCalled();
  });

  it('catalog marks FULL_AUTO as not allowed', () => {
    const { service } = build();
    const cat = service.catalog();
    expect(
      cat.modes.find((m) => m.id === AtmProfileMode.FULL_AUTO)?.allowed,
    ).toBe(false);
    expect(
      cat.triggers.some((t) => t.id === AtmTriggerKind.TAX_TEJ_PACK_PREPARED),
    ).toBe(true);
    expect(
      cat.actions.some((a) => a.id === AtmActionKind.TEJ_IMPORT_HINT),
    ).toBe(true);
  });

  it('suggestFromEvent creates idempotent ASSISTED run (D289)', async () => {
    const tejProfile = profile({
      id: 'tej-profile',
      code: 'TEJ_HINT',
      triggerKind: AtmTriggerKind.TAX_TEJ_PACK_PREPARED,
      actionKind: AtmActionKind.TEJ_IMPORT_HINT,
    });
    const run = {
      id: 'run-tej',
      companyId,
      profileId: 'tej-profile',
      number: 'ATM-2026-0002',
      status: AtmRunStatus.SUGGESTED,
      triggerRef: 'evt:e1',
      summary: 'Lot TEJ 2026-09 prêt',
      payloadJson: { tejExportId: 'tej-1' },
      resultJson: { noMutation: true, source: 'event' },
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      reviewedAt: null,
      reviewNote: null,
      createdByUserId: null,
      profile: { code: 'TEJ_HINT', name: 'TEJ hint' },
    };
    const prisma = {
      atmProfile: {
        findMany: jest.fn().mockResolvedValue([tejProfile]),
        findFirst: jest.fn().mockResolvedValue(tejProfile),
      },
      atmRunLog: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(null) // idempotency miss
          .mockResolvedValueOnce({ id: 'run-tej' }), // idempotency hit
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue(run),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          atmRunLog: {
            create: jest.fn().mockResolvedValue(run),
          },
        }),
      ),
    };
    const outbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const service = new AutomationService(prisma as never, outbox as never);

    const first = await service.suggestFromEvent(companyId, {
      eventType: 'tax.tej.pack_prepared.v1',
      eventId: 'e1',
      aggregateId: 'tej-1',
      payload: {
        tejExportId: 'tej-1',
        periodLabel: '2026-09',
        withholdingCount: 2,
      },
    });
    expect(first.created).toBe(1);
    expect(first.runs[0]?.resultJson.noMutation).toBe(true);
    expect(first.runs[0]?.resultJson.source).toBe('event');

    const second = await service.suggestFromEvent(companyId, {
      eventType: 'tax.tej.pack_prepared.v1',
      eventId: 'e1',
      aggregateId: 'tej-1',
    });
    expect(second.created).toBe(0);
    expect(second.skipped).toBe(1);
  });

  it('suggestFromEvent ignores unknown events', async () => {
    const { service } = build();
    const res = await service.suggestFromEvent(companyId, {
      eventType: 'unknown.event.v1',
      eventId: 'x',
    });
    expect(res).toEqual({ created: 0, skipped: 0, runs: [] });
  });

  it("journalise un profil en échec au lieu de l'ignorer", async () => {
    const tejProfile = profile({
      id: 'tej-profile',
      code: 'TEJ_HINT',
      triggerKind: AtmTriggerKind.TAX_TEJ_PACK_PREPARED,
      actionKind: AtmActionKind.TEJ_IMPORT_HINT,
    });
    const prisma = {
      atmProfile: {
        findMany: jest.fn().mockResolvedValue([tejProfile]),
        findFirst: jest.fn().mockRejectedValue(new Error('boom')),
      },
      atmRunLog: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
    };
    const warn = jest
      .spyOn(Logger.prototype, 'warn')
      .mockImplementation(() => undefined);
    const service = new AutomationService(
      prisma as never,
      { enqueue: jest.fn() } as never,
    );

    const res = await service.suggestFromEvent(companyId, {
      eventType: 'tax.tej.pack_prepared.v1',
      eventId: 'e1',
    });

    expect(res).toEqual({ created: 0, skipped: 1, runs: [] });
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('TEJ_HINT'));
    expect(warn).toHaveBeenCalledWith(expect.stringContaining('boom'));
    warn.mockRestore();
  });

  it('catalog includes SALES_ORDER_CONFIRMED + PRODUCTION_NEED_HINT (D290)', () => {
    const { service } = build();
    const cat = service.catalog();
    expect(
      cat.triggers.some((t) => t.id === AtmTriggerKind.SALES_ORDER_CONFIRMED),
    ).toBe(true);
    expect(
      cat.actions.some((a) => a.id === AtmActionKind.PRODUCTION_NEED_HINT),
    ).toBe(true);
  });

  it('suggestFromEvent creates production need hint (D290)', async () => {
    const prodProfile = profile({
      id: 'prod-profile',
      code: 'PROD_NEED',
      triggerKind: AtmTriggerKind.SALES_ORDER_CONFIRMED,
      actionKind: AtmActionKind.PRODUCTION_NEED_HINT,
    });
    const run = {
      id: 'run-prod',
      companyId,
      profileId: 'prod-profile',
      number: 'ATM-2026-0003',
      status: AtmRunStatus.SUGGESTED,
      triggerRef: 'evt:ord-evt-1',
      summary: 'Besoin production — commande SO-1',
      payloadJson: { orderId: 'ord-1', orderNumber: 'SO-1' },
      resultJson: { noMutation: true, source: 'event' },
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      reviewedAt: null,
      reviewNote: null,
      createdByUserId: null,
      profile: { code: 'PROD_NEED', name: 'Prod need' },
    };
    const prisma = {
      atmProfile: {
        findMany: jest.fn().mockResolvedValue([prodProfile]),
        findFirst: jest.fn().mockResolvedValue(prodProfile),
      },
      atmRunLog: {
        findFirst: jest
          .fn()
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce({ id: 'run-prod' }),
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn().mockResolvedValue(run),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          atmRunLog: {
            create: jest.fn().mockResolvedValue(run),
          },
        }),
      ),
    };
    const outbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const service = new AutomationService(prisma as never, outbox as never);

    const first = await service.suggestFromEvent(companyId, {
      eventType: 'sales.order.confirmed.v1',
      eventId: 'ord-evt-1',
      aggregateId: 'ord-1',
      payload: { orderId: 'ord-1', orderNumber: 'SO-1' },
    });
    expect(first.created).toBe(1);
    expect(first.runs[0]?.summary).toContain('SO-1');
    expect(first.runs[0]?.resultJson.noMutation).toBe(true);
  });

  it('numbers past 9999 with a numeric max (no lexicographic collision)', async () => {
    const year = new Date().getUTCFullYear();
    const created: string[] = [];
    const transaction = jest.fn(
      async (fn: (tx: unknown) => Promise<unknown>): Promise<unknown> =>
        fn({
          atmRunLog: {
            create: jest.fn().mockImplementation(async ({ data }) => {
              created.push(data.number);
              return { ...runRow(), number: data.number };
            }),
          },
        }),
    );
    const findMany = jest
      .fn()
      .mockResolvedValue([
        { number: `ATM-${year}-9999` },
        { number: `ATM-${year}-10000` },
      ]);
    const prisma = persistPrisma(findMany, transaction);
    const service = new AutomationService(
      prisma as never,
      { enqueue: jest.fn() } as never,
    );

    await service.runProfile(companyId, profileId, userId);
    expect(created).toEqual([`ATM-${year}-10001`]);
  });

  it('retries once when a concurrent run grabbed the number (P2002)', async () => {
    const year = new Date().getUTCFullYear();
    const conflict = new Prisma.PrismaClientKnownRequestError(
      'Unique constraint failed on the fields: (`company_id`,`number`)',
      { code: 'P2002', clientVersion: 'test' },
    );
    const created: string[] = [];
    const transaction = jest
      .fn()
      .mockRejectedValueOnce(conflict)
      .mockImplementationOnce(
        async (fn: (tx: unknown) => Promise<unknown>): Promise<unknown> =>
          fn({
            atmRunLog: {
              create: jest.fn().mockImplementation(async ({ data }) => {
                created.push(data.number);
                return { ...runRow(), number: data.number };
              }),
            },
          }),
      );
    const findMany = jest
      .fn()
      .mockResolvedValueOnce([{ number: `ATM-${year}-0001` }])
      .mockResolvedValueOnce([
        { number: `ATM-${year}-0001` },
        { number: `ATM-${year}-0002` },
      ]);
    const prisma = persistPrisma(findMany, transaction);
    const service = new AutomationService(
      prisma as never,
      { enqueue: jest.fn() } as never,
    );

    await service.runProfile(companyId, profileId, userId);
    expect(transaction).toHaveBeenCalledTimes(2);
    expect(created).toEqual([`ATM-${year}-0003`]);
  });

  it('refuses to review a suggestion older than the TTL', async () => {
    const stale = runRow({
      createdAt: new Date(Date.now() - 40 * 24 * 60 * 60 * 1000),
    });
    const prisma = {
      atmRunLog: { findFirst: jest.fn().mockResolvedValue(stale) },
    };
    const service = new AutomationService(
      prisma as never,
      { enqueue: jest.fn() } as never,
    );

    await expect(
      service.approveRun(companyId, stale.id, userId, { version: 0 }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: AUTOMATION_ERROR_CODES.INVALID_STATUS },
    });
  });

  it('still reviews a recent suggestion', async () => {
    const { service } = build();
    const dto = await service.approveRun(companyId, profileId, userId, {
      version: 0,
    });
    expect(dto.status).toBe(AtmRunStatus.APPROVED);
  });
});
