import { tunisDateIso } from '../../common/tunis-date';
import { Injectable } from '@nestjs/common';
import { PrismaService } from '../../prisma/prisma.service';
import type { ResolvedIntentEntity } from './intent-entity-resolver.service';

export type IntentProduct = {
  id: string;
  sku: string;
  name: string;
  uom: string;
  supplierProductId?: string;
  catalogueVersion?: number;
  price: {
    id: string;
    unitPrice: string;
    priceBasis: 'HT' | 'TTC';
    uom: string;
    validFrom: string;
    taxCodeId: string;
    revision: number;
  } | null;
};

type CatalogueQuery = {
  companyId: string;
  query: string;
  at: string;
  uom: string | null;
  supplier: ResolvedIntentEntity | null;
  readPrices: boolean;
};

@Injectable()
export class IntentCatalogueService {
  constructor(private readonly prisma: PrismaService) {}

  async find(input: CatalogueQuery) {
    const terms = input.query.trim().split(/\s+/).filter(Boolean).slice(0, 8);
    if (!terms.length && !input.supplier) return [];
    const rows = await this.prisma.prdProduct.findMany({
      where: {
        companyId: input.companyId,
        status: 'ACTIVE',
        deletedAt: null,
        ...(input.uom
          ? {
              uom: { in: unitAliases(input.uom), mode: 'insensitive' as const },
            }
          : {}),
        ...(terms.length
          ? {
              AND: terms.map((term) => ({
                OR: [
                  { sku: { contains: term, mode: 'insensitive' as const } },
                  { name: { contains: term, mode: 'insensitive' as const } },
                ],
              })),
            }
          : {
              supplierProducts: {
                some: {
                  companyId: input.companyId,
                  supplierId: input.supplier!.id,
                  active: true,
                },
              },
            }),
      },
      orderBy: { sku: 'asc' },
      take: 21,
      select: { id: true, sku: true, name: true, uom: true },
    });
    const entries =
      input.readPrices && rows.length
        ? await this.prisma.supSupplierProduct.findMany({
            where: {
              companyId: input.companyId,
              productId: { in: rows.map((r) => r.id) },
              active: true,
              ...(input.supplier
                ? { supplierId: input.supplier.id }
                : { preferred: true }),
              supplier: {
                companyId: input.companyId,
                status: 'ACTIVE',
                deletedAt: null,
              },
            },
            include: {
              supplier: {
                select: {
                  id: true,
                  code: true,
                  party: { select: { legalName: true } },
                },
              },
              prices: {
                where: {
                  companyId: input.companyId,
                  validFrom: { lte: new Date(`${input.at}T00:00:00.000Z`) },
                },
                include: { taxCode: true },
                orderBy: [{ validFrom: 'desc' }, { revision: 'desc' }],
                take: 1,
              },
            },
          })
        : [];
    return rows.map((row) => {
      const entry = entries.find((e) => e.productId === row.id);
      const price = entry?.prices[0];
      const validPrice =
        price &&
        price.uom === row.uom &&
        price.taxCode.companyId === input.companyId &&
        !price.taxCode.deletedAt &&
        price.taxCode.kind === 'VAT' &&
        price.taxCode.active &&
        price.taxCode.status === 'ACTIVE';
      const product: IntentProduct = {
        ...row,
        ...(entry
          ? { supplierProductId: entry.id, catalogueVersion: entry.version }
          : {}),
        price: validPrice
          ? {
              id: price.id,
              unitPrice: price.unitPrice.toFixed(3),
              priceBasis: price.priceBasis,
              uom: price.uom,
              validFrom: tunisDateIso(price.validFrom),
              taxCodeId: price.taxCodeId,
              revision: price.revision,
            }
          : null,
      };
      const supplier: ResolvedIntentEntity | null =
        input.supplier ??
        (entry
          ? {
              id: entry.supplier.id,
              kind: 'supplier',
              label: entry.supplier.party.legalName,
              code: entry.supplier.code,
              score: 100,
              source: 'api',
            }
          : null);
      return { product, supplier };
    });
  }
}

function unitAliases(unit: string): string[] {
  switch (unit) {
    case 'L':
      return ['l', 'litre', 'litres'];
    case 'kg':
      return ['kg', 'kilo', 'kilos', 'kilogramme', 'kilogrammes'];
    case 'g':
      return ['g', 'gramme', 'grammes'];
    case 'unité':
      return [
        'unité',
        'unite',
        'unités',
        'unites',
        'pièce',
        'piece',
        'pièces',
        'pieces',
        'u',
      ];
    default:
      return [unit];
  }
}
