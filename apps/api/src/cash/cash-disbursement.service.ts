import { tunisDateIso } from '../common/tunis-date';
import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { FinPaymentMethod, Prisma } from '@prisma/client';
import { FinanceGlPostingService } from '../accounting/finance-gl-posting.service';
import { AUDIT_ACTIONS } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { ApPaymentService } from '../finance/ap-payment.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  INSTRUMENT_METHODS,
  type CreateDisbursementDto,
  type DisbursementCategory,
  type ListDisbursementsQueryDto,
} from './cash.dto';
import type { CashPage } from './cash.service';

const DEFAULT_TAKE = 50;

/** A POSTING row older than this lost its confirming process. */
const POSTING_STALE_MS = 10 * 60 * 1000;

type GlAccountKind =
  'ap' | 'payroll' | 'expense' | 'advance' | 'employee_advance';

/** Category → debit seat of the disbursement GL entry. */
const GL_ACCOUNT_KIND: Record<DisbursementCategory, GlAccountKind> = {
  SUPPLIER: 'ap',
  SALARY: 'payroll',
  EXPENSE: 'expense',
  ADVANCE: 'advance',
};

/**
 * Employee advances use their own asset account (425), not supplier advances
 * (409): category ADVANCE + payee EMPLOYEE is the salary-advance seat.
 */
function glKindFor(row: {
  category: string;
  payeeType: string;
}): GlAccountKind {
  if (row.category === 'ADVANCE' && row.payeeType === 'EMPLOYEE') {
    return 'employee_advance';
  }
  return GL_ACCOUNT_KIND[row.category as DisbursementCategory] ?? 'ap';
}

export type CashDisbursementView = {
  id: string;
  number: string;
  category: string;
  payeeType: string;
  supplierId: string | null;
  supplierName: string | null;
  employeeId: string | null;
  employeeName: string | null;
  customerId: string | null;
  customerName: string | null;
  payeeName: string;
  apBillId: string | null;
  apBillNumber: string | null;
  bulletinId: string | null;
  bulletinNumber: string | null;
  method: string;
  reference: string | null;
  bank: string | null;
  dueDate: string | null;
  notes: string | null;
  amount: string;
  paidAt: string;
  status: string;
  finPaymentId: string | null;
  finPaymentNumber: string | null;
  createdAt: string;
};

export type CashDisbursementStatsView = {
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
  byCategory: Array<{
    category: string;
    count: number;
    amount: string;
    share: number;
  }>;
  byMethod: Array<{
    method: string;
    count: number;
    amount: string;
    share: number;
  }>;
  byPayeeType: Array<{
    payeeType: string;
    count: number;
    amount: string;
    share: number;
  }>;
  apBills: {
    linkedCount: number;
    linkedAmount: string;
    unlinkedCount: number;
    unlinkedAmount: string;
  };
  topSuppliers: Array<{
    supplierId: string;
    supplierName: string;
    count: number;
    amount: string;
    share: number;
    lastPaidAt: string | null;
  }>;
  topEmployees: Array<{
    employeeId: string;
    employeeName: string;
    count: number;
    amount: string;
    share: number;
    lastPaidAt: string | null;
  }>;
  topFamilies: Array<{
    typeKey: string;
    typeLabel: string | null;
    amount: string;
    share: number;
    lineCount: number;
    productCount: number;
  }>;
  daily: Array<{ date: string; count: number; amount: string }>;
};

type DisbursementRow = {
  id: string;
  number: string;
  category: string;
  payeeType: string;
  supplierId: string | null;
  employeeId: string | null;
  customerId: string | null;
  payeeName: string;
  apBillId: string | null;
  bulletinId: string | null;
  method: string;
  reference: string | null;
  bank: string | null;
  dueDate: Date | null;
  notes: string | null;
  amount: Prisma.Decimal;
  paidAt: Date;
  status: string;
  finPaymentId: string | null;
  createdAt: Date;
};

function range(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: new Date(from) } : {}),
    ...(to ? { lte: new Date(to) } : {}),
  };
}

