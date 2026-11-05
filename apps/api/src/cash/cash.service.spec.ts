import { Prisma } from '@prisma/client';
import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import type { AuditService } from '../audit/audit.service';
import type { PrismaService } from '../prisma/prisma.service';
import { CashService } from './cash.service';

const companyId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const driverId = '33333333-3333-4333-8333-333333333333';
const collectionId = '44444444-4444-4444-8444-444444444444';
const closeId = '55555555-5555-4555-8555-555555555555';
const at = new Date('2026-11-05T09:00:00.000Z');

function collection(overrides: Record<string, unknown> = {}) {
  return {
    id: collectionId,
    companyId,
    number: 'ENC-2026-0001',
    driverId,
    amount: new Prisma.Decimal(150),
    collectedAt: at,
    status: 'DRAFT',
    createdAt: at,
    updatedAt: at,
    ...overrides,
  };
}

function close(overrides: Record<string, unknown> = {}) {
  return {
    id: closeId,
    companyId,
    number: 'CLO-2026-0001',
    cashierId: userId,
    expectedAmt: new Prisma.Decimal(100),
    actualAmt: new Prisma.Decimal(100),
    variance: new Prisma.Decimal(0),
    closedAt: at,
    status: 'CLOSED',
    createdAt: at,
    ...overrides,
  };
}

