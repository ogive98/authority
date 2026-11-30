import { HttpStatus } from '@nestjs/common';
import { HrContractStatus, Prisma } from '@prisma/client';
import { HR_ERROR_CODES } from './hr.constants';
import { BulletinService } from './bulletin.service';

const companyId = '11111111-1111-1111-1111-111111111111';

function contractRow(id: string, employeeName: string) {
  return {
    id,
    companyId,
    employeeId: `employee-${id}`,
    number: `CTR-${id}`,
    status: HrContractStatus.ACTIVE,
    startDate: new Date('2025-01-01'),
    endDate: null,
    wageBase: new Prisma.Decimal('1000'),
    deletedAt: null,
    employee: { displayName: employeeName, matricule: `E-${id}` },
  };
}

function bulletinRow(id: string, contractId: string) {
  return {
    id,
    companyId,
    periodYm: '2026-11',
    employeeId: `employee-${contractId}`,
    contractId,
    number: `BUL-2026-11-0001`,
    wageBase: new Prisma.Decimal('1000'),
    cnssEmployeeAmount: new Prisma.Decimal('91.7'),
    cnssEmployerAmount: new Prisma.Decimal('160'),
    irppMonthly: new Prisma.Decimal('50'),
    netPay: new Prisma.Decimal('858.3'),
    advanceDeduction: new Prisma.Decimal('0'),
    netPaid: new Prisma.Decimal('858.3'),
    cnssSnapshotId: null,
    irppSnapshotId: null,
    pdfDocumentId: null,
    currency: 'TND',
    version: 0,
    createdAt: new Date('2026-11-01T10:00:00.000Z'),
    updatedAt: new Date('2026-11-01T10:00:00.000Z'),
    employee: { displayName: 'Amine Ben Ali', matricule: 'E-c1' },
    contract: { number: 'CTR-c1' },
  };
}

function build() {
  const tx = {
    hrBulletin: { create: jest.fn(), update: jest.fn() },
  };
  const prisma = {
    hrContract: { findMany: jest.fn(), findFirst: jest.fn() },
    hrBulletin: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn().mockResolvedValue(null),
      count: jest.fn().mockResolvedValue(0),
    },
    hrCnssSnapshot: { findFirst: jest.fn() },
    hrIrppSnapshot: { findFirst: jest.fn() },
    $transaction: jest.fn(async (cb: (client: typeof tx) => Promise<unknown>) =>
      cb(tx),
    ),
  };
  const outbox = { enqueue: jest.fn() };
  const advances = {
    applyToBulletin: jest.fn().mockResolvedValue({ amount: 0 }),
  };
  const service = new BulletinService(
    prisma as never,
    outbox as never,
    advances as never,
  );
  return { service, prisma, tx, outbox, advances };
}

function snapshotsFor(
  prisma: ReturnType<typeof build>['prisma'],
  readyIds: string[],
) {
  prisma.hrCnssSnapshot.findFirst.mockImplementation(
    ({ where }: { where: { contractId: string } }) =>
      Promise.resolve(
        readyIds.includes(where.contractId)
          ? {
              id: `cnss-${where.contractId}`,
              wageBase: new Prisma.Decimal('1000'),
              employeeAmount: new Prisma.Decimal('91.7'),
              employerAmount: new Prisma.Decimal('160'),
            }
          : null,
      ),
  );
  prisma.hrIrppSnapshot.findFirst.mockImplementation(
    ({ where }: { where: { contractId: string } }) =>
      Promise.resolve(
        readyIds.includes(where.contractId)
          ? {
              id: `irpp-${where.contractId}`,
              monthlyIrpp: new Prisma.Decimal('50'),
            }
          : null,
      ),
  );
}

