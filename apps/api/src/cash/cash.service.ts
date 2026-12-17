import { tunisDateIso } from "../common/tunis-date";
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import {
  FinAllocationPolicy,
  FinInstrumentType,
  FinPaymentMethod,
  Prisma,
} from '@prisma/client';
import { FinanceGlPostingService } from '../accounting/finance-gl-posting.service';
import { AUDIT_ACTIONS } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { PaymentService } from '../finance/payment.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  INSTRUMENT_METHODS,
  type CashStatsQueryDto,
  type CreateCloseDto,
  type CreateCollectionDto,
  type ListClosesQueryDto,
  type ListCollectionsQueryDto,
} from './cash.dto';

/** Any variance needs approval until a company threshold is configured. */
const VARIANCE_TOLERANCE = new Prisma.Decimal(0);

const DEFAULT_TAKE = 50;

export type CashCollectionView = {
  id: string;
  number: string;
  payerType: string;
  customerId: string | null;
  customerCode: string | null;
  customerName: string | null;
  driverId: string | null;
  driverName: string | null;
  method: string;
  reference: string | null;
  bank: string | null;
  dueDate: string | null;
  notes: string | null;
  finPaymentId: string | null;
  amount: string;
  collectedAt: string;
  status: string;
};

export type CashCloseView = {
  id: string;
  number: string;
  cashierId: string;
  cashierName: string | null;
  expectedAmt: string;
  actualAmt: string;
  variance: string;
  closedAt: string;
  status: string;
};

export type CashPage<T> = { items: T[]; nextCursor: string | null };

export type CashStatsView = {
  period: { from: string | null; to: string | null };
  totals: {
    count: number;
    amount: string;
    average: string;
    confirmedCount: number;
    confirmedAmount: string;
    draftCount: number;
    draftAmount: string;
  };
  byMethod: Array<{
    method: string;
    count: number;
    amount: string;
    share: number;
  }>;
  byPayerType: Array<{
    payerType: string;
    count: number;
    amount: string;
    share: number;
  }>;
  byDriver: Array<{
    driverId: string;
    driverName: string;
    count: number;
    amount: string;
    share: number;
    average: string;
    customerCount: number;
    methods: Array<{ method: string; amount: string }>;
  }>;
  topCustomers: Array<{
    customerId: string;
    customerCode: string | null;
    customerName: string | null;
    count: number;
    amount: string;
    share: number;
    driverCount: number;
  }>;
  daily: Array<{ date: string; count: number; amount: string }>;
};

export type CashPositionView = {
  asOf: string;
  basis: {
    closeId: string;
    number: string;
    closedAt: string;
    actualAmt: string;
  } | null;
  since: {
    cashIn: string;
    cashOut: string;
    net: string;
    collectionCount: number;
    disbursementCount: number;
  };
  position: string;
  today: { cashIn: string; cashOut: string; net: string };
};

function range(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: new Date(from) } : {}),
    ...(to ? { lte: new Date(to) } : {}),
  };
}

@Injectable()
export class CashService {
  private readonly logger = new Logger(CashService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly payments: PaymentService,
    private readonly financeGl: FinanceGlPostingService,
  ) {}

