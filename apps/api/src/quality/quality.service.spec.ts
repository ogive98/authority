import {
  QuaCheckResult,
  QuaCheckTarget,
  QuaNcrSeverity,
  QuaNcrStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { QualityService } from './quality.service';

describe('QualityService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const lotId = '22222222-2222-2222-2222-222222222222';
  const year = new Date().getFullYear();

  function build() {
    const prisma = {
      quaCheck: {
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
      },
      quaNcr: {
        findMany: jest.fn(),
        count: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      invLot: { update: jest.fn() },
      quaLotHold: { create: jest.fn(), update: jest.fn() },
    };
    const service = new QualityService(prisma as unknown as PrismaService);
    return { prisma, service };
  }

  it('listChecks scopes to company and caps at 100', async () => {
    const { prisma, service } = build();
    prisma.quaCheck.findMany.mockResolvedValue([]);
    await service.listChecks(companyId);
    expect(prisma.quaCheck.findMany).toHaveBeenCalledWith({
      where: { companyId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  });

  it('createCheck numbers sequentially and defaults to PENDING without checkedAt', async () => {
    const { prisma, service } = build();
    prisma.quaCheck.count.mockResolvedValue(2);
    prisma.quaCheck.create.mockResolvedValue({ id: 'c1' });

    await service.createCheck(companyId, {
      target: QuaCheckTarget.PRODUCTION,
      targetId: lotId,
    });

    expect(prisma.quaCheck.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId,
        number: `QC-${year}-0003`,
        target: QuaCheckTarget.PRODUCTION,
        result: QuaCheckResult.PENDING,
        checkedAt: null,
      }),
    });
  });

  it('createCheck sets checkedAt when a result is provided', async () => {
    const { prisma, service } = build();
    prisma.quaCheck.count.mockResolvedValue(0);
    prisma.quaCheck.create.mockResolvedValue({ id: 'c1' });

    await service.createCheck(companyId, {
      target: QuaCheckTarget.PRODUCTION,
      targetId: lotId,
      result: QuaCheckResult.PASSED,
      checkedBy: 'u1',
    });

    const data = prisma.quaCheck.create.mock.calls[0][0].data;
    expect(data.number).toBe(`QC-${year}-0001`);
    expect(data.target).toBe(QuaCheckTarget.PRODUCTION);
    expect(data.result).toBe(QuaCheckResult.PASSED);
    expect(data.checkedAt).toBeInstanceOf(Date);
    expect(data.checkedBy).toBe('u1');
  });

  it('createNcr opens an NCR with sequential number', async () => {
    const { prisma, service } = build();
    prisma.quaNcr.count.mockResolvedValue(4);
    prisma.quaNcr.create.mockResolvedValue({ id: 'n1' });

    await service.createNcr(companyId, {
      severity: QuaNcrSeverity.MAJOR,
      description: 'Corps étranger',
    });

    expect(prisma.quaNcr.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        number: `NCR-${year}-0005`,
        status: QuaNcrStatus.OPEN,
        severity: QuaNcrSeverity.MAJOR,
        description: 'Corps étranger',
      }),
    });
  });

  it('closeNcr records disposition, closer and timestamp', async () => {
    const { prisma, service } = build();
    prisma.quaNcr.update.mockResolvedValue({ id: 'n1' });

    await service.closeNcr(companyId, 'n1', 'REBUT', 'u1');

    const call = prisma.quaNcr.update.mock.calls[0][0];
    expect(call.where).toEqual({ id: 'n1', companyId });
    expect(call.data).toEqual(
      expect.objectContaining({
        status: QuaNcrStatus.CLOSED,
        disposition: 'REBUT',
        closedBy: 'u1',
        closedAt: expect.any(Date),
      }),
    );
  });

  it('holdLot quarantines the lot then logs the hold', async () => {
    const { prisma, service } = build();
    prisma.invLot.update.mockResolvedValue({});
    prisma.quaLotHold.create.mockResolvedValue({ id: 'h1' });

    await service.holdLot(companyId, lotId, 'Suspicion Listeria', 'u1');

    expect(prisma.invLot.update).toHaveBeenCalledWith({
      where: { id: lotId, companyId },
      data: { status: 'QUARANTINE' },
    });
    expect(prisma.quaLotHold.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        companyId,
        lotId,
        reason: 'Suspicion Listeria',
        heldBy: 'u1',
        heldAt: expect.any(Date),
      }),
    });
  });

  it('releaseLot reopens the lot and stamps the hold release', async () => {
    const { prisma, service } = build();
    prisma.invLot.update.mockResolvedValue({});
    prisma.quaLotHold.update.mockResolvedValue({ id: 'h1' });

    await service.releaseLot(companyId, lotId, 'u2');

    expect(prisma.invLot.update).toHaveBeenCalledWith({
      where: { id: lotId, companyId },
      data: { status: 'OPEN' },
    });
    const call = prisma.quaLotHold.update.mock.calls[0][0];
    expect(call.where).toEqual({ companyId_lotId: { companyId, lotId } });
    expect(call.data).toEqual({
      releasedBy: 'u2',
      releasedAt: expect.any(Date),
    });
  });
});
