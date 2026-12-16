import { BadRequestException, Injectable } from '@nestjs/common';
import {
  AttAbsenceStatus,
  CusCustomerStatus,
  DlvShipmentStatus,
  FinApBillStatus,
  FinCreditNoteStatus,
  FinInvoiceStatus,
  FinOpenItemSide,
  FinOpenItemStatus,
  FinPaymentStatus,
  FltFuelFillType,
  FltLogKind,
  FltVehicleStatus,
  HrEmployeeStatus,
  InvLotStatus,
  InvMovementType,
  MdRefKind,
  PrdProductStatus,
  Prisma,
  ProcPoStatus,
  ProcReceiptStatus,
  SalOrderStatus,
  SalQuoteStatus,
  SupSupplierStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ModuleRegistryService } from '../modules-registry/module-registry.service';
import type {
  AnalyticsDomainQueryDto,
  AnalyticsGranularity,
  AnalyticsRangeQueryDto,
  ConsumablesConfigDto,
  ConsumablesQueryDto,
  CustomerProductStatsQueryDto,
  FuelStatsQueryDto,
  OrderStatsQueryDto,
  PaymentsStatsQueryDto,
  SalesStatsQueryDto,
} from './analytics.dto';
import type { SeriesInsightsDto } from './analytics-insights';

export type AnalyticsSummaryDto = {
  asOf: string;
  currency: 'TND';
  modules: {
    sales: boolean;
    finance: boolean;
    inventory: boolean;
    delivery: boolean;
  };
  sales: {
    draftCount: number;
    confirmedCount: number;
  } | null;
  finance: {
    openCount: number;
    overdueCount: number;
    outstandingOpen: string;
  } | null;
  inventory: {
    balanceLines: number;
    positiveAvailableLines: number;
    openLots: number;
  } | null;
  delivery: {
    readyCount: number;
    assignedCount: number;
    outCount: number;
  } | null;
  note: string;
};

export type AnalyticsRangeDto = {
  from: string;
  to: string;
  granularity: AnalyticsGranularity;
};

export type AnalyticsFiltersDto = {
  asOf: string;
  range: AnalyticsRangeDto;
  modules: {
    sales: boolean;
    fleet: boolean;
    finance: boolean;
    inventory: boolean;
    delivery: boolean;
    procurement: boolean;
  };
  vehicles: { id: string; code: string; plate: string; status: string }[];
  drivers: { id: string; name: string; matricule: string }[];
  customers: { id: string; code: string; name: string }[];
  suppliers: { id: string; code: string; name: string }[];
  productTypes: { key: string; label: string }[];
  products: { id: string; sku: string; name: string }[];
};

export type FuelStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  kpis: {
    liters: number;
    amountTnd: number;
    distanceKm: number;
    consumptionL100: number | null;
    pricePerLiter: number | null;
    fills: number;
    fullFills: number;
    partialFills: number;
  };
  series: {
    bucket: string;
    liters: number;
    amountTnd: number;
    distanceKm: number;
  }[];
  byVehicle: {
    vehicleId: string;
    code: string | null;
    plate: string | null;
    liters: number;
    amountTnd: number;
    distanceKm: number;
    consumptionL100: number | null;
    fills: number;
  }[];
  byDriver: {
    driverId: string | null;
    label: string | null;
    matricule: string | null;
    liters: number;
    amountTnd: number;
    distanceKm: number;
    consumptionL100: number | null;
    fills: number;
  }[];
};

export type SalesStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  kpis: {
    revenueTnd: number;
    orders: number;
    avgBasketTnd: number;
    customers: number;
    qtySold: number;
    lines: number;
    soldProducts: number;
  };
  series: { bucket: string; revenueTnd: number; orders: number }[];
  topCustomers: {
    customerId: string;
    code: string | null;
    name: string | null;
    revenueTnd: number;
    orders: number;
  }[];
  topProducts: {
    productId: string;
    sku: string | null;
    name: string | null;
    qty: number;
    revenueTnd: number;
    lines: number;
  }[];
  unsold: {
    activeProducts: number;
    total: number;
    items: { productId: string; sku: string; name: string }[];
  };
};

/** Prises de commandes — seuils vs période précédente, pics, produits, clients. */
export type OrderStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  bandPct: number;
  kpis: {
    orders: number;
    lines: number;
    qty: number;
    amountTnd: number;
    avgBasketTnd: number;
    customers: number;
    products: number;
    avgLinesPerOrder: number;
    cancelled: number;
    cancelRate: number | null;
  };
  series: { bucket: string; orders: number; amountTnd: number }[];
  previousSeries: { bucket: string; orders: number; amountTnd: number }[];
  previous: {
    orders: number;
    lines: number;
    qty: number;
    amountTnd: number;
    avgBasketTnd: number;
    customers: number;
  };
  thresholds: {
    key: 'orders' | 'amountTnd' | 'qty' | 'avgBasketTnd';
    current: number;
    previous: number;
    deltaPct: number | null;
    status: 'above' | 'within' | 'below';
  }[];
  peak: {
    bucket: string | null;
    orders: number;
    amountTnd: number;
    weekday: number | null;
    hour: number | null;
    heatCount: number;
  };
  byProduct: {
    productId: string;
    sku: string | null;
    name: string | null;
    qty: number;
    amountTnd: number;
    lines: number;
    share: number;
  }[];
  byCustomer: {
    customerId: string;
    code: string | null;
    name: string | null;
    orders: number;
    amountTnd: number;
    qty: number | null;
    avgBasketTnd: number;
    share: number;
  }[];
  byWeekday: { weekday: number; orders: number; amountTnd: number }[];
  heatmap: { weekday: number; hour: number; count: number }[];
  quotes: {
    total: number;
    accepted: number;
    converted: number;
    conversionRate: number | null;
  };
  catalogue: {
    activeProducts: number;
    orderedProducts: number;
    coverage: number | null;
  };
};

export type FinanceStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  kpis: {
    openCount: number;
    outstandingTnd: number;
    overdueCount: number;
    overdueTnd: number;
    dueSoonTnd: number;
    collectedTnd: number;
    paymentCount: number;
    allocatedTnd: number;
    allocationRate: number | null;
  };
  aging: {
    key: 'notDue' | 'd1_30' | 'd31_60' | 'd61_90' | 'd90plus';
    amountTnd: number;
    count: number;
  }[];
  series: { bucket: string; collectedTnd: number; payments: number }[];
  byMethod: { method: string; amountTnd: number; count: number }[];
  topDebtors: {
    customerId: string;
    code: string | null;
    name: string | null;
    outstandingTnd: number;
    overdueTnd: number;
    openCount: number;
  }[];
};

export type InventoryStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  kpis: {
    onHandQty: number;
    reservedQty: number;
    availableQty: number;
    balanceLines: number;
    openLots: number;
    issuesQty: number;
    coverageDays: number | null;
    dlc7Qty: number;
    dlc30Qty: number;
    dormantCount: number;
  };
  series: { bucket: string; issuesQty: number; adjustNet: number }[];
  byWarehouse: {
    warehouseId: string;
    code: string;
    name: string;
    onHandQty: number;
    availableQty: number;
    lots: number;
  }[];
  byProduct: {
    productId: string;
    sku: string;
    name: string;
    typeKey: string;
    typeLabel: string | null;
    onHandQty: number;
    issuesQty: number;
    coverageDays: number | null;
  }[];
  dlcRisk: {
    lotId: string;
    lotCode: string;
    productId: string;
    sku: string;
    name: string;
    dlc: string;
    daysLeft: number;
    qtyOnHand: number;
  }[];
  dormant: {
    productId: string;
    sku: string;
    name: string;
    onHandQty: number;
    lastMovementAt: string | null;
  }[];
};

export type DeliveryStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  kpis: {
    shipments: number;
    delivered: number;
    failed: number;
    inProgress: number;
    amountDeliveredTnd: number;
    onTimeRate: number | null;
    avgPrepHours: number | null;
    avgDeliveryHours: number | null;
  };
  series: {
    bucket: string;
    created: number;
    delivered: number;
    failed: number;
  }[];
  byStatus: { status: string; count: number }[];
  byDriver: {
    driverLabel: string | null;
    shipments: number;
    delivered: number;
    failed: number;
    amountTnd: number;
    avgDeliveryHours: number | null;
  }[];
  heatmap: { weekday: number; hour: number; count: number }[];
};

export type ProcurementStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  kpis: {
    poCount: number;
    orderedTnd: number;
    receivedTnd: number;
    lateCount: number;
    openCount: number;
    avgLeadDays: number | null;
  };
  series: { bucket: string; orderedTnd: number; poCount: number }[];
  byStatus: { status: string; count: number; amountTnd: number }[];
  topSuppliers: {
    supplierId: string;
    code: string;
    name: string;
    orderedTnd: number;
    poCount: number;
    lateCount: number;
    avgLeadDays: number | null;
  }[];
  topFamilies: {
    typeKey: string;
    typeLabel: string | null;
    orderedTnd: number;
    qty: number;
  }[];
  lateOrders: {
    poId: string;
    number: string;
    supplierName: string;
    expectedDate: string;
    daysLate: number;
    amountTnd: number;
  }[];
};

export type MaterialsStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  kpis: {
    consumedQty: number;
    materialsUsed: number;
    movements: number;
    avgPerDay: number;
    topMaterial: string | null;
    topMaterialQty: number;
    topFamily: string | null;
  };
  series: { bucket: string; qty: number; movements: number }[];
  byMaterial: {
    productId: string;
    sku: string;
    name: string;
    typeKey: string;
    typeLabel: string | null;
    uom: string;
    qty: number;
    movements: number;
  }[];
  byFamily: { typeKey: string; typeLabel: string | null; qty: number }[];
  heatmap: { weekday: number; hour: number; count: number }[];
};

export type LabelStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  kpis: {
    copies: number;
    jobs: number;
    reprints: number;
    queued: number;
    failed: number;
    templates: number;
  };
  series: { bucket: string; copies: number; jobs: number }[];
  byTemplate: {
    templateId: string;
    name: string;
    copies: number;
    jobs: number;
  }[];
  byStatus: { status: string; count: number }[];
};

export type AnalyticsOverviewDto = {
  asOf: string;
  currency: 'TND';
  windowDays: number;
  modules: {
    sales: boolean;
    fleet: boolean;
    finance: boolean;
    inventory: boolean;
    delivery: boolean;
  };
  sales: {
    confirmed: number;
    revenueTnd: number;
    avgBasketTnd: number;
    series: number[];
  } | null;
  fleet: {
    liters: number;
    amountTnd: number;
    distanceKm: number;
    consumptionL100: number | null;
    series: number[];
  } | null;
  finance: {
    openCount: number;
    overdueCount: number;
    outstandingOpen: string;
  } | null;
  inventory: {
    balanceLines: number;
    positiveAvailableLines: number;
    openLots: number;
  } | null;
  delivery: {
    readyCount: number;
    assignedCount: number;
    outCount: number;
  } | null;
};

const DAY_MS = 86_400_000;
const MAX_RANGE_DAYS = 366;
const UNASSIGNED_DRIVER = '__unassigned__';
/** Neutral band for order thresholds — ±10 % vs previous period. */
const ORDER_BAND_PCT = 10;

const PAYMENT_METHOD_LABELS: Record<string, string> = {
  CASH: 'Espèces',
  CHEQUE: 'Chèque',
  BANK_TRANSFER: 'Virement',
  CARD: 'Carte',
  BILL_OF_EXCHANGE: 'Traite',
  OTHER: 'Autre',
};

function round3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function round1(value: number): number {
  return Math.round((value + Number.EPSILON) * 10) / 10;
}

function orderThreshold(
  current: number,
  previous: number,
  bandPct: number,
): { deltaPct: number | null; status: 'above' | 'within' | 'below' } {
  if (!Number.isFinite(previous) || previous <= 0) {
    return { deltaPct: null, status: current > 0 ? 'above' : 'within' };
  }
  const deltaPct = Math.round(((current - previous) / previous) * 1000) / 10;
  return {
    deltaPct,
    status:
      deltaPct >= bandPct ? 'above' : deltaPct <= -bandPct ? 'below' : 'within',
  };
}

function parseBoundary(value: string, endOfDay: boolean): Date {
  if (/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return new Date(`${value}T${endOfDay ? '23:59:59.999' : '00:00:00.000'}Z`);
  }
  return new Date(value);
}

function resolveRange(query: AnalyticsRangeQueryDto): {
  from: Date;
  to: Date;
  granularity: AnalyticsGranularity;
} {
  const now = new Date();
  let to = query.to ? parseBoundary(query.to, true) : now;
  if (Number.isNaN(to.getTime())) to = now;
  let from = query.from
    ? parseBoundary(query.from, false)
    : new Date(to.getTime() - 29 * DAY_MS);
  if (Number.isNaN(from.getTime())) from = new Date(to.getTime() - 29 * DAY_MS);
  if (from.getTime() > to.getTime()) [from, to] = [to, from];
  if (to.getTime() - from.getTime() > MAX_RANGE_DAYS * DAY_MS) {
    from = new Date(to.getTime() - MAX_RANGE_DAYS * DAY_MS);
  }
  return { from, to, granularity: query.granularity ?? 'day' };
}

function startOfWeekUtc(value: Date): Date {
  const day = (value.getUTCDay() + 6) % 7;
  return new Date(
    Date.UTC(
      value.getUTCFullYear(),
      value.getUTCMonth(),
      value.getUTCDate() - day,
    ),
  );
}

function bucketKey(value: Date, granularity: AnalyticsGranularity): string {
  if (granularity === 'month') {
    return `${value.getUTCFullYear()}-${String(value.getUTCMonth() + 1).padStart(2, '0')}-01`;
  }
  if (granularity === 'week') {
    return startOfWeekUtc(value).toISOString().slice(0, 10);
  }
  return value.toISOString().slice(0, 10);
}

function enumerateBuckets(
  from: Date,
  to: Date,
  granularity: AnalyticsGranularity,
): string[] {
  const startOfDay = new Date(
    Date.UTC(from.getUTCFullYear(), from.getUTCMonth(), from.getUTCDate()),
  );
  let cursor =
    granularity === 'month'
      ? new Date(
          Date.UTC(startOfDay.getUTCFullYear(), startOfDay.getUTCMonth(), 1),
        )
      : granularity === 'week'
        ? startOfWeekUtc(startOfDay)
        : startOfDay;
  const buckets: string[] = [];
  while (cursor.getTime() <= to.getTime() && buckets.length < MAX_RANGE_DAYS) {
    buckets.push(cursor.toISOString().slice(0, 10));
    if (granularity === 'month') {
      cursor = new Date(
        Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1),
      );
    } else if (granularity === 'week') {
      cursor = new Date(cursor.getTime() + 7 * DAY_MS);
    } else {
      cursor = new Date(cursor.getTime() + DAY_MS);
    }
  }
  return buckets;
}

type FuelLogRow = {
  id: string;
  vehicleId: string;
  kind: FltLogKind;
  fuelFillType: FltFuelFillType | null;
  occurredAt: Date;
  odometerKm: Prisma.Decimal | null;
  liters: Prisma.Decimal | null;
  amountTnd: Prisma.Decimal | null;
};

type DriverAssignmentRow = {
  vehicleId: string;
  employeeId: string;
  employeeName: string;
  employeeMatricule: string;
  assignedAt: Date;
  releasedAt: Date | null;
};

type GroupTotals = {
  liters: number;
  amountTnd: number;
  distanceKm: number;
  fills: number;
  fullFills: number;
  partialFills: number;
};

function emptyTotals(): GroupTotals {
  return {
    liters: 0,
    amountTnd: 0,
    distanceKm: 0,
    fills: 0,
    fullFills: 0,
    partialFills: 0,
  };
}

function consumptionL100(liters: number, distanceKm: number): number | null {
  if (distanceKm <= 0) return null;
  return round1((liters / distanceKm) * 100);
}

/**
 * D293 — live read-only aggregates. No invented CA · no ML · no KPI snapshots table.
 */
