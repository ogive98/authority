import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, PrdProduct, PrdProductStatus } from '@prisma/client';
import { listWithAccentFallback } from '../common/accent-search';
import { MasterDataService } from '../master-data/master-data.service';
import { PrismaService } from '../prisma/prisma.service';
import { PRODUCTS_ERROR_CODES } from './products.constants';
import { ProductsException } from './products.exception';
import type { CreateProductDto, UpdateProductDto } from './products.dto';

export type ProductDto = {
  id: string;
  companyId: string;
  sku: string;
  name: string;
  typeKey: string;
  uom: string;
  trackLot: boolean;
  perishable: boolean;
  /** D337 — sold by weight: goes through the weighing step of the order cycle. */
  weighAtInvoicing: boolean;
  shelfLifeDays: number | null;
  productionOffsetDays: number | null;
  /** Net weight of one package in grams (burrata 200 g → 200). */
  netWeightG: number | null;
  /** AUTO | PER_KG | PER_PACKAGE | PER_UNIT */
  labelRule: string;
  storageClassKey: string;
  allergenFlags: string[];
  status: PrdProductStatus;
  version: number;
  createdAt: string;
  updatedAt: string;
};

@Injectable()
export class ProductsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly masterData: MasterDataService,
  ) {}

  async list(
    companyId: string,
    opts: { q?: string; limit?: number; cursor?: string } = {},
  ): Promise<{ items: ProductDto[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
    const where: Prisma.PrdProductWhereInput = {
      companyId,
      deletedAt: null,
    };
    const q = opts.q?.trim();
    if (q) {
      where.OR = [
        { sku: { contains: q, mode: 'insensitive' } },
        { name: { contains: q, mode: 'insensitive' } },
      ];
    }

    const orderBy: Prisma.PrdProductOrderByWithRelationInput[] = [
      { createdAt: 'desc' },
      { id: 'desc' },
    ];
    const rows = await listWithAccentFallback({
      needle: q ?? '',
      limit,
      hasCursor: Boolean(opts.cursor),
      strict: () =>
        this.prisma.prdProduct.findMany({
          where,
          orderBy,
          take: limit + 1,
          ...(opts.cursor
            ? {
                cursor: { id: opts.cursor },
                skip: 1,
              }
            : {}),
        }),
      scanAll: (take) =>
        this.prisma.prdProduct.findMany({
          where: { companyId, deletedAt: null },
          orderBy,
          take,
        }),
      fields: (r) => [r.sku, r.name],
    });

    const page = rows.slice(0, limit);
    const nextCursor = rows.length > limit ? page[page.length - 1].id : null;
    return { items: page.map(serialize), nextCursor };
  }

  async get(companyId: string, id: string): Promise<ProductDto> {
    const row = await this.findActive(companyId, id);
    return serialize(row);
  }

  async create(companyId: string, dto: CreateProductDto): Promise<ProductDto> {
    const sku = dto.sku.trim();
    const typeKey = dto.typeKey.trim();
    const uom = dto.uom.trim();
    const storageClassKey = dto.storageClassKey.trim();
    const allergenFlags = dto.allergenFlags ?? [];

    await this.masterData.assertProductRefs(companyId, {
      typeKey,
      uom,
      storageClassKey,
      allergenFlags,
    });

    try {
      const row = await this.prisma.prdProduct.create({
        data: {
          companyId,
          sku,
          name: dto.name.trim(),
          typeKey,
          uom,
          trackLot: dto.trackLot ?? false,
          perishable: dto.perishable ?? false,
          weighAtInvoicing: dto.weighAtInvoicing ?? false,
          shelfLifeDays:
            dto.shelfLifeDays === undefined ? null : dto.shelfLifeDays,
          productionOffsetDays:
            dto.productionOffsetDays === undefined
              ? null
              : dto.productionOffsetDays,
          netWeightG: dto.netWeightG === undefined ? null : dto.netWeightG,
          labelRule: dto.labelRule ?? 'AUTO',
          storageClassKey,
          allergenFlags,
          status: PrdProductStatus.DRAFT,
        },
      });
      if (row.shelfLifeDays != null && row.shelfLifeDays > 0) {
        await this.syncCheeseArticleShelfLife(
          companyId,
          row.id,
          row.shelfLifeDays,
        );
      }
      return serialize(row);
    } catch (err) {
      if (
        err instanceof Prisma.PrismaClientKnownRequestError &&
        err.code === 'P2002'
      ) {
        throw new ProductsException(
          PRODUCTS_ERROR_CODES.SKU_DUP,
          'SKU already exists for this company.',
          HttpStatus.CONFLICT,
        );
      }
      throw err;
    }
  }

  async update(
    companyId: string,
    id: string,
    dto: UpdateProductDto,
  ): Promise<ProductDto> {
    const existing = await this.findActive(companyId, id);
    if (existing.version !== dto.version) {
      throw new ProductsException(
        PRODUCTS_ERROR_CODES.VERSION_CONFLICT,
        'Product was modified by another request.',
        HttpStatus.CONFLICT,
        { currentVersion: existing.version },
      );
    }

    const typeKey = dto.typeKey?.trim() ?? existing.typeKey;
    const uom = dto.uom?.trim() ?? existing.uom;
    const storageClassKey =
      dto.storageClassKey?.trim() ?? existing.storageClassKey;
    const allergenFlags =
      dto.allergenFlags ?? asStringArray(existing.allergenFlags);

    await this.masterData.assertProductRefs(companyId, {
      typeKey,
      uom,
      storageClassKey,
      allergenFlags,
    });

    const row = await this.prisma.prdProduct.update({
      where: { id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.typeKey !== undefined ? { typeKey } : {}),
        ...(dto.uom !== undefined ? { uom } : {}),
        ...(dto.trackLot !== undefined ? { trackLot: dto.trackLot } : {}),
        ...(dto.perishable !== undefined ? { perishable: dto.perishable } : {}),
        ...(dto.weighAtInvoicing !== undefined
          ? { weighAtInvoicing: dto.weighAtInvoicing }
          : {}),
        ...(dto.shelfLifeDays !== undefined
          ? { shelfLifeDays: dto.shelfLifeDays }
          : {}),
        ...(dto.productionOffsetDays !== undefined
          ? { productionOffsetDays: dto.productionOffsetDays }
          : {}),
        ...(dto.netWeightG !== undefined ? { netWeightG: dto.netWeightG } : {}),
        ...(dto.labelRule !== undefined ? { labelRule: dto.labelRule } : {}),
        ...(dto.storageClassKey !== undefined ? { storageClassKey } : {}),
        ...(dto.allergenFlags !== undefined ? { allergenFlags } : {}),
        version: { increment: 1 },
      },
    });

    if (dto.shelfLifeDays !== undefined) {
      await this.syncCheeseArticleShelfLife(
        companyId,
        id,
        dto.shelfLifeDays,
      );
    }

    return serialize(row);
  }

  /** Keep legacy inv_cheese_article in sync when catalogue owns shelf life (D102). */
  private async syncCheeseArticleShelfLife(
    companyId: string,
    productId: string,
    shelfLifeDays: number | null,
  ): Promise<void> {
    const existing = await this.prisma.invCheeseArticle.findUnique({
      where: { companyId_productId: { companyId, productId } },
    });
    if (shelfLifeDays == null || shelfLifeDays < 1) {
      if (existing) {
        await this.prisma.invCheeseArticle.update({
          where: { id: existing.id },
          data: { active: false, version: { increment: 1 } },
        });
      }
      return;
    }
    if (existing) {
      await this.prisma.invCheeseArticle.update({
        where: { id: existing.id },
        data: {
          shelfLifeDays,
          active: true,
          version: { increment: 1 },
        },
      });
      return;
    }
    await this.prisma.invCheeseArticle.create({
      data: {
        companyId,
        productId,
        shelfLifeDays,
        active: true,
      },
    });
  }

  async activate(companyId: string, id: string): Promise<ProductDto> {
    const existing = await this.findActive(companyId, id);
    if (existing.status === PrdProductStatus.ACTIVE) {
      return serialize(existing);
    }
    if (existing.status !== PrdProductStatus.DRAFT) {
      throw new ProductsException(
        PRODUCTS_ERROR_CODES.INVALID_STATUS,
        'Only draft products can be activated.',
        HttpStatus.CONFLICT,
      );
    }
    const row = await this.prisma.prdProduct.update({
      where: { id },
      data: {
        status: PrdProductStatus.ACTIVE,
        version: { increment: 1 },
      },
    });
    return serialize(row);
  }

  async softDelete(companyId: string, id: string): Promise<void> {
    await this.findActive(companyId, id);
    await this.prisma.prdProduct.update({
      where: { id },
      data: {
        deletedAt: new Date(),
        status: PrdProductStatus.OBSOLETE,
        version: { increment: 1 },
      },
    });
  }

  private async findActive(companyId: string, id: string): Promise<PrdProduct> {
    const row = await this.prisma.prdProduct.findFirst({
      where: { id, companyId, deletedAt: null },
    });
    if (!row) {
      throw new ProductsException(
        PRODUCTS_ERROR_CODES.NOT_FOUND,
        'Product not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return row;
  }
}

function serialize(row: PrdProduct): ProductDto {
  return {
    id: row.id,
    companyId: row.companyId,
    sku: row.sku,
    name: row.name,
    typeKey: row.typeKey,
    uom: row.uom,
    trackLot: row.trackLot,
    perishable: row.perishable,
    weighAtInvoicing: row.weighAtInvoicing,
    shelfLifeDays: row.shelfLifeDays,
    productionOffsetDays: row.productionOffsetDays,
    netWeightG: row.netWeightG,
    labelRule: row.labelRule,
    storageClassKey: row.storageClassKey,
    allergenFlags: asStringArray(row.allergenFlags),
    status: row.status,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function asStringArray(value: Prisma.JsonValue): string[] {
  if (!Array.isArray(value)) return [];
  return value.filter((v): v is string => typeof v === 'string');
}
