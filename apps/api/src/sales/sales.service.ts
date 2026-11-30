import { HttpStatus, Injectable } from '@nestjs/common';
import {
  CusCreditStatus,
  CusCustomerStatus,
  FinInvoiceStatus,
  HrEmployeeStatus,
  MdPartyStatus,
  Prisma,
  PrdProductStatus,
  SalOrder,
  SalOrderLine,
  SalOrderStatus,
} from '@prisma/client';
import { OutboxService } from '../audit/outbox.service';
import { FinanceService } from '../finance/finance.service';
import { InvoiceService } from '../finance/invoice.service';
import {
  FINANCE_SETTING_DEFAULTS,
  FINANCE_SETTING_KEYS,
} from '../finance/finance.constants';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  SALES_ERROR_CODES,
  SALES_EVENT_TYPES,
  SALES_RESERVE_REF_TYPE,
  SALES_SETTING_DEFAULTS,
  SALES_SETTING_KEYS,
} from './sales.constants';
import { SalesException } from './sales.exception';
import type { CreateSalesOrderDto, UpdateSalesOrderDto } from './sales.dto';
import {
  normalizeSalesLines,
  sumNormalizedLineTotals,
} from './sales-lines.util';

export type SalesOrderLineDto = {
  id: string;
  lineNo: number;
  productId: string;
  productSku: string | null;
  productName: string | null;
  /** D337 — true : la ligne passe par la pesée du cycle (vendu au poids). */
  weighAtInvoicing: boolean;
  qty: string;
  unitPrice: string;
  discountPct: string;
  lineTotal: string;
  deliveredQty: string;
  remainingQty: string;
};

/** Delivery progress derived from line deliveredQty (D177) — not a DB status. */
export type SalesFulfillmentStatus = 'NONE' | 'PARTIAL' | 'FULL';

export type SalesOrderDto = {
  id: string;
  companyId: string;
  number: string;
  customerId: string;
  customerCode: string | null;
  customerName: string | null;
  warehouseId: string;
  warehouseCode: string | null;
  status: SalOrderStatus;
  fulfillmentStatus: SalesFulfillmentStatus;
  requestedDate: string | null;
  currency: string;
  notes: string | null;
  preferredDriver: string | null;
  preferredDriverId: string | null;
  /** Confirmée malgré stock insuffisant — la feuille de préparation signale la rupture. */
  stockShortage: boolean;
  /** D342 — client bloqué (fiche, crédit ou parti) : confirmation refusée. */
  customerBlocked: boolean;
  /** D342 — livreur affiché (employé lié sinon texte libre). */
  preferredDriverName: string | null;
  /** Facture brouillon liée (auto à la confirmation) — renseigné liste / détail / confirm. */
  invoice?: { id: string; number: string; status: string } | null;
  amountTotal: string;
  version: number;
  confirmedAt: string | null;
  cancelledAt: string | null;
  /** D343 — cycle : livrée (toutes lignes), facture émise, GL POSTED. */
  fulfilledAt: string | null;
  invoicedAt: string | null;
  accountedAt: string | null;
  createdAt: string;
  updatedAt: string;
  lines: SalesOrderLineDto[];
};

type OrderWithLines = SalOrder & { lines: SalOrderLine[] };

export type SalesIntakeSettings = {
  reserveOnConfirm: boolean;
  autoConfirmOnCreate: boolean;
  requireRequestedDate: boolean;
  allowManualPrice: boolean;
  defaultCurrency: string;
};

/** D333 — feuille de préparation : commandes confirmées groupées par livreur → client. */
/** D336 — totaux agrégés : quantités séparées par unité (kg et pièces ne s'additionnent pas). */
export type SalesPreparationTotals = {
  orderCount: number;
  lineCount: number;
  qtyByUom: Array<{ uom: string | null; ordered: string; remaining: string }>;
  amounts: Array<{ currency: string; total: string }>;
};

export type SalesPreparationSheetOrder = {
  orderId: string;
  number: string;
  customerId: string;
  customerCode: string | null;
  customerName: string | null;
  requestedDate: string | null;
  stockShortage: boolean;
  /** Nécessaire pour réaffecter la commande à un autre livreur depuis la feuille. */
  version: number;
  lines: Array<{
    productId: string;
    sku: string | null;
    name: string | null;
    uom: string | null;
    qty: string;
    deliveredQty: string;
    remainingQty: string;
    availableQty: string;
    unitPrice: string;
    lineTotal: string;
  }>;
};

/** D336 — sous-groupe client d'un livreur : les commandes détaillées restent dans `orders`. */
export type SalesPreparationClientGroup = {
  customerId: string;
  customerCode: string | null;
  customerName: string | null;
  orderIds: string[];
  totals: SalesPreparationTotals;
};

export type SalesPreparationSheet = {
  date: string | null;
  drivers: Array<{
    driverId: string | null;
    driverLabel: string;
    orders: SalesPreparationSheetOrder[];
    clients: SalesPreparationClientGroup[];
    totals: SalesPreparationTotals;
  }>;
  totals: SalesPreparationTotals;
};

/** D334 — file automatique préparateur : commandes confirmées en attente de préparation. */
export type SalesPreparationQueue = {
  orders: Array<{
    id: string;
    number: string;
    customerCode: string | null;
    customerName: string | null;
    requestedDate: string | null;
    lineCount: number;
    totalQty: string;
    amountTotal: string;
    driverLabel: string | null;
    stockShortage: boolean;
    invoice: { id: string; number: string; status: FinInvoiceStatus } | null;
  }>;
};

