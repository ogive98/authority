import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  FinApBillStatus,
  FinPaymentMethod,
  FinPaymentStatus,
  Prisma,
} from '@prisma/client';
import { FinanceGlPostingService } from '../accounting/finance-gl-posting.service';
import { OutboxService } from '../audit/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import { ExpertiseResolverService } from '../settings/expertise-resolver.service';
import { RasEngineService } from '../tax/ras-engine.service';
import { FINANCE_ERROR_CODES, FINANCE_EVENT_TYPES } from './finance.constants';
import type { CreateApPaymentDto } from './finance.dto';
import { FinanceException } from './finance.exception';

export type ApPaymentDto = {
  id: string;
  companyId: string;
  number: string;
  vendorName: string;
  amount: string;
  amountRas: string;
  rasRateBps: number | null;
  rasApplied: boolean;
  /** Gross base before RAS (= amount + amountRas). */
  amountGross: string;
  currency: string;
  method: FinPaymentMethod;
  status: FinPaymentStatus;
  paymentDate: string;
  accountingDate: string;
  reference: string | null;
  notes: string | null;
  apBillId: string | null;
  apBillNumber: string | null;
  /** D283 — TaxWithholding created when RAS applied. */
  taxWithholdingId: string | null;
  version: number;
  matched: boolean;
  createdAt: string;
  updatedAt: string;
};

@Injectable()
export class ApPaymentService {
  private readonly logger = new Logger(ApPaymentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly expertise: ExpertiseResolverService,
    private readonly ras: RasEngineService,
    private readonly financeGl: FinanceGlPostingService,
  ) {}