@Injectable()
export class AnalyticsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly modules: ModuleRegistryService,
  ) {}

  async summary(companyId: string): Promise<AnalyticsSummaryDto> {
    const [salesOn, financeOn, inventoryOn, deliveryOn] = await Promise.all([
      this.modules.isEnabled(companyId, 'sales'),
      this.modules.isEnabled(companyId, 'finance'),
      this.modules.isEnabled(companyId, 'inventory'),
      this.modules.isEnabled(companyId, 'delivery'),
    ]);

    const sales = salesOn ? await this.salesSlice(companyId) : null;
    const finance = financeOn ? await this.financeSlice(companyId) : null;
    const inventory = inventoryOn ? await this.inventorySlice(companyId) : null;
    const delivery = deliveryOn ? await this.deliverySlice(companyId) : null;

    return {
      asOf: new Date().toISOString(),
      currency: 'TND',
      modules: {
        sales: salesOn,
        finance: financeOn,
        inventory: inventoryOn,
        delivery: deliveryOn,
      },
      sales,
      finance,
      inventory,
      delivery,
      note: 'Live aggregates only — no invented KPIs · MC home-kpis remain source for module strips (D293)',
    };
  }

  private async salesSlice(companyId: string) {
    const [draftCount, confirmedCount] = await Promise.all([
      this.prisma.salOrder.count({
        where: {
          companyId,
          deletedAt: null,
          status: SalOrderStatus.DRAFT,
        },
      }),
      this.prisma.salOrder.count({
        where: {
          companyId,
          deletedAt: null,
          status: SalOrderStatus.CONFIRMED,
        },
      }),
    ]);
    return { draftCount, confirmedCount };
  }

  private async financeSlice(companyId: string) {
    const today = new Date();
    const start = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
    );
    const openWhere: Prisma.FinOpenItemWhereInput = {
      companyId,
      deletedAt: null,
      side: FinOpenItemSide.AR,
      status: {
        in: [FinOpenItemStatus.OPEN, FinOpenItemStatus.PARTIAL],
      },
    };
    const [open, overdueCount] = await Promise.all([
      this.prisma.finOpenItem.aggregate({
        where: openWhere,
        _sum: { amountOpen: true },
        _count: { _all: true },
      }),
      this.prisma.finOpenItem.count({
        where: { ...openWhere, dueDate: { lt: start } },
      }),
    ]);
    const outstanding = Number(open._sum.amountOpen ?? 0);
    return {
      openCount: open._count._all,
      overdueCount,
      outstandingOpen: outstanding.toFixed(3),
    };
  }

  private async inventorySlice(companyId: string) {
    const [balanceLines, positiveAvailableLines, openLots] = await Promise.all([
      this.prisma.invBalance.count({
        where: { companyId },
      }),
      this.prisma.invBalance.count({
        where: { companyId, onHand: { gt: 0 } },
      }),
      this.prisma.invLot.count({
        where: { companyId, status: InvLotStatus.OPEN },
      }),
    ]);
    return { balanceLines, positiveAvailableLines, openLots };
  }

  private async deliverySlice(companyId: string) {
    const [readyCount, assignedCount, outCount] = await Promise.all([
      this.prisma.dlvShipment.count({
        where: {
          companyId,
          deletedAt: null,
          status: DlvShipmentStatus.READY,
        },
      }),
      this.prisma.dlvShipment.count({
        where: {
          companyId,
          deletedAt: null,
          status: DlvShipmentStatus.ASSIGNED,
        },
      }),
      this.prisma.dlvShipment.count({
        where: {
          companyId,
          deletedAt: null,
          status: DlvShipmentStatus.OUT,
        },
      }),
    ]);
    return { readyCount, assignedCount, outCount };
  }

  /** Filter options for the Statistics page — only from enabled modules. */
  async filters(companyId: string): Promise<AnalyticsFiltersDto> {
    const range = resolveRange({});
    const [
      salesOn,
      fleetOn,
      financeOn,
      inventoryOn,
      deliveryOn,
      procurementOn,
    ] = await Promise.all([
      this.modules.isEnabled(companyId, 'sales'),
      this.modules.isEnabled(companyId, 'fleet'),
      this.modules.isEnabled(companyId, 'finance'),
      this.modules.isEnabled(companyId, 'inventory'),
      this.modules.isEnabled(companyId, 'delivery'),
      this.modules.isEnabled(companyId, 'procurement'),
    ]);
    const [
      vehicles,
      assignments,
      customers,
      suppliers,
      productTypes,
      products,
    ] = await Promise.all([
      fleetOn
        ? this.prisma.fltVehicle.findMany({
            where: {
              companyId,
              deletedAt: null,
              status: { not: FltVehicleStatus.ARCHIVED },
            },
            select: { id: true, code: true, plate: true, status: true },
            orderBy: { code: 'asc' },
          })
        : Promise.resolve([]),
      fleetOn
        ? this.prisma.fltVehicleDriverAssignment.findMany({
            where: {
              companyId,
              assignedAt: { gte: new Date(Date.now() - 548 * DAY_MS) },
            },
            select: {
              employeeId: true,
              employeeName: true,
              employeeMatricule: true,
              assignedAt: true,
            },
            orderBy: { assignedAt: 'desc' },
            take: 1000,
          })
        : Promise.resolve([]),
      salesOn
        ? this.prisma.cusCustomer.findMany({
            where: {
              companyId,
              deletedAt: null,
              status: CusCustomerStatus.ACTIVE,
            },
            select: {
              id: true,
              code: true,
              party: { select: { legalName: true } },
            },
            orderBy: { code: 'asc' },
            take: 1000,
          })
        : Promise.resolve([]),
      procurementOn
        ? this.prisma.supSupplier.findMany({
            where: {
              companyId,
              deletedAt: null,
              status: SupSupplierStatus.ACTIVE,
            },
            select: {
              id: true,
              code: true,
              party: { select: { legalName: true } },
            },
            orderBy: { code: 'asc' },
            take: 1000,
          })
        : Promise.resolve([]),
      inventoryOn || procurementOn
        ? this.prisma.mdRefValue.findMany({
            where: {
              companyId,
              kind: MdRefKind.product_type,
              deletedAt: null,
              enabled: true,
            },
            select: { code: true, label: true },
            orderBy: [{ sort: 'asc' }, { label: 'asc' }],
          })
        : Promise.resolve([]),
      salesOn
        ? this.prisma.prdProduct.findMany({
            where: {
              companyId,
              deletedAt: null,
              status: PrdProductStatus.ACTIVE,
            },
            select: { id: true, sku: true, name: true },
            orderBy: { name: 'asc' },
            take: 1000,
          })
        : Promise.resolve([]),
    ]);

    const driverMap = new Map<
      string,
      { id: string; name: string; matricule: string }
    >();
    for (const row of assignments) {
      if (driverMap.has(row.employeeId)) continue;
      driverMap.set(row.employeeId, {
        id: row.employeeId,
        name: row.employeeName,
        matricule: row.employeeMatricule,
      });
    }

    return {
      asOf: new Date().toISOString(),
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: 'day',
      },
      modules: {
        sales: salesOn,
        fleet: fleetOn,
        finance: financeOn,
        inventory: inventoryOn,
        delivery: deliveryOn,
        procurement: procurementOn,
      },
      vehicles,
      drivers: [...driverMap.values()],
      customers: customers.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.party.legalName,
      })),
      suppliers: suppliers.map((row) => ({
        id: row.id,
        code: row.code,
        name: row.party.legalName,
      })),
      productTypes: productTypes.map((row) => ({
        key: row.code,
        label: row.label,
      })),
      products: products.map((row) => ({
        id: row.id,
        sku: row.sku,
        name: row.name,
      })),
    };
  }

  /** Product IDs of one family (typeKey). null = no family filter. */
  private async productIdsForType(
    companyId: string,
    typeKey?: string,
  ): Promise<string[] | null> {
    if (!typeKey) return null;
    const rows = await this.prisma.prdProduct.findMany({
      where: { companyId, typeKey, deletedAt: null },
      select: { id: true },
    });
    return rows.map((row) => row.id);
  }

  private async productTypeLabels(
    companyId: string,
  ): Promise<Map<string, string>> {
    const rows = await this.prisma.mdRefValue.findMany({
      where: { companyId, kind: MdRefKind.product_type, deletedAt: null },
      select: { code: true, label: true },
    });
    return new Map(rows.map((row) => [row.code, row.label]));
  }

  private async customerMeta(
    companyId: string,
    ids: string[],
  ): Promise<Map<string, { code: string | null; name: string | null }>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await this.prisma.cusCustomer.findMany({
      where: { companyId, id: { in: unique } },
      select: {
        id: true,
        code: true,
        party: { select: { legalName: true } },
      },
    });
    return new Map(
      rows.map((row) => [
        row.id,
        { code: row.code ?? null, name: row.party?.legalName ?? null },
      ]),
    );
  }

  /** Compact 30-day strips pushed to every module home (Statistics → modules). */
  async overview(companyId: string): Promise<AnalyticsOverviewDto> {
    const [salesOn, fleetOn, financeOn, inventoryOn, deliveryOn] =
      await Promise.all([
        this.modules.isEnabled(companyId, 'sales'),
        this.modules.isEnabled(companyId, 'fleet'),
        this.modules.isEnabled(companyId, 'finance'),
        this.modules.isEnabled(companyId, 'inventory'),
        this.modules.isEnabled(companyId, 'delivery'),
      ]);

    const to = new Date();
    const from = new Date(to.getTime() - 29 * DAY_MS);
    const [sales, fleet, finance, inventory, delivery] = await Promise.all([
      salesOn ? this.salesOverview(companyId, from, to) : null,
      fleetOn ? this.fleetOverview(companyId, from, to) : null,
      financeOn ? this.financeSlice(companyId) : null,
      inventoryOn ? this.inventorySlice(companyId) : null,
      deliveryOn ? this.deliverySlice(companyId) : null,
    ]);

    return {
      asOf: new Date().toISOString(),
      currency: 'TND',
      windowDays: 30,
      modules: {
        sales: salesOn,
        fleet: fleetOn,
        finance: financeOn,
        inventory: inventoryOn,
        delivery: deliveryOn,
      },
      sales,
      fleet,
      finance,
      inventory,
      delivery,
    };
  }

  private async salesOverview(companyId: string, from: Date, to: Date) {
    const where: Prisma.SalOrderWhereInput = {
      companyId,
      deletedAt: null,
      status: SalOrderStatus.CONFIRMED,
      OR: [
        { confirmedAt: { gte: from, lte: to } },
        { confirmedAt: null, createdAt: { gte: from, lte: to } },
      ],
    };
    const orders = await this.prisma.salOrder.findMany({
      where,
      select: { amountTotal: true, confirmedAt: true, createdAt: true },
    });
    const buckets = enumerateBuckets(from, to, 'day');
    const byBucket = new Map(buckets.map((bucket) => [bucket, 0]));
    let revenue = 0;
    for (const order of orders) {
      const amount = Number(order.amountTotal);
      revenue += amount;
      const key = bucketKey(order.confirmedAt ?? order.createdAt, 'day');
      byBucket.set(key, (byBucket.get(key) ?? 0) + amount);
    }
    return {
      confirmed: orders.length,
      revenueTnd: round3(revenue),
      avgBasketTnd: orders.length ? round3(revenue / orders.length) : 0,
      series: buckets.map((bucket) => round3(byBucket.get(bucket) ?? 0)),
    };
  }

  private async fleetOverview(companyId: string, from: Date, to: Date) {
    const logs = await this.prisma.fltVehicleLog.findMany({
      where: {
        companyId,
        deletedAt: null,
        occurredAt: { gte: from, lte: to },
        kind: { in: [FltLogKind.FUEL, FltLogKind.ODOMETER] },
      },
      select: {
        vehicleId: true,
        kind: true,
        occurredAt: true,
        odometerKm: true,
        liters: true,
        amountTnd: true,
      },
      orderBy: [{ vehicleId: 'asc' }, { occurredAt: 'asc' }],
    });

    const buckets = enumerateBuckets(from, to, 'day');
    const byBucket = new Map(buckets.map((bucket) => [bucket, 0]));
    const byVehicle = new Map<string, typeof logs>();
    let liters = 0;
    let amountTnd = 0;
    for (const log of logs) {
      const list = byVehicle.get(log.vehicleId) ?? [];
      list.push(log);
      byVehicle.set(log.vehicleId, list);
      if (log.kind !== FltLogKind.FUEL) continue;
      const logLiters = Number(log.liters ?? 0);
      liters += logLiters;
      amountTnd += Number(log.amountTnd ?? 0);
      const key = bucketKey(log.occurredAt, 'day');
      byBucket.set(key, (byBucket.get(key) ?? 0) + logLiters);
    }

    let distanceKm = 0;
    for (const rows of byVehicle.values()) {
      let previous: (typeof rows)[number] | null = null;
      for (const row of rows) {
        if (row.odometerKm == null) continue;
        if (previous?.odometerKm != null) {
          const delta = Number(row.odometerKm) - Number(previous.odometerKm);
          if (delta > 0) distanceKm += delta;
        }
        previous = row;
      }
    }

    return {
      liters: round3(liters),
      amountTnd: round3(amountTnd),
      distanceKm: round3(distanceKm),
      consumptionL100: consumptionL100(liters, distanceKm),
      series: buckets.map((bucket) => round3(byBucket.get(bucket) ?? 0)),
    };
  }

  async fuel(
    companyId: string,
    query: FuelStatsQueryDto,
  ): Promise<FuelStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const zeroKpis = {
      liters: 0,
      amountTnd: 0,
      distanceKm: 0,
      consumptionL100: null,
      pricePerLiter: null,
      fills: 0,
      fullFills: 0,
      partialFills: 0,
    };
    const fleetOn = await this.modules.isEnabled(companyId, 'fleet');
    if (!fleetOn) {
      return {
        available: false,
        ...base,
        kpis: zeroKpis,
        series: [],
        byVehicle: [],
        byDriver: [],
      };
    }

    const [rows, assignments] = await Promise.all([
      this.prisma.fltVehicleLog.findMany({
        where: {
          companyId,
          deletedAt: null,
          occurredAt: { gte: range.from, lte: range.to },
          kind: { in: [FltLogKind.FUEL, FltLogKind.ODOMETER] },
          ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
        },
        select: {
          id: true,
          vehicleId: true,
          kind: true,
          fuelFillType: true,
          occurredAt: true,
          odometerKm: true,
          liters: true,
          amountTnd: true,
        },
        orderBy: [{ vehicleId: 'asc' }, { occurredAt: 'asc' }],
      }),
      this.prisma.fltVehicleDriverAssignment.findMany({
        where: {
          companyId,
          assignedAt: { lte: range.to },
          OR: [{ releasedAt: null }, { releasedAt: { gte: range.from } }],
          ...(query.vehicleId ? { vehicleId: query.vehicleId } : {}),
        },
        select: {
          vehicleId: true,
          employeeId: true,
          employeeName: true,
          employeeMatricule: true,
          assignedAt: true,
          releasedAt: true,
        },
        orderBy: [{ vehicleId: 'asc' }, { assignedAt: 'desc' }],
      }),
    ]);

    const assignmentsByVehicle = new Map<string, DriverAssignmentRow[]>();
    for (const row of assignments) {
      const list = assignmentsByVehicle.get(row.vehicleId) ?? [];
      list.push(row);
      assignmentsByVehicle.set(row.vehicleId, list);
    }
    const driverOf = (log: FuelLogRow): DriverAssignmentRow | null => {
      const list = assignmentsByVehicle.get(log.vehicleId);
      if (!list) return null;
      return (
        list.find(
          (row) =>
            row.assignedAt.getTime() <= log.occurredAt.getTime() &&
            (!row.releasedAt ||
              row.releasedAt.getTime() > log.occurredAt.getTime()),
        ) ?? null
      );
    };

    const logs: FuelLogRow[] = query.driverId
      ? rows.filter((row) => driverOf(row)?.employeeId === query.driverId)
      : rows;

    const buckets = enumerateBuckets(range.from, range.to, range.granularity);
    const series = new Map(
      buckets.map((bucket) => [
        bucket,
        { bucket, liters: 0, amountTnd: 0, distanceKm: 0 },
      ]),
    );
    const vehicleTotals = new Map<string, GroupTotals>();
    const driverTotals = new Map<string, GroupTotals>();
    const driverLabels = new Map<
      string,
      { label: string | null; matricule: string | null }
    >();

    const ensure = (
      map: Map<string, GroupTotals>,
      key: string,
    ): GroupTotals => {
      let totals = map.get(key);
      if (!totals) {
        totals = emptyTotals();
        map.set(key, totals);
      }
      return totals;
    };

    const byVehicleLogs = new Map<string, FuelLogRow[]>();
    let liters = 0;
    let amountTnd = 0;
    let fills = 0;
    let fullFills = 0;
    let partialFills = 0;

    for (const log of logs) {
      const list = byVehicleLogs.get(log.vehicleId) ?? [];
      list.push(log);
      byVehicleLogs.set(log.vehicleId, list);

      const driver = driverOf(log);
      const driverKey = driver?.employeeId ?? UNASSIGNED_DRIVER;
      driverLabels.set(driverKey, {
        label: driver?.employeeName ?? null,
        matricule: driver?.employeeMatricule ?? null,
      });
      const vTotals = ensure(vehicleTotals, log.vehicleId);
      const dTotals = ensure(driverTotals, driverKey);
      if (log.kind !== FltLogKind.FUEL) continue;
      const logLiters = Number(log.liters ?? 0);
      const logAmount = Number(log.amountTnd ?? 0);
      liters += logLiters;
      amountTnd += logAmount;
      fills += 1;
      vTotals.liters += logLiters;
      vTotals.amountTnd += logAmount;
      vTotals.fills += 1;
      dTotals.liters += logLiters;
      dTotals.amountTnd += logAmount;
      dTotals.fills += 1;
      if (log.fuelFillType === FltFuelFillType.FULL) {
        fullFills += 1;
        vTotals.fullFills += 1;
        dTotals.fullFills += 1;
      } else {
        partialFills += 1;
        vTotals.partialFills += 1;
        dTotals.partialFills += 1;
      }
      const bucket = series.get(bucketKey(log.occurredAt, range.granularity));
      if (bucket) {
        bucket.liters += logLiters;
        bucket.amountTnd += logAmount;
      }
    }

    let distanceKm = 0;
    for (const [vehicleId, rowsForVehicle] of byVehicleLogs) {
      let previous: FuelLogRow | null = null;
      for (const row of rowsForVehicle) {
        if (row.odometerKm == null) continue;
        if (previous?.odometerKm != null) {
          const delta = Number(row.odometerKm) - Number(previous.odometerKm);
          if (delta > 0) {
            distanceKm += delta;
            ensure(vehicleTotals, vehicleId).distanceKm += delta;
            const driver = driverOf(row);
            const driverKey = driver?.employeeId ?? UNASSIGNED_DRIVER;
            ensure(driverTotals, driverKey).distanceKm += delta;
            const bucket = series.get(
              bucketKey(row.occurredAt, range.granularity),
            );
            if (bucket) bucket.distanceKm += delta;
          }
        }
        previous = row;
      }
    }

    const vehicleIds = [...vehicleTotals.keys()];
    const vehicles = vehicleIds.length
      ? await this.prisma.fltVehicle.findMany({
          where: { companyId, id: { in: vehicleIds } },
          select: { id: true, code: true, plate: true },
        })
      : [];
    const vehicleMeta = new Map(vehicles.map((row) => [row.id, row]));

    return {
      available: true,
      ...base,
      kpis: {
        liters: round3(liters),
        amountTnd: round3(amountTnd),
        distanceKm: round3(distanceKm),
        consumptionL100: consumptionL100(liters, distanceKm),
        pricePerLiter: liters > 0 ? round3(amountTnd / liters) : null,
        fills,
        fullFills,
        partialFills,
      },
      series: buckets.map((bucket) => {
        const row = series.get(bucket)!;
        return {
          bucket,
          liters: round3(row.liters),
          amountTnd: round3(row.amountTnd),
          distanceKm: round3(row.distanceKm),
        };
      }),
      byVehicle: [...vehicleTotals.entries()]
        .filter(([, totals]) => totals.fills > 0 || totals.distanceKm > 0)
        .map(([vehicleId, totals]) => ({
          vehicleId,
          code: vehicleMeta.get(vehicleId)?.code ?? null,
          plate: vehicleMeta.get(vehicleId)?.plate ?? null,
          liters: round3(totals.liters),
          amountTnd: round3(totals.amountTnd),
          distanceKm: round3(totals.distanceKm),
          consumptionL100: consumptionL100(totals.liters, totals.distanceKm),
          fills: totals.fills,
        }))
        .sort((a, b) => b.liters - a.liters),
      byDriver: [...driverTotals.entries()]
        .filter(([, totals]) => totals.fills > 0 || totals.distanceKm > 0)
        .map(([driverId, totals]) => ({
          driverId: driverId === UNASSIGNED_DRIVER ? null : driverId,
          label: driverLabels.get(driverId)?.label ?? null,
          matricule: driverLabels.get(driverId)?.matricule ?? null,
          liters: round3(totals.liters),
          amountTnd: round3(totals.amountTnd),
          distanceKm: round3(totals.distanceKm),
          consumptionL100: consumptionL100(totals.liters, totals.distanceKm),
          fills: totals.fills,
        }))
        .sort((a, b) => b.liters - a.liters),
    };
  }

  async sales(
    companyId: string,
    query: SalesStatsQueryDto,
  ): Promise<SalesStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const salesOn = await this.modules.isEnabled(companyId, 'sales');
    if (!salesOn) {
      return {
        available: false,
        ...base,
        kpis: {
          revenueTnd: 0,
          orders: 0,
          avgBasketTnd: 0,
          customers: 0,
          qtySold: 0,
          lines: 0,
          soldProducts: 0,
        },
        series: [],
        topCustomers: [],
        topProducts: [],
        unsold: { activeProducts: 0, total: 0, items: [] },
      };
    }

    const where: Prisma.SalOrderWhereInput = {
      companyId,
      deletedAt: null,
      status: SalOrderStatus.CONFIRMED,
      ...(query.customerId ? { customerId: query.customerId } : {}),
      OR: [
        { confirmedAt: { gte: range.from, lte: range.to } },
        { confirmedAt: null, createdAt: { gte: range.from, lte: range.to } },
      ],
    };

    const [orders, lineAggregate, topCustomersRaw, topProductsRaw, soldRows] =
      await Promise.all([
        this.prisma.salOrder.findMany({
          where,
          select: {
            id: true,
            customerId: true,
            amountTotal: true,
            confirmedAt: true,
            createdAt: true,
          },
        }),
        this.prisma.salOrderLine.aggregate({
          where: { companyId, order: where },
          _sum: { qty: true },
          _count: { _all: true },
        }),
        this.prisma.salOrder.groupBy({
          by: ['customerId'],
          where,
          _sum: { amountTotal: true },
          _count: { _all: true },
          orderBy: { _sum: { amountTotal: 'desc' } },
          take: 8,
        }),
        this.prisma.salOrderLine.groupBy({
          by: ['productId'],
          where: { companyId, order: where },
          _sum: { lineTotal: true, qty: true },
          _count: { _all: true },
          orderBy: { _sum: { lineTotal: 'desc' } },
          take: 8,
        }),
        this.prisma.salOrderLine.findMany({
          where: { companyId, order: where },
          select: { productId: true },
          distinct: ['productId'],
        }),
      ]);

    const buckets = enumerateBuckets(range.from, range.to, range.granularity);
    const seriesMap = new Map(
      buckets.map((bucket) => [bucket, { revenueTnd: 0, orders: 0 }]),
    );
    const customerIds = new Set<string>();
    let revenue = 0;
    for (const order of orders) {
      const amount = Number(order.amountTotal);
      revenue += amount;
      customerIds.add(order.customerId);
      const key = bucketKey(
        order.confirmedAt ?? order.createdAt,
        range.granularity,
      );
      const row = seriesMap.get(key);
      if (row) {
        row.revenueTnd += amount;
        row.orders += 1;
      }
    }

    const topCustomerIds = topCustomersRaw.map((row) => row.customerId);
    const customers = topCustomerIds.length
      ? await this.prisma.cusCustomer.findMany({
          where: { companyId, id: { in: topCustomerIds } },
          select: {
            id: true,
            code: true,
            party: { select: { legalName: true } },
          },
        })
      : [];
    const customerMeta = new Map(customers.map((row) => [row.id, row]));

    const topProductIds = topProductsRaw.map((row) => row.productId);
    const products = topProductIds.length
      ? await this.prisma.prdProduct.findMany({
          where: { companyId, id: { in: topProductIds } },
          select: { id: true, sku: true, name: true },
        })
      : [];
    const productMeta = new Map(products.map((row) => [row.id, row]));

    const soldIds = soldRows
      .map((row) => row.productId)
      .filter((id): id is string => Boolean(id));
    const unsoldWhere: Prisma.PrdProductWhereInput = {
      companyId,
      deletedAt: null,
      status: PrdProductStatus.ACTIVE,
      ...(soldIds.length ? { id: { notIn: soldIds } } : {}),
    };
    const [activeProducts, unsoldTotal, unsoldItems] = await Promise.all([
      this.prisma.prdProduct.count({
        where: { companyId, deletedAt: null, status: PrdProductStatus.ACTIVE },
      }),
      this.prisma.prdProduct.count({ where: unsoldWhere }),
      this.prisma.prdProduct.findMany({
        where: unsoldWhere,
        select: { id: true, sku: true, name: true },
        orderBy: { name: 'asc' },
        take: 30,
      }),
    ]);

    return {
      available: true,
      ...base,
      kpis: {
        revenueTnd: round3(revenue),
        orders: orders.length,
        avgBasketTnd: orders.length ? round3(revenue / orders.length) : 0,
        customers: customerIds.size,
        qtySold: round3(Number(lineAggregate._sum.qty ?? 0)),
        lines: lineAggregate._count._all,
        soldProducts: soldIds.length,
      },
      series: buckets.map((bucket) => {
        const row = seriesMap.get(bucket)!;
        return {
          bucket,
          revenueTnd: round3(row.revenueTnd),
          orders: row.orders,
        };
      }),
      topCustomers: topCustomersRaw.map((row) => ({
        customerId: row.customerId,
        code: customerMeta.get(row.customerId)?.code ?? null,
        name: customerMeta.get(row.customerId)?.party.legalName ?? null,
        revenueTnd: round3(Number(row._sum.amountTotal ?? 0)),
        orders: row._count._all,
      })),
      topProducts: topProductsRaw.map((row) => ({
        productId: row.productId,
        sku: productMeta.get(row.productId)?.sku ?? null,
        name: productMeta.get(row.productId)?.name ?? null,
        qty: round3(Number(row._sum.qty ?? 0)),
        revenueTnd: round3(Number(row._sum.lineTotal ?? 0)),
        lines: row._count._all,
      })),
      unsold: {
        activeProducts,
        total: unsoldTotal,
        items: unsoldItems.map((row) => ({
          productId: row.id,
          sku: row.sku,
          name: row.name,
        })),
      },
    };
  }

  /** Confirmed-order scope for one range — shared by current/previous windows. */
  private orderScopeWhere(
    companyId: string,
    query: OrderStatsQueryDto,
    from: Date,
    to: Date,
  ): Prisma.SalOrderWhereInput {
    return {
      companyId,
      deletedAt: null,
      status: SalOrderStatus.CONFIRMED,
      ...(query.customerId ? { customerId: query.customerId } : {}),
      ...(query.driverId ? { preferredDriverId: query.driverId } : {}),
      ...(query.productId
        ? { lines: { some: { productId: query.productId } } }
        : {}),
      OR: [
        { confirmedAt: { gte: from, lte: to } },
        { confirmedAt: null, createdAt: { gte: from, lte: to } },
      ],
    };
  }

  private async loadOrderScope(
    companyId: string,
    from: Date,
    to: Date,
    query: OrderStatsQueryDto,
    granularity: AnalyticsGranularity,
  ) {
    const where = this.orderScopeWhere(companyId, query, from, to);
    const rawOrders = await this.prisma.salOrder.findMany({
      where,
      select: {
        id: true,
        customerId: true,
        amountTotal: true,
        confirmedAt: true,
        createdAt: true,
      },
    });

    let productLines:
      | { orderId: string; qty: Prisma.Decimal; lineTotal: Prisma.Decimal }[]
      | null = null;
    let lines = 0;
    let qty = 0;
    let products = 0;
    if (query.productId) {
      productLines = await this.prisma.salOrderLine.findMany({
        where: { companyId, productId: query.productId, order: where },
        select: { orderId: true, qty: true, lineTotal: true },
      });
      lines = productLines.length;
      products = lines > 0 ? 1 : 0;
    } else {
      const [aggregate, distinctProducts] = await Promise.all([
        this.prisma.salOrderLine.aggregate({
          where: { companyId, order: where },
          _sum: { qty: true },
          _count: { _all: true },
        }),
        this.prisma.salOrderLine.findMany({
          where: { companyId, order: where },
          select: { productId: true },
          distinct: ['productId'],
        }),
      ]);
      lines = aggregate._count._all;
      qty = Number(aggregate._sum.qty ?? 0);
      products = distinctProducts.length;
    }

    const amountByOrder = new Map<string, number>();
    const qtyByOrder = new Map<string, number>();
    if (productLines) {
      for (const line of productLines) {
        amountByOrder.set(
          line.orderId,
          (amountByOrder.get(line.orderId) ?? 0) + Number(line.lineTotal),
        );
        qtyByOrder.set(
          line.orderId,
          (qtyByOrder.get(line.orderId) ?? 0) + Number(line.qty),
        );
        qty += Number(line.qty);
      }
    }

    const buckets = enumerateBuckets(from, to, granularity);
    const series = new Map(
      buckets.map((bucket) => [bucket, { orders: 0, amountTnd: 0 }]),
    );
    const customers = new Set<string>();
    const orders: {
      id: string;
      customerId: string;
      at: Date;
      amountTnd: number;
      qty: number;
    }[] = [];
    let amountTnd = 0;
    for (const raw of rawOrders) {
      const at = raw.confirmedAt ?? raw.createdAt;
      const amount = productLines
        ? (amountByOrder.get(raw.id) ?? 0)
        : Number(raw.amountTotal);
      amountTnd += amount;
      customers.add(raw.customerId);
      orders.push({
        id: raw.id,
        customerId: raw.customerId,
        at,
        amountTnd: amount,
        qty: qtyByOrder.get(raw.id) ?? 0,
      });
      const row = series.get(bucketKey(at, granularity));
      if (row) {
        row.orders += 1;
        row.amountTnd += amount;
      }
    }

    return {
      buckets,
      orders,
      series,
      totals: {
        orders: orders.length,
        lines,
        qty,
        amountTnd,
        customers: customers.size,
        products,
      },
    };
  }

  /** Prises de commandes — seuils, pics, répartitions produit/client, créneaux. */
  async orders(
    companyId: string,
    query: OrderStatsQueryDto,
  ): Promise<OrderStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const bandPct = ORDER_BAND_PCT;
    const salesOn = await this.modules.isEnabled(companyId, 'sales');
    if (!salesOn) {
      return {
        available: false,
        ...base,
        bandPct,
        kpis: {
          orders: 0,
          lines: 0,
          qty: 0,
          amountTnd: 0,
          avgBasketTnd: 0,
          customers: 0,
          products: 0,
          avgLinesPerOrder: 0,
          cancelled: 0,
          cancelRate: null,
        },
        series: [],
        previousSeries: [],
        previous: {
          orders: 0,
          lines: 0,
          qty: 0,
          amountTnd: 0,
          avgBasketTnd: 0,
          customers: 0,
        },
        thresholds: [],
        peak: {
          bucket: null,
          orders: 0,
          amountTnd: 0,
          weekday: null,
          hour: null,
          heatCount: 0,
        },
        byProduct: [],
        byCustomer: [],
        byWeekday: [],
        heatmap: [],
        quotes: { total: 0, accepted: 0, converted: 0, conversionRate: null },
        catalogue: { activeProducts: 0, orderedProducts: 0, coverage: null },
      };
    }

    const rangeDays = Math.max(
      1,
      Math.floor((range.to.getTime() - range.from.getTime()) / DAY_MS) + 1,
    );
    const previousTo = new Date(range.from.getTime() - 1);
    const previousFrom = new Date(
      previousTo.getTime() - (rangeDays - 1) * DAY_MS,
    );

    const [scope, previousScope, cancelled, quotes, activeProducts] =
      await Promise.all([
        this.loadOrderScope(
          companyId,
          range.from,
          range.to,
          query,
          range.granularity,
        ),
        this.loadOrderScope(
          companyId,
          previousFrom,
          previousTo,
          query,
          range.granularity,
        ),
        this.prisma.salOrder.count({
          where: {
            companyId,
            deletedAt: null,
            status: SalOrderStatus.CANCELLED,
            ...(query.customerId ? { customerId: query.customerId } : {}),
            ...(query.driverId ? { preferredDriverId: query.driverId } : {}),
            ...(query.productId
              ? { lines: { some: { productId: query.productId } } }
              : {}),
            cancelledAt: { gte: range.from, lte: range.to },
          },
        }),
        this.prisma.salQuote.findMany({
          where: {
            companyId,
            deletedAt: null,
            ...(query.customerId ? { customerId: query.customerId } : {}),
            createdAt: { gte: range.from, lte: range.to },
          },
          select: { status: true, convertedOrderId: true },
        }),
        this.prisma.prdProduct.count({
          where: {
            companyId,
            deletedAt: null,
            status: PrdProductStatus.ACTIVE,
          },
        }),
      ]);

    const productTotals = query.productId
      ? null
      : await this.prisma.salOrderLine.groupBy({
          by: ['productId'],
          where: {
            companyId,
            order: this.orderScopeWhere(companyId, query, range.from, range.to),
          },
          _sum: { qty: true, lineTotal: true },
          _count: { _all: true },
          orderBy: { _sum: { lineTotal: 'desc' } },
          take: 12,
        });

    const productRowsRaw = query.productId
      ? scope.totals.orders > 0
        ? [
            {
              productId: query.productId,
              qty: scope.totals.qty,
              amountTnd: scope.totals.amountTnd,
              lines: scope.totals.lines,
            },
          ]
        : []
      : (productTotals ?? []).map((row) => ({
          productId: row.productId,
          qty: Number(row._sum.qty ?? 0),
          amountTnd: Number(row._sum.lineTotal ?? 0),
          lines: row._count._all,
        }));

    const productIds = productRowsRaw.map((row) => row.productId);
    const productRows = productIds.length
      ? await this.prisma.prdProduct.findMany({
          where: { companyId, id: { in: productIds } },
          select: { id: true, sku: true, name: true },
        })
      : [];
    const productMeta = new Map(productRows.map((row) => [row.id, row]));

    const totalAmount = scope.totals.amountTnd;
    const byProduct = productRowsRaw.map((row) => ({
      productId: row.productId,
      sku: productMeta.get(row.productId)?.sku ?? null,
      name: productMeta.get(row.productId)?.name ?? null,
      qty: round3(row.qty),
      amountTnd: round3(row.amountTnd),
      lines: row.lines,
      share: totalAmount > 0 ? round1((row.amountTnd / totalAmount) * 100) : 0,
    }));

    const customerTotals = new Map<
      string,
      { orders: number; amountTnd: number; qty: number }
    >();
    const weekdayTotals = new Map<
      number,
      { orders: number; amountTnd: number }
    >();
    const heatmapCounts = new Map<string, number>();
    for (const order of scope.orders) {
      const customer = customerTotals.get(order.customerId) ?? {
        orders: 0,
        amountTnd: 0,
        qty: 0,
      };
      customer.orders += 1;
      customer.amountTnd += order.amountTnd;
      customer.qty += order.qty;
      customerTotals.set(order.customerId, customer);

      const weekday = ((order.at.getUTCDay() + 6) % 7) + 1;
      const day = weekdayTotals.get(weekday) ?? { orders: 0, amountTnd: 0 };
      day.orders += 1;
      day.amountTnd += order.amountTnd;
      weekdayTotals.set(weekday, day);

      const heatKey = `${weekday}:${order.at.getUTCHours()}`;
      heatmapCounts.set(heatKey, (heatmapCounts.get(heatKey) ?? 0) + 1);
    }

    const customerRows = [...customerTotals.entries()]
      .sort((a, b) => b[1].amountTnd - a[1].amountTnd)
      .slice(0, 12);
    const customerMeta = await this.customerMeta(
      companyId,
      customerRows.map(([id]) => id),
    );
    const byCustomer = customerRows.map(([customerId, row]) => ({
      customerId,
      code: customerMeta.get(customerId)?.code ?? null,
      name: customerMeta.get(customerId)?.name ?? null,
      orders: row.orders,
      amountTnd: round3(row.amountTnd),
      qty: query.productId ? round3(row.qty) : null,
      avgBasketTnd: row.orders ? round3(row.amountTnd / row.orders) : 0,
      share: totalAmount > 0 ? round1((row.amountTnd / totalAmount) * 100) : 0,
    }));

    const byWeekday = Array.from({ length: 7 }, (_, index) => {
      const row = weekdayTotals.get(index + 1) ?? { orders: 0, amountTnd: 0 };
      return {
        weekday: index + 1,
        orders: row.orders,
        amountTnd: round3(row.amountTnd),
      };
    });

    const heatmap = [...heatmapCounts.entries()]
      .map(([key, count]) => {
        const [weekday, hour] = key.split(':').map(Number);
        return { weekday, hour, count };
      })
      .sort((a, b) => a.weekday - b.weekday || a.hour - b.hour);

    let peak = { bucket: null as string | null, orders: 0, amountTnd: 0 };
    for (const bucket of scope.buckets) {
      const row = scope.series.get(bucket)!;
      if (
        row.orders > peak.orders ||
        (row.orders === peak.orders && row.amountTnd > peak.amountTnd)
      ) {
        peak = { bucket, orders: row.orders, amountTnd: row.amountTnd };
      }
    }
    if (peak.orders === 0) {
      peak = { bucket: null, orders: 0, amountTnd: 0 };
    }
    let heatPeak = {
      weekday: null as number | null,
      hour: null as number | null,
      count: 0,
    };
    for (const cell of heatmap) {
      if (cell.count > heatPeak.count) heatPeak = cell;
    }

    const series = scope.buckets.map((bucket) => {
      const row = scope.series.get(bucket)!;
      return {
        bucket,
        orders: row.orders,
        amountTnd: round3(row.amountTnd),
      };
    });
    const previousSeries = previousScope.buckets.map((bucket) => {
      const row = previousScope.series.get(bucket)!;
      return {
        bucket,
        orders: row.orders,
        amountTnd: round3(row.amountTnd),
      };
    });

    const kpis = {
      orders: scope.totals.orders,
      lines: scope.totals.lines,
      qty: round3(scope.totals.qty),
      amountTnd: round3(scope.totals.amountTnd),
      avgBasketTnd: scope.totals.orders
        ? round3(scope.totals.amountTnd / scope.totals.orders)
        : 0,
      customers: scope.totals.customers,
      products: scope.totals.products,
      avgLinesPerOrder: scope.totals.orders
        ? round1(scope.totals.lines / scope.totals.orders)
        : 0,
      cancelled,
      cancelRate:
        cancelled + scope.totals.orders > 0
          ? round1((cancelled / (cancelled + scope.totals.orders)) * 100)
          : null,
    };

    const previous = {
      orders: previousScope.totals.orders,
      lines: previousScope.totals.lines,
      qty: round3(previousScope.totals.qty),
      amountTnd: round3(previousScope.totals.amountTnd),
      avgBasketTnd: previousScope.totals.orders
        ? round3(previousScope.totals.amountTnd / previousScope.totals.orders)
        : 0,
      customers: previousScope.totals.customers,
    };

    const thresholds = [
      {
        key: 'orders' as const,
        current: kpis.orders,
        previous: previous.orders,
      },
      {
        key: 'amountTnd' as const,
        current: kpis.amountTnd,
        previous: previous.amountTnd,
      },
      { key: 'qty' as const, current: kpis.qty, previous: previous.qty },
      {
        key: 'avgBasketTnd' as const,
        current: kpis.avgBasketTnd,
        previous: previous.avgBasketTnd,
      },
    ].map((row) => ({
      ...row,
      ...orderThreshold(row.current, row.previous, bandPct),
    }));

    const quoteTotal = quotes.length;
    const accepted = quotes.filter(
      (row) => row.status === SalQuoteStatus.ACCEPTED,
    ).length;
    const converted = quotes.filter(
      (row) => row.convertedOrderId != null,
    ).length;

    return {
      available: true,
      ...base,
      bandPct,
      kpis,
      series,
      previousSeries,
      previous,
      thresholds,
      peak: {
        ...peak,
        amountTnd: round3(peak.amountTnd),
        weekday: heatPeak.weekday,
        hour: heatPeak.hour,
        heatCount: heatPeak.count,
      },
      byProduct,
      byCustomer,
      byWeekday,
      heatmap,
      quotes: {
        total: quoteTotal,
        accepted,
        converted,
        conversionRate:
          quoteTotal && !query.productId
            ? round1((converted / quoteTotal) * 100)
            : null,
      },
      catalogue: {
        activeProducts,
        orderedProducts: scope.totals.products,
        coverage:
          activeProducts > 0 && !query.productId
            ? round1((scope.totals.products / activeProducts) * 100)
            : null,
      },
    };
  }

  /** Finance & encaissements — AR aging, collections, debtors (live). */
  async finance(
    companyId: string,
    query: AnalyticsDomainQueryDto,
  ): Promise<FinanceStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const agingKeys = [
      'notDue',
      'd1_30',
      'd31_60',
      'd61_90',
      'd90plus',
    ] as const;
    const emptyAging = agingKeys.map((key) => ({
      key,
      amountTnd: 0,
      count: 0,
    }));
    const zeroKpis = {
      openCount: 0,
      outstandingTnd: 0,
      overdueCount: 0,
      overdueTnd: 0,
      dueSoonTnd: 0,
      collectedTnd: 0,
      paymentCount: 0,
      allocatedTnd: 0,
      allocationRate: null,
    };
    const financeOn = await this.modules.isEnabled(companyId, 'finance');
    if (!financeOn) {
      return {
        available: false,
        ...base,
        kpis: zeroKpis,
        aging: emptyAging,
        series: [],
        byMethod: [],
        topDebtors: [],
      };
    }

    const today = new Date();
    const startOfToday = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
    );
    const soon = new Date(startOfToday.getTime() + 7 * DAY_MS);
    const customerFilter = query.customerId
      ? { customerId: query.customerId }
      : {};

    const [openItems, payments, allocationAgg] = await Promise.all([
      this.prisma.finOpenItem.findMany({
        where: {
          companyId,
          deletedAt: null,
          side: FinOpenItemSide.AR,
          status: {
            in: [FinOpenItemStatus.OPEN, FinOpenItemStatus.PARTIAL],
          },
          ...customerFilter,
        },
        select: { customerId: true, amountOpen: true, dueDate: true },
      }),
      this.prisma.finPayment.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: FinPaymentStatus.POSTED,
          paymentDate: { gte: range.from, lte: range.to },
          ...customerFilter,
        },
        select: {
          customerId: true,
          amount: true,
          method: true,
          paymentDate: true,
        },
      }),
      this.prisma.finAllocation.aggregate({
        where: {
          companyId,
          paidAt: { gte: range.from, lte: range.to },
          ...(query.customerId
            ? { openItem: { customerId: query.customerId } }
            : {}),
        },
        _sum: { amount: true },
      }),
    ]);

    const aging = new Map(emptyAging.map((row) => [row.key, { ...row }]));
    const debtorTotals = new Map<
      string,
      { outstandingTnd: number; overdueTnd: number; openCount: number }
    >();
    let outstanding = 0;
    let overdue = 0;
    let overdueCount = 0;
    let dueSoon = 0;
    for (const row of openItems) {
      const amount = Number(row.amountOpen);
      outstanding += amount;
      const totals = debtorTotals.get(row.customerId) ?? {
        outstandingTnd: 0,
        overdueTnd: 0,
        openCount: 0,
      };
      totals.outstandingTnd += amount;
      totals.openCount += 1;
      let key: (typeof agingKeys)[number] = 'notDue';
      if (!row.dueDate || row.dueDate >= startOfToday) {
        if (row.dueDate && row.dueDate < soon) dueSoon += amount;
      } else {
        const days = Math.floor(
          (startOfToday.getTime() - row.dueDate.getTime()) / DAY_MS,
        );
        key =
          days <= 30
            ? 'd1_30'
            : days <= 60
              ? 'd31_60'
              : days <= 90
                ? 'd61_90'
                : 'd90plus';
        overdue += amount;
        overdueCount += 1;
        totals.overdueTnd += amount;
      }
      const bucket = aging.get(key);
      if (bucket) {
        bucket.amountTnd += amount;
        bucket.count += 1;
      }
      debtorTotals.set(row.customerId, totals);
    }

    const buckets = enumerateBuckets(range.from, range.to, range.granularity);
    const seriesMap = new Map(
      buckets.map((bucket) => [
        bucket,
        { bucket, collectedTnd: 0, payments: 0 },
      ]),
    );
    const methodTotals = new Map<
      string,
      { amountTnd: number; count: number }
    >();
    let collected = 0;
    for (const payment of payments) {
      const amount = Number(payment.amount);
      collected += amount;
      const key = bucketKey(payment.paymentDate, range.granularity);
      const row = seriesMap.get(key);
      if (row) {
        row.collectedTnd += amount;
        row.payments += 1;
      }
      const method = methodTotals.get(payment.method) ?? {
        amountTnd: 0,
        count: 0,
      };
      method.amountTnd += amount;
      method.count += 1;
      methodTotals.set(payment.method, method);
    }

    const topDebtorIds = [...debtorTotals.entries()]
      .sort((a, b) => b[1].outstandingTnd - a[1].outstandingTnd)
      .slice(0, 8)
      .map(([customerId]) => customerId);
    const meta = await this.customerMeta(companyId, topDebtorIds);
    const allocated = round3(Number(allocationAgg._sum.amount ?? 0));

    return {
      available: true,
      ...base,
      kpis: {
        openCount: openItems.length,
        outstandingTnd: round3(outstanding),
        overdueCount,
        overdueTnd: round3(overdue),
        dueSoonTnd: round3(dueSoon),
        collectedTnd: round3(collected),
        paymentCount: payments.length,
        allocatedTnd: allocated,
        allocationRate:
          collected > 0 ? round1((allocated / collected) * 100) : null,
      },
      aging: agingKeys.map((key) => {
        const row = aging.get(key)!;
        return {
          key,
          amountTnd: round3(row.amountTnd),
          count: row.count,
        };
      }),
      series: buckets.map((bucket) => {
        const row = seriesMap.get(bucket)!;
        return {
          bucket,
          collectedTnd: round3(row.collectedTnd),
          payments: row.payments,
        };
      }),
      byMethod: [...methodTotals.entries()]
        .map(([method, totals]) => ({
          method,
          amountTnd: round3(totals.amountTnd),
          count: totals.count,
        }))
        .sort((a, b) => b.amountTnd - a.amountTnd),
      topDebtors: topDebtorIds.map((customerId) => {
        const totals = debtorTotals.get(customerId)!;
        return {
          customerId,
          code: meta.get(customerId)?.code ?? null,
          name: meta.get(customerId)?.name ?? null,
          outstandingTnd: round3(totals.outstandingTnd),
          overdueTnd: round3(totals.overdueTnd),
          openCount: totals.openCount,
        };
      }),
    };
  }

  /** Stock & rotation — on-hand, issues, coverage, DLC risk, dormant lots. */
  async inventory(
    companyId: string,
    query: AnalyticsDomainQueryDto,
  ): Promise<InventoryStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const zeroKpis = {
      onHandQty: 0,
      reservedQty: 0,
      availableQty: 0,
      balanceLines: 0,
      openLots: 0,
      issuesQty: 0,
      coverageDays: null,
      dlc7Qty: 0,
      dlc30Qty: 0,
      dormantCount: 0,
    };
    const inventoryOn = await this.modules.isEnabled(companyId, 'inventory');
    if (!inventoryOn) {
      return {
        available: false,
        ...base,
        kpis: zeroKpis,
        series: [],
        byWarehouse: [],
        byProduct: [],
        dlcRisk: [],
        dormant: [],
      };
    }

    const productIds = await this.productIdsForType(
      companyId,
      query.productTypeKey,
    );
    if (productIds && productIds.length === 0) {
      return {
        available: true,
        ...base,
        kpis: zeroKpis,
        series: [],
        byWarehouse: [],
        byProduct: [],
        dlcRisk: [],
        dormant: [],
      };
    }
    const productFilter = productIds ? { productId: { in: productIds } } : {};
    const movementProductFilter = productIds
      ? { balance: { productId: { in: productIds } } }
      : {};

    const [balances, movements, openLots, lots, warehouses, latest] =
      await Promise.all([
        this.prisma.invBalance.findMany({
          where: { companyId, ...productFilter },
          select: {
            id: true,
            warehouseId: true,
            productId: true,
            onHand: true,
            reserved: true,
          },
        }),
        this.prisma.invMovement.findMany({
          where: {
            companyId,
            createdAt: { gte: range.from, lte: range.to },
            type: { in: [InvMovementType.ISSUE, InvMovementType.ADJUST] },
            ...movementProductFilter,
          },
          select: {
            balanceId: true,
            type: true,
            qty: true,
            createdAt: true,
          },
        }),
        this.prisma.invLot.count({
          where: { companyId, status: InvLotStatus.OPEN, ...productFilter },
        }),
        this.prisma.invLot.findMany({
          where: {
            companyId,
            status: InvLotStatus.OPEN,
            qtyOnHand: { gt: 0 },
            ...productFilter,
          },
          select: {
            id: true,
            warehouseId: true,
            productId: true,
            lotCode: true,
            qtyOnHand: true,
            dlc: true,
          },
        }),
        this.prisma.invWarehouse.findMany({
          where: { companyId, deletedAt: null },
          select: { id: true, code: true, name: true },
        }),
        this.prisma.invMovement.groupBy({
          by: ['balanceId'],
          where: { companyId, ...movementProductFilter },
          _max: { createdAt: true },
        }),
      ]);

    const balanceProduct = new Map(
      balances.map((row) => [row.id, row.productId]),
    );
    const onHandByProduct = new Map<string, number>();
    const warehouseTotals = new Map<
      string,
      { onHandQty: number; reservedQty: number; lines: number; lots: number }
    >();
    let onHandQty = 0;
    let reservedQty = 0;
    for (const row of balances) {
      const onHand = Number(row.onHand);
      const reserved = Number(row.reserved);
      onHandQty += onHand;
      reservedQty += reserved;
      onHandByProduct.set(
        row.productId,
        (onHandByProduct.get(row.productId) ?? 0) + onHand,
      );
      const totals = warehouseTotals.get(row.warehouseId) ?? {
        onHandQty: 0,
        reservedQty: 0,
        lines: 0,
        lots: 0,
      };
      totals.onHandQty += onHand;
      totals.reservedQty += reserved;
      totals.lines += 1;
      warehouseTotals.set(row.warehouseId, totals);
    }
    for (const lot of lots) {
      const totals = warehouseTotals.get(lot.warehouseId);
      if (totals) totals.lots += 1;
    }

    const buckets = enumerateBuckets(range.from, range.to, range.granularity);
    const seriesMap = new Map(
      buckets.map((bucket) => [bucket, { bucket, issuesQty: 0, adjustNet: 0 }]),
    );
    const issuesByProduct = new Map<string, number>();
    let issuesQty = 0;
    for (const movement of movements) {
      const qty = Number(movement.qty);
      const productId = balanceProduct.get(movement.balanceId);
      const row = seriesMap.get(
        bucketKey(movement.createdAt, range.granularity),
      );
      if (movement.type === InvMovementType.ISSUE) {
        issuesQty += qty;
        if (row) row.issuesQty += qty;
        if (productId) {
          issuesByProduct.set(
            productId,
            (issuesByProduct.get(productId) ?? 0) + qty,
          );
        }
      } else if (row) {
        row.adjustNet += qty;
      }
    }

    const rangeDays = Math.max(
      1,
      Math.ceil((range.to.getTime() - range.from.getTime()) / DAY_MS),
    );
    const coverage = (stock: number, issues: number) =>
      issues > 0 ? round1(stock / (issues / rangeDays)) : null;

    const today = new Date();
    const startOfToday = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
    );
    const dlcLimit = new Date(startOfToday.getTime() + 30 * DAY_MS);
    let dlc7Qty = 0;
    let dlc30Qty = 0;
    const dlcRows = lots
      .filter((lot) => lot.dlc != null && lot.dlc <= dlcLimit)
      .map((lot) => {
        const qty = Number(lot.qtyOnHand);
        const daysLeft = Math.ceil(
          (lot.dlc!.getTime() - startOfToday.getTime()) / DAY_MS,
        );
        if (daysLeft <= 7) dlc7Qty += qty;
        if (daysLeft <= 30) dlc30Qty += qty;
        return {
          lotId: lot.id,
          lotCode: lot.lotCode,
          productId: lot.productId,
          dlc: lot.dlc!.toISOString().slice(0, 10),
          daysLeft,
          qtyOnHand: round3(qty),
        };
      })
      .sort((a, b) => a.daysLeft - b.daysLeft)
      .slice(0, 30);

    const dormantThreshold = new Date(Date.now() - 90 * DAY_MS);
    const lastByBalance = new Map(
      latest.map((row) => [row.balanceId, row._max.createdAt]),
    );
    const dormantBalances = balances.filter((row) => {
      if (Number(row.onHand) <= 0) return false;
      const last = lastByBalance.get(row.id);
      return !last || last < dormantThreshold;
    });
    const dormant = dormantBalances
      .map((row) => ({
        productId: row.productId,
        onHandQty: Number(row.onHand),
        lastMovementAt: lastByBalance.get(row.id) ?? null,
      }))
      .sort((a, b) => b.onHandQty - a.onHandQty);

    const productIdsMeta = new Set<string>([
      ...issuesByProduct.keys(),
      ...onHandByProduct.keys(),
      ...lots.map((lot) => lot.productId),
      ...dormant.map((row) => row.productId),
    ]);
    const products = productIdsMeta.size
      ? await this.prisma.prdProduct.findMany({
          where: { companyId, id: { in: [...productIdsMeta] } },
          select: { id: true, sku: true, name: true, typeKey: true },
        })
      : [];
    const productMeta = new Map(products.map((row) => [row.id, row]));
    const typeLabels = await this.productTypeLabels(companyId);

    const byProduct = [...issuesByProduct.entries()]
      .map(([productId, issues]) => ({
        productId,
        sku: productMeta.get(productId)?.sku ?? '—',
        name: productMeta.get(productId)?.name ?? '—',
        typeKey: productMeta.get(productId)?.typeKey ?? '',
        typeLabel:
          typeLabels.get(productMeta.get(productId)?.typeKey ?? '') ?? null,
        onHandQty: round3(onHandByProduct.get(productId) ?? 0),
        issuesQty: round3(issues),
        coverageDays: coverage(onHandByProduct.get(productId) ?? 0, issues),
      }))
      .sort((a, b) => b.issuesQty - a.issuesQty)
      .slice(0, 10);

    const warehouseMeta = new Map(warehouses.map((row) => [row.id, row]));

    return {
      available: true,
      ...base,
      kpis: {
        onHandQty: round3(onHandQty),
        reservedQty: round3(reservedQty),
        availableQty: round3(onHandQty - reservedQty),
        balanceLines: balances.length,
        openLots,
        issuesQty: round3(issuesQty),
        coverageDays: coverage(onHandQty, issuesQty),
        dlc7Qty: round3(dlc7Qty),
        dlc30Qty: round3(dlc30Qty),
        dormantCount: dormant.length,
      },
      series: buckets.map((bucket) => {
        const row = seriesMap.get(bucket)!;
        return {
          bucket,
          issuesQty: round3(row.issuesQty),
          adjustNet: round3(row.adjustNet),
        };
      }),
      byWarehouse: [...warehouseTotals.entries()]
        .map(([warehouseId, totals]) => ({
          warehouseId,
          code: warehouseMeta.get(warehouseId)?.code ?? '—',
          name: warehouseMeta.get(warehouseId)?.name ?? '—',
          onHandQty: round3(totals.onHandQty),
          availableQty: round3(totals.onHandQty - totals.reservedQty),
          lots: totals.lots,
        }))
        .sort((a, b) => b.onHandQty - a.onHandQty),
      byProduct,
      dlcRisk: dlcRows.map((row) => ({
        ...row,
        sku: productMeta.get(row.productId)?.sku ?? '—',
        name: productMeta.get(row.productId)?.name ?? '—',
      })),
      dormant: dormant.slice(0, 30).map((row) => ({
        productId: row.productId,
        sku: productMeta.get(row.productId)?.sku ?? '—',
        name: productMeta.get(row.productId)?.name ?? '—',
        onHandQty: round3(row.onHandQty),
        lastMovementAt: row.lastMovementAt?.toISOString() ?? null,
      })),
    };
  }

  /** Delivery & tours — volumes, statuses, delays, on-time rate, heatmap. */
  async delivery(
    companyId: string,
    query: AnalyticsDomainQueryDto,
  ): Promise<DeliveryStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const zeroKpis = {
      shipments: 0,
      delivered: 0,
      failed: 0,
      inProgress: 0,
      amountDeliveredTnd: 0,
      onTimeRate: null,
      avgPrepHours: null,
      avgDeliveryHours: null,
    };
    const deliveryOn = await this.modules.isEnabled(companyId, 'delivery');
    if (!deliveryOn) {
      return {
        available: false,
        ...base,
        kpis: zeroKpis,
        series: [],
        byStatus: [],
        byDriver: [],
        heatmap: [],
      };
    }

    let driverLabel: string | null = null;
    if (query.driverId) {
      const assignment = await this.prisma.fltVehicleDriverAssignment.findFirst(
        {
          where: { companyId, employeeId: query.driverId },
          select: { employeeName: true },
          orderBy: { assignedAt: 'desc' },
        },
      );
      if (!assignment) {
        return {
          available: true,
          ...base,
          kpis: zeroKpis,
          series: [],
          byStatus: [],
          byDriver: [],
          heatmap: [],
        };
      }
      driverLabel = assignment.employeeName;
    }

    const shipments = await this.prisma.dlvShipment.findMany({
      where: {
        companyId,
        deletedAt: null,
        createdAt: { gte: range.from, lte: range.to },
        ...(driverLabel ? { driverLabel } : {}),
      },
      select: {
        id: true,
        status: true,
        driverLabel: true,
        amountDelivered: true,
        createdAt: true,
        assignedAt: true,
        dispatchedAt: true,
        completedAt: true,
        round: { select: { date: true } },
      },
    });

    const buckets = enumerateBuckets(range.from, range.to, range.granularity);
    const seriesMap = new Map(
      buckets.map((bucket) => [
        bucket,
        { bucket, created: 0, delivered: 0, failed: 0 },
      ]),
    );
    const statusTotals = new Map<string, number>();
    const driverTotals = new Map<
      string,
      {
        driverLabel: string | null;
        shipments: number;
        delivered: number;
        failed: number;
        amountTnd: number;
        deliveryHours: number;
        deliveryCount: number;
      }
    >();
    const heatmap = new Map<string, number>();
    let delivered = 0;
    let failed = 0;
    let inProgress = 0;
    let amountTnd = 0;
    let prepHoursTotal = 0;
    let prepCount = 0;
    let deliveryHoursTotal = 0;
    let deliveryCount = 0;
    let onTime = 0;
    let onTimeEligible = 0;

    for (const shipment of shipments) {
      const createdBucket = seriesMap.get(
        bucketKey(shipment.createdAt, range.granularity),
      );
      if (createdBucket) createdBucket.created += 1;
      statusTotals.set(
        shipment.status,
        (statusTotals.get(shipment.status) ?? 0) + 1,
      );

      const key = shipment.driverLabel ?? UNASSIGNED_DRIVER;
      const driver = driverTotals.get(key) ?? {
        driverLabel: shipment.driverLabel,
        shipments: 0,
        delivered: 0,
        failed: 0,
        amountTnd: 0,
        deliveryHours: 0,
        deliveryCount: 0,
      };
      driver.shipments += 1;

      if (shipment.assignedAt) {
        const hours =
          (shipment.assignedAt.getTime() - shipment.createdAt.getTime()) /
          3_600_000;
        if (hours >= 0) {
          prepHoursTotal += hours;
          prepCount += 1;
        }
      }

      const amount = Number(shipment.amountDelivered ?? 0);
      amountTnd += amount;
      driver.amountTnd += amount;

      if (
        shipment.status === DlvShipmentStatus.DELIVERED ||
        shipment.status === DlvShipmentStatus.FAILED
      ) {
        const at = shipment.completedAt ?? shipment.createdAt;
        const bucket = seriesMap.get(bucketKey(at, range.granularity));
        if (shipment.status === DlvShipmentStatus.DELIVERED) {
          delivered += 1;
          driver.delivered += 1;
          if (bucket) bucket.delivered += 1;
          if (shipment.completedAt && shipment.dispatchedAt) {
            const hours =
              (shipment.completedAt.getTime() -
                shipment.dispatchedAt.getTime()) /
              3_600_000;
            if (hours >= 0) {
              deliveryHoursTotal += hours;
              deliveryCount += 1;
              driver.deliveryHours += hours;
              driver.deliveryCount += 1;
            }
          }
          const reference = shipment.round?.date ?? shipment.createdAt;
          const endOfReference = new Date(
            Date.UTC(
              reference.getUTCFullYear(),
              reference.getUTCMonth(),
              reference.getUTCDate(),
              23,
              59,
              59,
              999,
            ),
          );
          if (shipment.completedAt) {
            onTimeEligible += 1;
            if (shipment.completedAt <= endOfReference) onTime += 1;
          }
          if (shipment.completedAt) {
            const weekday = ((shipment.completedAt.getUTCDay() + 6) % 7) + 1;
            const hour = shipment.completedAt.getUTCHours();
            const heatKey = `${weekday}:${hour}`;
            heatmap.set(heatKey, (heatmap.get(heatKey) ?? 0) + 1);
          }
        } else {
          failed += 1;
          driver.failed += 1;
          if (bucket) bucket.failed += 1;
        }
      } else {
        inProgress += 1;
      }
      driverTotals.set(key, driver);
    }

    return {
      available: true,
      ...base,
      kpis: {
        shipments: shipments.length,
        delivered,
        failed,
        inProgress,
        amountDeliveredTnd: round3(amountTnd),
        onTimeRate:
          onTimeEligible > 0 ? round1((onTime / onTimeEligible) * 100) : null,
        avgPrepHours: prepCount > 0 ? round1(prepHoursTotal / prepCount) : null,
        avgDeliveryHours:
          deliveryCount > 0 ? round1(deliveryHoursTotal / deliveryCount) : null,
      },
      series: buckets.map((bucket) => {
        const row = seriesMap.get(bucket)!;
        return {
          bucket,
          created: row.created,
          delivered: row.delivered,
          failed: row.failed,
        };
      }),
      byStatus: [...statusTotals.entries()]
        .map(([status, count]) => ({ status, count }))
        .sort((a, b) => b.count - a.count),
      byDriver: [...driverTotals.values()]
        .map((row) => ({
          driverLabel: row.driverLabel,
          shipments: row.shipments,
          delivered: row.delivered,
          failed: row.failed,
          amountTnd: round3(row.amountTnd),
          avgDeliveryHours:
            row.deliveryCount > 0
              ? round1(row.deliveryHours / row.deliveryCount)
              : null,
        }))
        .sort((a, b) => b.delivered - a.delivered),
      heatmap: [...heatmap.entries()]
        .map(([key, count]) => {
          const [weekday, hour] = key.split(':').map(Number);
          return { weekday, hour, count };
        })
        .sort((a, b) => a.weekday - b.weekday || a.hour - b.hour),
    };
  }

  /** Achats & fournisseurs — ordered/received amounts, lead times, late POs. */
  async procurement(
    companyId: string,
    query: AnalyticsDomainQueryDto,
  ): Promise<ProcurementStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const zeroKpis = {
      poCount: 0,
      orderedTnd: 0,
      receivedTnd: 0,
      lateCount: 0,
      openCount: 0,
      avgLeadDays: null,
    };
    const procurementOn = await this.modules.isEnabled(
      companyId,
      'procurement',
    );
    if (!procurementOn) {
      return {
        available: false,
        ...base,
        kpis: zeroKpis,
        series: [],
        byStatus: [],
        topSuppliers: [],
        topFamilies: [],
        lateOrders: [],
      };
    }

    const productIds = await this.productIdsForType(
      companyId,
      query.productTypeKey,
    );
    if (productIds && productIds.length === 0) {
      return {
        available: true,
        ...base,
        kpis: zeroKpis,
        series: [],
        byStatus: [],
        topSuppliers: [],
        topFamilies: [],
        lateOrders: [],
      };
    }
    const familyFilter = productIds ? { productId: { in: productIds } } : {};
    const supplierFilter = query.supplierId
      ? { supplierId: query.supplierId }
      : {};
    const poWhere: Prisma.ProcPoWhereInput = {
      companyId,
      deletedAt: null,
      createdAt: { gte: range.from, lte: range.to },
      ...supplierFilter,
      ...(productIds
        ? { lines: { some: { productId: { in: productIds } } } }
        : {}),
    };

    const today = new Date();
    const startOfToday = new Date(
      Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate()),
    );

    const [pos, latePos, receipts] = await Promise.all([
      this.prisma.procPo.findMany({
        where: poWhere,
        select: {
          id: true,
          supplierId: true,
          status: true,
          amountTotal: true,
          createdAt: true,
        },
      }),
      this.prisma.procPo.findMany({
        where: {
          companyId,
          deletedAt: null,
          expectedDate: { lt: startOfToday },
          status: {
            notIn: [ProcPoStatus.RECEIVED, ProcPoStatus.CANCELLED],
          },
          ...supplierFilter,
          ...(productIds
            ? { lines: { some: { productId: { in: productIds } } } }
            : {}),
        },
        select: {
          id: true,
          number: true,
          supplierId: true,
          expectedDate: true,
          amountTotal: true,
        },
        orderBy: { expectedDate: 'asc' },
      }),
      this.prisma.procReceipt.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: ProcReceiptStatus.POSTED,
          postedAt: { gte: range.from, lte: range.to },
        },
        select: {
          id: true,
          poId: true,
          postedAt: true,
          lines: {
            select: { productId: true, qty: true, unitPrice: true },
          },
        },
      }),
    ]);

    type PoLineRow = {
      poId: string;
      productId: string;
      qtyOrdered: Prisma.Decimal;
      lineTotal: Prisma.Decimal;
    };
    const poIds = pos.map((row) => row.id);
    const lineRows: PoLineRow[] = poIds.length
      ? await this.prisma.procPoLine.findMany({
          where: {
            companyId,
            poId: { in: poIds },
            ...familyFilter,
          },
          select: {
            poId: true,
            productId: true,
            qtyOrdered: true,
            lineTotal: true,
          },
        })
      : [];
    const receiptPos = receipts.length
      ? await this.prisma.procPo.findMany({
          where: {
            companyId,
            id: { in: [...new Set(receipts.map((row) => row.poId))] },
          },
          select: {
            id: true,
            supplierId: true,
            confirmedAt: true,
            sentAt: true,
          },
        })
      : [];
    const lines = lineRows;

    const linesByPo = new Map<string, PoLineRow[]>();
    let orderedTnd = 0;
    for (const line of lines) {
      const list = linesByPo.get(line.poId) ?? [];
      list.push(line);
      linesByPo.set(line.poId, list);
      orderedTnd += Number(line.lineTotal);
    }
    const orderedByPo = new Map<string, number>(
      [...linesByPo.entries()].map(([poId, rows]) => [
        poId,
        rows.reduce((sum, row) => sum + Number(row.lineTotal), 0),
      ]),
    );

    const buckets = enumerateBuckets(range.from, range.to, range.granularity);
    const seriesMap = new Map(
      buckets.map((bucket) => [bucket, { bucket, orderedTnd: 0, poCount: 0 }]),
    );
    const statusTotals = new Map<
      string,
      { count: number; amountTnd: number }
    >();
    const supplierTotals = new Map<
      string,
      { orderedTnd: number; poCount: number; lateCount: number }
    >();
    const lateBySupplier = new Map<string, number>();
    for (const row of latePos) {
      lateBySupplier.set(
        row.supplierId,
        (lateBySupplier.get(row.supplierId) ?? 0) + 1,
      );
    }
    let openCount = 0;
    for (const po of pos) {
      const amount = orderedByPo.get(po.id) ?? 0;
      const bucket = seriesMap.get(bucketKey(po.createdAt, range.granularity));
      if (bucket) {
        bucket.orderedTnd += amount;
        bucket.poCount += 1;
      }
      const status = statusTotals.get(po.status) ?? {
        count: 0,
        amountTnd: 0,
      };
      status.count += 1;
      status.amountTnd += amount;
      statusTotals.set(po.status, status);
      if (
        po.status !== ProcPoStatus.RECEIVED &&
        po.status !== ProcPoStatus.CANCELLED
      ) {
        openCount += 1;
      }
      const supplier = supplierTotals.get(po.supplierId) ?? {
        orderedTnd: 0,
        poCount: 0,
        lateCount: 0,
      };
      supplier.orderedTnd += amount;
      supplier.poCount += 1;
      supplierTotals.set(po.supplierId, supplier);
    }

    const receiptPoMeta = new Map(
      receiptPos.map((row) => [
        row.id,
        {
          supplierId: row.supplierId,
          confirmedAt: row.confirmedAt,
          sentAt: row.sentAt,
        },
      ]),
    );
    let receivedTnd = 0;
    let leadDaysTotal = 0;
    let leadCount = 0;
    const leadBySupplier = new Map<string, { total: number; count: number }>();
    for (const receipt of receipts) {
      const po = receiptPoMeta.get(receipt.poId);
      if (!po) continue;
      if (query.supplierId && po.supplierId !== query.supplierId) continue;
      const receiptLines = productIds
        ? receipt.lines.filter((line) => productIds.includes(line.productId))
        : receipt.lines;
      for (const line of receiptLines) {
        receivedTnd += Number(line.qty) * Number(line.unitPrice);
      }
      const start = po.confirmedAt ?? po.sentAt;
      if (start && receipt.postedAt) {
        const days = (receipt.postedAt.getTime() - start.getTime()) / DAY_MS;
        if (days >= 0) {
          leadDaysTotal += days;
          leadCount += 1;
          const supplierLead = leadBySupplier.get(po.supplierId) ?? {
            total: 0,
            count: 0,
          };
          supplierLead.total += days;
          supplierLead.count += 1;
          leadBySupplier.set(po.supplierId, supplierLead);
        }
      }
    }

    for (const [supplierId, count] of lateBySupplier) {
      const supplier = supplierTotals.get(supplierId);
      if (supplier) supplier.lateCount = count;
    }

    const supplierIds = [
      ...new Set([...supplierTotals.keys(), ...lateBySupplier.keys()]),
    ];
    const supplierRows = supplierIds.length
      ? await this.prisma.supSupplier.findMany({
          where: { companyId, id: { in: supplierIds } },
          select: {
            id: true,
            code: true,
            party: { select: { legalName: true } },
          },
        })
      : [];
    const supplierMeta = new Map(
      supplierRows.map((row) => [
        row.id,
        { code: row.code, name: row.party.legalName },
      ]),
    );

    const lineProductIds = [...new Set(lines.map((row) => row.productId))];
    const products = lineProductIds.length
      ? await this.prisma.prdProduct.findMany({
          where: { companyId, id: { in: lineProductIds } },
          select: { id: true, typeKey: true },
        })
      : [];
    const productType = new Map(products.map((row) => [row.id, row.typeKey]));
    const typeLabels = await this.productTypeLabels(companyId);
    const familyTotals = new Map<string, { orderedTnd: number; qty: number }>();
    for (const line of lines) {
      const typeKey = productType.get(line.productId) ?? '';
      const totals = familyTotals.get(typeKey) ?? {
        orderedTnd: 0,
        qty: 0,
      };
      totals.orderedTnd += Number(line.lineTotal);
      totals.qty += Number(line.qtyOrdered);
      familyTotals.set(typeKey, totals);
    }

    return {
      available: true,
      ...base,
      kpis: {
        poCount: pos.length,
        orderedTnd: round3(orderedTnd),
        receivedTnd: round3(receivedTnd),
        lateCount: latePos.length,
        openCount,
        avgLeadDays: leadCount > 0 ? round1(leadDaysTotal / leadCount) : null,
      },
      series: buckets.map((bucket) => {
        const row = seriesMap.get(bucket)!;
        return {
          bucket,
          orderedTnd: round3(row.orderedTnd),
          poCount: row.poCount,
        };
      }),
      byStatus: [...statusTotals.entries()]
        .map(([status, row]) => ({
          status,
          count: row.count,
          amountTnd: round3(row.amountTnd),
        }))
        .sort((a, b) => b.count - a.count),
      topSuppliers: [...supplierTotals.entries()]
        .map(([supplierId, totals]) => {
          const lead = leadBySupplier.get(supplierId);
          return {
            supplierId,
            code: supplierMeta.get(supplierId)?.code ?? '—',
            name: supplierMeta.get(supplierId)?.name ?? '—',
            orderedTnd: round3(totals.orderedTnd),
            poCount: totals.poCount,
            lateCount: totals.lateCount,
            avgLeadDays:
              lead && lead.count > 0 ? round1(lead.total / lead.count) : null,
          };
        })
        .sort((a, b) => b.orderedTnd - a.orderedTnd)
        .slice(0, 8),
      topFamilies: [...familyTotals.entries()]
        .map(([typeKey, totals]) => ({
          typeKey,
          typeLabel: typeLabels.get(typeKey) ?? null,
          orderedTnd: round3(totals.orderedTnd),
          qty: round3(totals.qty),
        }))
        .sort((a, b) => b.orderedTnd - a.orderedTnd)
        .slice(0, 8),
      lateOrders: latePos.slice(0, 12).map((row) => ({
        poId: row.id,
        number: row.number,
        supplierName: supplierMeta.get(row.supplierId)?.name ?? '—',
        expectedDate: row.expectedDate!.toISOString().slice(0, 10),
        daysLate: Math.max(
          0,
          Math.floor(
            (startOfToday.getTime() - row.expectedDate!.getTime()) / DAY_MS,
          ),
        ),
        amountTnd: round3(Number(row.amountTotal)),
      })),
    };
  }

  /** Consommation des matières (lait, acide, plastique, sel, gasoil chaudière…). */
  async materials(
    companyId: string,
    query: AnalyticsDomainQueryDto,
  ): Promise<MaterialsStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const zeroKpis = {
      consumedQty: 0,
      materialsUsed: 0,
      movements: 0,
      avgPerDay: 0,
      topMaterial: null,
      topMaterialQty: 0,
      topFamily: null,
    };
    const inventoryOn = await this.modules.isEnabled(companyId, 'inventory');
    if (!inventoryOn) {
      return {
        available: false,
        ...base,
        kpis: zeroKpis,
        series: [],
        byMaterial: [],
        byFamily: [],
        heatmap: [],
      };
    }

    const materialTypes = query.productTypeKey
      ? [query.productTypeKey]
      : ['RAW_MATERIAL', 'PACKAGING', 'SUPPLY', 'CONSUMABLE'];
    const products = await this.prisma.prdProduct.findMany({
      where: {
        companyId,
        deletedAt: null,
        typeKey: { in: materialTypes },
      },
      select: { id: true, sku: true, name: true, typeKey: true, uom: true },
    });
    if (products.length === 0) {
      return {
        available: true,
        ...base,
        kpis: zeroKpis,
        series: [],
        byMaterial: [],
        byFamily: [],
        heatmap: [],
      };
    }

    const movements = await this.prisma.invMovement.findMany({
      where: {
        companyId,
        type: InvMovementType.ISSUE,
        createdAt: { gte: range.from, lte: range.to },
        balance: { productId: { in: products.map((row) => row.id) } },
      },
      select: {
        qty: true,
        createdAt: true,
        balance: { select: { productId: true } },
      },
      orderBy: { createdAt: 'asc' },
    });

    const typeLabels = await this.productTypeLabels(companyId);
    const productMeta = new Map(products.map((row) => [row.id, row]));
    const buckets = enumerateBuckets(range.from, range.to, range.granularity);
    const seriesMap = new Map(
      buckets.map((bucket) => [bucket, { qty: 0, movements: 0 }]),
    );
    const byProduct = new Map<string, { qty: number; movements: number }>();
    const byFamily = new Map<string, number>();
    const heatmap = new Map<string, number>();

    for (const row of movements) {
      const productId = row.balance.productId;
      const qty = Number(row.qty);
      const totals = byProduct.get(productId) ?? { qty: 0, movements: 0 };
      totals.qty += qty;
      totals.movements += 1;
      byProduct.set(productId, totals);
      const product = productMeta.get(productId);
      if (product) {
        byFamily.set(
          product.typeKey,
          (byFamily.get(product.typeKey) ?? 0) + qty,
        );
      }
      const bucket = seriesMap.get(bucketKey(row.createdAt, range.granularity));
      if (bucket) {
        bucket.qty += qty;
        bucket.movements += 1;
      }
      const weekday = ((row.createdAt.getUTCDay() + 6) % 7) + 1;
      const key = `${weekday}:${row.createdAt.getUTCHours()}`;
      heatmap.set(key, (heatmap.get(key) ?? 0) + 1);
    }

    const rows = [...byProduct.entries()]
      .map(([productId, totals]) => {
        const product = productMeta.get(productId)!;
        return {
          productId,
          sku: product.sku,
          name: product.name,
          typeKey: product.typeKey,
          typeLabel: typeLabels.get(product.typeKey) ?? null,
          uom: product.uom,
          qty: round3(totals.qty),
          movements: totals.movements,
        };
      })
      .sort((a, b) => b.qty - a.qty);
    const top = rows[0];
    const consumedQty = rows.reduce((sum, row) => sum + row.qty, 0);
    const days = Math.max(
      1,
      Math.ceil((range.to.getTime() - range.from.getTime()) / DAY_MS),
    );
    const topFamily = [...byFamily.entries()].sort((a, b) => b[1] - a[1])[0];

    return {
      available: true,
      ...base,
      kpis: {
        consumedQty: round3(consumedQty),
        materialsUsed: rows.length,
        movements: movements.length,
        avgPerDay: round3(consumedQty / days),
        topMaterial: top?.name ?? null,
        topMaterialQty: top?.qty ?? 0,
        topFamily: topFamily
          ? (typeLabels.get(topFamily[0]) ?? topFamily[0])
          : null,
      },
      series: buckets.map((bucket) => {
        const row = seriesMap.get(bucket)!;
        return {
          bucket,
          qty: round3(row.qty),
          movements: row.movements,
        };
      }),
      byMaterial: rows.slice(0, 20),
      byFamily: [...byFamily.entries()]
        .map(([typeKey, qty]) => ({
          typeKey,
          typeLabel: typeLabels.get(typeKey) ?? null,
          qty: round3(qty),
        }))
        .sort((a, b) => b.qty - a.qty),
      heatmap: [...heatmap.entries()]
        .map(([key, count]) => {
          const [weekday, hour] = key.split(':').map(Number);
          return { weekday, hour, count };
        })
        .sort((a, b) => a.weekday - b.weekday || a.hour - b.hour),
    };
  }

  /** Étiquettes imprimées (Print Engine) sur la période. */
  async labels(
    companyId: string,
    query: AnalyticsRangeQueryDto,
  ): Promise<LabelStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const zeroKpis = {
      copies: 0,
      jobs: 0,
      reprints: 0,
      queued: 0,
      failed: 0,
      templates: 0,
    };
    const labelsOn = await this.modules.isEnabled(companyId, 'labels');
    if (!labelsOn) {
      return {
        available: false,
        ...base,
        kpis: zeroKpis,
        series: [],
        byTemplate: [],
        byStatus: [],
      };
    }

    const jobs = await this.prisma.printJob.findMany({
      where: {
        companyId,
        OR: [
          { printedAt: { gte: range.from, lte: range.to } },
          { createdAt: { gte: range.from, lte: range.to } },
        ],
      },
      select: {
        templateId: true,
        status: true,
        copies: true,
        reprintOfId: true,
        printedAt: true,
        createdAt: true,
      },
    });
    if (jobs.length === 0) {
      return {
        available: true,
        ...base,
        kpis: zeroKpis,
        series: [],
        byTemplate: [],
        byStatus: [],
      };
    }

    const buckets = enumerateBuckets(range.from, range.to, range.granularity);
    const seriesMap = new Map(
      buckets.map((bucket) => [bucket, { copies: 0, jobs: 0 }]),
    );
    const byTemplate = new Map<string, { copies: number; jobs: number }>();
    const byStatus = new Map<string, number>();
    let copies = 0;
    let printedJobs = 0;
    let reprints = 0;
    let queued = 0;
    let failed = 0;

    for (const job of jobs) {
      if (job.status === 'QUEUED') queued += 1;
      if (job.status === 'FAILED') failed += 1;
      if (job.reprintOfId) reprints += 1;
      const printedAt = job.printedAt;
      if (!printedAt) continue;
      const bucket = seriesMap.get(bucketKey(printedAt, range.granularity));
      if (!bucket) continue;
      const count = Math.max(1, job.copies);
      bucket.copies += count;
      bucket.jobs += 1;
      copies += count;
      printedJobs += 1;
      const totals = byTemplate.get(job.templateId) ?? { copies: 0, jobs: 0 };
      totals.copies += count;
      totals.jobs += 1;
      byTemplate.set(job.templateId, totals);
    }
    for (const job of jobs) {
      byStatus.set(job.status, (byStatus.get(job.status) ?? 0) + 1);
    }

    const templateIds = [...byTemplate.keys()];
    const templates = templateIds.length
      ? await this.prisma.lblTemplate.findMany({
          where: { companyId, id: { in: templateIds } },
          select: { id: true, name: true },
        })
      : [];
    const templateName = new Map(templates.map((row) => [row.id, row.name]));

    return {
      available: true,
      ...base,
      kpis: {
        copies,
        jobs: printedJobs,
        reprints,
        queued,
        failed,
        templates: templateIds.length,
      },
      series: buckets.map((bucket) => {
        const row = seriesMap.get(bucket)!;
        return { bucket, copies: row.copies, jobs: row.jobs };
      }),
      byTemplate: templateIds
        .map((templateId) => ({
          templateId,
          name: templateName.get(templateId) ?? templateId,
          copies: byTemplate.get(templateId)!.copies,
          jobs: byTemplate.get(templateId)!.jobs,
        }))
        .sort((a, b) => b.copies - a.copies)
        .slice(0, 12),
      byStatus: [...byStatus.entries()]
        .map(([status, count]) => ({ status, count }))
        .sort((a, b) => b.count - a.count),
    };
  }

  /**
   * Bilan période — base engagement: factures émises (revenus) et factures
   * fournisseurs postées + charges payées hors facture (dépenses).
   */
  async bilan(
    companyId: string,
    query: AnalyticsRangeQueryDto,
  ): Promise<BilanStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const zeroKpis = {
      revenueBrutTtc: 0,
      revenueNetHt: 0,
      revenueTva: 0,
      expensesBrutTtc: 0,
      expensesNetHt: 0,
      expensesTva: 0,
      resultBrut: 0,
      resultNet: 0,
      marginPct: null,
      invoices: 0,
      expenseDocs: 0,
    };
    const [financeOn, salesOn, procurementOn] = await Promise.all([
      this.modules.isEnabled(companyId, 'finance'),
      this.modules.isEnabled(companyId, 'sales'),
      this.modules.isEnabled(companyId, 'procurement'),
    ]);
    if (!financeOn && !salesOn) {
      return {
        available: false,
        ...base,
        kpis: zeroKpis,
        tva: { collected: 0, deductible: 0, balance: 0 },
        series: [],
        byExpenseCategory: [],
        byFamily: [],
        bySupplier: [],
        note: 'Activez Ventes ou Finance pour produire un bilan.',
      };
    }

    const issuedInRange = {
      OR: [
        { issuedAt: { gte: range.from, lte: range.to } },
        { issuedAt: null, createdAt: { gte: range.from, lte: range.to } },
      ],
    };
    const [invoices, creditNotes, apBills, directPays] = await Promise.all([
      financeOn
        ? this.prisma.finInvoice.findMany({
            where: {
              companyId,
              deletedAt: null,
              status: FinInvoiceStatus.ISSUED,
              ...issuedInRange,
            },
            select: {
              id: true,
              issuedAt: true,
              createdAt: true,
              amountHt: true,
              amountTax: true,
              amountTotal: true,
            },
          })
        : Promise.resolve([]),
      financeOn
        ? this.prisma.finCreditNote.findMany({
            where: {
              companyId,
              deletedAt: null,
              status: FinCreditNoteStatus.ISSUED,
              ...issuedInRange,
            },
            select: {
              issuedAt: true,
              createdAt: true,
              amountHt: true,
              amountTax: true,
              amountTotal: true,
            },
          })
        : Promise.resolve([]),
      financeOn
        ? this.prisma.finApBill.findMany({
            where: {
              companyId,
              deletedAt: null,
              status: FinApBillStatus.POSTED,
              billDate: { gte: range.from, lte: range.to },
            },
            select: {
              supplierId: true,
              vendorName: true,
              billDate: true,
              amountHt: true,
              amountTax: true,
              amountTotal: true,
            },
          })
        : Promise.resolve([]),
      financeOn
        ? this.prisma.cshDisbursement.findMany({
            where: {
              companyId,
              status: 'CONFIRMED',
              apBillId: null,
              paidAt: { gte: range.from, lte: range.to },
            },
            select: { category: true, amount: true, paidAt: true },
          })
        : Promise.resolve([]),
    ]);

    const buckets = enumerateBuckets(range.from, range.to, range.granularity);
    type BucketRow = {
      revenueBrutTtc: number;
      revenueNetHt: number;
      revenueTva: number;
      expensesBrutTtc: number;
      expensesNetHt: number;
      expensesTva: number;
    };
    const seriesMap = new Map<string, BucketRow>(
      buckets.map((bucket) => [
        bucket,
        {
          revenueBrutTtc: 0,
          revenueNetHt: 0,
          revenueTva: 0,
          expensesBrutTtc: 0,
          expensesNetHt: 0,
          expensesTva: 0,
        },
      ]),
    );
    let revenueBrutTtc = 0;
    let revenueNetHt = 0;
    let revenueTva = 0;
    let invoicesCount = 0;
    for (const invoice of invoices) {
      const happenAt = invoice.issuedAt ?? invoice.createdAt;
      const row = seriesMap.get(bucketKey(happenAt, range.granularity));
      const ttc = Number(invoice.amountTotal);
      const ht = Number(invoice.amountHt);
      const tva = Number(invoice.amountTax);
      revenueBrutTtc += ttc;
      revenueNetHt += ht;
      revenueTva += tva;
      invoicesCount += 1;
      if (row) {
        row.revenueBrutTtc += ttc;
        row.revenueNetHt += ht;
        row.revenueTva += tva;
      }
    }
    for (const note of creditNotes) {
      const happenAt = note.issuedAt ?? note.createdAt;
      const row = seriesMap.get(bucketKey(happenAt, range.granularity));
      const ttc = Number(note.amountTotal);
      const ht = Number(note.amountHt);
      const tva = Number(note.amountTax);
      revenueBrutTtc -= ttc;
      revenueNetHt -= ht;
      revenueTva -= tva;
      if (row) {
        row.revenueBrutTtc -= ttc;
        row.revenueNetHt -= ht;
        row.revenueTva -= tva;
      }
    }

    let expensesBrutTtc = 0;
    let expensesNetHt = 0;
    let expensesTva = 0;
    let expenseDocs = 0;
    const byExpenseCategory = new Map<
      string,
      { amountTnd: number; count: number }
    >();
    const bySupplier = new Map<
      string,
      {
        supplierId: string | null;
        name: string | null;
        amountTnd: number;
        count: number;
      }
    >();
    const addExpense = (
      category: string,
      ttc: number,
      ht: number,
      tva: number,
      happenAt: Date,
    ) => {
      expensesBrutTtc += ttc;
      expensesNetHt += ht;
      expensesTva += tva;
      expenseDocs += 1;
      const row = seriesMap.get(bucketKey(happenAt, range.granularity));
      if (row) {
        row.expensesBrutTtc += ttc;
        row.expensesNetHt += ht;
        row.expensesTva += tva;
      }
      const totals = byExpenseCategory.get(category) ?? {
        amountTnd: 0,
        count: 0,
      };
      totals.amountTnd += ttc;
      totals.count += 1;
      byExpenseCategory.set(category, totals);
    };
    for (const bill of apBills) {
      const ttc = Number(bill.amountTotal);
      const ht = Number(bill.amountHt);
      addExpense('PURCHASES', ttc, ht, Number(bill.amountTax), bill.billDate);
      const key = bill.supplierId ?? `name:${bill.vendorName}`;
      const totals = bySupplier.get(key) ?? {
        supplierId: bill.supplierId,
        name: bill.vendorName,
        amountTnd: 0,
        count: 0,
      };
      totals.amountTnd += ttc;
      totals.count += 1;
      bySupplier.set(key, totals);
    }
    for (const pay of directPays) {
      const amount = Number(pay.amount);
      addExpense(pay.category, amount, amount, 0, pay.paidAt);
    }

    let byFamily: BilanFamilyRow[] = [];
    if (procurementOn) {
      const pos = await this.prisma.procPo.findMany({
        where: {
          companyId,
          deletedAt: null,
          createdAt: { gte: range.from, lte: range.to },
          status: { not: ProcPoStatus.CANCELLED },
        },
        select: {
          id: true,
          lines: {
            select: { productId: true, qtyOrdered: true, lineTotal: true },
          },
        },
      });
      const productIds = [
        ...new Set(pos.flatMap((po) => po.lines.map((line) => line.productId))),
      ];
      const products = productIds.length
        ? await this.prisma.prdProduct.findMany({
            where: { companyId, id: { in: productIds } },
            select: { id: true, typeKey: true },
          })
        : [];
      const typeOf = new Map(products.map((row) => [row.id, row.typeKey]));
      const typeLabels = await this.productTypeLabels(companyId);
      const familyTotals = new Map<
        string,
        { amountTnd: number; qty: number; lines: number }
      >();
      for (const po of pos) {
        for (const line of po.lines) {
          const typeKey = typeOf.get(line.productId) ?? 'OTHER';
          const totals = familyTotals.get(typeKey) ?? {
            amountTnd: 0,
            qty: 0,
            lines: 0,
          };
          totals.amountTnd += Number(line.lineTotal);
          totals.qty += Number(line.qtyOrdered);
          totals.lines += 1;
          familyTotals.set(typeKey, totals);
        }
      }
      byFamily = [...familyTotals.entries()]
        .map(([typeKey, totals]) => ({
          typeKey,
          typeLabel: typeLabels.get(typeKey) ?? null,
          amountTnd: round3(totals.amountTnd),
          qty: round3(totals.qty),
          lines: totals.lines,
        }))
        .sort((a, b) => b.amountTnd - a.amountTnd);
    }

    const resultNet = revenueNetHt - expensesNetHt;
    return {
      available: true,
      ...base,
      kpis: {
        revenueBrutTtc: round3(revenueBrutTtc),
        revenueNetHt: round3(revenueNetHt),
        revenueTva: round3(revenueTva),
        expensesBrutTtc: round3(expensesBrutTtc),
        expensesNetHt: round3(expensesNetHt),
        expensesTva: round3(expensesTva),
        resultBrut: round3(revenueBrutTtc - expensesBrutTtc),
        resultNet: round3(resultNet),
        marginPct:
          revenueNetHt > 0 ? round1((resultNet / revenueNetHt) * 100) : null,
        invoices: invoicesCount,
        expenseDocs,
      },
      tva: {
        collected: round3(revenueTva),
        deductible: round3(expensesTva),
        balance: round3(revenueTva - expensesTva),
      },
      series: buckets.map((bucket) => {
        const row = seriesMap.get(bucket)!;
        return {
          bucket,
          revenueBrutTtc: round3(row.revenueBrutTtc),
          revenueNetHt: round3(row.revenueNetHt),
          revenueTva: round3(row.revenueTva),
          expensesBrutTtc: round3(row.expensesBrutTtc),
          expensesNetHt: round3(row.expensesNetHt),
          expensesTva: round3(row.expensesTva),
          resultBrut: round3(row.revenueBrutTtc - row.expensesBrutTtc),
          resultNet: round3(row.revenueNetHt - row.expensesNetHt),
        };
      }),
      byExpenseCategory: [...byExpenseCategory.entries()]
        .map(([category, totals]) => ({
          category,
          amountTnd: round3(totals.amountTnd),
          count: totals.count,
        }))
        .sort((a, b) => b.amountTnd - a.amountTnd),
      byFamily,
      bySupplier: [...bySupplier.values()]
        .map((totals) => ({
          supplierId: totals.supplierId,
          name: totals.name,
          amountTnd: round3(totals.amountTnd),
          count: totals.count,
        }))
        .sort((a, b) => b.amountTnd - a.amountTnd)
        .slice(0, 10),
      note: 'Base engagement: factures émises (revenus), factures fournisseurs postées et décaissements confirmés non rattachés à une facture (dépenses). Les décaissements liés à une facture fournisseur en sont exclus pour éviter le double comptage.',
    };
  }
  /** Customer receipts by method (cash / cheque / transfer / card) + AP outflow. */
  async payments(
    companyId: string,
    query: PaymentsStatsQueryDto,
  ): Promise<PaymentsStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const zeroKpis = {
      totalTnd: 0,
      count: 0,
      avgTicketTnd: null as number | null,
      cashSharePct: 0,
      chequeSharePct: 0,
      transferSharePct: 0,
      apTotalTnd: 0,
      apCount: 0,
    };
    const financeOn = await this.modules.isEnabled(companyId, 'finance');
    if (!financeOn) {
      return {
        available: false,
        ...base,
        kpis: zeroKpis,
        byMethod: [],
        series: [],
        topCustomers: [],
      };
    }

    const [payments, ap] = await Promise.all([
      this.prisma.finPayment.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: FinPaymentStatus.POSTED,
          paymentDate: { gte: range.from, lte: range.to },
          ...(query.customerId ? { customerId: query.customerId } : {}),
          ...(query.method ? { method: query.method } : {}),
        },
        select: {
          customerId: true,
          amount: true,
          method: true,
          paymentDate: true,
        },
      }),
      this.prisma.finApPayment.aggregate({
        where: {
          companyId,
          deletedAt: null,
          status: FinPaymentStatus.POSTED,
          paymentDate: { gte: range.from, lte: range.to },
        },
        _sum: { amount: true },
        _count: { _all: true },
      }),
    ]);

    const buckets = enumerateBuckets(range.from, range.to, range.granularity);
    const series = new Map(
      buckets.map((bucket) => [
        bucket,
        { total: 0, cash: 0, cheque: 0, transfer: 0, card: 0, other: 0 },
      ]),
    );
    const methodTotals = new Map<string, { count: number; amount: number }>();
    const customerTotals = new Map<string, { count: number; amount: number }>();
    let total = 0;
    for (const row of payments) {
      const amount = Number(row.amount);
      total += amount;
      const bucket = series.get(bucketKey(row.paymentDate, range.granularity));
      if (bucket) {
        bucket.total += amount;
        if (row.method === 'CASH') bucket.cash += amount;
        else if (row.method === 'CHEQUE') bucket.cheque += amount;
        else if (row.method === 'BANK_TRANSFER') bucket.transfer += amount;
        else if (row.method === 'CARD') bucket.card += amount;
        else bucket.other += amount;
      }
      const method = methodTotals.get(row.method) ?? { count: 0, amount: 0 };
      method.count += 1;
      method.amount += amount;
      methodTotals.set(row.method, method);
      const customer = customerTotals.get(row.customerId) ?? {
        count: 0,
        amount: 0,
      };
      customer.count += 1;
      customer.amount += amount;
      customerTotals.set(row.customerId, customer);
    }

    const topCustomers = [...customerTotals.entries()]
      .sort((a, b) => b[1].amount - a[1].amount)
      .slice(0, 10);
    const customerRows = topCustomers.length
      ? await this.prisma.cusCustomer.findMany({
          where: { companyId, id: { in: topCustomers.map(([id]) => id) } },
          select: {
            id: true,
            code: true,
            party: { select: { legalName: true } },
          },
        })
      : [];
    const customerNames = new Map(
      customerRows.map((row) => [row.id, row.party.legalName]),
    );
    const shareOf = (value: number) =>
      total > 0 ? Math.round((value / total) * 1000) / 10 : 0;
    const methodRow = (method: string) => {
      const totals = methodTotals.get(method) ?? { count: 0, amount: 0 };
      return {
        method,
        label: PAYMENT_METHOD_LABELS[method] ?? method,
        count: totals.count,
        amountTnd: round3(totals.amount),
        sharePct: shareOf(totals.amount),
      };
    };

    return {
      available: true,
      ...base,
      kpis: {
        totalTnd: round3(total),
        count: payments.length,
        avgTicketTnd:
          payments.length > 0 ? round3(total / payments.length) : null,
        cashSharePct: shareOf(methodTotals.get('CASH')?.amount ?? 0),
        chequeSharePct: shareOf(methodTotals.get('CHEQUE')?.amount ?? 0),
        transferSharePct: shareOf(
          methodTotals.get('BANK_TRANSFER')?.amount ?? 0,
        ),
        apTotalTnd: round3(Number(ap._sum.amount ?? 0)),
        apCount: ap._count._all,
      },
      byMethod: [
        'CASH',
        'CHEQUE',
        'BANK_TRANSFER',
        'CARD',
        'BILL_OF_EXCHANGE',
        'OTHER',
      ].map(methodRow),
      series: buckets.map((bucket) => {
        const row = series.get(bucket)!;
        return {
          bucket,
          totalTnd: round3(row.total),
          cashTnd: round3(row.cash),
          chequeTnd: round3(row.cheque),
          transferTnd: round3(row.transfer),
          cardTnd: round3(row.card),
          otherTnd: round3(row.other),
        };
      }),
      topCustomers: topCustomers.map(([customerId, totals]) => ({
        customerId,
        name: customerNames.get(customerId) ?? customerId,
        amountTnd: round3(totals.amount),
        count: totals.count,
      })),
    };
  }

  /** Customer × product purchase matrix over confirmed orders. */
  async customerProducts(
    companyId: string,
    query: CustomerProductStatsQueryDto,
  ): Promise<CustomerProductStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const emptyKpis = {
      amountTnd: 0,
      qty: 0,
      lines: 0,
      customers: 0,
      products: 0,
    };
    const salesOn = await this.modules.isEnabled(companyId, 'sales');
    if (!salesOn) {
      return {
        available: false,
        ...base,
        kpis: emptyKpis,
        rows: [],
        topProducts: [],
        topCustomers: [],
      };
    }

    const typeIds = await this.productIdsForType(
      companyId,
      query.productTypeKey,
    );
    if (typeIds && typeIds.length === 0) {
      return {
        available: true,
        ...base,
        kpis: emptyKpis,
        rows: [],
        topProducts: [],
        topCustomers: [],
      };
    }

    const lines = await this.prisma.salOrderLine.findMany({
      where: {
        companyId,
        ...(query.productId ? { productId: query.productId } : {}),
        ...(typeIds ? { productId: { in: typeIds } } : {}),
        order: {
          companyId,
          deletedAt: null,
          cancelledAt: null,
          status: SalOrderStatus.CONFIRMED,
          confirmedAt: { gte: range.from, lte: range.to },
          ...(query.customerId ? { customerId: query.customerId } : {}),
        },
      },
      select: {
        productId: true,
        qty: true,
        lineTotal: true,
        order: { select: { customerId: true } },
      },
    });

    const cellKey = (customerId: string, productId: string) =>
      `${customerId}|${productId}`;
    const cells = new Map<
      string,
      {
        customerId: string;
        productId: string;
        qty: number;
        amount: number;
        lines: number;
      }
    >();
    const byCustomer = new Map<string, { qty: number; amount: number }>();
    const byProduct = new Map<string, { qty: number; amount: number }>();
    let qtyTotal = 0;
    let amountTotal = 0;
    for (const line of lines) {
      const customerId = line.order.customerId;
      const qty = Number(line.qty);
      const amount = Number(line.lineTotal);
      qtyTotal += qty;
      amountTotal += amount;
      const key = cellKey(customerId, line.productId);
      const cell = cells.get(key) ?? {
        customerId,
        productId: line.productId,
        qty: 0,
        amount: 0,
        lines: 0,
      };
      cell.qty += qty;
      cell.amount += amount;
      cell.lines += 1;
      cells.set(key, cell);
      const customer = byCustomer.get(customerId) ?? { qty: 0, amount: 0 };
      customer.qty += qty;
      customer.amount += amount;
      byCustomer.set(customerId, customer);
      const product = byProduct.get(line.productId) ?? { qty: 0, amount: 0 };
      product.qty += qty;
      product.amount += amount;
      byProduct.set(line.productId, product);
    }

    const [products, customers] = await Promise.all([
      this.prisma.prdProduct.findMany({
        where: { companyId, id: { in: [...byProduct.keys()] } },
        select: { id: true, sku: true, name: true },
      }),
      this.prisma.cusCustomer.findMany({
        where: { companyId, id: { in: [...byCustomer.keys()] } },
        select: {
          id: true,
          code: true,
          party: { select: { legalName: true } },
        },
      }),
    ]);
    const productNames = new Map(products.map((row) => [row.id, row]));
    const customerNames = new Map(
      customers.map((row) => [row.id, row.party.legalName]),
    );

    const sortByQty = query.sortBy === 'qty';
    const rows = [...cells.values()]
      .sort((a, b) => (sortByQty ? b.qty - a.qty : b.amount - a.amount))
      .slice(0, query.limit ?? 100)
      .map((cell) => ({
        customerId: cell.customerId,
        customerName: customerNames.get(cell.customerId) ?? cell.customerId,
        productId: cell.productId,
        productSku: productNames.get(cell.productId)?.sku ?? null,
        productName: productNames.get(cell.productId)?.name ?? cell.productId,
        qty: round3(cell.qty),
        amountTnd: round3(cell.amount),
        lines: cell.lines,
        avgUnitPrice: cell.qty > 0 ? round3(cell.amount / cell.qty) : null,
      }));

    return {
      available: true,
      ...base,
      kpis: {
        amountTnd: round3(amountTotal),
        qty: round3(qtyTotal),
        lines: lines.length,
        customers: byCustomer.size,
        products: byProduct.size,
      },
      rows,
      topProducts: [...byProduct.entries()]
        .sort((a, b) => b[1].amount - a[1].amount)
        .slice(0, 10)
        .map(([productId, totals]) => ({
          productId,
          sku: productNames.get(productId)?.sku ?? null,
          name: productNames.get(productId)?.name ?? productId,
          qty: round3(totals.qty),
          amountTnd: round3(totals.amount),
        })),
      topCustomers: [...byCustomer.entries()]
        .sort((a, b) => b[1].amount - a[1].amount)
        .slice(0, 10)
        .map(([customerId, totals]) => ({
          customerId,
          name: customerNames.get(customerId) ?? customerId,
          qty: round3(totals.qty),
          amountTnd: round3(totals.amount),
        })),
    };
  }

  /**
   * Configurable consumables (paper, bleach, fuel stocks…) — products are
   * stored on the company row so adding a new product is two clicks.
   */
  async consumables(
    companyId: string,
    query: ConsumablesQueryDto,
  ): Promise<ConsumablesStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const company = await this.prisma.orgCompany.findUnique({
      where: { id: companyId },
      select: { analyticsConsumables: true },
    });
    const configuredIds = Array.isArray(company?.analyticsConsumables)
      ? (company.analyticsConsumables as unknown[]).filter(
          (value): value is string => typeof value === 'string',
        )
      : [];
    const productRows = configuredIds.length
      ? await this.prisma.prdProduct.findMany({
          where: { companyId, id: { in: configuredIds }, deletedAt: null },
          select: { id: true, sku: true, name: true },
          orderBy: { name: 'asc' },
        })
      : [];
    const config = {
      productIds: configuredIds,
      products: productRows.map((row) => ({
        id: row.id,
        sku: row.sku,
        name: row.name,
      })),
    };
    const zeroKpis = {
      products: config.products.length,
      orders: 0,
      orderedTnd: 0,
      receivedTnd: 0,
      receivedQty: 0,
    };
    const procurementOn = await this.modules.isEnabled(
      companyId,
      'procurement',
    );
    if (!procurementOn || configuredIds.length === 0) {
      return {
        available: procurementOn,
        configured: configuredIds.length > 0,
        ...base,
        kpis: zeroKpis,
        series: [],
        byProduct: [],
        config,
      };
    }

    const scopedIds = query.productId
      ? configuredIds.filter((id) => id === query.productId)
      : configuredIds;
    const lines = scopedIds.length
      ? await this.prisma.procPoLine.findMany({
          where: {
            companyId,
            productId: { in: scopedIds },
            po: {
              companyId,
              deletedAt: null,
              status: { not: ProcPoStatus.CANCELLED },
              createdAt: { gte: range.from, lte: range.to },
            },
          },
          select: {
            productId: true,
            qtyOrdered: true,
            qtyReceived: true,
            unitPrice: true,
            lineTotal: true,
            po: { select: { id: true, createdAt: true } },
          },
        })
      : [];

    const buckets = enumerateBuckets(range.from, range.to, range.granularity);
    const series = new Map(
      buckets.map((bucket) => [bucket, { orderedTnd: 0, receivedQty: 0 }]),
    );
    const byProduct = new Map<
      string,
      {
        orderedQty: number;
        orderedTnd: number;
        receivedQty: number;
        receivedTnd: number;
        orders: Set<string>;
      }
    >();
    const orderIds = new Set<string>();
    let orderedTotal = 0;
    let receivedTotal = 0;
    let receivedQtyTotal = 0;
    for (const line of lines) {
      const orderedTnd = Number(line.lineTotal);
      const receivedQty = Number(line.qtyReceived);
      const receivedTnd = Number(line.unitPrice) * receivedQty;
      orderedTotal += orderedTnd;
      receivedTotal += receivedTnd;
      receivedQtyTotal += receivedQty;
      orderIds.add(line.po.id);
      const bucket = series.get(
        bucketKey(line.po.createdAt, range.granularity),
      );
      if (bucket) {
        bucket.orderedTnd += orderedTnd;
        bucket.receivedQty += receivedQty;
      }
      const entry = byProduct.get(line.productId) ?? {
        orderedQty: 0,
        orderedTnd: 0,
        receivedQty: 0,
        receivedTnd: 0,
        orders: new Set<string>(),
      };
      entry.orderedQty += Number(line.qtyOrdered);
      entry.orderedTnd += orderedTnd;
      entry.receivedQty += receivedQty;
      entry.receivedTnd += receivedTnd;
      entry.orders.add(line.po.id);
      byProduct.set(line.productId, entry);
    }
    const names = new Map(productRows.map((row) => [row.id, row]));

    return {
      available: true,
      configured: true,
      ...base,
      kpis: {
        products: config.products.length,
        orders: orderIds.size,
        orderedTnd: round3(orderedTotal),
        receivedTnd: round3(receivedTotal),
        receivedQty: round3(receivedQtyTotal),
      },
      series: buckets.map((bucket) => {
        const row = series.get(bucket)!;
        return {
          bucket,
          orderedTnd: round3(row.orderedTnd),
          receivedQty: round3(row.receivedQty),
        };
      }),
      byProduct: [...byProduct.entries()]
        .map(([productId, totals]) => ({
          productId,
          sku: names.get(productId)?.sku ?? null,
          name: names.get(productId)?.name ?? productId,
          orderedQty: round3(totals.orderedQty),
          orderedTnd: round3(totals.orderedTnd),
          receivedQty: round3(totals.receivedQty),
          receivedTnd: round3(totals.receivedTnd),
          orders: totals.orders.size,
        }))
        .sort((a, b) => b.orderedTnd - a.orderedTnd),
      config,
    };
  }

  /** RH & paie — effectif, bulletins de paie, absences (données réelles, aucun taux inventé). */
  async hr(
    companyId: string,
    query: AnalyticsRangeQueryDto,
  ): Promise<HrStatsDto> {
    const range = resolveRange(query);
    const base = {
      asOf: new Date().toISOString(),
      currency: 'TND' as const,
      range: {
        from: range.from.toISOString().slice(0, 10),
        to: range.to.toISOString().slice(0, 10),
        granularity: range.granularity,
      },
    };
    const hrOn = await this.modules.isEnabled(companyId, 'hr');
    if (!hrOn) {
      return {
        available: false,
        ...base,
        kpis: {
          headcount: 0,
          leftCount: 0,
          departments: 0,
          bulletins: 0,
          payrollGrossTnd: 0,
          payrollNetTnd: 0,
          cnssTnd: 0,
          irppTnd: 0,
          advanceTnd: 0,
          absences: 0,
          absenceDays: 0,
        },
        series: [],
        byDepartment: [],
        byAbsenceType: [],
        note: 'Activez RH pour suivre l’effectif, la paie et les absences.',
      };
    }

    const fromYm = range.from.toISOString().slice(0, 7);
    const toYm = range.to.toISOString().slice(0, 7);
    const [employees, bulletins, absences] = await Promise.all([
      this.prisma.hrEmployee.findMany({
        where: { companyId, deletedAt: null },
        select: { id: true, department: true, status: true },
      }),
      this.prisma.hrBulletin.findMany({
        where: {
          companyId,
          deletedAt: null,
          periodYm: { gte: fromYm, lte: toYm },
        },
        select: {
          employeeId: true,
          periodYm: true,
          wageBase: true,
          netPay: true,
          netPaid: true,
          cnssEmployeeAmount: true,
          cnssEmployerAmount: true,
          irppMonthly: true,
          advanceDeduction: true,
        },
      }),
      this.prisma.attAbsence.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: AttAbsenceStatus.APPROVED,
          startDate: { gte: range.from, lte: range.to },
        },
        select: {
          employeeId: true,
          type: true,
          startDate: true,
          endDate: true,
        },
      }),
    ]);

    const buckets = enumerateBuckets(range.from, range.to, range.granularity);
    const seriesMap = new Map(
      buckets.map((bucket) => [
        bucket,
        { bucket, netPayTnd: 0, bulletins: 0, absenceDays: 0 },
      ]),
    );

    const departmentMeta = new Map<
      string,
      { headcount: number; netPayTnd: number }
    >();
    const employeeDepartment = new Map<string, string>();
    for (const row of employees) {
      employeeDepartment.set(
        row.id,
        row.department?.trim() || 'Sans département',
      );
    }

    let payrollGrossTnd = 0;
    let payrollNetTnd = 0;
    let cnssTnd = 0;
    let irppTnd = 0;
    let advanceTnd = 0;
    for (const row of bulletins) {
      const gross = Number(row.wageBase ?? 0);
      const net = Number(row.netPaid ?? row.netPay ?? 0);
      payrollGrossTnd += gross;
      payrollNetTnd += net;
      cnssTnd +=
        Number(row.cnssEmployeeAmount ?? 0) +
        Number(row.cnssEmployerAmount ?? 0);
      irppTnd += Number(row.irppMonthly ?? 0);
      advanceTnd += Number(row.advanceDeduction ?? 0);
      const monthStart = new Date(`${row.periodYm}-01T00:00:00.000Z`);
      if (!Number.isNaN(monthStart.getTime())) {
        const entry = seriesMap.get(bucketKey(monthStart, range.granularity));
        if (entry) {
          entry.netPayTnd += net;
          entry.bulletins += 1;
        }
      }
      const department =
        employeeDepartment.get(row.employeeId) ?? 'Sans département';
      const current = departmentMeta.get(department) ?? {
        headcount: 0,
        netPayTnd: 0,
      };
      current.netPayTnd += net;
      departmentMeta.set(department, current);
    }

    const byAbsenceTypeMap = new Map<
      string,
      { type: string; count: number; days: number }
    >();
    let absenceDays = 0;
    for (const row of absences) {
      const start = row.startDate.getTime();
      const end = Math.max(start, row.endDate.getTime());
      const days = Math.max(1, Math.round((end - start) / DAY_MS) + 1);
      absenceDays += days;
      const entry = seriesMap.get(bucketKey(row.startDate, range.granularity));
      if (entry) entry.absenceDays += days;
      const current = byAbsenceTypeMap.get(row.type) ?? {
        type: row.type,
        count: 0,
        days: 0,
      };
      current.count += 1;
      current.days += days;
      byAbsenceTypeMap.set(row.type, current);
    }

    const activeEmployees = employees.filter(
      (row) => row.status === HrEmployeeStatus.ACTIVE,
    );
    const departments = new Set(
      activeEmployees
        .map((row) => row.department?.trim())
        .filter((value): value is string => Boolean(value)),
    );
    for (const row of activeEmployees) {
      const department = row.department?.trim() || 'Sans département';
      const current = departmentMeta.get(department) ?? {
        headcount: 0,
        netPayTnd: 0,
      };
      current.headcount += 1;
      departmentMeta.set(department, current);
    }

    const byDepartment = [...departmentMeta.entries()]
      .map(([department, value]) => ({
        department,
        headcount: value.headcount,
        netPayTnd: round3(value.netPayTnd),
      }))
      .sort(
        (a, b) => b.headcount - a.headcount || b.netPayTnd - a.netPayTnd,
      )
      .slice(0, 12);

    const byAbsenceType = [...byAbsenceTypeMap.values()].sort(
      (a, b) => b.days - a.days,
    );

    return {
      available: true,
      ...base,
      kpis: {
        headcount: activeEmployees.length,
        leftCount: employees.length - activeEmployees.length,
        departments: departments.size,
        bulletins: bulletins.length,
        payrollGrossTnd: round3(payrollGrossTnd),
        payrollNetTnd: round3(payrollNetTnd),
        cnssTnd: round3(cnssTnd),
        irppTnd: round3(irppTnd),
        advanceTnd: round3(advanceTnd),
        absences: absences.length,
        absenceDays,
      },
      series: buckets.map((bucket) => {
        const row = seriesMap.get(bucket)!;
        return {
          bucket,
          netPayTnd: round3(row.netPayTnd),
          bulletins: row.bulletins,
          absenceDays: row.absenceDays,
        };
      }),
      byDepartment,
      byAbsenceType,
      note: 'Effectif actif, bulletins de paie de la période et absences approuvées. Aucun taux CNSS/IRPP n’est recalculé ici.',
    };
  }

  async consumablesConfig(companyId: string) {
    const company = await this.prisma.orgCompany.findUnique({
      where: { id: companyId },
      select: { analyticsConsumables: true },
    });
    const productIds = Array.isArray(company?.analyticsConsumables)
      ? (company.analyticsConsumables as unknown[]).filter(
          (value): value is string => typeof value === 'string',
        )
      : [];
    const products = productIds.length
      ? await this.prisma.prdProduct.findMany({
          where: { companyId, id: { in: productIds }, deletedAt: null },
          select: { id: true, sku: true, name: true },
          orderBy: { name: 'asc' },
        })
      : [];
    return { productIds, products };
  }

  async saveConsumablesConfig(companyId: string, dto: ConsumablesConfigDto) {
    const productIds = [...new Set(dto.productIds)];
    if (productIds.length > 0) {
      const found = await this.prisma.prdProduct.findMany({
        where: { companyId, id: { in: productIds }, deletedAt: null },
        select: { id: true },
      });
      const known = new Set(found.map((row) => row.id));
      const missing = productIds.filter((id) => !known.has(id));
      if (missing.length > 0) {
        throw new BadRequestException({
          code: 'ANA.PRODUCT_NOT_FOUND',
          message: 'Unknown product(s) for this company.',
          productIds: missing,
        });
      }
    }
    await this.prisma.orgCompany.update({
      where: { id: companyId },
      data: { analyticsConsumables: productIds },
    });
    return this.consumablesConfig(companyId);
  }
}

