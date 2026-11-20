import {
  clampOutboxBatchSize,
  resolveOutboxBatchSize,
  OutboxPublisherService,
} from './outbox-publisher.service';

describe('resolveOutboxBatchSize', () => {
  it('defaults to 100', () => {
    expect(resolveOutboxBatchSize(undefined)).toBe(100);
  });

  it('clamps to 1–200', () => {
    expect(resolveOutboxBatchSize('0')).toBe(1);
    expect(resolveOutboxBatchSize('500')).toBe(200);
    expect(resolveOutboxBatchSize('50')).toBe(50);
    expect(clampOutboxBatchSize(75)).toBe(75);
  });
});

describe('OutboxPublisherService', () => {
  it('publishes the claimed batch in one pipeline and marks rows published', async () => {
    const row = {
      id: '11111111-1111-1111-1111-111111111111',
      companyId: '22222222-2222-2222-2222-222222222222',
      aggregateType: 'thunder_test',
      aggregateId: '22222222-2222-2222-2222-222222222222',
      eventType: 'thunder.test.event.v1',
      eventVersion: 1,
      payloadJson: { source: 'thunder', payload: { ok: true } },
      headers: null,
      createdAt: new Date('2026-09-05T00:00:00.000Z'),
      publishedAt: null,
      publishAttempts: 0,
    };

    type UpdateManyArg = {
      where: { id: { in: string[] } };
      data: { publishedAt: Date; publishAttempts: { increment: number } };
    };
    let lastUpdateMany: UpdateManyArg | undefined;
    const updateMany = jest.fn((arg: UpdateManyArg) => {
      lastUpdateMany = arg;
      return Promise.resolve({ count: 1 });
    });
    const queryRaw = jest.fn().mockResolvedValue([row]);
    const prisma = {
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<number>) =>
        fn({
          $queryRaw: queryRaw,
          coreOutbox: { updateMany },
        }),
      ),
    };
    const xadd = jest.fn();
    const exec = jest.fn().mockResolvedValue([[null, '1-0']]);
    const pipeline = jest.fn().mockReturnValue({ xadd, exec });
    const redis = {
      createBullConnection: jest.fn().mockReturnValue({
        pipeline,
        disconnect: jest.fn(),
      }),
    };
    const outboxDlq = { record: jest.fn() };

    const service = new OutboxPublisherService(
      prisma as never,
      redis as never,
      outboxDlq as never,
    );

    const published = await service.publishDue(10);
    expect(published).toBe(1);
    expect(prisma.$transaction).toHaveBeenCalled();
    expect(queryRaw).toHaveBeenCalled();
    expect(pipeline).toHaveBeenCalledTimes(1);
    expect(xadd).toHaveBeenCalledTimes(1);
    expect(xadd).toHaveBeenCalledWith(
      expect.any(String),
      '*',
      'data',
      expect.any(String),
    );
    expect(exec).toHaveBeenCalledTimes(1);
    expect(updateMany).toHaveBeenCalledTimes(1);
    expect(lastUpdateMany).toBeDefined();
    expect(lastUpdateMany!.where).toEqual({ id: { in: [row.id] } });
    expect(lastUpdateMany!.data.publishedAt).toBeInstanceOf(Date);
    expect(lastUpdateMany!.data.publishAttempts).toEqual({ increment: 1 });
  });

  it('increments publishAttempts when XADD fails under max', async () => {
    const row = {
      id: '11111111-1111-1111-1111-111111111111',
      companyId: null,
      aggregateType: 'thunder_test',
      aggregateId: '22222222-2222-2222-2222-222222222222',
      eventType: 'thunder.test.event.v1',
      eventVersion: 1,
      payloadJson: {},
      headers: null,
      createdAt: new Date(),
      publishedAt: null,
      publishAttempts: 0,
    };

    const update = jest.fn().mockResolvedValue({});
    const updateMany = jest.fn();
    const prisma = {
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<number>) =>
        fn({
          $queryRaw: jest.fn().mockResolvedValue([row]),
          coreOutbox: { update, updateMany, delete: jest.fn() },
        }),
      ),
    };
    const pipeline = jest.fn().mockReturnValue({
      xadd: jest.fn(),
      exec: jest.fn().mockResolvedValue([[new Error('redis down'), null]]),
    });
    const redis = {
      createBullConnection: jest.fn().mockReturnValue({
        pipeline,
        disconnect: jest.fn(),
      }),
    };
    const outboxDlq = { record: jest.fn() };

    const service = new OutboxPublisherService(
      prisma as never,
      redis as never,
      outboxDlq as never,
    );
    const published = await service.publishDue(5);
    expect(published).toBe(0);
    expect(updateMany).not.toHaveBeenCalled();
    expect(update).toHaveBeenCalledWith({
      where: { id: row.id },
      data: { publishAttempts: 1 },
    });
    expect(outboxDlq.record).not.toHaveBeenCalled();
  });
});
