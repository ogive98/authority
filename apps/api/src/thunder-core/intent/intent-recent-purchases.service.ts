import { tunisDateIso } from "../../common/tunis-date";
import { Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../../prisma/prisma.service';
import { ModuleRegistryService } from '../../modules-registry/module-registry.service';
import { PermissionService } from '../../permissions/permission.service';
import { PERMISSION_KEYS } from '../../permissions/permission.constants';

export type RecentPurchaseDto = {
  id: string;
  supplier: { id: string; code: string; label: string };
  product: { id: string; sku: string; name: string; uom: string };
  quantity: string;
  unitPrice: string;
  amount: string;
  currency: string;
  lastAt: string;
  receiptNumber: string;
  poNumber: string;
  occurrences: number;
  raw: string;
};

export type RecentPurchasesResult = {
  purchases: RecentPurchaseDto[];
  restricted: boolean;
  truncated: boolean;
};

const MAX_RECEIPTS_SCANNED = 150;

@Injectable()
export class IntentRecentPurchasesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly permissions: PermissionService,
    private readonly modules: ModuleRegistryService,
  ) {}

  async list(input: {
    companyId: string;
    siteId?: string;
    userId: string;
    limit: number;
    days: number;
  }): Promise<RecentPurchasesResult> {
    const access = await Promise.all([
      this.modules.isEnabled(input.companyId, 'procurement'),
      this.permissions.evaluate(
        input.userId,
        PERMISSION_KEYS.procurementReceiptRead,
        { companyId: input.companyId, siteId: input.siteId },
      ),
    ]);
    if (!access.every(Boolean))
      return { purchases: [], restricted: true, truncated: false };

    const since = new Date(Date.now() - input.days * 24 * 60 * 60 * 1000);
    const receipts = await this.prisma.procReceipt.findMany({
      where: {
        companyId: input.companyId,
        kind: 'RECEIPT',
        status: 'POSTED',
        deletedAt: null,
        postedAt: { gte: since },
      },
      orderBy: [{ postedAt: 'desc' }, { createdAt: 'desc' }],
      take: Math.min(input.limit * 5, MAX_RECEIPTS_SCANNED),
      select: {
        id: true,
        number: true,
        poId: true,
        postedAt: true,
        lines: {
          orderBy: { lineNo: 'asc' },
          select: { id: true, productId: true, qty: true, unitPrice: true },
        },
      },
    });
    if (!receipts.length)
      return { purchases: [], restricted: false, truncated: false };

    const poIds = [...new Set(receipts.map((receipt) => receipt.poId))];
    const productIds = [
      ...new Set(
        receipts.flatMap((receipt) =>
          receipt.lines.map((line) => line.productId),
        ),
      ),
    ];
    const [pos, products] = await Promise.all([
      this.prisma.procPo.findMany({
        where: {
          companyId: input.companyId,
          id: { in: poIds },
          deletedAt: null,
        },
        select: {
          id: true,
          number: true,
          supplierId: true,
          currency: true,
        },
      }),
      productIds.length
        ? this.prisma.prdProduct.findMany({
            where: {
              companyId: input.companyId,
              id: { in: productIds },
              status: 'ACTIVE',
              deletedAt: null,
            },
            select: { id: true, sku: true, name: true, uom: true },
          })
        : Promise.resolve([]),
    ]);
    const supplierIds = [...new Set(pos.map((po) => po.supplierId))];
    const suppliers = supplierIds.length
      ? await this.prisma.supSupplier.findMany({
          where: {
            companyId: input.companyId,
            id: { in: supplierIds },
            status: 'ACTIVE',
            deletedAt: null,
          },
          select: {
            id: true,
            code: true,
            party: { select: { legalName: true } },
          },
        })
      : [];
    const poById = new Map(pos.map((po) => [po.id, po]));
    const productById = new Map(products.map((item) => [item.id, item]));
    const supplierById = new Map(suppliers.map((item) => [item.id, item]));

    const pairs = new Map<string, RecentPurchaseDto>();
    for (const receipt of receipts) {
      const po = poById.get(receipt.poId);
      if (!po || !receipt.postedAt) continue;
      const supplier = supplierById.get(po.supplierId);
      if (!supplier) continue;
      for (const line of receipt.lines) {
        const product = productById.get(line.productId);
        if (!product) continue;
        const key = `${supplier.id}:${product.id}`;
        const existing = pairs.get(key);
        if (existing) {
          existing.occurrences += 1;
          continue;
        }
        const amount = line.qty.mul(line.unitPrice);
        const quantity = formatQuantity(line.qty);
        pairs.set(key, {
          id: line.id,
          supplier: {
            id: supplier.id,
            code: supplier.code,
            label: supplier.party.legalName,
          },
          product,
          quantity,
          unitPrice: line.unitPrice.toFixed(3),
          amount: amount.toFixed(3),
          currency: po.currency,
          lastAt: tunisDateIso(receipt.postedAt),
          receiptNumber: receipt.number,
          poNumber: po.number,
          occurrences: 1,
          raw: `achat ${quantity} ${unitWord(product.uom)} ${product.name}`,
        });
      }
    }
    const ordered = [...pairs.values()];
    return {
      purchases: ordered.slice(0, input.limit),
      restricted: false,
      truncated: ordered.length > input.limit,
    };
  }
}

function formatQuantity(value: Prisma.Decimal): string {
  const fixed = value.toFixed(3);
  return fixed.replace(/\.?0+$/, '') || '0';
}

function unitWord(uom: string): string {
  switch (uom.toLowerCase()) {
    case 'l':
      return 'litre';
    case 'kg':
      return 'kg';
    case 'g':
      return 'g';
    default:
      return 'unité';
  }
}