@Injectable()
export class SalesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly inventory: InventoryService,
    private readonly finance: FinanceService,
    private readonly invoices: InvoiceService,
  ) {}

  async getIntakeSettings(companyId: string): Promise<SalesIntakeSettings> {
    const keys = Object.values(SALES_SETTING_KEYS);
    const values = await this.prisma.setValue.findMany({
      where: {
        defKey: { in: keys },
        scopeKey: `company:${companyId}`,
        deletedAt: null,
      },
    });
    const map = new Map(values.map((v) => [v.defKey, v.valueJson]));

    const asBool = (key: string, fallback: boolean): boolean => {
      const raw = map.get(key);
      if (raw === undefined || raw === null) return fallback;
      if (typeof raw === 'boolean') return raw;
      if (typeof raw === 'string') return raw === 'true' || raw === '1';
      return Boolean(raw);
    };
    const asString = (key: string, fallback: string): string => {
      const raw = map.get(key);
      if (raw === undefined || raw === null) return fallback;
      const text = typeof raw === 'string' ? raw : (JSON.stringify(raw) ?? '');
      return text.replace(/^"|"$/g, '') || fallback;
    };

    return {
      reserveOnConfirm: asBool(
        SALES_SETTING_KEYS.RESERVE_ON_CONFIRM,
        SALES_SETTING_DEFAULTS[SALES_SETTING_KEYS.RESERVE_ON_CONFIRM],
      ),
      autoConfirmOnCreate: asBool(
        SALES_SETTING_KEYS.AUTO_CONFIRM_ON_CREATE,
        SALES_SETTING_DEFAULTS[SALES_SETTING_KEYS.AUTO_CONFIRM_ON_CREATE],
      ),
      requireRequestedDate: asBool(
        SALES_SETTING_KEYS.REQUIRE_REQUESTED_DATE,
        SALES_SETTING_DEFAULTS[SALES_SETTING_KEYS.REQUIRE_REQUESTED_DATE],
      ),
      allowManualPrice: asBool(
        SALES_SETTING_KEYS.ALLOW_MANUAL_PRICE,
        SALES_SETTING_DEFAULTS[SALES_SETTING_KEYS.ALLOW_MANUAL_PRICE],
      ),
      defaultCurrency: asString(
        SALES_SETTING_KEYS.DEFAULT_CURRENCY,
        SALES_SETTING_DEFAULTS[SALES_SETTING_KEYS.DEFAULT_CURRENCY],
      ),
    };
  }

  /** Mission Control — order counts from DB (no invented CA). */
  async homeKpis(companyId: string): Promise<{
    draftCount: number;
    confirmedCount: number;
    activeCount: number;
  }> {
    const base = { companyId, deletedAt: null };
    const [draftCount, confirmedCount] = await Promise.all([
      this.prisma.salOrder.count({
        where: { ...base, status: SalOrderStatus.DRAFT },
      }),
      this.prisma.salOrder.count({
        where: { ...base, status: SalOrderStatus.CONFIRMED },
      }),
    ]);
    return {
      draftCount,
      confirmedCount,
      activeCount: draftCount + confirmedCount,
    };
  }

  async list(
    companyId: string,
    opts: {
      q?: string;
      status?: string;
      limit?: number;
      cursor?: string;
      /** When set, scopes results to this customer (portal / IDOR-safe lists). */
      customerId?: string;
      /** D342 — date demandée (YYYY-MM-DD), typically today. */
      date?: string;
      /** D342 — livreur (employé) ; matche aussi le texte libre historique. */
      driverId?: string;
      /** D342 — clients bloqués uniquement (fiche / crédit / parti). */
      blocked?: boolean;
      /**
       * D343 — étapes cumulables (ET) : pending (confirmée non facturée),
       * treated (livrée), invoiced (facture émise), accounted (GL POSTED).
       */
      stages?: string[];
    } = {},
  ): Promise<{ items: SalesOrderDto[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
    const where: Prisma.SalOrderWhereInput = {
      companyId,
      deletedAt: null,
    };
    const and: Prisma.SalOrderWhereInput[] = [];
    if (opts.customerId) {
      where.customerId = opts.customerId;
    }
    const status = opts.status?.trim().toUpperCase();
    if (
      status &&
      Object.values(SalOrderStatus).includes(status as SalOrderStatus)
    ) {
      where.status = status as SalOrderStatus;
    }
    if (opts.date?.trim()) {
      const day = opts.date.trim();
      const start = new Date(`${day}T00:00:00.000Z`);
      if (/^\d{4}-\d{2}-\d{2}$/.test(day) && !Number.isNaN(start.getTime())) {
        and.push({
          requestedDate: {
            gte: start,
            lt: new Date(start.getTime() + 86_400_000),
          },
        });
      }
    }
    if (opts.driverId?.trim()) {
      const driverId = opts.driverId.trim();
      const driver = await this.prisma.hrEmployee.findFirst({
        where: { id: driverId, companyId, deletedAt: null },
        select: { displayName: true },
      });
      and.push({
        OR: [
          { preferredDriverId: driverId },
          ...(driver?.displayName
            ? [
                {
                  preferredDriver: {
                    equals: driver.displayName,
                    mode: 'insensitive' as const,
                  },
                },
              ]
            : []),
        ],
      });
    }
    if (opts.blocked) {
      const blockedCustomers = await this.prisma.cusCustomer.findMany({
        where: {
          companyId,
          deletedAt: null,
          OR: [
            { blocked: true },
            { creditStatus: CusCreditStatus.BLOCKED },
            { party: { status: MdPartyStatus.BLOCKED } },
          ],
        },
        select: { id: true },
      });
      and.push({
        customerId: { in: blockedCustomers.map((c) => c.id) },
      });
    }
    const stages = new Set(
      (opts.stages ?? [])
        .flatMap((s) => s.split(','))
        .map((s) => s.trim().toLowerCase())
        .filter(Boolean),
    );
    if (stages.has('pending')) {
      and.push({ status: SalOrderStatus.CONFIRMED }, { invoicedAt: null });
    }
    if (stages.has('treated')) {
      and.push({ fulfilledAt: { not: null } });
    }
    if (stages.has('invoiced')) {
      and.push({ invoicedAt: { not: null } });
    }
    if (stages.has('accounted')) {
      and.push({ accountedAt: { not: null } });
    }
    if (opts.q?.trim()) {
      const q = opts.q.trim();
      const matchingCustomers = await this.prisma.cusCustomer.findMany({
        where: {
          companyId,
          deletedAt: null,
          OR: [
            { code: { contains: q, mode: 'insensitive' } },
            { nickname: { contains: q, mode: 'insensitive' } },
            {
              party: { legalName: { contains: q, mode: 'insensitive' } },
            },
          ],
        },
        select: { id: true },
        take: 100,
      });
      const customerIds = matchingCustomers.map((c) => c.id);
      and.push({
        OR: [
          { number: { contains: q, mode: 'insensitive' } },
          { notes: { contains: q, mode: 'insensitive' } },
          { preferredDriver: { contains: q, mode: 'insensitive' } },
          ...(customerIds.length > 0
            ? [{ customerId: { in: customerIds } }]
            : []),
        ],
      });
    }
    if (and.length > 0) {
      where.AND = and;
    }

    const rows = await this.prisma.salOrder.findMany({
      where,
      include: { lines: { orderBy: { lineNo: 'asc' } } },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    });

    const page = rows.slice(0, limit);
    const nextCursor = rows.length > limit ? page[page.length - 1].id : null;
    const enriched = await this.enrichMany(companyId, page);
    return { items: enriched, nextCursor };
  }

  async get(companyId: string, id: string): Promise<SalesOrderDto> {
    const row = await this.findActive(companyId, id);
    let dto = await this.enrichOne(companyId, row);
    if (row.status === SalOrderStatus.CONFIRMED && !dto.invoice) {
      const invoice = await this.ensureAutoDraftInvoice(companyId, row);
      dto = { ...dto, invoice };
    } else if (row.status === SalOrderStatus.CONFIRMED) {
      dto = { ...dto, invoice: await this.findOrderInvoice(companyId, row.id) };
    }
    return dto;
  }

  async create(
    companyId: string,
    dto: CreateSalesOrderDto,
  ): Promise<SalesOrderDto> {
    const settings = await this.getIntakeSettings(companyId);
    if (settings.requireRequestedDate && !dto.requestedDate) {
      throw new SalesException(
        SALES_ERROR_CODES.INVALID_LINE,
        'requestedDate is required by company settings.',
        HttpStatus.BAD_REQUEST,
      );
    }

    await this.assertCustomer(companyId, dto.customerId);
    await this.assertWarehouse(companyId, dto.warehouseId);
    const lineInputs = normalizeSalesLines(dto.lines);
    await this.assertProducts(
      companyId,
      lineInputs.map((l) => l.productId),
    );
    const driver = await this.resolveDriver(
      companyId,
      dto.customerId,
      dto.preferredDriverId ?? null,
      dto.preferredDriver,
    );

    const amountTotal = sumNormalizedLineTotals(lineInputs);
    const number = await this.nextOrderNumber(companyId);
    const currency =
      (dto.currency ?? settings.defaultCurrency).trim() ||
      settings.defaultCurrency;

    const row = await this.prisma.$transaction(async (tx) => {
      const order = await tx.salOrder.create({
        data: {
          companyId,
          number,
          customerId: dto.customerId,
          warehouseId: dto.warehouseId,
          requestedDate: dto.requestedDate
            ? new Date(dto.requestedDate)
            : new Date(new Date().toISOString().slice(0, 10)),
          currency,
          notes: dto.notes?.trim() || null,
          preferredDriver: driver.label,
          preferredDriverId: driver.id,
          amountTotal,
          status: SalOrderStatus.DRAFT,
          lines: {
            create: lineInputs.map((l, idx) => ({
              companyId,
              lineNo: idx + 1,
              productId: l.productId,
              qty: l.qty,
              unitPrice: l.unitPrice,
              discountPct: l.discountPct,
              lineTotal: l.lineTotal,
            })),
          },
        },
        include: { lines: { orderBy: { lineNo: 'asc' } } },
      });

      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'sal_order',
        aggregateId: order.id,
        eventType: SALES_EVENT_TYPES.CREATED,
        payloadJson: {
          orderId: order.id,
          number: order.number,
          customerId: order.customerId,
          status: order.status,
          amountTotal: order.amountTotal.toString(),
        },
      });

      return order;
    });

    const shouldConfirm =
      dto.confirmAfter === true ||
      (dto.confirmAfter !== false && settings.autoConfirmOnCreate);
    if (shouldConfirm) {
      return this.confirm(companyId, row.id);
    }

    return this.enrichOne(companyId, row);
  }

  async update(
    companyId: string,
    id: string,
    dto: UpdateSalesOrderDto,
  ): Promise<SalesOrderDto> {
    const existing = await this.findActive(companyId, id);
    if (existing.status !== SalOrderStatus.DRAFT) {
      throw new SalesException(
        SALES_ERROR_CODES.INVALID_STATUS,
        'Only draft orders can be updated.',
        HttpStatus.CONFLICT,
      );
    }
    if (existing.version !== dto.version) {
      throw new SalesException(
        SALES_ERROR_CODES.VERSION_CONFLICT,
        'Order changed concurrently — reload.',
        HttpStatus.CONFLICT,
      );
    }

    const customerId = dto.customerId ?? existing.customerId;
    const warehouseId = dto.warehouseId ?? existing.warehouseId;
    await this.assertCustomer(companyId, customerId);
    await this.assertWarehouse(companyId, warehouseId);
    const driver =
      dto.preferredDriverId !== undefined ||
      dto.preferredDriver !== undefined ||
      dto.customerId !== undefined
        ? await this.resolveDriver(
            companyId,
            customerId,
            dto.preferredDriverId !== undefined
              ? dto.preferredDriverId
              : existing.preferredDriverId,
            dto.preferredDriver !== undefined
              ? dto.preferredDriver
              : existing.preferredDriver,
          )
        : { id: existing.preferredDriverId, label: existing.preferredDriver };

    const lineInputs = dto.lines
      ? normalizeSalesLines(dto.lines)
      : existing.lines.map((l) => ({
          productId: l.productId,
          qty: l.qty,
          unitPrice: l.unitPrice,
          discountPct: l.discountPct,
          lineTotal: l.lineTotal,
        }));

    if (dto.lines) {
      await this.assertProducts(
        companyId,
        lineInputs.map((l) => l.productId),
      );
    }

    const amountTotal = sumNormalizedLineTotals(lineInputs);

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.salOrder.updateMany({
        where: { id, companyId, version: dto.version, deletedAt: null },
        data: {
          customerId,
          warehouseId,
          requestedDate:
            dto.requestedDate === undefined
              ? undefined
              : dto.requestedDate
                ? new Date(dto.requestedDate)
                : null,
          currency:
            dto.currency !== undefined
              ? dto.currency.trim() || 'TND'
              : undefined,
          notes:
            dto.notes === undefined ? undefined : dto.notes?.trim() || null,
          preferredDriver:
            dto.preferredDriver === undefined &&
            dto.preferredDriverId === undefined
              ? undefined
              : driver.label,
          preferredDriverId:
            dto.preferredDriver === undefined &&
            dto.preferredDriverId === undefined
              ? undefined
              : driver.id,
          amountTotal,
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) {
        throw new SalesException(
          SALES_ERROR_CODES.VERSION_CONFLICT,
          'Order changed concurrently — reload.',
          HttpStatus.CONFLICT,
        );
      }

      if (dto.lines) {
        await tx.salOrderLine.deleteMany({ where: { orderId: id, companyId } });
        await tx.salOrderLine.createMany({
          data: lineInputs.map((l, idx) => ({
            companyId,
            orderId: id,
            lineNo: idx + 1,
            productId: l.productId,
            qty: l.qty,
            unitPrice: l.unitPrice,
            discountPct: l.discountPct,
            lineTotal: l.lineTotal,
          })),
        });
      }

      return tx.salOrder.findFirstOrThrow({
        where: { id, companyId },
        include: { lines: { orderBy: { lineNo: 'asc' } } },
      });
    });

    return this.enrichOne(companyId, row);
  }

  async confirm(companyId: string, id: string): Promise<SalesOrderDto> {
    const order = await this.findActive(companyId, id);
    if (order.status !== SalOrderStatus.DRAFT) {
      throw new SalesException(
        SALES_ERROR_CODES.INVALID_STATUS,
        'Only draft orders can be confirmed.',
        HttpStatus.CONFLICT,
      );
    }
    if (order.lines.length === 0) {
      throw new SalesException(
        SALES_ERROR_CODES.EMPTY_LINES,
        'Order has no lines.',
        HttpStatus.BAD_REQUEST,
      );
    }

    await this.assertCreditPolicy(
      companyId,
      order.customerId,
      Number(order.amountTotal.toString()),
    );
    await this.assertWarehouse(companyId, order.warehouseId);

    const settings = await this.getIntakeSettings(companyId);
    const reserved: { productId: string; qty: number }[] = [];
    let stockShortage = false;
    if (settings.reserveOnConfirm) {
      for (const line of order.lines) {
        try {
          await this.inventory.reserve(companyId, {
            productId: line.productId,
            warehouseId: order.warehouseId,
            qty: Number(line.qty.toString()),
            refType: SALES_RESERVE_REF_TYPE,
            refId: order.id,
          });
          reserved.push({
            productId: line.productId,
            qty: Number(line.qty.toString()),
          });
        } catch {
          // D333 — rupture tolérée : on confirme quand même, la feuille de
          // préparation montre le stock disponible et le préparateur ajuste.
          stockShortage = true;
        }
      }
      if (stockShortage) {
        for (const r of reserved.reverse()) {
          try {
            await this.inventory.release(companyId, {
              productId: r.productId,
              warehouseId: order.warehouseId,
              qty: r.qty,
              refType: SALES_RESERVE_REF_TYPE,
              refId: order.id,
            });
          } catch {
            // best-effort compensate
          }
        }
        reserved.length = 0;
      }
    }

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.salOrder.updateMany({
        where: {
          id,
          companyId,
          status: SalOrderStatus.DRAFT,
          deletedAt: null,
        },
        data: {
          status: SalOrderStatus.CONFIRMED,
          confirmedAt: new Date(),
          stockShortage,
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) {
        for (const r of reserved.reverse()) {
          try {
            await this.inventory.release(companyId, {
              productId: r.productId,
              warehouseId: order.warehouseId,
              qty: r.qty,
              refType: SALES_RESERVE_REF_TYPE,
              refId: order.id,
            });
          } catch {
            // best-effort
          }
        }
        throw new SalesException(
          SALES_ERROR_CODES.VERSION_CONFLICT,
          'Order status changed during confirm.',
          HttpStatus.CONFLICT,
        );
      }

      const fresh = await tx.salOrder.findFirstOrThrow({
        where: { id, companyId },
        include: { lines: { orderBy: { lineNo: 'asc' } } },
      });

      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'sal_order',
        aggregateId: fresh.id,
        eventType: SALES_EVENT_TYPES.CONFIRMED,
        payloadJson: {
          orderId: fresh.id,
          number: fresh.number,
          customerId: fresh.customerId,
          warehouseId: fresh.warehouseId,
          amountTotal: fresh.amountTotal.toString(),
          lineCount: fresh.lines.length,
          stockShortage,
        },
      });

      return fresh;
    });

    const invoice = await this.ensureAutoDraftInvoice(companyId, row);
    const dto = await this.enrichOne(companyId, row);
    dto.invoice = invoice;
    return dto;
  }

  async cancel(companyId: string, id: string): Promise<SalesOrderDto> {
    const order = await this.findActive(companyId, id);
    if (order.status === SalOrderStatus.CANCELLED) {
      return this.enrichOne(companyId, order);
    }
    if (
      order.status !== SalOrderStatus.DRAFT &&
      order.status !== SalOrderStatus.CONFIRMED
    ) {
      throw new SalesException(
        SALES_ERROR_CODES.INVALID_STATUS,
        'Order cannot be cancelled.',
        HttpStatus.CONFLICT,
      );
    }

    /** D336 — le reste suit DELIVERED : commande livrée non annulable. */
    if (order.lines.some((l) => Number(l.deliveredQty?.toString() ?? 0) > 0)) {
      throw new SalesException(
        SALES_ERROR_CODES.INVALID_STATUS,
        'Order with delivered quantity cannot be cancelled.',
        HttpStatus.CONFLICT,
      );
    }

    if (order.status === SalOrderStatus.CONFIRMED) {
      const settings = await this.getIntakeSettings(companyId);
      if (settings.reserveOnConfirm) {
        for (const line of order.lines) {
          await this.inventory.releaseUpTo(companyId, {
            productId: line.productId,
            warehouseId: order.warehouseId,
            qty: Number(line.qty.toString()),
            refType: SALES_RESERVE_REF_TYPE,
            refId: order.id,
          });
        }
      }
    }

    const row = await this.prisma.$transaction(async (tx) => {
      await tx.salOrder.updateMany({
        where: { id, companyId, deletedAt: null },
        data: {
          status: SalOrderStatus.CANCELLED,
          cancelledAt: new Date(),
          version: { increment: 1 },
        },
      });
      const fresh = await tx.salOrder.findFirstOrThrow({
        where: { id, companyId },
        include: { lines: { orderBy: { lineNo: 'asc' } } },
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'sal_order',
        aggregateId: fresh.id,
        eventType: SALES_EVENT_TYPES.CANCELLED,
        payloadJson: {
          orderId: fresh.id,
          number: fresh.number,
          previousStatus: order.status,
        },
      });
      return fresh;
    });

    return this.enrichOne(companyId, row);
  }

  private async findActive(
    companyId: string,
    id: string,
  ): Promise<OrderWithLines> {
    const row = await this.prisma.salOrder.findFirst({
      where: { id, companyId, deletedAt: null },
      include: { lines: { orderBy: { lineNo: 'asc' } } },
    });
    if (!row) {
      throw new SalesException(
        SALES_ERROR_CODES.NOT_FOUND,
        'Sales order not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return row;
  }

  private async assertCustomer(companyId: string, customerId: string) {
    const customer = await this.prisma.cusCustomer.findFirst({
      where: { id: customerId, companyId, deletedAt: null },
      include: { party: true },
    });
    if (!customer) {
      throw new SalesException(
        SALES_ERROR_CODES.CUSTOMER_NOT_FOUND,
        'Customer not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return customer;
  }

  /**
   * Credit policy: inactive / blocked always.
   * Optional exposure vs limit when finance.credit.enforce is true.
   */
  private async assertCreditPolicy(
    companyId: string,
    customerId: string,
    orderAmount: number,
  ) {
    const customer = await this.assertCustomer(companyId, customerId);
    if (customer.status !== CusCustomerStatus.ACTIVE) {
      throw new SalesException(
        SALES_ERROR_CODES.CREDIT_DENIED,
        'Customer is inactive — confirm denied.',
        HttpStatus.CONFLICT,
      );
    }
    if (customer.blocked === true) {
      throw new SalesException(
        SALES_ERROR_CODES.CUSTOMER_BLOCKED,
        'Customer is blocked — confirm denied.',
        HttpStatus.CONFLICT,
      );
    }
    if (customer.party.status === MdPartyStatus.BLOCKED) {
      throw new SalesException(
        SALES_ERROR_CODES.CUSTOMER_BLOCKED,
        'Customer party is blocked — confirm denied.',
        HttpStatus.CONFLICT,
      );
    }

    const enforce = await this.isCreditEnforceEnabled(companyId);
    if (!enforce) return;

    const snap = await this.finance.creditSnapshot(companyId, customerId);
    if (snap.creditLimit == null) return;

    const outstanding = Number(snap.outstandingBalance);
    const limit = Number(snap.creditLimit);
    const exposure = round3(outstanding + Math.max(0, orderAmount));
    if (exposure > limit + 1e-9) {
      throw new SalesException(
        SALES_ERROR_CODES.CREDIT_DENIED,
        `Credit limit exceeded (outstanding ${outstanding.toFixed(3)} + order ${orderAmount.toFixed(3)} > limit ${limit.toFixed(3)} ${snap.currency}).`,
        HttpStatus.CONFLICT,
        {
          outstanding: outstanding.toFixed(3),
          orderAmount: orderAmount.toFixed(3),
          creditLimit: limit.toFixed(3),
          currency: snap.currency,
        },
      );
    }
  }

  private async isCreditEnforceEnabled(companyId: string): Promise<boolean> {
    const row = await this.prisma.setValue.findFirst({
      where: {
        defKey: FINANCE_SETTING_KEYS.CREDIT_ENFORCE,
        scopeKey: `company:${companyId}`,
        deletedAt: null,
      },
    });
    if (!row) {
      return FINANCE_SETTING_DEFAULTS[FINANCE_SETTING_KEYS.CREDIT_ENFORCE];
    }
    const raw = row.valueJson;
    if (typeof raw === 'boolean') return raw;
    if (typeof raw === 'string') return raw === 'true' || raw === '1';
    return Boolean(raw);
  }

  private async assertWarehouse(companyId: string, warehouseId: string) {
    const wh = await this.prisma.invWarehouse.findFirst({
      where: { id: warehouseId, companyId, deletedAt: null, active: true },
    });
    if (!wh) {
      throw new SalesException(
        SALES_ERROR_CODES.WAREHOUSE_NOT_FOUND,
        'Warehouse not found.',
        HttpStatus.NOT_FOUND,
      );
    }
  }

  private async assertProducts(companyId: string, productIds: string[]) {
    const unique = [...new Set(productIds)];
    const products = await this.prisma.prdProduct.findMany({
      where: {
        companyId,
        id: { in: unique },
        deletedAt: null,
        status: { in: [PrdProductStatus.ACTIVE, PrdProductStatus.DRAFT] },
      },
      select: { id: true },
    });
    if (products.length !== unique.length) {
      throw new SalesException(
        SALES_ERROR_CODES.PRODUCT_NOT_FOUND,
        'One or more products not found.',
        HttpStatus.NOT_FOUND,
      );
    }
  }

  private async nextOrderNumber(companyId: string): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `SO-${year}-`;
    const count = await this.prisma.salOrder.count({
      where: { companyId, number: { startsWith: prefix } },
    });
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
  }

  /**
   * D333 — résolution du livreur : id explicite → livreur habituel du client →
   * employé actif affecté à la zone du client → libellé libre saisi.
   */
  private async resolveDriver(
    companyId: string,
    customerId: string,
    explicitId: string | null,
    explicitLabel: string | null | undefined,
  ): Promise<{ id: string | null; label: string | null }> {
    const label = explicitLabel?.trim() || null;

    if (explicitId) {
      const emp = await this.prisma.hrEmployee.findFirst({
        where: { id: explicitId, companyId, deletedAt: null },
        select: { id: true, displayName: true },
      });
      if (emp) return { id: emp.id, label: label ?? emp.displayName };
    }
    if (label) return { id: null, label };

    const customer = await this.prisma.cusCustomer.findFirst({
      where: { id: customerId, companyId, deletedAt: null },
      select: { habitualDriverId: true, zoneId: true },
    });
    if (!customer) return { id: null, label: null };

    if (customer.habitualDriverId) {
      const emp = await this.prisma.hrEmployee.findFirst({
        where: {
          id: customer.habitualDriverId,
          companyId,
          deletedAt: null,
          status: HrEmployeeStatus.ACTIVE,
        },
        select: { id: true, displayName: true },
      });
      if (emp) return { id: emp.id, label: emp.displayName };
    }

    if (customer.zoneId) {
      const emp = await this.prisma.hrEmployee.findFirst({
        where: {
          companyId,
          deletedAt: null,
          status: HrEmployeeStatus.ACTIVE,
          deliveryZoneId: customer.zoneId,
        },
        select: { id: true, displayName: true },
        orderBy: { displayName: 'asc' },
      });
      if (emp) return { id: emp.id, label: emp.displayName };
    }

    return { id: null, label: null };
  }

  /**
   * D333 — facture brouillon auto à la confirmation, idempotente par commande.
   * Le prix unitaire HT = lineTotal / qty (prix net après remise) pour que la
   * pesée (modification du qty) recalcule le montant correctement.
   * Échec toléré : jamais bloquant pour le workflow commande.
   */
  private async ensureAutoDraftInvoice(
    companyId: string,
    order: OrderWithLines,
  ): Promise<{ id: string; number: string; status: string } | null> {
    try {
      const existing = await this.prisma.finInvoice.findFirst({
        where: {
          companyId,
          salesOrderId: order.id,
          deletedAt: null,
          status: { in: [FinInvoiceStatus.DRAFT, FinInvoiceStatus.ISSUED] },
        },
        select: { id: true, number: true, status: true },
      });
      if (existing) {
        return { ...existing, status: existing.status.toString() };
      }

      const customer = await this.prisma.cusCustomer.findFirst({
        where: { id: order.customerId, companyId, deletedAt: null },
        select: { fulfillmentDoc: true },
      });

      const invoice = await this.invoices.create(companyId, {
        customerId: order.customerId,
        salesOrderId: order.id,
        fulfillmentDoc: customer?.fulfillmentDoc ?? 'DELIVERY_NOTE',
        label: `Facture ${order.number}`,
        notes:
          'Brouillon généré automatiquement à la confirmation — saisir les poids réels avant émission.',
        currency: order.currency,
        lines: order.lines.map((l) => {
          const qty = Number(l.qty.toString());
          const lineTotal = Number(l.lineTotal.toString());
          return {
            description: `Commande ${order.number}`,
            qty,
            unitPriceHt: qty > 0 ? round3(lineTotal / qty) : 0,
            productId: l.productId,
          };
        }),
        issue: false,
      });

      return {
        id: invoice.id,
        number: invoice.number,
        status: invoice.status,
      };
    } catch {
      await this.prisma.$transaction(async (tx) => {
        await this.outbox.enqueue(tx, {
          companyId,
          aggregateType: 'sal_order',
          aggregateId: order.id,
          eventType: 'sales.invoice_draft_failed',
          payloadJson: { orderId: order.id, number: order.number },
        });
      });
      return null;
    }
  }

  private async findOrderInvoice(
    companyId: string,
    orderId: string,
  ): Promise<{ id: string; number: string; status: string } | null> {
    const existing = await this.prisma.finInvoice.findFirst({
      where: {
        companyId,
        salesOrderId: orderId,
        deletedAt: null,
        status: { in: [FinInvoiceStatus.DRAFT, FinInvoiceStatus.ISSUED] },
      },
      select: { id: true, number: true, status: true },
    });
    return existing
      ? { ...existing, status: existing.status.toString() }
      : null;
  }

  /** D333 — livreurs actifs (employés) pour la liste déroulante de prise de commande. */
  async listDrivers(companyId: string): Promise<
    Array<{
      id: string;
      displayName: string;
      deliveryZoneId: string | null;
      deliveryZoneName: string | null;
    }>
  > {
    const employees = await this.prisma.hrEmployee.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: HrEmployeeStatus.ACTIVE,
      },
      select: {
        id: true,
        displayName: true,
        deliveryZoneId: true,
        deliveryZone: { select: { name: true } },
      },
      orderBy: { displayName: 'asc' },
    });
    return employees.map((e) => ({
      id: e.id,
      displayName: e.displayName,
      deliveryZoneId: e.deliveryZoneId,
      deliveryZoneName: e.deliveryZone?.name ?? null,
    }));
  }

  /** D333 — feuille de préparation : commandes confirmées groupées par livreur → client. */
  /**
   * D334 — file automatique préparateur : commandes confirmées en attente de
   * préparation (même base que la feuille de préparation, aplatie).
   */
  async preparationQueue(companyId: string): Promise<SalesPreparationQueue> {
    const orders = await this.prisma.salOrder.findMany({
      where: { companyId, deletedAt: null, status: SalOrderStatus.CONFIRMED },
      include: {
        lines: { orderBy: { lineNo: 'asc' } },
        preferredDriverEmp: { select: { id: true, displayName: true } },
      },
      orderBy: [{ requestedDate: 'asc' }, { number: 'asc' }],
      take: 200,
    });
    const orderIds = orders.map((o) => o.id);
    const customerIds = [...new Set(orders.map((o) => o.customerId))];
    const [invoices, customers] = await Promise.all([
      orderIds.length
        ? this.prisma.finInvoice.findMany({
            where: {
              companyId,
              salesOrderId: { in: orderIds },
              deletedAt: null,
              status: {
                in: [FinInvoiceStatus.DRAFT, FinInvoiceStatus.ISSUED],
              },
            },
            select: {
              id: true,
              number: true,
              status: true,
              salesOrderId: true,
            },
          })
        : [],
      customerIds.length
        ? this.prisma.cusCustomer.findMany({
            where: { companyId, id: { in: customerIds }, deletedAt: null },
            include: { party: { select: { legalName: true } } },
          })
        : [],
    ]);
    const invoiceMap = new Map(invoices.map((i) => [i.salesOrderId, i]));
    const customerMap = new Map(customers.map((c) => [c.id, c]));

    return {
      orders: orders.map((o) => {
        const invoice = invoiceMap.get(o.id) ?? null;
        const customer = customerMap.get(o.customerId);
        return {
          id: o.id,
          number: o.number,
          customerCode: customer?.code ?? null,
          customerName: customer?.party.legalName ?? null,
          requestedDate: o.requestedDate
            ? o.requestedDate.toISOString().slice(0, 10)
            : null,
          lineCount: o.lines.length,
          totalQty: o.lines
            .reduce((sum, l) => sum + Number(l.qty.toString()), 0)
            .toString(),
          amountTotal: o.amountTotal.toString(),
          driverLabel:
            o.preferredDriverEmp?.displayName ?? o.preferredDriver ?? null,
          stockShortage: o.stockShortage,
          invoice: invoice
            ? { id: invoice.id, number: invoice.number, status: invoice.status }
            : null,
        };
      }),
    };
  }

  async preparationSheet(
    companyId: string,
    opts: { date?: string; driverId?: string } = {},
  ): Promise<SalesPreparationSheet> {
    const day = opts.date?.trim() ? opts.date.trim() : null;
    const driverFilter = opts.driverId?.trim() ? opts.driverId.trim() : null;
    const requestedAt = day ? new Date(`${day}T00:00:00.000Z`) : null;
    const requestedEnd = day
      ? new Date(new Date(`${day}T00:00:00.000Z`).getTime() + 86400000)
      : null;

    /** D336 — les commandes antérieures à D333 portent un livreur en texte libre. */
    let driverClause: Prisma.SalOrderWhereInput = {};
    if (driverFilter) {
      const emp = await this.prisma.hrEmployee.findFirst({
        where: { id: driverFilter, companyId, deletedAt: null },
        select: { displayName: true },
      });
      driverClause = {
        OR: [
          { preferredDriverId: driverFilter },
          ...(emp ? [{ preferredDriver: emp.displayName }] : []),
        ],
      };
    }

    const orders = await this.prisma.salOrder.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: SalOrderStatus.CONFIRMED,
        ...driverClause,
        ...(requestedAt && requestedEnd
          ? {
              requestedDate: {
                gte: requestedAt,
                lt: requestedEnd,
              },
            }
          : {}),
      },
      include: {
        lines: { orderBy: { lineNo: 'asc' } },
        preferredDriverEmp: { select: { id: true, displayName: true } },
      },
      orderBy: [{ requestedDate: 'asc' }, { number: 'asc' }],
    });

    const productIds = [
      ...new Set(orders.flatMap((o) => o.lines.map((l) => l.productId))),
    ];
    const customerIds = [...new Set(orders.map((o) => o.customerId))];
    const warehouseIds = [...new Set(orders.map((o) => o.warehouseId))];

    const [products, customers, balances] = await Promise.all([
      this.prisma.prdProduct.findMany({
        where: { companyId, id: { in: productIds } },
        select: { id: true, sku: true, name: true, uom: true },
      }),
      this.prisma.cusCustomer.findMany({
        where: { companyId, id: { in: customerIds } },
        include: { party: true },
      }),
      this.prisma.invBalance.findMany({
        where: { companyId, warehouseId: { in: warehouseIds } },
        select: {
          warehouseId: true,
          productId: true,
          onHand: true,
          reserved: true,
        },
      }),
    ]);

    const productMap = new Map(products.map((p) => [p.id, p]));
    const customerMap = new Map(customers.map((c) => [c.id, c]));
    const balanceMap = new Map(
      balances.map((b) => [`${b.warehouseId}:${b.productId}`, b]),
    );

    const groups = new Map<
      string,
      {
        driverId: string | null;
        driverLabel: string;
        orders: SalesPreparationSheetOrder[];
        clients: Map<
          string,
          {
            customerId: string;
            customerCode: string | null;
            customerName: string | null;
            orderIds: string[];
            totals: TotalsAcc;
          }
        >;
        totals: TotalsAcc;
      }
    >();
    const sheetTotals = newTotalsAcc();

    for (const order of orders) {
      const driverId =
        order.preferredDriverId ?? order.preferredDriverEmp?.id ?? null;
      const driverLabel =
        order.preferredDriverEmp?.displayName ??
        order.preferredDriver ??
        'Sans livreur';
      const key = driverId ?? `__free__${driverLabel}`;
      let group = groups.get(key);
      if (!group) {
        group = {
          driverId,
          driverLabel,
          orders: [],
          clients: new Map(),
          totals: newTotalsAcc(),
        };
        groups.set(key, group);
      }
      const customer = customerMap.get(order.customerId);
      const entry: SalesPreparationSheetOrder = {
        orderId: order.id,
        number: order.number,
        customerId: order.customerId,
        customerCode: customer?.code ?? null,
        customerName: customer?.party.legalName ?? null,
        requestedDate: order.requestedDate
          ? order.requestedDate.toISOString().slice(0, 10)
          : null,
        stockShortage: order.stockShortage,
        version: order.version,
        lines: order.lines.map((l) => {
          const p = productMap.get(l.productId);
          const qty = Number(l.qty.toString());
          const delivered =
            l.deliveredQty != null ? Number(l.deliveredQty.toString()) : 0;
          const bal = balanceMap.get(`${order.warehouseId}:${l.productId}`);
          const available = bal
            ? round3(
                Number(bal.onHand.toString()) - Number(bal.reserved.toString()),
              )
            : 0;
          return {
            productId: l.productId,
            sku: p?.sku ?? null,
            name: p?.name ?? null,
            uom: p?.uom ?? null,
            qty: l.qty.toString(),
            deliveredQty: round3(delivered).toString(),
            remainingQty: Math.max(0, round3(qty - delivered)).toString(),
            availableQty: available.toString(),
            unitPrice: l.unitPrice.toString(),
            lineTotal: l.lineTotal.toString(),
          };
        }),
      };
      group.orders.push(entry);

      const amount = {
        currency: order.currency,
        amountTotal: order.amountTotal.toString(),
        lines: entry.lines,
      };
      addOrderToTotals(group.totals, amount);
      addOrderToTotals(sheetTotals, amount);

      let client = group.clients.get(order.customerId);
      if (!client) {
        client = {
          customerId: order.customerId,
          customerCode: entry.customerCode,
          customerName: entry.customerName,
          orderIds: [],
          totals: newTotalsAcc(),
        };
        group.clients.set(order.customerId, client);
      }
      client.orderIds.push(order.id);
      addOrderToTotals(client.totals, amount);
    }

    return {
      date: day,
      drivers: [...groups.values()].map((g) => ({
        driverId: g.driverId,
        driverLabel: g.driverLabel,
        orders: g.orders,
        clients: [...g.clients.values()].map((c) => ({
          customerId: c.customerId,
          customerCode: c.customerCode,
          customerName: c.customerName,
          orderIds: c.orderIds,
          totals: serializeTotals(c.totals),
        })),
        totals: serializeTotals(g.totals),
      })),
      totals: serializeTotals(sheetTotals),
    };
  }

  private async enrichMany(
    companyId: string,
    rows: OrderWithLines[],
  ): Promise<SalesOrderDto[]> {
    if (rows.length === 0) return [];
    const customerIds = [...new Set(rows.map((r) => r.customerId))];
    const warehouseIds = [...new Set(rows.map((r) => r.warehouseId))];
    const orderIds = rows.map((r) => r.id);
    const driverIds = [
      ...new Set(
        rows
          .map((r) => r.preferredDriverId)
          .filter((id): id is string => typeof id === 'string'),
      ),
    ];
    const productIds = [
      ...new Set(rows.flatMap((r) => r.lines.map((l) => l.productId))),
    ];

    const [customers, warehouses, products, invoices, drivers] =
      await Promise.all([
        this.prisma.cusCustomer.findMany({
          where: { companyId, id: { in: customerIds } },
          include: { party: true },
        }),
        this.prisma.invWarehouse.findMany({
          where: { companyId, id: { in: warehouseIds } },
        }),
        this.prisma.prdProduct.findMany({
          where: { companyId, id: { in: productIds } },
          select: { id: true, sku: true, name: true, weighAtInvoicing: true },
        }),
        this.prisma.finInvoice.findMany({
          where: {
            companyId,
            salesOrderId: { in: orderIds },
            deletedAt: null,
            status: {
              in: [FinInvoiceStatus.DRAFT, FinInvoiceStatus.ISSUED],
            },
          },
          select: {
            id: true,
            number: true,
            status: true,
            salesOrderId: true,
          },
          orderBy: { createdAt: 'desc' },
        }),
        driverIds.length > 0
          ? this.prisma.hrEmployee.findMany({
              where: { companyId, id: { in: driverIds }, deletedAt: null },
              select: { id: true, displayName: true },
            })
          : [],
      ]);

    const customerMap = new Map(customers.map((c) => [c.id, c]));
    const warehouseMap = new Map(warehouses.map((w) => [w.id, w]));
    const productMap = new Map(products.map((p) => [p.id, p]));
    const invoiceMap = new Map(
      invoices
        .filter((i) => i.salesOrderId)
        .map((i) => [i.salesOrderId as string, i]),
    );
    const driverMap = new Map(drivers.map((d) => [d.id, d]));

    return rows.map((row) => {
      const invoice = invoiceMap.get(row.id);
      return serializeOrder(
        row,
        customerMap.get(row.customerId),
        warehouseMap.get(row.warehouseId),
        productMap,
        invoice
          ? {
              id: invoice.id,
              number: invoice.number,
              status: invoice.status.toString(),
            }
          : null,
        row.preferredDriverId
          ? (driverMap.get(row.preferredDriverId)?.displayName ?? null)
          : null,
      );
    });
  }

  private async enrichOne(
    companyId: string,
    row: OrderWithLines,
  ): Promise<SalesOrderDto> {
    const [dto] = await this.enrichMany(companyId, [row]);
    return dto;
  }
}