  async listCollections(
    companyId: string,
    query: ListCollectionsQueryDto,
  ): Promise<CashPage<CashCollectionView>> {
    const take = query.take ?? DEFAULT_TAKE;
    const rows = await this.prisma.cshCollection.findMany({
      where: {
        companyId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.driverId ? { driverId: query.driverId } : {}),
        ...(query.customerId ? { customerId: query.customerId } : {}),
        ...(query.payerType ? { payerType: query.payerType } : {}),
        ...(query.method ? { method: query.method } : {}),
        ...(range(query.from, query.to)
          ? { collectedAt: range(query.from, query.to) }
          : {}),
      },
      orderBy: [{ collectedAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    return {
      items: await this.toCollectionViews(companyId, page),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async createCollection(
    companyId: string,
    userId: string,
    dto: CreateCollectionDto,
  ): Promise<CashCollectionView> {
    const payerType = dto.payerType ?? (dto.driverId ? 'DRIVER' : 'CLIENT');
    if (payerType === 'DRIVER' && !dto.driverId)
      throw new BadRequestException(
        'Un livreur est requis pour un encaissement remis par un livreur.',
      );

    const customer = await this.prisma.cusCustomer.findFirst({
      where: { id: dto.customerId, companyId, deletedAt: null },
      select: { id: true },
    });
    if (!customer)
      throw new BadRequestException('Client introuvable dans cette société.');

    if (dto.driverId) {
      const driver = await this.prisma.hrEmployee.findFirst({
        where: { id: dto.driverId, companyId, deletedAt: null },
        select: { id: true },
      });
      if (!driver)
        throw new BadRequestException(
          'Livreur introuvable dans cette société.',
        );
    }

    const reference = dto.reference?.trim() || null;
    if (INSTRUMENT_METHODS.includes(dto.method) && !reference)
      throw new BadRequestException(
        'Le numéro du chèque ou de la traite est obligatoire.',
      );

    const row = await this.prisma.$transaction(
      async (tx) => {
        const created = await this.createNumberedCollection(
          tx,
          companyId,
          dto,
          {
            payerType,
            reference,
          },
        );
        await this.audit.append(tx, {
          companyId,
          actorUserId: userId,
          action: AUDIT_ACTIONS.cashCollectionCreate,
          entityType: 'cash_collection',
          entityId: created.id,
          afterJson: {
            number: created.number,
            payerType,
            customerId: created.customerId,
            driverId: created.driverId,
            method: created.method,
            reference: created.reference,
            amount: created.amount.toString(),
            collectedAt: created.collectedAt.toISOString(),
          },
        });
        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    const [view] = await this.toCollectionViews(companyId, [row]);
    return view;
  }

  async confirmCollection(
    companyId: string,
    userId: string,
    id: string,
  ): Promise<CashCollectionView> {
    const current = await this.prisma.cshCollection.findFirst({
      where: { id, companyId },
    });
    if (!current) throw new NotFoundException('Encaissement introuvable.');
    if (current.status === 'CONFIRMED') {
      const [view] = await this.toCollectionViews(companyId, [current]);
      return view;
    }
    if (current.status === 'POSTING')
      throw new ConflictException(
        'Encaissement en cours de confirmation, patientez quelques secondes.',
      );

    const claimed = await this.prisma.cshCollection.updateMany({
      where: { id, companyId, status: 'DRAFT' },
      data: { status: 'POSTING' },
    });
    if (claimed.count === 0) {
      const again = await this.prisma.cshCollection.findFirst({
        where: { id, companyId },
      });
      if (!again) throw new NotFoundException('Encaissement introuvable.');
      if (again.status === 'CONFIRMED') {
        const [view] = await this.toCollectionViews(companyId, [again]);
        return view;
      }
      throw new ConflictException(
        'Encaissement en cours de confirmation, patientez quelques secondes.',
      );
    }

    try {
      const payment = await this.paymentForCollection(companyId, current);
      const unallocated = Number(payment.amountUnallocated);
      if (unallocated > 1e-9) {
        const policy = FinAllocationPolicy.OLDEST_FIRST;
        const plan = await this.payments.simulate(companyId, payment.id, {
          policy,
        });
        if (plan.lines.length > 0) {
          await this.payments.confirm(companyId, payment.id, {
            policy,
            note: `Encaissement ${current.number}`,
          });
        }
      }

      const updated = await this.prisma.$transaction(async (tx) => {
        const row = await tx.cshCollection.update({
          where: { id: current.id },
          data: { status: 'CONFIRMED', finPaymentId: payment.id },
        });
        await this.audit.append(tx, {
          companyId,
          actorUserId: userId,
          action: AUDIT_ACTIONS.cashCollectionConfirm,
          entityType: 'cash_collection',
          entityId: row.id,
          beforeJson: { status: current.status },
          afterJson: {
            status: row.status,
            finPaymentId: payment.id,
            paymentNumber: payment.number,
          },
        });
        return row;
      });
      await this.postCollectionGl(companyId, updated);
      const [view] = await this.toCollectionViews(companyId, [updated]);
      return view;
    } catch (err) {
      await this.prisma.cshCollection.updateMany({
        where: { id: current.id, status: 'POSTING' },
        data: { status: 'DRAFT' },
      });
      throw err;
    }
  }

  /** Reuses an already created payment on retry (marker in notes). */
  private async paymentForCollection(
    companyId: string,
    row: {
      id: string;
      number: string;
      customerId: string | null;
      amount: Prisma.Decimal;
      method: string;
      reference: string | null;
      bank: string | null;
      dueDate: Date | null;
      notes: string | null;
      collectedAt: Date;
    },
  ) {
    if (!row.customerId)
      throw new BadRequestException(
        'Un client est requis pour comptabiliser l’encaissement.',
      );
    const marker = `[caisse:${row.id}]`;
    const existing = await this.prisma.finPayment.findFirst({
      where: { companyId, deletedAt: null, notes: { contains: marker } },
      select: { id: true },
    });
    if (existing) return this.payments.get(companyId, existing.id);

    const method = row.method as FinPaymentMethod;
    const notes = [row.notes?.trim(), marker].filter(Boolean).join(' ');
    const instrumentType =
      method === FinPaymentMethod.CHEQUE
        ? FinInstrumentType.CHEQUE
        : method === FinPaymentMethod.BILL_OF_EXCHANGE
          ? FinInstrumentType.BILL_OF_EXCHANGE
          : null;

    return this.payments.create(companyId, {
      customerId: row.customerId,
      amount: Number(row.amount),
      method,
      paymentDate: row.collectedAt.toISOString(),
      ...(row.reference ? { reference: row.reference } : {}),
      notes,
      ...(instrumentType && row.reference
        ? {
            instrument: {
              type: instrumentType,
              number: row.reference,
              amount: Number(row.amount),
              ...(row.bank ? { bankName: row.bank } : {}),
              ...(row.dueDate ? { dueDate: row.dueDate.toISOString() } : {}),
            },
          }
        : {}),
    });
  }

  /**
   * Posts the GL entry at confirmation. The Finance event consumer does the
   * same job, but outbox publishing stays off on dev boxes; posting is
   * idempotent on the payment id so both paths converge.
   */
  private async postCollectionGl(
    companyId: string,
    row: {
      number: string;
      finPaymentId: string | null;
      amount: Prisma.Decimal;
      method: string;
      collectedAt: Date;
    },
  ): Promise<void> {
    if (!row.finPaymentId) return;
    try {
      const result = await this.financeGl.postPaymentAllocated(companyId, {
        paymentId: row.finPaymentId,
        amount: Number(row.amount),
        entryDate: tunisDateIso(row.collectedAt),
        method: row.method,
      });
      if (result.outcome === 'skipped')
        this.logger.warn(
          `Écriture caisse ${row.number} ignorée : ${result.reason}`,
        );
    } catch (err) {
      this.logger.warn(
        `Écriture caisse ${row.number} échouée : ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  async listCloses(
    companyId: string,
    query: ListClosesQueryDto,
  ): Promise<CashPage<CashCloseView>> {
    const take = query.take ?? DEFAULT_TAKE;
    const rows = await this.prisma.cshClose.findMany({
      where: {
        companyId,
        ...(query.status ? { status: query.status } : {}),
        ...(range(query.from, query.to)
          ? { closedAt: range(query.from, query.to) }
          : {}),
      },
      orderBy: [{ closedAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    return {
      items: await this.toCloseViews(companyId, page),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async listVariances(
    companyId: string,
    query: ListClosesQueryDto,
  ): Promise<CashPage<CashCloseView>> {
    const take = query.take ?? DEFAULT_TAKE;
    const rows = await this.prisma.cshClose.findMany({
      where: {
        companyId,
        variance: { not: VARIANCE_TOLERANCE },
        ...(range(query.from, query.to)
          ? { closedAt: range(query.from, query.to) }
          : {}),
      },
      orderBy: [{ closedAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    return {
      items: await this.toCloseViews(companyId, page),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async createClose(
    companyId: string,
    userId: string,
    dto: CreateCloseDto,
  ): Promise<CashCloseView> {
    const expected = new Prisma.Decimal(dto.expectedAmt.toString());
    const actual = new Prisma.Decimal(dto.actualAmt.toString());
    const variance = actual.minus(expected);
    const status = variance.abs().lte(VARIANCE_TOLERANCE)
      ? 'CLOSED'
      : 'PENDING_APPROVAL';

    const row = await this.prisma.$transaction(
      async (tx) => {
        const created = await this.createNumberedClose(
          tx,
          companyId,
          userId,
          dto,
          expected,
          actual,
          variance,
          status,
        );
        await this.audit.append(tx, {
          companyId,
          actorUserId: userId,
          action: AUDIT_ACTIONS.cashCloseCreate,
          entityType: 'cash_close',
          entityId: created.id,
          afterJson: {
            number: created.number,
            expectedAmt: expected.toString(),
            actualAmt: actual.toString(),
            variance: variance.toString(),
            status,
          },
        });
        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    const [view] = await this.toCloseViews(companyId, [row]);
    return view;
  }

  async approveClose(
    companyId: string,
    userId: string,
    id: string,
  ): Promise<CashCloseView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.cshClose.findFirst({
        where: { id, companyId },
      });
      if (!current) throw new NotFoundException('Clôture introuvable.');
      if (current.status === 'APPROVED') return current;
      if (current.status !== 'PENDING_APPROVAL')
        throw new ConflictException(
          'Seul un écart en attente d’approbation peut être approuvé.',
        );
      const updated = await tx.cshClose.update({
        where: { id: current.id },
        data: { status: 'APPROVED' },
      });
      await this.audit.append(tx, {
        companyId,
        actorUserId: userId,
        action: AUDIT_ACTIONS.cashCloseApprove,
        entityType: 'cash_close',
        entityId: updated.id,
        beforeJson: { status: current.status },
        afterJson: {
          status: updated.status,
          variance: updated.variance.toString(),
        },
      });
      return updated;
    });
    const [view] = await this.toCloseViews(companyId, [row]);
    return view;
  }

  async stats(
    companyId: string,
    query: CashStatsQueryDto,
  ): Promise<CashStatsView> {
    const collected = range(query.from, query.to);
    const scope: Prisma.CshCollectionWhereInput = {
      companyId,
      ...(collected ? { collectedAt: collected } : {}),
    };
    const confirmed: Prisma.CshCollectionWhereInput = {
      ...scope,
      status: 'CONFIRMED',
    };

    const [
      confTotals,
      draftTotals,
      byMethod,
      byPayerType,
      byDriver,
      byCustomer,
      byDriverCustomer,
      byDriverMethod,
      daily,
    ] = await Promise.all([
      this.prisma.cshCollection.aggregate({
        where: confirmed,
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.cshCollection.aggregate({
        where: { ...scope, status: 'DRAFT' },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.cshCollection.groupBy({
        by: ['method'],
        where: confirmed,
        _sum: { amount: true },
        _count: { _all: true },
        orderBy: { _sum: { amount: 'desc' } },
      }),
      this.prisma.cshCollection.groupBy({
        by: ['payerType'],
        where: confirmed,
        _sum: { amount: true },
        _count: { _all: true },
        orderBy: { _sum: { amount: 'desc' } },
      }),
      this.prisma.cshCollection.groupBy({
        by: ['driverId'],
        where: confirmed,
        _sum: { amount: true },
        _count: { _all: true },
        orderBy: { _sum: { amount: 'desc' } },
      }),
      this.prisma.cshCollection.groupBy({
        by: ['customerId'],
        where: confirmed,
        _sum: { amount: true },
        _count: { _all: true },
        orderBy: { _sum: { amount: 'desc' } },
        take: 10,
      }),
      this.prisma.cshCollection.groupBy({
        by: ['driverId', 'customerId'],
        where: confirmed,
        _sum: { amount: true },
      }),
      this.prisma.cshCollection.groupBy({
        by: ['driverId', 'method'],
        where: confirmed,
        _sum: { amount: true },
      }),
      this.prisma.$queryRaw<
        Array<{ day: Date; count: number; amount: string }>
      >(Prisma.sql`
        SELECT date_trunc('day', collected_at) AS day,
               COUNT(*)::int AS count,
               COALESCE(SUM(amount), 0)::text AS amount
        FROM csh_collection
        WHERE company_id = ${companyId}::uuid
          AND status = 'CONFIRMED'
          ${query.from ? Prisma.sql`AND collected_at >= ${new Date(query.from)}` : Prisma.empty}
          ${query.to ? Prisma.sql`AND collected_at <= ${new Date(query.to)}` : Prisma.empty}
        GROUP BY 1
        ORDER BY 1 ASC
      `),
    ]);

    const confAmount = Number(confTotals._sum.amount ?? 0);
    const confCount = confTotals._count._all;
    const draftCount = draftTotals._count._all;
    const dec = (value: Prisma.Decimal | null | undefined) =>
      (value ?? new Prisma.Decimal(0)).toString();
    const share = (value: number) =>
      confAmount > 0 ? Math.round((value / confAmount) * 10000) / 100 : 0;

    const driverIds = new Set<string>();
    const customerIds = new Set<string>();
    for (const row of byDriver) {
      if (row.driverId) driverIds.add(row.driverId);
    }
    for (const row of byCustomer) {
      if (row.customerId) customerIds.add(row.customerId);
    }
    for (const row of byDriverCustomer) {
      if (row.driverId) driverIds.add(row.driverId);
      if (row.customerId) customerIds.add(row.customerId);
    }
    const [drivers, customers] = await Promise.all([
      this.driverNames(companyId, [...driverIds]),
      this.customerNames(companyId, [...customerIds]),
    ]);

    const customersByDriver = new Map<string, Set<string>>();
    const driversByCustomer = new Map<string, Set<string>>();
    for (const row of byDriverCustomer) {
      if (!row.driverId || !row.customerId) continue;
      const c = customersByDriver.get(row.driverId) ?? new Set<string>();
      c.add(row.customerId);
      customersByDriver.set(row.driverId, c);
      const d = driversByCustomer.get(row.customerId) ?? new Set<string>();
      d.add(row.driverId);
      driversByCustomer.set(row.customerId, d);
    }

    const methodsByDriver = new Map<
      string,
      Array<{ method: string; amount: string }>
    >();
    for (const row of byDriverMethod) {
      if (!row.driverId) continue;
      const list = methodsByDriver.get(row.driverId) ?? [];
      list.push({ method: row.method, amount: dec(row._sum.amount) });
      methodsByDriver.set(row.driverId, list);
    }

    return {
      period: { from: query.from ?? null, to: query.to ?? null },
      totals: {
        count: confCount + draftCount,
        amount: (confTotals._sum.amount ?? new Prisma.Decimal(0))
          .plus(draftTotals._sum.amount ?? new Prisma.Decimal(0))
          .toString(),
        average:
          confCount > 0
            ? (Math.round((confAmount / confCount) * 1000) / 1000).toString()
            : '0',
        confirmedCount: confCount,
        confirmedAmount: dec(confTotals._sum.amount),
        draftCount,
        draftAmount: dec(draftTotals._sum.amount),
      },
      byMethod: byMethod.map((row) => ({
        method: row.method,
        count: row._count._all,
        amount: dec(row._sum.amount),
        share: share(Number(row._sum.amount ?? 0)),
      })),
      byPayerType: byPayerType.map((row) => ({
        payerType: row.payerType,
        count: row._count._all,
        amount: dec(row._sum.amount),
        share: share(Number(row._sum.amount ?? 0)),
      })),
      byDriver: byDriver
        .filter((row) => !!row.driverId)
        .map((row) => {
          const count = row._count._all;
          const value = Number(row._sum.amount ?? 0);
          return {
            driverId: row.driverId!,
            driverName: drivers.get(row.driverId!) ?? 'Livreur',
            count,
            amount: dec(row._sum.amount),
            share: share(value),
            average:
              count > 0
                ? (Math.round((value / count) * 1000) / 1000).toString()
                : '0',
            customerCount: customersByDriver.get(row.driverId!)?.size ?? 0,
            methods: methodsByDriver.get(row.driverId!) ?? [],
          };
        }),
      topCustomers: byCustomer
        .filter((row) => !!row.customerId)
        .map((row) => {
          const customer = customers.get(row.customerId!);
          return {
            customerId: row.customerId!,
            customerCode: customer?.code ?? null,
            customerName: customer?.name ?? null,
            count: row._count._all,
            amount: dec(row._sum.amount),
            share: share(Number(row._sum.amount ?? 0)),
            driverCount: driversByCustomer.get(row.customerId!)?.size ?? 0,
          };
        }),
      daily: daily.map((row) => ({
        date: tunisDateIso(row.day),
        count: Number(row.count),
        amount: String(row.amount),
      })),
    };
  }

  /**
   * Cash drawer position: last close actual amount + confirmed cash
   * collections − confirmed cash disbursements since that close.
   */
  async position(companyId: string): Promise<CashPositionView> {
    const lastClose = await this.prisma.cshClose.findFirst({
      where: { companyId },
      orderBy: [{ closedAt: 'desc' }, { id: 'desc' }],
      select: {
        id: true,
        number: true,
        actualAmt: true,
        closedAt: true,
      },
    });
    const since = lastClose?.closedAt ?? null;
    const dayStart = new Date();
    dayStart.setHours(0, 0, 0, 0);

    const cashIn = {
      companyId,
      status: 'CONFIRMED',
      method: 'CASH',
      ...(since ? { collectedAt: { gt: since } } : {}),
    } satisfies Prisma.CshCollectionWhereInput;
    const cashOut = {
      companyId,
      status: 'CONFIRMED',
      method: 'CASH',
      ...(since ? { paidAt: { gt: since } } : {}),
    } satisfies Prisma.CshDisbursementWhereInput;

    const [collections, disbursements, todayIn, todayOut] = await Promise.all([
      this.prisma.cshCollection.aggregate({
        where: cashIn,
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.cshDisbursement.aggregate({
        where: cashOut,
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.cshCollection.aggregate({
        where: { ...cashIn, collectedAt: { gte: dayStart } },
        _sum: { amount: true },
      }),
      this.prisma.cshDisbursement.aggregate({
        where: { ...cashOut, paidAt: { gte: dayStart } },
        _sum: { amount: true },
      }),
    ]);

    const zero = new Prisma.Decimal(0);
    const base = lastClose?.actualAmt ?? zero;
    const inSum = collections._sum.amount ?? zero;
    const outSum = disbursements._sum.amount ?? zero;
    const position = base.plus(inSum).minus(outSum);
    const todayInSum = todayIn._sum.amount ?? zero;
    const todayOutSum = todayOut._sum.amount ?? zero;

    return {
      asOf: new Date().toISOString(),
      basis: lastClose
        ? {
            closeId: lastClose.id,
            number: lastClose.number,
            closedAt: lastClose.closedAt.toISOString(),
            actualAmt: lastClose.actualAmt.toString(),
          }
        : null,
      since: {
        cashIn: inSum.toString(),
        cashOut: outSum.toString(),
        net: inSum.minus(outSum).toString(),
        collectionCount: collections._count._all,
        disbursementCount: disbursements._count._all,
      },
      position: position.toString(),
      today: {
        cashIn: todayInSum.toString(),
        cashOut: todayOutSum.toString(),
        net: todayInSum.minus(todayOutSum).toString(),
      },
    };
  }

  private async createNumberedCollection(
    tx: Prisma.TransactionClient,
    companyId: string,
    dto: CreateCollectionDto,
    extra: { payerType: string; reference: string | null },
  ) {
    const year = (
      dto.collectedAt ? new Date(dto.collectedAt) : new Date()
    ).getFullYear();
    const count = await tx.cshCollection.count({
      where: {
        companyId,
        collectedAt: {
          gte: new Date(Date.UTC(year, 0, 1)),
          lt: new Date(Date.UTC(year + 1, 0, 1)),
        },
      },
    });
    return tx.cshCollection.create({
      data: {
        companyId,
        number: `ENC-${year}-${(count + 1).toString().padStart(4, '0')}`,
        payerType: extra.payerType,
        customerId: dto.customerId,
        driverId: dto.driverId ?? null,
        method: dto.method,
        reference: extra.reference,
        bank: dto.bank?.trim() || null,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        notes: dto.notes?.trim() || null,
        amount: new Prisma.Decimal(dto.amount.toString()),
        collectedAt: dto.collectedAt ? new Date(dto.collectedAt) : new Date(),
      },
    });
  }

  private async createNumberedClose(
    tx: Prisma.TransactionClient,
    companyId: string,
    userId: string,
    dto: CreateCloseDto,
    expected: Prisma.Decimal,
    actual: Prisma.Decimal,
    variance: Prisma.Decimal,
    status: string,
  ) {
    const closedAt = dto.closedAt ? new Date(dto.closedAt) : new Date();
    const year = closedAt.getFullYear();
    const count = await tx.cshClose.count({
      where: {
        companyId,
        closedAt: {
          gte: new Date(Date.UTC(year, 0, 1)),
          lt: new Date(Date.UTC(year + 1, 0, 1)),
        },
      },
    });
    return tx.cshClose.create({
      data: {
        companyId,
        number: `CLO-${year}-${(count + 1).toString().padStart(4, '0')}`,
        cashierId: userId,
        expectedAmt: expected,
        actualAmt: actual,
        variance,
        closedAt,
        status,
      },
    });
  }

  private async driverNames(
    companyId: string,
    ids: Array<string | null>,
  ): Promise<Map<string, string>> {
    const unique = [...new Set(ids.filter((id): id is string => !!id))];
    if (unique.length === 0) return new Map();
    const rows = await this.prisma.hrEmployee.findMany({
      where: { companyId, id: { in: unique } },
      select: { id: true, displayName: true },
    });
    return new Map(rows.map((row) => [row.id, row.displayName]));
  }

  private async customerNames(
    companyId: string,
    ids: Array<string | null>,
  ): Promise<Map<string, { code: string; name: string }>> {
    const unique = [...new Set(ids.filter((id): id is string => !!id))];
    if (unique.length === 0) return new Map();
    const rows = await this.prisma.cusCustomer.findMany({
      where: { companyId, id: { in: unique }, deletedAt: null },
      select: { id: true, code: true, party: { select: { legalName: true } } },
    });
    return new Map(
      rows.map((row) => [
        row.id,
        { code: row.code, name: row.party.legalName },
      ]),
    );
  }

  private async toCollectionViews(
    companyId: string,
    rows: Array<{
      id: string;
      number: string;
      payerType: string;
      customerId: string | null;
      driverId: string | null;
      method: string;
      reference: string | null;
      bank: string | null;
      dueDate: Date | null;
      notes: string | null;
      finPaymentId: string | null;
      amount: Prisma.Decimal;
      collectedAt: Date;
      status: string;
    }>,
  ): Promise<CashCollectionView[]> {
    const [drivers, customers] = await Promise.all([
      this.driverNames(
        companyId,
        rows.map((row) => row.driverId),
      ),
      this.customerNames(
        companyId,
        rows.map((row) => row.customerId),
      ),
    ]);
    return rows.map((row) => {
      const customer = row.customerId
        ? customers.get(row.customerId)
        : undefined;
      return {
        id: row.id,
        number: row.number,
        payerType: row.payerType,
        customerId: row.customerId,
        customerCode: customer?.code ?? null,
        customerName: customer?.name ?? null,
        driverId: row.driverId,
        driverName: row.driverId ? (drivers.get(row.driverId) ?? null) : null,
        method: row.method,
        reference: row.reference,
        bank: row.bank,
        dueDate: row.dueDate ? row.dueDate.toISOString() : null,
        notes: row.notes,
        finPaymentId: row.finPaymentId,
        amount: row.amount.toString(),
        collectedAt: row.collectedAt.toISOString(),
        status: row.status,
      };
    });
  }

  private async toCloseViews(
    companyId: string,
    rows: Array<{
      id: string;
      number: string;
      cashierId: string;
      expectedAmt: Prisma.Decimal;
      actualAmt: Prisma.Decimal;
      variance: Prisma.Decimal;
      closedAt: Date;
      status: string;
    }>,
  ): Promise<CashCloseView[]> {
    const cashierIds = [...new Set(rows.map((row) => row.cashierId))];
    const cashiers = cashierIds.length
      ? await this.prisma.iamUser.findMany({
          where: {
            id: { in: cashierIds },
            assignments: { some: { companyId, deletedAt: null } },
          },
          select: { id: true, displayName: true },
        })
      : [];
    const names = new Map(cashiers.map((row) => [row.id, row.displayName]));
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      cashierId: row.cashierId,
      cashierName: names.get(row.cashierId) ?? null,
      expectedAmt: row.expectedAmt.toString(),
      actualAmt: row.actualAmt.toString(),
      variance: row.variance.toString(),
      closedAt: row.closedAt.toISOString(),
      status: row.status,
    }));
  }
}