  async list(
    companyId: string,
    opts?: { q?: string; status?: string; apBillId?: string; limit?: number },
  ): Promise<{ items: ApPaymentDto[] }> {
    const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
    const q = opts?.q?.trim();
    const status = opts?.status?.trim().toUpperCase();
    const apBillId = opts?.apBillId?.trim();
    const rows = await this.prisma.finApPayment.findMany({
      where: {
        companyId,
        deletedAt: null,
        ...(apBillId ? { apBillId } : {}),
        ...(status &&
        Object.values(FinPaymentStatus).includes(status as FinPaymentStatus)
          ? { status: status as FinPaymentStatus }
          : {}),
        ...(q
          ? {
              OR: [
                { number: { contains: q, mode: 'insensitive' } },
                { vendorName: { contains: q, mode: 'insensitive' } },
                { reference: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      include: {
        bankMatches: { select: { id: true } },
        apBill: { select: { number: true } },
      },
      orderBy: [{ paymentDate: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });
    const withholdingByPayment = await this.mapWithholdingIds(
      companyId,
      rows.map((r) => r.id),
    );
    return {
      items: rows.map((r) =>
        serializeApPayment(r, withholdingByPayment.get(r.id) ?? null),
      ),
    };
  }

  async create(
    companyId: string,
    dto: CreateApPaymentDto,
    meta?: {
      glAccountKind?:
        | 'ap'
        | 'payroll'
        | 'expense'
        | 'advance'
        | 'employee_advance';
    },
  ): Promise<ApPaymentDto> {
    assertPositiveApAmount(dto.amount);
    const gross = round3(dto.amount);
    const currency = (dto.currency?.trim() || 'TND').toUpperCase();

    const { payment, withholdingId } = await this.prisma.$transaction(
      async (tx) => {
        let apBillId: string | null = null;
        let supplierId: string | null = null;
        let vendorName = dto.vendorName?.trim() ?? '';

        if (dto.apBillId) {
          await tx.$queryRaw(Prisma.sql`
        SELECT id FROM fin_ap_bill
        WHERE id = ${dto.apBillId}::uuid AND company_id = ${companyId}::uuid
          AND deleted_at IS NULL
        FOR UPDATE
      `);
          const bill = await tx.finApBill.findFirst({
            where: { id: dto.apBillId, companyId, deletedAt: null },
          });
          if (!bill) {
            throw new FinanceException(
              FINANCE_ERROR_CODES.AP_BILL_NOT_FOUND,
              'AP bill not found.',
              HttpStatus.NOT_FOUND,
            );
          }
          if (bill.status !== FinApBillStatus.POSTED) {
            throw new FinanceException(
              FINANCE_ERROR_CODES.INVALID_STATUS,
              'Only POSTED AP bills can be linked to a disbursement.',
              HttpStatus.CONFLICT,
            );
          }
          if (bill.currency !== currency) {
            throw new FinanceException(
              FINANCE_ERROR_CODES.INVALID_POLICY,
              'Payment currency must match the AP bill currency.',
              HttpStatus.CONFLICT,
            );
          }
          const paid = await tx.finApPayment.aggregate({
            where: {
              companyId,
              apBillId: bill.id,
              deletedAt: null,
              status: FinPaymentStatus.POSTED,
            },
            _sum: { amount: true, amountRas: true },
          });
          const remaining = bill.amountTotal
            .minus(paid._sum.amount ?? 0)
            .minus(paid._sum.amountRas ?? 0);
          if (new Prisma.Decimal(gross).greaterThan(remaining)) {
            throw new FinanceException(
              FINANCE_ERROR_CODES.OVER_ALLOCATE,
              'Payment gross amount exceeds the AP bill remaining balance.',
              HttpStatus.CONFLICT,
            );
          }
          apBillId = bill.id;
          supplierId = bill.supplierId ?? null;
          if (!vendorName) vendorName = bill.vendorName;
        }

        if (!vendorName) {
          throw new FinanceException(
            FINANCE_ERROR_CODES.INVALID_POLICY,
            'vendorName is required (or link a POSTED AP bill).',
            HttpStatus.BAD_REQUEST,
          );
        }

        const applyRas = dto.applyRas !== false;
        let amountRas = 0;
        let rasRateBps: number | null = null;
        let rasApplied = false;
        let net = gross;

        if (applyRas) {
          const preview = await this.expertise.previewRas(companyId, gross);
          if (preview.applied && preview.amount > 0) {
            amountRas = round3(preview.amount);
            rasRateBps = preview.rateBps;
            rasApplied = true;
            net = round3(gross - amountRas);
            if (net <= 0) {
              throw new FinanceException(
                FINANCE_ERROR_CODES.INVALID_AMOUNT,
                'RAS withholding would leave a non-positive net disbursement.',
                HttpStatus.BAD_REQUEST,
              );
            }
          }
        }

        const number = await this.nextNumber(companyId, tx);
        const paymentDate = new Date(dto.paymentDate);
        const accountingDate = dto.accountingDate
          ? new Date(dto.accountingDate)
          : paymentDate;

        const created = await tx.finApPayment.create({
          data: {
            companyId,
            number,
            vendorName,
            amount: net,
            amountRas,
            rasRateBps,
            rasApplied,
            currency,
            method: dto.method,
            status: FinPaymentStatus.POSTED,
            paymentDate,
            accountingDate,
            reference: dto.reference?.trim() || null,
            notes: dto.notes?.trim() || null,
            apBillId,
          },
          include: {
            bankMatches: { select: { id: true } },
            apBill: { select: { number: true } },
          },
        });
        await this.outbox.enqueue(tx, {
          companyId,
          eventType: FINANCE_EVENT_TYPES.AP_PAYMENT_POSTED,
          aggregateType: 'fin_ap_payment',
          aggregateId: created.id,
          payloadJson: {
            apPaymentId: created.id,
            number,
            vendorName,
            amount: net.toFixed(3),
            amountRas: amountRas.toFixed(3),
            rasApplied,
            rasRateBps,
            currency,
            method: created.method,
            glAccountKind: meta?.glAccountKind ?? 'ap',
            paymentDate: paymentDate.toISOString().slice(0, 10),
            apBillId,
          },
        });

        let whId: string | null = null;
        if (rasApplied && amountRas > 0) {
          const wh = await this.ras.createFromApPayment(
            companyId,
            {
              apPaymentId: created.id,
              apBillId,
              supplierId,
              vendorName,
              baseAmount: gross,
              withholdingAmount: amountRas,
              rateBps: rasRateBps,
              netPayable: net,
              currency,
              paymentDate,
            },
            tx,
          );
          whId = wh.id;
        }

        return { payment: created, withholdingId: whId };
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
    );

    await this.postGl(companyId, payment, meta?.glAccountKind ?? 'ap');
    return serializeApPayment(payment, withholdingId);
  }

  private async postGl(
    companyId: string,
    payment: {
      id: string;
      number: string;
      amount: Prisma.Decimal;
      amountRas: Prisma.Decimal | null;
      rasApplied: boolean;
      method: FinPaymentMethod;
      paymentDate: Date;
      accountingDate: Date;
    },
    accountKind:
      | 'ap'
      | 'payroll'
      | 'expense'
      | 'advance'
      | 'employee_advance',
  ): Promise<void> {
    try {
      const result = await this.financeGl.postApPaymentPosted(companyId, {
        sourceId: payment.id,
        apPaymentId: payment.id,
        amount: Number(payment.amount),
        amountRas: Number(payment.amountRas ?? 0),
        rasApplied: payment.rasApplied,
        method: payment.method,
        accountKind,
        entryDate: payment.accountingDate.toISOString().slice(0, 10),
      });
      if (result.outcome === 'skipped') {
        this.logger.warn(
          `GL décaissement ${payment.number} non comptabilisé: ${result.reason}`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `GL décaissement ${payment.number} en échec: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async mapWithholdingIds(
    companyId: string,
    paymentIds: string[],
  ): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    if (paymentIds.length === 0) return map;
    const rows = await this.prisma.taxWithholding.findMany({
      where: {
        companyId,
        deletedAt: null,
        apPaymentId: { in: paymentIds },
      },
      select: { id: true, apPaymentId: true },
    });
    for (const r of rows) {
      if (r.apPaymentId) map.set(r.apPaymentId, r.id);
    }
    return map;
  }

  private async nextNumber(
    companyId: string,
    tx: Prisma.TransactionClient,
  ): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `AP-${year}-`;
    await tx.$executeRaw(Prisma.sql`
      SELECT pg_advisory_xact_lock(hashtextextended(${`${companyId}:${prefix}`}, 0))
    `);
    const [row] = await tx.$queryRaw<{ sequence: string }[]>(Prisma.sql`
      SELECT (COALESCE(MAX(split_part(number, '-', 3)::numeric), 0) + 1)::text AS sequence
      FROM fin_ap_payment
      WHERE company_id = ${companyId}::uuid AND number ~ ${`^${prefix}[0-9]+$`}
    `);
    return `${prefix}${row.sequence.padStart(4, '0')}`;
  }
}

export function assertPositiveApAmount(amount: number): void {
  if (!Number.isFinite(amount) || round3(amount) <= 0) {
    throw new FinanceException(
      FINANCE_ERROR_CODES.INVALID_AMOUNT,
      'amount must be positive.',
      HttpStatus.BAD_REQUEST,
    );
  }
}

function serializeApPayment(
  row: {
    id: string;
    companyId: string;
    number: string;
    vendorName: string;
    amount: Prisma.Decimal;
    amountRas?: Prisma.Decimal | number | null;
    rasRateBps?: number | null;
    rasApplied?: boolean | null;
    currency: string;
    method: FinPaymentMethod;
    status: FinPaymentStatus;
    paymentDate: Date;
    accountingDate: Date;
    reference: string | null;
    notes: string | null;
    apBillId: string | null;
    version: number;
    createdAt: Date;
    updatedAt: Date;
    bankMatches: { id: string }[];
    apBill: { number: string } | null;
  },
  taxWithholdingId: string | null,
): ApPaymentDto {
  const net = Number(row.amount);
  const ras = Number(row.amountRas ?? 0);
  return {
    id: row.id,
    companyId: row.companyId,
    number: row.number,
    vendorName: row.vendorName,
    amount: net.toFixed(3),
    amountRas: ras.toFixed(3),
    rasRateBps: row.rasRateBps ?? null,
    rasApplied: row.rasApplied === true,
    amountGross: round3(net + ras).toFixed(3),
    currency: row.currency,
    method: row.method,
    status: row.status,
    paymentDate: row.paymentDate.toISOString().slice(0, 10),
    accountingDate: row.accountingDate.toISOString().slice(0, 10),
    reference: row.reference,
    notes: row.notes,
    apBillId: row.apBillId,
    apBillNumber: row.apBill?.number ?? null,
    taxWithholdingId,
    version: row.version,
    matched: row.bankMatches.length > 0,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