function serializeOrder(
  row: OrderWithLines,
  customer?: {
    code: string;
    blocked: boolean;
    creditStatus: CusCreditStatus;
    party: { legalName: string; status: MdPartyStatus };
  } | null,
  warehouse?: { code: string } | null,
  products?: Map<
    string,
    { sku: string; name: string; weighAtInvoicing: boolean }
  >,
  invoice?: { id: string; number: string; status: string } | null,
  driverName?: string | null,
): SalesOrderDto {
  const lines = row.lines.map((l) => {
    const p = products?.get(l.productId);
    const qty = Number(l.qty.toString());
    const delivered =
      l.deliveredQty != null ? Number(l.deliveredQty.toString()) : 0;
    const remaining = Math.max(0, round3(qty - delivered));
    return {
      id: l.id,
      lineNo: l.lineNo,
      productId: l.productId,
      productSku: p?.sku ?? null,
      productName: p?.name ?? null,
      weighAtInvoicing: p?.weighAtInvoicing ?? false,
      qty: l.qty.toString(),
      unitPrice: l.unitPrice.toString(),
      discountPct: l.discountPct.toString(),
      lineTotal: l.lineTotal.toString(),
      deliveredQty: round3(delivered).toString(),
      remainingQty: remaining.toString(),
    };
  });

  return {
    id: row.id,
    companyId: row.companyId,
    number: row.number,
    customerId: row.customerId,
    customerCode: customer?.code ?? null,
    customerName: customer?.party.legalName ?? null,
    warehouseId: row.warehouseId,
    warehouseCode: warehouse?.code ?? null,
    status: row.status,
    fulfillmentStatus: fulfillmentOf(lines),
    requestedDate: row.requestedDate
      ? row.requestedDate.toISOString().slice(0, 10)
      : null,
    currency: row.currency,
    notes: row.notes,
    preferredDriver: row.preferredDriver,
    preferredDriverId: row.preferredDriverId,
    preferredDriverName: driverName ?? row.preferredDriver,
    customerBlocked:
      customer?.blocked === true ||
      customer?.creditStatus === CusCreditStatus.BLOCKED ||
      customer?.party.status === MdPartyStatus.BLOCKED,
    stockShortage: row.stockShortage,
    invoice: invoice ?? null,
    amountTotal: row.amountTotal.toString(),
    version: row.version,
    confirmedAt: row.confirmedAt?.toISOString() ?? null,
    cancelledAt: row.cancelledAt?.toISOString() ?? null,
    fulfilledAt: row.fulfilledAt?.toISOString() ?? null,
    invoicedAt: row.invoicedAt?.toISOString() ?? null,
    accountedAt: row.accountedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    lines,
  };
}

