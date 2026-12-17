import { BomRecipeStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { BOM_ERROR_CODES } from './bom.constants';
import { BomService } from './bom.service';

describe('BomService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const recipeId = '22222222-2222-2222-2222-222222222222';
  const year = new Date().getFullYear();

  function build() {
    const tx = { bomLine: { create: jest.fn() } };
    const prisma = {
      bomRecipe: {
        findMany: jest.fn(),
        findFirst: jest.fn(),
        create: jest.fn(),
        count: jest.fn(),
        update: jest.fn(),
      },
      bomLine: tx.bomLine,
      $transaction: jest.fn(
        async (cb: (client: typeof tx) => Promise<unknown>) => cb(tx),
      ),
    };
    const service = new BomService(prisma as unknown as PrismaService);
    return { prisma, tx, service };
  }

  it('getRecipe throws BOM.NOT_FOUND when recipe is missing or deleted', async () => {
    const { prisma, service } = build();
    prisma.bomRecipe.findFirst.mockResolvedValue(null);

    await expect(service.getRecipe(companyId, recipeId)).rejects.toMatchObject({
      response: expect.objectContaining({ code: BOM_ERROR_CODES.NOT_FOUND }),
    });
    expect(prisma.bomRecipe.findFirst).toHaveBeenCalledWith({
      where: { id: recipeId, companyId, deletedAt: null },
      include: { lines: true },
    });
  });

  it('createRecipe numbers the recipe in DRAFT with default yield 1', async () => {
    const { prisma, service } = build();
    prisma.bomRecipe.count.mockResolvedValue(0);
    prisma.bomRecipe.create.mockResolvedValue({ id: recipeId });

    await service.createRecipe(companyId, { productId: 'p1', version: 1 });

    expect(prisma.bomRecipe.create).toHaveBeenCalledWith({
      data: {
        companyId,
        number: `BOM-${year}-0001`,
        productId: 'p1',
        version: 1,
        yield: 1,
        notes: undefined,
        status: BomRecipeStatus.DRAFT,
      },
      include: { lines: true },
    });
  });

  it('createRecipe parses a provided yield', async () => {
    const { prisma, service } = build();
    prisma.bomRecipe.count.mockResolvedValue(0);
    prisma.bomRecipe.create.mockResolvedValue({ id: recipeId });

    await service.createRecipe(companyId, {
      productId: 'p1',
      version: 2,
      yield: '2.5',
      notes: 'Lot pilote',
    });

    expect(prisma.bomRecipe.create.mock.calls[0][0].data.yield).toBe(2.5);
  });

  it('addLines refuses non-DRAFT recipes', async () => {
    const { prisma, tx, service } = build();
    prisma.bomRecipe.findFirst.mockResolvedValue({
      id: recipeId,
      status: BomRecipeStatus.ACTIVE,
    });

    await expect(
      service.addLines(companyId, recipeId, [
        { productId: 'p1', qty: '1', uom: 'KG' },
      ]),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: BOM_ERROR_CODES.INVALID_VERSION,
      }),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
    expect(tx.bomLine.create).not.toHaveBeenCalled();
  });

  it('addLines inserts every line in a transaction and returns the recipe', async () => {
    const { prisma, tx, service } = build();
    const recipe = { id: recipeId, status: BomRecipeStatus.DRAFT };
    prisma.bomRecipe.findFirst.mockResolvedValue(recipe);

    await service.addLines(companyId, recipeId, [
      { productId: 'p1', qty: '2', uom: 'KG', scrapPct: '5', step: 1 },
      { productId: 'p2', qty: '0.5', uom: 'L' },
    ]);

    expect(tx.bomLine.create).toHaveBeenCalledTimes(2);
    expect(tx.bomLine.create).toHaveBeenNthCalledWith(1, {
      data: {
        companyId,
        recipeId,
        productId: 'p1',
        qty: 2,
        uom: 'KG',
        scrapPct: 5,
        step: 1,
      },
    });
    expect(tx.bomLine.create).toHaveBeenNthCalledWith(2, {
      data: {
        companyId,
        recipeId,
        productId: 'p2',
        qty: 0.5,
        uom: 'L',
        scrapPct: 0,
        step: 0,
      },
    });
    expect(prisma.bomRecipe.findFirst).toHaveBeenCalledTimes(2);
  });

  it('activateRecipe refuses an already active recipe', async () => {
    const { prisma, service } = build();
    prisma.bomRecipe.findFirst.mockResolvedValue({
      id: recipeId,
      status: BomRecipeStatus.ACTIVE,
      productId: 'p1',
    });

    await expect(
      service.activateRecipe(companyId, recipeId),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: BOM_ERROR_CODES.ALREADY_ACTIVE,
      }),
    });
    expect(prisma.bomRecipe.update).not.toHaveBeenCalled();
  });

  it('activateRecipe refuses when another recipe is active for the product', async () => {
    const { prisma, service } = build();
    prisma.bomRecipe.findFirst.mockResolvedValue({
      id: recipeId,
      status: BomRecipeStatus.DRAFT,
      productId: 'p1',
    });
    prisma.bomRecipe.count.mockResolvedValue(1);

    await expect(
      service.activateRecipe(companyId, recipeId),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        code: BOM_ERROR_CODES.ALREADY_ACTIVE,
      }),
    });
    expect(prisma.bomRecipe.count).toHaveBeenCalledWith({
      where: {
        companyId,
        productId: 'p1',
        status: BomRecipeStatus.ACTIVE,
      },
    });
    expect(prisma.bomRecipe.update).not.toHaveBeenCalled();
  });

  it('activateRecipe switches the DRAFT recipe to ACTIVE', async () => {
    const { prisma, service } = build();
    prisma.bomRecipe.findFirst.mockResolvedValue({
      id: recipeId,
      status: BomRecipeStatus.DRAFT,
      productId: 'p1',
    });
    prisma.bomRecipe.count.mockResolvedValue(0);
    prisma.bomRecipe.update.mockResolvedValue({
      id: recipeId,
      status: BomRecipeStatus.ACTIVE,
    });

    await service.activateRecipe(companyId, recipeId);

    expect(prisma.bomRecipe.update).toHaveBeenCalledWith({
      where: { id: recipeId },
      data: { status: BomRecipeStatus.ACTIVE },
      include: { lines: true },
    });
  });
});