export type PaymentMethodStatRow = {
  method: string;
  label: string;
  count: number;
  amountTnd: number;
  sharePct: number;
};

export type PaymentsStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  kpis: {
    totalTnd: number;
    count: number;
    avgTicketTnd: number | null;
    cashSharePct: number;
    chequeSharePct: number;
    transferSharePct: number;
    apTotalTnd: number;
    apCount: number;
  };
  byMethod: PaymentMethodStatRow[];
  series: {
    bucket: string;
    totalTnd: number;
    cashTnd: number;
    chequeTnd: number;
    transferTnd: number;
    cardTnd: number;
    otherTnd: number;
  }[];
  topCustomers: {
    customerId: string;
    name: string;
    amountTnd: number;
    count: number;
  }[];
};

export type CustomerProductStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  kpis: {
    amountTnd: number;
    qty: number;
    lines: number;
    customers: number;
    products: number;
  };
  rows: {
    customerId: string;
    customerName: string;
    productId: string;
    productSku: string | null;
    productName: string;
    qty: number;
    amountTnd: number;
    lines: number;
    avgUnitPrice: number | null;
  }[];
  topProducts: {
    productId: string;
    sku: string | null;
    name: string;
    qty: number;
    amountTnd: number;
  }[];
  topCustomers: {
    customerId: string;
    name: string;
    qty: number;
    amountTnd: number;
  }[];
};