describe('BulletinService campaign (P2)', () => {
  it('rejects a period that is not YYYY-MM', async () => {
    const { service } = build();
    await expect(
      service.campaignPreview(companyId, '2026-13'),
    ).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: expect.objectContaining({
        code: HR_ERROR_CODES.BULLETIN_INVALID_PERIOD,
      }),
    });
  });

  it('classifies contracts READY / EXISTS / PENDING and totals net pay', async () => {
    const { service, prisma } = build();
    prisma.hrContract.findMany.mockResolvedValue([
      contractRow('c1', 'Amine'),
      contractRow('c2', 'Sarra'),
      contractRow('c3', 'Karim'),
    ]);
    prisma.hrBulletin.findMany.mockResolvedValue([
      { id: 'b3', contractId: 'c3' },
    ]);
    prisma.hrContract.findFirst.mockImplementation(
      ({ where }: { where: { id: string } }) =>
        Promise.resolve(contractRow(where.id, 'X')),
    );
    snapshotsFor(prisma, ['c1', 'c3']);

    const preview = await service.campaignPreview(companyId, '2026-11');

    const byContract = new Map(
      preview.items.map((item) => [item.contractId, item]),
    );
    expect(byContract.get('c1')?.status).toBe('READY');
    expect(byContract.get('c2')?.status).toBe('PENDING');
    expect(byContract.get('c2')?.pending).toEqual([
      'cnss.snapshot',
      'irpp.snapshot',
    ]);
    expect(byContract.get('c3')?.status).toBe('EXISTS');
    expect(byContract.get('c3')?.bulletinId).toBe('b3');
    expect(preview.summary).toEqual({
      ready: 1,
      exists: 1,
      pending: 1,
      netTotalReady: 858.3,
    });
  });

  it('only filters on requested employees', async () => {
    const { service, prisma } = build();
    prisma.hrContract.findMany.mockResolvedValue([]);

    await service.campaignPreview(companyId, '2026-11', ['employee-c1']);

    expect(prisma.hrContract.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          employeeId: { in: ['employee-c1'] },
        }),
      }),
    );
  });

  it('creates READY bulletins and skips EXISTS and PENDING', async () => {
    const { service, prisma, tx } = build();
    prisma.hrContract.findMany.mockResolvedValue([
      contractRow('c1', 'Amine'),
      contractRow('c2', 'Sarra'),
      contractRow('c3', 'Karim'),
    ]);
    prisma.hrBulletin.findMany.mockResolvedValue([
      { id: 'b3', contractId: 'c3' },
    ]);
    prisma.hrContract.findFirst.mockImplementation(
      ({ where }: { where: { id: string } }) =>
        Promise.resolve(contractRow(where.id, 'X')),
    );
    snapshotsFor(prisma, ['c1', 'c3']);
    tx.hrBulletin.create.mockResolvedValue(bulletinRow('b1', 'c1'));

    const run = await service.campaignRun(companyId, '2026-11');

    expect(run.created).toHaveLength(1);
    expect(run.created[0].id).toBe('b1');
    expect(run.skipped).toEqual([
      expect.objectContaining({ contractId: 'c2', reason: 'PENDING' }),
      expect.objectContaining({ contractId: 'c3', reason: 'EXISTS' }),
    ]);
    expect(run.failed).toHaveLength(0);
  });

  it('treats a concurrent duplicate as skipped, not failed', async () => {
    const { service, prisma, tx } = build();
    prisma.hrContract.findMany.mockResolvedValue([contractRow('c1', 'Amine')]);
    prisma.hrBulletin.findMany.mockResolvedValue([]);
    prisma.hrContract.findFirst.mockImplementation(
      ({ where }: { where: { id: string } }) =>
        Promise.resolve(contractRow(where.id, 'X')),
    );
    snapshotsFor(prisma, ['c1']);
    prisma.hrBulletin.findFirst.mockResolvedValue({
      id: 'race',
      contractId: 'c1',
    });

    const run = await service.campaignRun(companyId, '2026-11');

    expect(tx.hrBulletin.create).not.toHaveBeenCalled();
    expect(run.created).toHaveLength(0);
    expect(run.failed).toHaveLength(0);
    expect(run.skipped).toEqual([
      expect.objectContaining({ contractId: 'c1', reason: 'EXISTS' }),
    ]);
  });
});