@Injectable()
export class CashDisbursementService {
  private readonly logger = new Logger(CashDisbursementService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly apPayments: ApPaymentService,
    private readonly financeGl: FinanceGlPostingService,
  ) {}

  async list(
    companyId: string,
    query: ListDisbursementsQueryDto,
  ): Promise<CashPage<CashDisbursementView>> {
    const take = query.take ?? DEFAULT_TAKE;
    const q = query.q?.trim();
    const orderBy: Prisma.CshDisbursementOrderByWithRelationInput[] =
      query.sort === 'date_asc'
        ? [{ paidAt: 'asc' }, { id: 'asc' }]
        : query.sort === 'amount_desc'
          ? [{ amount: 'desc' }, { paidAt: 'desc' }, { id: 'desc' }]
          : query.sort === 'amount_asc'
            ? [{ amount: 'asc' }, { paidAt: 'desc' }, { id: 'desc' }]
            : [{ paidAt: 'desc' }, { id: 'desc' }];
    const rows = await this.prisma.cshDisbursement.findMany({
      where: {
        companyId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.category ? { category: query.category } : {}),
        ...(query.method ? { method: query.method } : {}),
        ...(query.supplierId ? { supplierId: query.supplierId } : {}),
        ...(query.employeeId ? { employeeId: query.employeeId } : {}),
        ...(query.customerId ? { customerId: query.customerId } : {}),
        ...(q
          ? {
              OR: [
                { number: { contains: q, mode: 'insensitive' } },
                { payeeName: { contains: q, mode: 'insensitive' } },
                { reference: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
        ...(range(query.from, query.to)
          ? { paidAt: range(query.from, query.to) }
          : {}),
      },
      orderBy,
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    return {
      items: await this.toViews(companyId, page),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async create(
    companyId: string,
    userId: string,
    dto: CreateDisbursementDto,
  ): Promise<CashDisbursementView> {
    const reference = dto.reference?.trim() || null;
    if (INSTRUMENT_METHODS.includes(dto.method) && !reference)
      throw new BadRequestException(
        'Le numéro du chèque ou de la traite est obligatoire.',
      );

    const payee = await this.resolvePayee(companyId, dto);
    await this.assertBulletinNotTransferred(companyId, dto.bulletinId);
    await this.assertBulletinNotPaid(companyId, dto.bulletinId);
    if (payee.payableMax != null && dto.amount > payee.payableMax + 0.0005)
      throw new BadRequestException(
        `Montant supérieur au net à payer du bulletin (${payee.payableMax.toFixed(3)}).`,
      );

    const row = await this.prisma.$transaction(
      async (tx) => {
        const created = await this.createNumbered(tx, companyId, dto, {
          reference,
          ...payee,
        });
        await this.audit.append(tx, {
          companyId,
          actorUserId: userId,
          action: AUDIT_ACTIONS.cashDisbursementCreate,
          entityType: 'cash_disbursement',
          entityId: created.id,
          afterJson: {
            number: created.number,
            category: created.category,
            payeeName: created.payeeName,
            method: created.method,
            reference: created.reference,
            amount: created.amount.toString(),
            paidAt: created.paidAt.toISOString(),
          },
        });
        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    const [view] = await this.toViews(companyId, [row]);
    return view;
  }

  async confirm(
    companyId: string,
    userId: string,
    id: string,
  ): Promise<CashDisbursementView> {
    const current = await this.prisma.cshDisbursement.findFirst({
      where: { id, companyId },
    });
    if (!current) throw new NotFoundException('Décaissement introuvable.');
    if (current.status === 'CONFIRMED') {
      const [view] = await this.toViews(companyId, [current]);
      return view;
    }
    if (current.status === 'POSTING') {
      const stale = Date.now() - current.updatedAt.getTime() > POSTING_STALE_MS;
      // A crashed confirmation leaves POSTING behind: let one caller reclaim it.
      const reset = stale
        ? await this.prisma.cshDisbursement.updateMany({
            where: {
              id,
              companyId,
              status: 'POSTING',
              updatedAt: current.updatedAt,
            },
            data: { status: 'DRAFT' },
          })
        : { count: 0 };
      if (reset.count === 0)
        throw new ConflictException(
          'Décaissement en cours de confirmation, patientez quelques secondes.',
        );
      current.status = 'DRAFT';
    }

    const claimed = await this.prisma.$transaction(async (tx) => {
      if (current.bulletinId) {
        // Hold the bulletin lock across the claim so two payout docs cannot both win.
        await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`csh-bulletin:${current.bulletinId}`}, 0))`;
      }
      const upd = await tx.cshDisbursement.updateMany({
        where: { id, companyId, status: 'DRAFT' },
        data: { status: 'POSTING' },
      });
      if (upd.count === 0) return false;
      if (current.bulletinId) {
        const other = await tx.cshDisbursement.findFirst({
          where: {
            companyId,
            bulletinId: current.bulletinId,
            id: { not: id },
            status: { in: ['POSTING', 'CONFIRMED'] },
          },
          select: { number: true },
        });
        if (other)
          throw new ConflictException(
            `Ce bulletin est déjà réglé par le décaissement ${other.number}.`,
          );
      }
      return true;
    });
    if (!claimed) {
      const again = await this.prisma.cshDisbursement.findFirst({
        where: { id, companyId },
      });
      if (!again) throw new NotFoundException('Décaissement introuvable.');
      if (again.status === 'CONFIRMED') {
        const [view] = await this.toViews(companyId, [again]);
        return view;
      }
      throw new ConflictException(
        'Décaissement en cours de confirmation, patientez quelques secondes.',
      );
    }

    try {
      await this.assertBulletinNotTransferred(
        companyId,
        current.bulletinId ?? undefined,
      );
      const payment = await this.paymentFor(companyId, current);
      const updated = await this.prisma.$transaction(async (tx) => {
        const row = await tx.cshDisbursement.update({
          where: { id: current.id },
          data: { status: 'CONFIRMED', finPaymentId: payment.id },
        });
        await this.audit.append(tx, {
          companyId,
          actorUserId: userId,
          action: AUDIT_ACTIONS.cashDisbursementConfirm,
          entityType: 'cash_disbursement',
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
      await this.postGl(companyId, updated, payment);
      const [view] = await this.toViews(companyId, [updated]);
      return view;
    } catch (err) {
      await this.prisma.cshDisbursement.updateMany({
        where: { id: current.id, status: 'POSTING' },
        data: { status: 'DRAFT' },
      });
      throw err;
    }
  }

  async stats(
    companyId: string,
    query: { from?: string; to?: string },
  ): Promise<CashDisbursementStatsView> {
    const paid = range(query.from, query.to);
    const scope: Prisma.CshDisbursementWhereInput = {
      companyId,
      ...(paid ? { paidAt: paid } : {}),
    };
    const confirmed: Prisma.CshDisbursementWhereInput = {
      ...scope,
      status: 'CONFIRMED',
    };

    const [
      confTotals,
      draftTotals,
      byCategory,
      byMethod,
      byPayeeType,
      bySupplier,
      byEmployee,
      linked,
      unlinked,
      daily,
      families,
    ] = await Promise.all([
      this.prisma.cshDisbursement.aggregate({
        where: confirmed,
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.cshDisbursement.aggregate({
        where: { ...scope, status: 'DRAFT' },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.cshDisbursement.groupBy({
        by: ['category'],
        where: confirmed,
        _sum: { amount: true },
        _count: { _all: true },
        orderBy: { _sum: { amount: 'desc' } },
      }),
      this.prisma.cshDisbursement.groupBy({
        by: ['method'],
        where: confirmed,
        _sum: { amount: true },
        _count: { _all: true },
        orderBy: { _sum: { amount: 'desc' } },
      }),
      this.prisma.cshDisbursement.groupBy({
        by: ['payeeType'],
        where: confirmed,
        _sum: { amount: true },
        _count: { _all: true },
        orderBy: { _sum: { amount: 'desc' } },
      }),
      this.prisma.cshDisbursement.groupBy({
        by: ['supplierId'],
        where: { ...confirmed, supplierId: { not: null } },
        _sum: { amount: true },
        _count: { _all: true },
        _max: { paidAt: true },
        orderBy: { _sum: { amount: 'desc' } },
        take: 10,
      }),
      this.prisma.cshDisbursement.groupBy({
        by: ['employeeId'],
        where: { ...confirmed, employeeId: { not: null } },
        _sum: { amount: true },
        _count: { _all: true },
        _max: { paidAt: true },
        orderBy: { _sum: { amount: 'desc' } },
        take: 10,
      }),
      this.prisma.cshDisbursement.aggregate({
        where: { ...confirmed, apBillId: { not: null } },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.cshDisbursement.aggregate({
        where: { ...confirmed, apBillId: null },
        _sum: { amount: true },
        _count: { _all: true },
      }),
      this.prisma.$queryRaw<
        Array<{ day: Date; count: number; amount: string }>
      >(Prisma.sql`
        SELECT date_trunc('day', paid_at) AS day,
               COUNT(*)::int AS count,
               COALESCE(SUM(amount), 0)::text AS amount
        FROM csh_disbursement
        WHERE company_id = ${companyId}::uuid
          AND status = 'CONFIRMED'
          ${query.from ? Prisma.sql`AND paid_at >= ${new Date(query.from)}` : Prisma.empty}
          ${query.to ? Prisma.sql`AND paid_at <= ${new Date(query.to)}` : Prisma.empty}
        GROUP BY 1
        ORDER BY 1 ASC
      `),
      this.prisma.$queryRaw<
        Array<{
          type_key: string;
          amount: string;
          line_count: number;
          product_count: number;
        }>
      >(Prisma.sql`
        WITH paid AS (
          SELECT DISTINCT d.ap_bill_id
          FROM csh_disbursement d
          WHERE d.company_id = ${companyId}::uuid
            AND d.status = 'CONFIRMED'
            AND d.ap_bill_id IS NOT NULL
            ${query.from ? Prisma.sql`AND d.paid_at >= ${new Date(query.from)}` : Prisma.empty}
            ${query.to ? Prisma.sql`AND d.paid_at <= ${new Date(query.to)}` : Prisma.empty}
        ),
        fam AS (
          SELECT p.type_key AS type_key,
                 SUM(l.qty * l.unit_price) AS amount,
                 COUNT(*)::int AS line_count,
                 COUNT(DISTINCT l.product_id)::int AS product_count
          FROM proc_receipt_line l
          JOIN proc_receipt r
            ON r.id = l.receipt_id AND r.company_id = l.company_id
          JOIN paid ON paid.ap_bill_id = r.ap_bill_id
          JOIN prd_product p
            ON p.id = l.product_id AND p.company_id = l.company_id
          WHERE l.company_id = ${companyId}::uuid
            AND r.deleted_at IS NULL
            AND p.deleted_at IS NULL
          GROUP BY p.type_key
        )
        SELECT type_key, amount::text AS amount,
               line_count, product_count
        FROM fam
        ORDER BY amount DESC
      `),
    ]);

    const supplierIds = bySupplier
      .map((row) => row.supplierId)
      .filter((id): id is string => !!id);
    const employeeIds = byEmployee
      .map((row) => row.employeeId)
      .filter((id): id is string => !!id);
    const [suppliers, employees, typeLabels] = await Promise.all([
      supplierIds.length
        ? this.prisma.supSupplier.findMany({
            where: { companyId, id: { in: supplierIds } },
            select: { id: true, party: { select: { legalName: true } } },
          })
        : [],
      employeeIds.length
        ? this.prisma.hrEmployee.findMany({
            where: { companyId, id: { in: employeeIds } },
            select: { id: true, displayName: true },
          })
        : [],
      this.productTypeLabels(companyId),
    ]);

    const supplierNames = new Map(
      suppliers.map((row) => [row.id, row.party.legalName]),
    );
    const employeeNames = new Map(
      employees.map((row) => [row.id, row.displayName]),
    );

    const confAmount = Number(confTotals._sum.amount ?? 0);
    const confCount = confTotals._count._all;
    const draftCount = draftTotals._count._all;
    const dec = (value: Prisma.Decimal | null | undefined) =>
      (value ?? new Prisma.Decimal(0)).toString();
    const share = (value: number) =>
      confAmount > 0 ? Math.round((value / confAmount) * 10000) / 100 : 0;

    const familyTotal = families.reduce(
      (sum, row) => sum + Number(row.amount),
      0,
    );
    const familyShare = (value: number) =>
      familyTotal > 0 ? Math.round((value / familyTotal) * 10000) / 100 : 0;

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
      byCategory: byCategory.map((row) => ({
        category: row.category,
        count: row._count._all,
        amount: dec(row._sum.amount),
        share: share(Number(row._sum.amount ?? 0)),
      })),
      byMethod: byMethod.map((row) => ({
        method: row.method,
        count: row._count._all,
        amount: dec(row._sum.amount),
        share: share(Number(row._sum.amount ?? 0)),
      })),
      byPayeeType: byPayeeType.map((row) => ({
        payeeType: row.payeeType,
        count: row._count._all,
        amount: dec(row._sum.amount),
        share: share(Number(row._sum.amount ?? 0)),
      })),
      apBills: {
        linkedCount: linked._count._all,
        linkedAmount: dec(linked._sum.amount),
        unlinkedCount: unlinked._count._all,
        unlinkedAmount: dec(unlinked._sum.amount),
      },
      topSuppliers: bySupplier
        .filter((row) => !!row.supplierId)
        .map((row) => ({
          supplierId: row.supplierId!,
          supplierName: supplierNames.get(row.supplierId!) ?? 'Fournisseur',
          count: row._count._all,
          amount: dec(row._sum.amount),
          share: share(Number(row._sum.amount ?? 0)),
          lastPaidAt: row._max.paidAt ? row._max.paidAt.toISOString() : null,
        })),
      topEmployees: byEmployee
        .filter((row) => !!row.employeeId)
        .map((row) => ({
          employeeId: row.employeeId!,
          employeeName: employeeNames.get(row.employeeId!) ?? 'Employé',
          count: row._count._all,
          amount: dec(row._sum.amount),
          share: share(Number(row._sum.amount ?? 0)),
          lastPaidAt: row._max.paidAt ? row._max.paidAt.toISOString() : null,
        })),
      topFamilies: families.map((row) => ({
        typeKey: row.type_key,
        typeLabel: typeLabels.get(row.type_key) ?? null,
        amount: String(row.amount),
        share: familyShare(Number(row.amount)),
        lineCount: Number(row.line_count),
        productCount: Number(row.product_count),
      })),
      daily: daily.map((row) => ({
        date: tunisDateIso(row.day),
        count: Number(row.count),
        amount: String(row.amount),
      })),
    };
  }

  private async productTypeLabels(
    companyId: string,
  ): Promise<Map<string, string>> {
    const rows = await this.prisma.mdRefValue.findMany({
      where: { companyId, kind: 'product_type', deletedAt: null },
      select: { code: true, label: true },
    });
    return new Map(rows.map((row) => [row.code, row.label]));
  }

  private async resolvePayee(
    companyId: string,
    dto: CreateDisbursementDto,
  ): Promise<{
    payeeType: string;
    payeeName: string;
    supplierId: string | null;
    employeeId: string | null;
    customerId: string | null;
    payableMax: number | null;
  }> {
    let supplierId = dto.supplierId ?? null;
    let employeeId = dto.employeeId ?? null;
    const customerId = dto.customerId ?? null;
    let name = dto.payeeName?.trim() ?? '';
    let payableMax: number | null = null;

    if (dto.apBillId) {
      const bill = await this.prisma.finApBill.findFirst({
        where: { id: dto.apBillId, companyId, deletedAt: null },
        select: { id: true, vendorName: true, supplierId: true },
      });
      if (!bill)
        throw new BadRequestException(
          'Facture fournisseur introuvable dans cette société.',
        );
      supplierId = supplierId ?? bill.supplierId;
      name = bill.vendorName;
    }

    if (dto.bulletinId) {
      const bulletin = await this.prisma.hrBulletin.findFirst({
        where: { id: dto.bulletinId, companyId, deletedAt: null },
        select: {
          id: true,
          employeeId: true,
          netPay: true,
          advanceDeduction: true,
          netPaid: true,
          employee: { select: { displayName: true } },
        },
      });
      if (!bulletin)
        throw new BadRequestException(
          'Bulletin de paie introuvable dans cette société.',
        );
      if (dto.employeeId && dto.employeeId !== bulletin.employeeId)
        throw new BadRequestException(
          'Le bulletin de paie appartient à un autre employé.',
        );
      employeeId = bulletin.employeeId;
      name = bulletin.employee.displayName;
      // Net réellement payable: the payroll advance was already recovered.
      payableMax =
        bulletin.netPaid != null
          ? Number(bulletin.netPaid.toString())
          : bulletin.netPay != null
            ? Number(
                bulletin.netPay
                  .minus(bulletin.advanceDeduction ?? new Prisma.Decimal(0))
                  .toString(),
              )
            : null;
    }

    if (!name && supplierId) {
      const supplier = await this.prisma.supSupplier.findFirst({
        where: { id: supplierId, companyId, deletedAt: null },
        select: { party: { select: { legalName: true } } },
      });
      if (!supplier)
        throw new BadRequestException(
          'Fournisseur introuvable dans cette société.',
        );
      name = supplier.party.legalName;
    }

    if (!name && employeeId) {
      const employee = await this.prisma.hrEmployee.findFirst({
        where: { id: employeeId, companyId, deletedAt: null },
        select: { displayName: true },
      });
      if (!employee)
        throw new BadRequestException(
          'Employé introuvable dans cette société.',
        );
      name = employee.displayName;
    }

    if (!name && customerId) {
      const customer = await this.prisma.cusCustomer.findFirst({
        where: { id: customerId, companyId, deletedAt: null },
        select: { party: { select: { legalName: true } } },
      });
      if (!customer)
        throw new BadRequestException('Client introuvable dans cette société.');
      name = customer.party.legalName;
    }

    if (!name)
      throw new BadRequestException(
        'Un bénéficiaire est requis (fournisseur, employé, client ou nom libre).',
      );

    const payeeType =
      dto.payeeType ??
      (dto.category === 'SUPPLIER'
        ? 'SUPPLIER'
        : dto.category === 'SALARY'
          ? 'EMPLOYEE'
          : customerId
            ? 'CUSTOMER'
            : employeeId
              ? 'EMPLOYEE'
              : supplierId
                ? 'SUPPLIER'
                : 'OTHER');

    return {
      payeeType,
      payeeName: name,
      supplierId,
      employeeId,
      customerId,
      payableMax,
    };
  }

  /** A confirmed transfer order already paid the bulletin through AP. */
  private async assertBulletinNotTransferred(
    companyId: string,
    bulletinId?: string,
  ): Promise<void> {
    if (!bulletinId) return;
    const order = await this.prisma.hrTransferOrder.findFirst({
      where: {
        companyId,
        bulletinId,
        deletedAt: null,
        apPaymentId: { not: null },
      },
      select: { number: true },
    });
    if (order)
      throw new ConflictException(
        `Ce bulletin est déjà réglé par l’ordre de virement ${order.number}.`,
      );
  }

  /** Only one payout document may exist per bulletin (drafts are allowed). */
  private async assertBulletinNotPaid(
    companyId: string,
    bulletinId?: string,
  ): Promise<void> {
    if (!bulletinId) return;
    const existing = await this.prisma.cshDisbursement.findFirst({
      where: { companyId, bulletinId, status: { not: 'DRAFT' } },
      select: { number: true },
    });
    if (existing)
      throw new ConflictException(
        `Ce bulletin est déjà rattaché au décaissement ${existing.number}.`,
      );
  }

  private async createNumbered(
    tx: Prisma.TransactionClient,
    companyId: string,
    dto: CreateDisbursementDto,
    extra: {
      reference: string | null;
      payeeType: string;
      payeeName: string;
      supplierId: string | null;
      employeeId: string | null;
      customerId: string | null;
    },
  ) {
    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();
    const year = paidAt.getFullYear();
    const count = await tx.cshDisbursement.count({
      where: {
        companyId,
        paidAt: {
          gte: new Date(Date.UTC(year, 0, 1)),
          lt: new Date(Date.UTC(year + 1, 0, 1)),
        },
      },
    });
    return tx.cshDisbursement.create({
      data: {
        companyId,
        number: `DEC-${year}-${(count + 1).toString().padStart(4, '0')}`,
        category: dto.category,
        payeeType: extra.payeeType,
        supplierId: extra.supplierId,
        employeeId: extra.employeeId,
        customerId: extra.customerId,
        payeeName: extra.payeeName,
        apBillId: dto.apBillId ?? null,
        bulletinId: dto.bulletinId ?? null,
        method: dto.method,
        reference: extra.reference,
        bank: dto.bank?.trim() || null,
        dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
        notes: dto.notes?.trim() || null,
        amount: new Prisma.Decimal(dto.amount.toString()),
        paidAt,
      },
    });
  }

  /** Reuses an already created AP payment on retry (marker in notes). */
  private async paymentFor(
    companyId: string,
    row: DisbursementRow,
  ): Promise<{
    id: string;
    number: string;
    amount: Prisma.Decimal;
    amountRas: Prisma.Decimal;
    rasApplied: boolean;
    method: string;
  }> {
    const marker = `[decaissement:${row.id}]`;
    const existing = await this.prisma.finApPayment.findFirst({
      where: { companyId, deletedAt: null, notes: { contains: marker } },
      select: {
        id: true,
        number: true,
        amount: true,
        amountRas: true,
        rasApplied: true,
        method: true,
      },
    });
    if (existing) return existing;

    const created = await this.apPayments.create(
      companyId,
      {
        vendorName: row.payeeName,
        amount: Number(row.amount),
        method: row.method as FinPaymentMethod,
        paymentDate: row.paidAt.toISOString(),
        ...(row.reference ? { reference: row.reference } : {}),
        notes: [row.notes?.trim(), marker].filter(Boolean).join(' '),
        ...(row.apBillId ? { apBillId: row.apBillId } : {}),
        applyRas: row.category === 'SUPPLIER',
      },
      { glAccountKind: glKindFor(row) },
    );
    return {
      id: created.id,
      number: created.number,
      amount: new Prisma.Decimal(created.amount),
      amountRas: new Prisma.Decimal(created.amountRas),
      rasApplied: created.rasApplied,
      method: created.method,
    };
  }

  /**
   * Posts the GL entry at confirmation (outbox publishing stays off on dev
   * boxes). Idempotent on the AP payment id, like the event consumer.
   */
  private async postGl(
    companyId: string,
    row: DisbursementRow,
    payment: {
      id: string;
      amount: Prisma.Decimal;
      amountRas: Prisma.Decimal;
      rasApplied: boolean;
      method: string;
    },
  ): Promise<void> {
    try {
      const result = await this.financeGl.postApPaymentPosted(companyId, {
        sourceId: payment.id,
        apPaymentId: payment.id,
        amount: Number(payment.amount),
        amountRas: Number(payment.amountRas),
        rasApplied: payment.rasApplied,
        entryDate: tunisDateIso(row.paidAt),
        method: payment.method,
        accountKind: glKindFor(row),
      });
      if (result.outcome === 'skipped')
        this.logger.warn(
          `Écriture décaissement ${row.number} ignorée : ${result.reason}`,
        );
    } catch (err) {
      this.logger.warn(
        `Écriture décaissement ${row.number} échouée : ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  private async toViews(
    companyId: string,
    rows: DisbursementRow[],
  ): Promise<CashDisbursementView[]> {
    const ids = (pick: (row: DisbursementRow) => string | null) => [
      ...new Set(rows.map(pick).filter((id): id is string => !!id)),
    ];

    const supplierIds = ids((row) => row.supplierId);
    const employeeIds = ids((row) => row.employeeId);
    const customerIds = ids((row) => row.customerId);
    const billIds = ids((row) => row.apBillId);
    const bulletinIds = ids((row) => row.bulletinId);
    const paymentIds = ids((row) => row.finPaymentId);

    const [suppliers, employees, customers, bills, bulletins, payments] =
      await Promise.all([
        supplierIds.length
          ? this.prisma.supSupplier.findMany({
              where: { companyId, id: { in: supplierIds } },
              select: {
                id: true,
                party: { select: { legalName: true } },
              },
            })
          : [],
        employeeIds.length
          ? this.prisma.hrEmployee.findMany({
              where: { companyId, id: { in: employeeIds } },
              select: { id: true, displayName: true },
            })
          : [],
        customerIds.length
          ? this.prisma.cusCustomer.findMany({
              where: { companyId, id: { in: customerIds }, deletedAt: null },
              select: {
                id: true,
                party: { select: { legalName: true } },
              },
            })
          : [],
        billIds.length
          ? this.prisma.finApBill.findMany({
              where: { companyId, id: { in: billIds } },
              select: { id: true, number: true },
            })
          : [],
        bulletinIds.length
          ? this.prisma.hrBulletin.findMany({
              where: { companyId, id: { in: bulletinIds } },
              select: { id: true, number: true },
            })
          : [],
        paymentIds.length
          ? this.prisma.finApPayment.findMany({
              where: { companyId, id: { in: paymentIds } },
              select: { id: true, number: true },
            })
          : [],
      ]);

    const supplierNames = new Map(
      suppliers.map((row) => [row.id, row.party.legalName]),
    );
    const employeeNames = new Map(
      employees.map((row) => [row.id, row.displayName]),
    );
    const customerNames = new Map(
      customers.map((row) => [row.id, row.party.legalName]),
    );
    const billNumbers = new Map(bills.map((row) => [row.id, row.number]));
    const bulletinNumbers = new Map(
      bulletins.map((row) => [row.id, row.number]),
    );
    const paymentNumbers = new Map(payments.map((row) => [row.id, row.number]));

    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      category: row.category,
      payeeType: row.payeeType,
      supplierId: row.supplierId,
      supplierName: row.supplierId
        ? (supplierNames.get(row.supplierId) ?? null)
        : null,
      employeeId: row.employeeId,
      employeeName: row.employeeId
        ? (employeeNames.get(row.employeeId) ?? null)
        : null,
      customerId: row.customerId,
      customerName: row.customerId
        ? (customerNames.get(row.customerId) ?? null)
        : null,
      payeeName: row.payeeName,
      apBillId: row.apBillId,
      apBillNumber: row.apBillId
        ? (billNumbers.get(row.apBillId) ?? null)
        : null,
      bulletinId: row.bulletinId,
      bulletinNumber: row.bulletinId
        ? (bulletinNumbers.get(row.bulletinId) ?? null)
        : null,
      method: row.method,
      reference: row.reference,
      bank: row.bank,
      dueDate: row.dueDate ? row.dueDate.toISOString() : null,
      notes: row.notes,
      amount: row.amount.toString(),
      paidAt: row.paidAt.toISOString(),
      status: row.status,
      finPaymentId: row.finPaymentId,
      finPaymentNumber: row.finPaymentId
        ? (paymentNumbers.get(row.finPaymentId) ?? null)
        : null,
      createdAt: row.createdAt.toISOString(),
    }));
  }
}