export type ConsumablesStatsDto = {
  available: boolean;
  configured: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  kpis: {
    products: number;
    orders: number;
    orderedTnd: number;
    receivedTnd: number;
    receivedQty: number;
  };
  series: { bucket: string; orderedTnd: number; receivedQty: number }[];
  byProduct: {
    productId: string;
    sku: string | null;
    name: string;
    orderedQty: number;
    orderedTnd: number;
    receivedQty: number;
    receivedTnd: number;
    orders: number;
  }[];
  config: {
    productIds: string[];
    products: { id: string; sku: string; name: string }[];
  };
};
export type BilanFamilyRow = {
  typeKey: string;
  typeLabel: string | null;
  amountTnd: number;
  qty: number;
  lines: number;
};

export type BilanStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  kpis: {
    revenueBrutTtc: number;
    revenueNetHt: number;
    revenueTva: number;
    expensesBrutTtc: number;
    expensesNetHt: number;
    expensesTva: number;
    resultBrut: number;
    resultNet: number;
    marginPct: number | null;
    invoices: number;
    expenseDocs: number;
  };
  tva: { collected: number; deductible: number; balance: number };
  series: {
    bucket: string;
    revenueBrutTtc: number;
    revenueNetHt: number;
    revenueTva: number;
    expensesBrutTtc: number;
    expensesNetHt: number;
    expensesTva: number;
    resultBrut: number;
    resultNet: number;
  }[];
  byExpenseCategory: { category: string; amountTnd: number; count: number }[];
  byFamily: BilanFamilyRow[];
  bySupplier: {
    supplierId: string | null;
    name: string | null;
    amountTnd: number;
    count: number;
  }[];
  note: string;
};

export type HrStatsDto = {
  available: boolean;
  asOf: string;
  currency: 'TND';
  range: AnalyticsRangeDto;
  /** Additive peak/trough/trend summary (optional). */
  insights?: SeriesInsightsDto;
  kpis: {
    headcount: number;
    leftCount: number;
    departments: number;
    bulletins: number;
    payrollGrossTnd: number;
    payrollNetTnd: number;
    cnssTnd: number;
    irppTnd: number;
    advanceTnd: number;
    absences: number;
    absenceDays: number;
  };
  series: {
    bucket: string;
    netPayTnd: number;
    bulletins: number;
    absenceDays: number;
  }[];
  byDepartment: {
    department: string;
    headcount: number;
    netPayTnd: number;
  }[];
  byAbsenceType: {
    type: string;
    count: number;
    days: number;
  }[];
  note: string;
};
