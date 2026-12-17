import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { COSTING_ERROR_CODES } from './costing.constants';
import { CostingService } from './costing.service';

describe('CostingService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const productId = '22222222-2222-2222-2222-222222222222';

  function build() {
    const prisma = {
      bomRecipe: { findMany: jest.fn() },
      procPoLine: { aggregate: jest.fn() },
      cstRoll: { upsert: jest.fn(), findFirst: jest.fn(), findMany: jest.fn() },
    };
    const service = new CostingService(prisma as unknown as PrismaService);
    return { prisma, service };
  }

  function roll(overrides?: Partial<Record<string, unknown>>) {
    return {
      id: 'roll1',
      productId,
      period: '2026-12',
      stdCost: new Prisma.Decimal('11'),
      postedAt: new Date('2026-12-17T10:00:00.000Z'),
      ...overrides,
    };
  }

  it('runRollup computes std cost including scrap and yield, then upserts', async () => {
    const { prisma, service } = build();
    prisma.bomRecipe.findMany.mockResolvedValue([
      {
        productId,
        yield: new Prisma.Decimal(2),
        lines: [
          {
            productId: 'p1',
            qty: new Prisma.Decimal(2),
            scrapPct: new Prisma.Decimal(10),
          },
        ],
      },
    ]);
    prisma.procPoLine.aggregate.mockResolvedValue({
      _avg: { unitPrice: new Prisma.Decimal(10) },
    });
    prisma.cstRoll.upsert.mockResolvedValue(roll());

    const results = await service.runRollup(companyId, '2026-12');

    expect(prisma.bomRecipe.findMany).toHaveBeenCalledWith({
      where: { companyId, status: 'ACTIVE', deletedAt: null },
      include: { lines: true },
    });
    const upsert = prisma.cstRoll.upsert.mock.calls[0][0];
    expect(upsert.where).toEqual({
      companyId_productId_period: {
        companyId,
        productId,
        period: '2026-12',
      },
    });
    expect(upsert.create.stdCost.toString()).toBe('11');
    expect(upsert.update.stdCost.toString()).toBe('11');
    expect(results).toEqual([
      {
        id: 'roll1',
        productId,
        period: '2026-12',
        stdCost: '11.000',
        postedAt: expect.any(Date),
      },
    ]);
  });

  it('runRollup treats a missing purchase average as zero', async () => {
    const { prisma, service } = build();
    prisma.bomRecipe.findMany.mockResolvedValue([
      {
        productId,
        yield: new Prisma.Decimal(1),
        lines: [
          {
            productId: 'p1',
            qty: new Prisma.Decimal(3),
            scrapPct: new Prisma.Decimal(0),
          },
        ],
      },
    ]);
    prisma.procPoLine.aggregate.mockResolvedValue({
      _avg: { unitPrice: null },
    });
    prisma.cstRoll.upsert.mockResolvedValue(
      roll({ stdCost: new Prisma.Decimal(0) }),
    );

    const results = await service.runRollup(companyId, '2026-12');

    expect(
      prisma.cstRoll.upsert.mock.calls[0][0].create.stdCost.toString(),
    ).toBe('0');
    expect(results[0].stdCost).toBe('0.000');
  });

  it('runRollup returns an empty list when no active recipe exists', async () => {
    const { prisma, service } = build();
    prisma.bomRecipe.findMany.mockResolvedValue([]);

    await expect(service.runRollup(companyId, '2026-12')).resolves.toEqual([]);
    expect(prisma.cstRoll.upsert).not.toHaveBeenCalled();
  });

  it('getProductCost returns the latest roll formatted to 3 decimals', async () => {
    const { prisma, service } = build();
    prisma.cstRoll.findFirst.mockResolvedValue(roll());

    const result = await service.getProductCost(companyId, productId);

    expect(prisma.cstRoll.findFirst).toHaveBeenCalledWith({
      where: { companyId, productId },
      orderBy: { postedAt: 'desc' },
    });
    expect(result.stdCost).toBe('11.000');
  });

  it('getProductCost throws COS.NOT_FOUND without rollup', async () => {
    const { prisma, service } = build();
    prisma.cstRoll.findFirst.mockResolvedValue(null);

    await expect(
      service.getProductCost(companyId, productId),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: COSTING_ERROR_CODES.NOT_FOUND,
      }),
    });
  });

  it('listRolls formats each roll and scopes to company', async () => {
    const { prisma, service } = build();
    prisma.cstRoll.findMany.mockResolvedValue([
      roll(),
      roll({
        id: 'roll0',
        period: '2026-11',
        stdCost: new Prisma.Decimal('9.5'),
      }),
    ]);

    const results = await service.listRolls(companyId);

    expect(prisma.cstRoll.findMany).toHaveBeenCalledWith({
      where: { companyId },
      orderBy: { postedAt: 'desc' },
      take: 100,
    });
    expect(results.map((r) => r.stdCost)).toEqual(['11.000', '9.500']);
  });
});
