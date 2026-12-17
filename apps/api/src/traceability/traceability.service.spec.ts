import { TrcRecallStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { TraceabilityService } from './traceability.service';

describe('TraceabilityService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const lotId = '22222222-2222-2222-2222-222222222222';
  const year = new Date().getFullYear();

  function build() {
    const prisma = {
      trcLot: { findMany: jest.fn(), create: jest.fn(), findFirst: jest.fn() },
      trcLink: { findMany: jest.fn(), create: jest.fn() },
      trcRecall: {
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
    };
    const service = new TraceabilityService(prisma as unknown as PrismaService);
    return { prisma, service };
  }

  it('listLots filters by productId only when provided', async () => {
    const { prisma, service } = build();
    prisma.trcLot.findMany.mockResolvedValue([]);

    await service.listLots(companyId);
    expect(prisma.trcLot.findMany).toHaveBeenLastCalledWith({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });

    await service.listLots(companyId, 'p1');
    expect(prisma.trcLot.findMany).toHaveBeenLastCalledWith({
      where: { companyId, productId: 'p1' },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  });

  it('createLot leaves optional dates null', async () => {
    const { prisma, service } = build();
    prisma.trcLot.create.mockResolvedValue({ id: 'l1' });

    await service.createLot(companyId, {
      lotCode: 'L-2026-01',
      productId: 'p1',
    });

    expect(prisma.trcLot.create).toHaveBeenCalledWith({
      data: {
        companyId,
        lotCode: 'L-2026-01',
        productId: 'p1',
        productionDate: null,
        expiryDate: null,
      },
    });
  });

  it('getLotTree returns null when the lot is outside the company', async () => {
    const { prisma, service } = build();
    prisma.trcLot.findFirst.mockResolvedValue(null);

    await expect(service.getLotTree(companyId, lotId)).resolves.toBeNull();
    expect(prisma.trcLink.findMany).not.toHaveBeenCalled();
  });

  it('getLotTree returns lot with parents and children scoped to company', async () => {
    const { prisma, service } = build();
    const lot = { id: lotId, companyId };
    prisma.trcLot.findFirst.mockResolvedValue(lot);
    prisma.trcLink.findMany
      .mockResolvedValueOnce([{ id: 'parent-link' }])
      .mockResolvedValueOnce([{ id: 'child-link' }]);

    const tree = await service.getLotTree(companyId, lotId);

    expect(tree).toEqual({
      lot,
      parents: [{ id: 'parent-link' }],
      children: [{ id: 'child-link' }],
    });
    expect(prisma.trcLink.findMany).toHaveBeenNthCalledWith(1, {
      where: { companyId, childLotId: lotId },
    });
    expect(prisma.trcLink.findMany).toHaveBeenNthCalledWith(2, {
      where: { companyId, parentLotId: lotId },
    });
  });

  it('linkLots converts qty to number', async () => {
    const { prisma, service } = build();
    prisma.trcLink.create.mockResolvedValue({ id: 'k1' });

    await service.linkLots(companyId, {
      parentLotId: 'parent',
      childLotId: lotId,
      qty: '12.5',
    });

    expect(prisma.trcLink.create).toHaveBeenCalledWith({
      data: {
        companyId,
        parentLotId: 'parent',
        childLotId: lotId,
        qty: 12.5,
      },
    });
  });

  it('createRecall numbers sequentially in PLANNED status', async () => {
    const { prisma, service } = build();
    prisma.trcRecall.count.mockResolvedValue(1);
    prisma.trcRecall.create.mockResolvedValue({ id: 'rc1' });

    await service.createRecall(companyId, {
      lotId,
      reason: 'Corps étranger',
      initiatedBy: 'u1',
    });

    expect(prisma.trcRecall.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId,
        number: `RECALL-${year}-0002`,
        lotId,
        status: TrcRecallStatus.PLANNED,
        initiatedBy: 'u1',
        initiatedAt: expect.any(Date),
      }),
    });
  });

  it('completeRecall stamps COMPLETED and completedAt', async () => {
    const { prisma, service } = build();
    prisma.trcRecall.update.mockResolvedValue({ id: 'rc1' });

    await service.completeRecall(companyId, 'rc1');

    const call = prisma.trcRecall.update.mock.calls[0][0];
    expect(call.where).toEqual({ id: 'rc1', companyId });
    expect(call.data).toEqual({
      status: TrcRecallStatus.COMPLETED,
      completedAt: expect.any(Date),
    });
  });
});