function fulfillmentOf(
  lines: Array<{ qty: string; deliveredQty: string }>,
): SalesFulfillmentStatus {
  if (lines.length === 0) return 'NONE';
  let anyDelivered = false;
  let anyRemaining = false;
  for (const l of lines) {
    const delivered = Number(l.deliveredQty);
    const qty = Number(l.qty);
    if (delivered > 1e-9) anyDelivered = true;
    if (delivered + 1e-9 < qty) anyRemaining = true;
  }
  if (!anyDelivered) return 'NONE';
  if (anyRemaining) return 'PARTIAL';
  return 'FULL';
}

type TotalsAcc = {
  orderCount: number;
  lineCount: number;
  qty: Map<string, { ordered: number; remaining: number }>;
  amounts: Map<string, number>;
};

function newTotalsAcc(): TotalsAcc {
  return { orderCount: 0, lineCount: 0, qty: new Map(), amounts: new Map() };
}

function addOrderToTotals(
  acc: TotalsAcc,
  order: {
    currency: string;
    amountTotal: string;
    lines: Array<{ uom: string | null; qty: string; remainingQty: string }>;
  },
): void {
  acc.orderCount += 1;
  acc.lineCount += order.lines.length;
  for (const line of order.lines) {
    const uom = line.uom ?? '';
    const bucket = acc.qty.get(uom) ?? { ordered: 0, remaining: 0 };
    bucket.ordered += Number(line.qty);
    bucket.remaining += Number(line.remainingQty);
    acc.qty.set(uom, bucket);
  }
  acc.amounts.set(
    order.currency,
    (acc.amounts.get(order.currency) ?? 0) + Number(order.amountTotal),
  );
}

function serializeTotals(acc: TotalsAcc): SalesPreparationTotals {
  return {
    orderCount: acc.orderCount,
    lineCount: acc.lineCount,
    qtyByUom: [...acc.qty.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([uom, bucket]) => ({
        uom: uom || null,
        ordered: round3(bucket.ordered).toString(),
        remaining: round3(bucket.remaining).toString(),
      })),
    amounts: [...acc.amounts.entries()]
      .sort((a, b) => a[0].localeCompare(b[0]))
      .map(([currency, total]) => ({
        currency,
        total: round3(total).toString(),
      })),
  };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