function setup() {
  const tx = {
    cshCollection: {
      count: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
    cshClose: {
      count: jest.fn(),
      create: jest.fn(),
      findFirst: jest.fn(),
      update: jest.fn(),
    },
  };
  const prisma = {
    $transaction: jest.fn(),
    cshCollection: { findMany: jest.fn().mockResolvedValue([]) },
    cshClose: { findMany: jest.fn().mockResolvedValue([]) },
    hrEmployee: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    iamUser: { findMany: jest.fn().mockResolvedValue([]) },
  };
  prisma.$transaction.mockImplementation((cb: (client: typeof tx) => unknown) =>
    cb(tx),
  );
  const audit = { append: jest.fn().mockResolvedValue(undefined) };
  const service = new CashService(
    prisma as unknown as PrismaService,
    audit as unknown as AuditService,
  );
  return { prisma, tx, audit, service };
}

describe('CashService collections', () => {
  it('numbers the collection per year and appends an audit entry', async () => {
    const { prisma, tx, audit, service } = setup();
    prisma.hrEmployee.findFirst.mockResolvedValue({ id: driverId });
    tx.cshCollection.count.mockResolvedValue(0);
    tx.cshCollection.create.mockResolvedValue(collection());

    const view = await service.createCollection(companyId, userId, {
      driverId,
      amount: 150,
      collectedAt: at.toISOString(),
    });

    expect(tx.cshCollection.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId,
        number: 'ENC-2026-0001',
        driverId,
      }),
    });
    expect(audit.append).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        companyId,
        actorUserId: userId,
        action: 'cash.collection.create',
        entityId: collectionId,
      }),
    );
    expect(view).toMatchObject({
      id: collectionId,
      number: 'ENC-2026-0001',
      amount: '150',
      status: 'DRAFT',
    });
  });

  it('rejects a driver outside the company', async () => {
    const { prisma, service } = setup();
    prisma.hrEmployee.findFirst.mockResolvedValue(null);

    await expect(
      service.createCollection(companyId, userId, { driverId, amount: 10 }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('confirms once and stays idempotent afterwards', async () => {
    const { prisma, tx, audit, service } = setup();
    tx.cshCollection.findFirst.mockResolvedValue(collection());
    tx.cshCollection.update.mockResolvedValue(
      collection({ status: 'CONFIRMED' }),
    );
    prisma.hrEmployee.findMany.mockResolvedValue([
      { id: driverId, displayName: 'Ali' },
    ]);

    const confirmed = await service.confirmCollection(
      companyId,
      userId,
      collectionId,
    );
    expect(confirmed.status).toBe('CONFIRMED');
    expect(audit.append).toHaveBeenCalledTimes(1);

    tx.cshCollection.findFirst.mockResolvedValue(
      collection({ status: 'CONFIRMED' }),
    );
    await service.confirmCollection(companyId, userId, collectionId);
    expect(tx.cshCollection.update).toHaveBeenCalledTimes(1);
    expect(audit.append).toHaveBeenCalledTimes(1);
  });

  it('raises when the collection is unknown', async () => {
    const { tx, service } = setup();
    tx.cshCollection.findFirst.mockResolvedValue(null);

    await expect(
      service.confirmCollection(companyId, userId, collectionId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('CashService closes and variances', () => {
  it('closes without approval when expected matches actual', async () => {
    const { tx, audit, service } = setup();
    tx.cshClose.count.mockResolvedValue(0);
    tx.cshClose.create.mockResolvedValue(close());

    const view = await service.createClose(companyId, userId, {
      expectedAmt: 100,
      actualAmt: 100,
      closedAt: at.toISOString(),
    });

    expect(tx.cshClose.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        number: 'CLO-2026-0001',
        cashierId: userId,
        variance: expect.any(Prisma.Decimal),
        status: 'CLOSED',
      }),
    });
    const data = tx.cshClose.create.mock.calls[0][0].data;
    expect(data.variance.toString()).toBe('0');
    expect(audit.append).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: 'cash.close.create' }),
    );
    expect(view.variance).toBe('0');
  });

  it('flags a non-zero variance for approval', async () => {
    const { tx, service } = setup();
    tx.cshClose.count.mockResolvedValue(3);
    tx.cshClose.create.mockResolvedValue(
      close({
        number: 'CLO-2026-0004',
        actualAmt: new Prisma.Decimal(95),
        variance: new Prisma.Decimal(-5),
        status: 'PENDING_APPROVAL',
      }),
    );

    const view = await service.createClose(companyId, userId, {
      expectedAmt: 100,
      actualAmt: 95,
      closedAt: at.toISOString(),
    });

    const data = tx.cshClose.create.mock.calls[0][0].data;
    expect(data.number).toBe('CLO-2026-0004');
    expect(data.variance.toString()).toBe('-5');
    expect(data.status).toBe('PENDING_APPROVAL');
    expect(view.status).toBe('PENDING_APPROVAL');
  });

  it('only lists closes whose variance is non-zero', async () => {
    const { prisma, service } = setup();
    prisma.cshClose.findMany.mockResolvedValue([]);
    prisma.iamUser.findMany.mockResolvedValue([]);

    await service.listVariances(companyId, {});

    expect(prisma.cshClose.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId,
          variance: { not: expect.any(Prisma.Decimal) },
        }),
      }),
    );
  });

  it('approves a pending variance and refuses a closed one', async () => {
    const { prisma, tx, audit, service } = setup();
    tx.cshClose.findFirst.mockResolvedValue(
      close({ status: 'PENDING_APPROVAL' }),
    );
    tx.cshClose.update.mockResolvedValue(close({ status: 'APPROVED' }));
    prisma.iamUser.findMany.mockResolvedValue([]);

    const approved = await service.approveClose(companyId, userId, closeId);
    expect(approved.status).toBe('APPROVED');
    expect(audit.append).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({ action: 'cash.close.approve' }),
    );

    tx.cshClose.findFirst.mockResolvedValue(close({ status: 'CLOSED' }));
    await expect(
      service.approveClose(companyId, userId, closeId),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('rejects an unknown close', async () => {
    const { tx, service } = setup();
    tx.cshClose.findFirst.mockResolvedValue(null);

    await expect(
      service.approveClose(companyId, userId, closeId),
    ).rejects.toBeInstanceOf(NotFoundException);
  });
});

describe('CashService paging', () => {
  it('returns a cursor when a page is full', async () => {
    const { prisma, service } = setup();
    const rows = [
      collection({ id: 'a' }),
      collection({ id: 'b' }),
      collection({ id: 'c' }),
    ];
    prisma.cshCollection.findMany.mockResolvedValue(rows);
    prisma.hrEmployee.findMany.mockResolvedValue([]);

    const page = await service.listCollections(companyId, { take: 2 });

    expect(page.items.map((item) => item.id)).toEqual(['a', 'b']);
    expect(page.nextCursor).toBe('b');
    expect(prisma.cshCollection.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ take: 3 }),
    );
  });
});
