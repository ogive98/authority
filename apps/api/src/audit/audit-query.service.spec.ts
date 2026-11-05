import type { PrismaService } from '../prisma/prisma.service';
import { AuditQueryService } from './audit-query.service';

const companyId = '11111111-1111-4111-8111-111111111111';
const actorId = '22222222-2222-4222-8222-222222222222';
const at = new Date('2026-11-05T08:30:00.000Z');

function event(overrides: Record<string, unknown> = {}) {
  return {
    id: 'evt-1',
    companyId,
    siteId: null,
    actorUserId: actorId,
    action: 'cash.collection.create',
    entityType: 'cash_collection',
    entityId: null,
    beforeJson: null,
    afterJson: null,
    ip: '10.0.0.4',
    device: 'desktop',
    correlationId: 'corr-1',
    mode: 'ONLINE',
    occurredAt: at,
    ...overrides,
  };
}

function setup() {
  const prisma = {
    audEvent: { findMany: jest.fn().mockResolvedValue([]) },
    iamUser: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const service = new AuditQueryService(prisma as unknown as PrismaService);
  return { prisma, service };
}

describe('AuditQueryService.list', () => {
  it('filters by action prefix, entity, actor and period', async () => {
    const { prisma, service } = setup();

    await service.list(companyId, {
      action: 'cash.',
      entityType: 'cash_close',
      actorUserId: actorId,
      from: '2026-11-01T00:00:00.000Z',
      to: '2026-11-30T23:59:59.000Z',
    });

    const call = prisma.audEvent.findMany.mock.calls[0][0];
    expect(call.where).toEqual({
      companyId,
      action: { startsWith: 'cash.' },
      entityType: 'cash_close',
      actorUserId: actorId,
      occurredAt: {
        gte: new Date('2026-11-01T00:00:00.000Z'),
        lte: new Date('2026-11-30T23:59:59.000Z'),
      },
    });
  });

  it('joins actor names and exposes a cursor', async () => {
    const { prisma, service } = setup();
    prisma.audEvent.findMany.mockResolvedValue([
      event({ id: 'evt-1' }),
      event({ id: 'evt-2' }),
      event({ id: 'evt-3' }),
    ]);
    prisma.iamUser.findMany.mockResolvedValue([
      { id: actorId, displayName: 'Sami' },
    ]);

    const page = await service.list(companyId, { take: 2 });

    expect(prisma.audEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 3 }),
    );
    expect(page.events).toHaveLength(2);
    expect(page.events[0]).toMatchObject({
      action: 'cash.collection.create',
      actorName: 'Sami',
      occurredAt: at.toISOString(),
    });
    expect(page.nextCursor).toBe('evt-2');
  });

  it('passes the cursor through to Prisma', async () => {
    const { prisma, service } = setup();

    await service.list(companyId, { cursor: 'evt-9', take: 10 });

    expect(prisma.audEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        cursor: { id: 'evt-9' },
        skip: 1,
        take: 11,
      }),
    );
  });
});

describe('AuditQueryService.exportCsv', () => {
  it('writes a BOM header and escapes separators and quotes', async () => {
    const { prisma, service } = setup();
    prisma.audEvent.findMany.mockResolvedValue([
      event({
        action: 'identity.user.update',
        device: 'poste; "compta"',
        correlationId: null,
      }),
    ]);
    prisma.iamUser.findMany.mockResolvedValue([
      { id: actorId, displayName: 'Sami' },
    ]);

    const csv = await service.exportCsv(companyId, {});

    expect(csv.startsWith('\uFEFFoccurred_at;action;')).toBe(true);
    expect(csv).toContain('"poste; ""compta"""');
    expect(csv).toContain(actorId);
    expect(csv.endsWith('\r\n')).toBe(true);
    expect(prisma.audEvent.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 5000 }),
    );
  });
});
