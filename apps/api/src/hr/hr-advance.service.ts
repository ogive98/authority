import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  HrAdvanceInstallmentStatus,
  HrAdvanceStatus,
  Prisma,
} from '@prisma/client';
import {
  ACCOUNTING_ERROR_CODES,
  DEFAULT_GL_CODES,
} from '../accounting/accounting.constants';
import { AccountingException } from '../accounting/accounting.exception';
import { AccountingGlMappingResolver } from '../accounting/accounting-gl-mapping.resolver';
import { AccountingService } from '../accounting/accounting.service';
import { OutboxService } from '../audit/outbox.service';
import { CashDisbursementService } from '../cash/cash-disbursement.service';
import { PrismaService } from '../prisma/prisma.service';
import { currentPeriodYm, normalizePeriodYm } from './cnss-calc';
import type {
  CreateAdvanceDto,
  CreateOwnAdvanceDto,
  DecideAdvanceDto,
  DisburseAdvanceDto,
} from './hr.dto';
import { HR_ERROR_CODES, HR_EVENT_TYPES } from './hr.constants';
import { HrException } from './hr.exception';

const ADVANCE_INCLUDE = {
  employee: { select: { displayName: true, matricule: true } },
  installments: { orderBy: { seq: 'asc' } },
} satisfies Prisma.HrAdvanceInclude;

type AdvanceRow = Prisma.HrAdvanceGetPayload<{
  include: typeof ADVANCE_INCLUDE;
}>;

export type HrAdvanceInstallmentDto = {
  id: string;
  seq: number;
  dueYm: string;
  amount: string;
  status: string;
  bulletinId: string | null;
  deductedAt: string | null;
};

export type HrAdvanceDto = {
  id: string;
  number: string;
  employeeId: string;
  employeeName: string;
  employeeMatricule: string;
  amount: string;
  currency: string;
  installmentsCount: number;
  firstDueYm: string;
  reason: string | null;
  notes: string | null;
  status: string;
  decidedAt: string | null;
  decisionNote: string | null;
  disbursedAt: string | null;
  disbursementMethod: string | null;
  cshDisbursementId: string | null;
  finPaymentId: string | null;
  disbursementGlEntryId: string | null;
  /** Reste à retenir (échéances non déduites). */
  remaining: string;
  deducted: string;
  installments: HrAdvanceInstallmentDto[];
  createdAt: string;
  updatedAt: string;
};

export type AdvanceDeductionResult = {
  amount: number;
  glEntryId: string | null;
  glEntryNumber: string | null;
  installments: Array<{
    id: string;
    advanceId: string;
    advanceNumber: string;
    amount: number;
  }>;
};

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

/** YYYY-MM + n months (UTC-safe, no Date drift). */
export function addMonthsYm(ym: string, months: number): string {
  const [year, month] = ym.split('-').map(Number);
  const total = year * 12 + (month - 1) + months;
  return `${Math.floor(total / 12)}-${String((total % 12) + 1).padStart(2, '0')}`;
}

/** Last calendar day of YYYY-MM as YYYY-MM-DD. */
export function lastDayOfYm(ym: string): string {
  const [year, month] = ym.split('-').map(Number);
  return new Date(Date.UTC(year, month, 0)).toISOString().slice(0, 10);
}

export function buildSchedule(
  amount: number,
  count: number,
  firstDueYm: string,
): Array<{ seq: number; dueYm: string; amount: number }> {
  const total = round3(amount);
  const base = Math.floor((total / count) * 1000) / 1000;
  return Array.from({ length: count }, (_, index) => ({
    seq: index + 1,
    dueYm: addMonthsYm(firstDueYm, index),
    amount: index === count - 1 ? round3(total - base * (count - 1)) : base,
  }));
}

@Injectable()
export class HrAdvanceService {
  private readonly logger = new Logger(HrAdvanceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly accounting: AccountingService,
    private readonly glMapping: AccountingGlMappingResolver,
    private readonly cash: CashDisbursementService,
  ) {}

  async list(
    companyId: string,
    opts: {
      status?: string;
      employeeId?: string;
      q?: string;
      limit?: number;
    } = {},
  ): Promise<{ items: HrAdvanceDto[] }> {
    const q = opts.q?.trim();
    const limit = Math.min(Math.max(opts.limit ?? 100, 1), 200);
    const rows = await this.prisma.hrAdvance.findMany({
      where: {
        companyId,
        deletedAt: null,
        ...(opts.status &&
        Object.values(HrAdvanceStatus).includes(opts.status as HrAdvanceStatus)
          ? { status: opts.status as HrAdvanceStatus }
          : {}),
        ...(opts.employeeId ? { employeeId: opts.employeeId } : {}),
        ...(q
          ? {
              OR: [
                { number: { contains: q, mode: 'insensitive' } },
                { reason: { contains: q, mode: 'insensitive' } },
                {
                  employee: {
                    displayName: { contains: q, mode: 'insensitive' },
                  },
                },
                {
                  employee: { matricule: { contains: q, mode: 'insensitive' } },
                },
              ],
            }
          : {}),
      },
      include: ADVANCE_INCLUDE,
      orderBy: [{ createdAt: 'desc' }],
      take: limit,
    });
    return { items: rows.map(serializeAdvance) };
  }

  async getById(companyId: string, id: string): Promise<HrAdvanceDto> {
    const row = await this.findRow(companyId, id);
    return serializeAdvance(row);
  }

  async getForEmployee(
    companyId: string,
    employeeId: string,
    id: string,
  ): Promise<HrAdvanceDto> {
    const row = await this.prisma.hrAdvance.findFirst({
      where: { id, companyId, employeeId, deletedAt: null },
      include: ADVANCE_INCLUDE,
    });
    if (!row) {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_NOT_FOUND,
        'Advance not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return serializeAdvance(row);
  }

  async create(
    companyId: string,
    userId: string,
    dto: CreateAdvanceDto,
  ): Promise<HrAdvanceDto> {
    const employee = await this.prisma.hrEmployee.findFirst({
      where: { id: dto.employeeId, companyId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!employee) {
      throw new HrException(
        HR_ERROR_CODES.EMPLOYEE_NOT_FOUND,
        'Employee not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (employee.status !== 'ACTIVE') {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_EMPLOYEE_INACTIVE,
        'Only active employees can request an advance.',
        HttpStatus.CONFLICT,
      );
    }
    return this.createRequest(companyId, {
      employeeId: dto.employeeId,
      userId,
      amount: dto.amount,
      installmentsCount: dto.installmentsCount,
      firstDueYm: dto.firstDueYm,
      reason: dto.reason,
      notes: dto.notes,
    });
  }

  /** Portail salarié — la demande appartient toujours à l'employé de session. */
  async requestOwn(
    companyId: string,
    employeeId: string,
    userId: string,
    dto: CreateOwnAdvanceDto,
  ): Promise<HrAdvanceDto> {
    const employee = await this.prisma.hrEmployee.findFirst({
      where: { id: employeeId, companyId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!employee) {
      throw new HrException(
        HR_ERROR_CODES.EMPLOYEE_NOT_FOUND,
        'Employee not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (employee.status !== 'ACTIVE') {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_EMPLOYEE_INACTIVE,
        'Only active employees can request an advance.',
        HttpStatus.CONFLICT,
      );
    }
    return this.createRequest(companyId, {
      employeeId,
      userId,
      amount: dto.amount,
      installmentsCount: dto.installmentsCount,
      firstDueYm: dto.firstDueYm,
      reason: dto.reason,
      notes: null,
    });
  }

  async approve(
    companyId: string,
    userId: string,
    id: string,
    dto: DecideAdvanceDto = {},
  ): Promise<HrAdvanceDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockRow(tx, companyId, id);
      if (current.status !== HrAdvanceStatus.REQUESTED) {
        throw new HrException(
          HR_ERROR_CODES.ADVANCE_INVALID_STATUS,
          'Only REQUESTED advances can be approved.',
          HttpStatus.CONFLICT,
        );
      }
      if (Number(current.amount) < current.installmentsCount * 0.001) {
        throw new HrException(
          HR_ERROR_CODES.ADVANCE_INVALID_INSTALLMENTS,
          'Installment count is too high for this amount.',
          HttpStatus.BAD_REQUEST,
        );
      }
      const schedule = buildSchedule(
        Number(current.amount),
        current.installmentsCount,
        current.firstDueYm,
      );
      if (schedule.some((line) => line.amount <= 0)) {
        throw new HrException(
          HR_ERROR_CODES.ADVANCE_INVALID_INSTALLMENTS,
          'Installment count is too high for this amount.',
          HttpStatus.BAD_REQUEST,
        );
      }
      await tx.hrAdvanceInstallment.createMany({
        data: schedule.map((line) => ({
          companyId,
          advanceId: current.id,
          seq: line.seq,
          dueYm: line.dueYm,
          amount: new Prisma.Decimal(line.amount),
        })),
      });
      const updated = await tx.hrAdvance.update({
        where: { id: current.id },
        data: {
          status: HrAdvanceStatus.APPROVED,
          decidedByUserId: userId,
          decidedAt: new Date(),
          decisionNote: dto.note?.trim() || null,
          version: { increment: 1 },
        },
        include: ADVANCE_INCLUDE,
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_advance',
        aggregateId: updated.id,
        eventType: HR_EVENT_TYPES.ADVANCE_APPROVED,
        payloadJson: {
          advanceId: updated.id,
          number: updated.number,
          employeeId: updated.employeeId,
          amount: updated.amount.toFixed(3),
          installmentsCount: updated.installmentsCount,
          firstDueYm: updated.firstDueYm,
          schedule: schedule.map((line) => ({
            seq: line.seq,
            dueYm: line.dueYm,
            amount: line.amount.toFixed(3),
          })),
        },
      });
      return updated;
    });
    return serializeAdvance(row);
  }

  async reject(
    companyId: string,
    userId: string,
    id: string,
    dto: DecideAdvanceDto = {},
  ): Promise<HrAdvanceDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockRow(tx, companyId, id);
      if (current.status !== HrAdvanceStatus.REQUESTED) {
        throw new HrException(
          HR_ERROR_CODES.ADVANCE_INVALID_STATUS,
          'Only REQUESTED advances can be rejected.',
          HttpStatus.CONFLICT,
        );
      }
      const updated = await tx.hrAdvance.update({
        where: { id: current.id },
        data: {
          status: HrAdvanceStatus.REJECTED,
          decidedByUserId: userId,
          decidedAt: new Date(),
          decisionNote: dto.note?.trim() || null,
          version: { increment: 1 },
        },
        include: ADVANCE_INCLUDE,
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_advance',
        aggregateId: updated.id,
        eventType: HR_EVENT_TYPES.ADVANCE_REJECTED,
        payloadJson: {
          advanceId: updated.id,
          number: updated.number,
          employeeId: updated.employeeId,
          note: updated.decisionNote,
        },
      });
      return updated;
    });
    return serializeAdvance(row);
  }

  async cancel(
    companyId: string,
    userId: string,
    id: string,
    employeeId?: string,
  ): Promise<HrAdvanceDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await this.lockRow(tx, companyId, id);
      if (employeeId && current.employeeId !== employeeId) {
        throw new HrException(
          HR_ERROR_CODES.ADVANCE_NOT_FOUND,
          'Advance not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (
        current.status !== HrAdvanceStatus.REQUESTED &&
        current.status !== HrAdvanceStatus.APPROVED
      ) {
        throw new HrException(
          HR_ERROR_CODES.ADVANCE_INVALID_STATUS,
          'Only REQUESTED or APPROVED advances can be cancelled.',
          HttpStatus.CONFLICT,
        );
      }
      if (current.cshDisbursementId) {
        throw new HrException(
          HR_ERROR_CODES.ADVANCE_INVALID_STATUS,
          'A disbursement is already prepared for this advance.',
          HttpStatus.CONFLICT,
        );
      }
      await tx.hrAdvanceInstallment.updateMany({
        where: {
          companyId,
          advanceId: current.id,
          status: HrAdvanceInstallmentStatus.PENDING,
        },
        data: { status: HrAdvanceInstallmentStatus.CANCELLED },
      });
      const updated = await tx.hrAdvance.update({
        where: { id: current.id },
        data: {
          status: HrAdvanceStatus.CANCELLED,
          decidedByUserId: userId,
          decidedAt: new Date(),
          version: { increment: 1 },
        },
        include: ADVANCE_INCLUDE,
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_advance',
        aggregateId: updated.id,
        eventType: HR_EVENT_TYPES.ADVANCE_CANCELLED,
        payloadJson: {
          advanceId: updated.id,
          number: updated.number,
          employeeId: updated.employeeId,
          byEmployee: Boolean(employeeId),
        },
      });
      return updated;
    });
    return serializeAdvance(row);
  }

  async disburse(
    companyId: string,
    userId: string,
    id: string,
    dto: DisburseAdvanceDto,
  ): Promise<HrAdvanceDto> {
    const advance = await this.prisma.hrAdvance.findFirst({
      where: { id, companyId, deletedAt: null },
      include: { employee: { select: { displayName: true } } },
    });
    if (!advance) {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_NOT_FOUND,
        'Advance not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (
      advance.status === HrAdvanceStatus.DISBURSED ||
      advance.status === HrAdvanceStatus.CLOSED
    ) {
      return this.getById(companyId, id);
    }
    if (advance.status !== HrAdvanceStatus.APPROVED) {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_INVALID_STATUS,
        'Only APPROVED advances can be disbursed.',
        HttpStatus.CONFLICT,
      );
    }

    let disbursementId = advance.cshDisbursementId;
    if (!disbursementId) {
      const created = await this.cash.create(companyId, userId, {
        category: 'ADVANCE',
        payeeType: 'EMPLOYEE',
        employeeId: advance.employeeId,
        payeeName: advance.employee.displayName,
        method: dto.method,
        ...(dto.reference ? { reference: dto.reference } : {}),
        ...(dto.bank ? { bank: dto.bank } : {}),
        ...(dto.paidAt ? { paidAt: dto.paidAt } : {}),
        notes: `Avance ${advance.number} — ${advance.installmentsCount} échéance(s)`,
        amount: Number(advance.amount),
      });
      disbursementId = created.id;
      await this.prisma.hrAdvance.updateMany({
        where: {
          id: advance.id,
          companyId,
          status: HrAdvanceStatus.APPROVED,
          cshDisbursementId: null,
        },
        data: {
          cshDisbursementId: created.id,
          disbursementMethod: dto.method,
          version: { increment: 1 },
        },
      });
    }

    const confirmed = await this.cash.confirm(
      companyId,
      userId,
      disbursementId,
    );
    if (confirmed.status !== 'CONFIRMED') {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_INVALID_STATUS,
        'The cash disbursement is not confirmed yet.',
        HttpStatus.CONFLICT,
      );
    }
    const paymentId = confirmed.finPaymentId;
    const glEntry = paymentId
      ? await this.prisma.accJournalEntry.findFirst({
          where: {
            companyId,
            sourceType: 'fin_ap_payment',
            sourceId: paymentId,
            deletedAt: null,
          },
          select: { id: true, number: true },
        })
      : null;
    const paidAt = dto.paidAt ? new Date(dto.paidAt) : new Date();

    const row = await this.prisma.$transaction(async (tx) => {
      const updated = await tx.hrAdvance.update({
        where: { id: advance.id },
        data: {
          status: HrAdvanceStatus.DISBURSED,
          disbursedAt: paidAt,
          disbursementMethod: confirmed.method,
          cshDisbursementId: disbursementId,
          finPaymentId: paymentId,
          disbursementGlEntryId: glEntry?.id ?? null,
          disbursedByUserId: userId,
          version: { increment: 1 },
        },
        include: ADVANCE_INCLUDE,
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_advance',
        aggregateId: updated.id,
        eventType: HR_EVENT_TYPES.ADVANCE_DISBURSED,
        payloadJson: {
          advanceId: updated.id,
          number: updated.number,
          employeeId: updated.employeeId,
          amount: updated.amount.toFixed(3),
          method: confirmed.method,
          cshDisbursementId: disbursementId,
          finPaymentId: paymentId,
          glEntryNumber: glEntry?.number ?? null,
        },
      });
      return updated;
    });
    return serializeAdvance(row);
  }

  /**
   * Payroll recovery — called by BulletinService inside its transaction.
   * Consumes PENDING installments due at `periodYm`, oldest first, capped at
   * the bulletin net. GL: Dr 421 Personnel / Cr 425 Personnel avances.
   */
  async applyToBulletin(
    tx: Prisma.TransactionClient,
    input: {
      companyId: string;
      employeeId: string;
      periodYm: string;
      bulletinId: string;
      bulletinNumber: string;
      netAvailable: number;
    },
  ): Promise<AdvanceDeductionResult> {
    const empty: AdvanceDeductionResult = {
      amount: 0,
      glEntryId: null,
      glEntryNumber: null,
      installments: [],
    };
    const due = await tx.hrAdvanceInstallment.findMany({
      where: {
        companyId: input.companyId,
        status: HrAdvanceInstallmentStatus.PENDING,
        dueYm: { lte: input.periodYm },
        advance: {
          companyId: input.companyId,
          employeeId: input.employeeId,
          status: HrAdvanceStatus.DISBURSED,
          deletedAt: null,
        },
      },
      include: { advance: { select: { id: true, number: true } } },
      orderBy: [{ dueYm: 'asc' }, { advanceId: 'asc' }, { seq: 'asc' }],
    });
    if (!due.length) return empty;

    let cap = round3(Math.max(0, input.netAvailable));
    const chosen: Array<{
      row: (typeof due)[number];
      amount: number;
    }> = [];
    let total = 0;
    for (const row of due) {
      const amount = round3(Number(row.amount));
      if (amount <= 0) continue;
      if (amount > cap + 0.0005) break;
      chosen.push({ row, amount });
      total = round3(total + amount);
      cap = round3(cap - amount);
    }
    if (!chosen.length || total <= 0) return empty;

    const ids = chosen.map((entry) => entry.row.id);
    const claimed = await tx.hrAdvanceInstallment.updateMany({
      where: {
        companyId: input.companyId,
        id: { in: ids },
        status: HrAdvanceInstallmentStatus.PENDING,
      },
      data: {
        status: HrAdvanceInstallmentStatus.DEDUCTED,
        bulletinId: input.bulletinId,
        deductedAt: new Date(),
        version: { increment: 1 },
      },
    });
    if (claimed.count !== ids.length) {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_INVALID_STATUS,
        'An advance installment was modified concurrently.',
        HttpStatus.CONFLICT,
      );
    }

    const posted = await this.postDeductionGl(tx, {
      companyId: input.companyId,
      bulletinId: input.bulletinId,
      bulletinNumber: input.bulletinNumber,
      periodYm: input.periodYm,
      amount: total,
      byAdvance: groupByAdvance(chosen),
    });

    for (const [advanceId, group] of groupByAdvance(chosen)) {
      await this.outbox.enqueue(tx, {
        companyId: input.companyId,
        aggregateType: 'hr_advance',
        aggregateId: advanceId,
        eventType: HR_EVENT_TYPES.ADVANCE_DEDUCTED,
        payloadJson: {
          advanceId,
          advanceNumber: group.number,
          bulletinId: input.bulletinId,
          bulletinNumber: input.bulletinNumber,
          periodYm: input.periodYm,
          amount: group.amount.toFixed(3),
          installmentIds: group.ids,
          glEntryNumber: posted.number,
        },
      });
      const pending = await tx.hrAdvanceInstallment.count({
        where: {
          companyId: input.companyId,
          advanceId,
          status: HrAdvanceInstallmentStatus.PENDING,
        },
      });
      if (pending === 0) {
        await tx.hrAdvance.update({
          where: { id: advanceId },
          data: {
            status: HrAdvanceStatus.CLOSED,
            version: { increment: 1 },
          },
        });
        await this.outbox.enqueue(tx, {
          companyId: input.companyId,
          aggregateType: 'hr_advance',
          aggregateId: advanceId,
          eventType: HR_EVENT_TYPES.ADVANCE_CLOSED,
          payloadJson: {
            advanceId,
            advanceNumber: group.number,
            closedByBulletinId: input.bulletinId,
          },
        });
      }
    }

    return {
      amount: total,
      glEntryId: posted.id,
      glEntryNumber: posted.number,
      installments: chosen.map((entry) => ({
        id: entry.row.id,
        advanceId: entry.row.advanceId,
        advanceNumber: entry.row.advance.number,
        amount: entry.amount,
      })),
    };
  }

  private async createRequest(
    companyId: string,
    input: {
      employeeId: string;
      userId: string;
      amount: number;
      installmentsCount: number;
      firstDueYm?: string;
      reason?: string | null;
      notes?: string | null;
    },
  ): Promise<HrAdvanceDto> {
    if (!Number.isFinite(input.amount) || input.amount <= 0) {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_INVALID_INSTALLMENTS,
        'Advance amount must be positive.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (input.installmentsCount < 1 || input.installmentsCount > 36) {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_INVALID_INSTALLMENTS,
        'Installments count must be between 1 and 36.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const firstDueYm =
      (input.firstDueYm ? normalizePeriodYm(input.firstDueYm) : null) ??
      currentPeriodYm();
    if (input.firstDueYm && !normalizePeriodYm(input.firstDueYm)) {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_INVALID_INSTALLMENTS,
        'firstDueYm must be YYYY-MM.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const amount = round3(input.amount);
    if (amount < input.installmentsCount * 0.001) {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_INVALID_INSTALLMENTS,
        'Installment count is too high for this amount.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const row = await this.prisma.$transaction(async (tx) => {
      const year = new Date().getUTCFullYear();
      const count = await tx.hrAdvance.count({
        where: {
          companyId,
          createdAt: {
            gte: new Date(Date.UTC(year, 0, 1)),
            lt: new Date(Date.UTC(year + 1, 0, 1)),
          },
        },
      });
      const number = `AV-${year}-${String(count + 1).padStart(4, '0')}`;
      const created = await tx.hrAdvance.create({
        data: {
          companyId,
          number,
          employeeId: input.employeeId,
          amount: new Prisma.Decimal(amount),
          installmentsCount: input.installmentsCount,
          firstDueYm,
          reason: input.reason?.trim() || null,
          notes: input.notes?.trim() || null,
          status: HrAdvanceStatus.REQUESTED,
          requestedByUserId: input.userId,
        },
        include: ADVANCE_INCLUDE,
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_advance',
        aggregateId: created.id,
        eventType: HR_EVENT_TYPES.ADVANCE_REQUESTED,
        payloadJson: {
          advanceId: created.id,
          number,
          employeeId: created.employeeId,
          amount: created.amount.toFixed(3),
          installmentsCount: created.installmentsCount,
          firstDueYm: created.firstDueYm,
        },
      });
      return created;
    });
    return serializeAdvance(row);
  }

  private async postDeductionGl(
    tx: Prisma.TransactionClient,
    input: {
      companyId: string;
      bulletinId: string;
      bulletinNumber: string;
      periodYm: string;
      amount: number;
      byAdvance: Map<string, { number: string; amount: number; ids: string[] }>;
    },
  ): Promise<{ id: string; number: string }> {
    const existing = await tx.accJournalEntry.findFirst({
      where: {
        companyId: input.companyId,
        sourceType: 'hr_advance_deduction',
        sourceId: input.bulletinId,
        deletedAt: null,
      },
      select: { id: true, number: true },
    });
    if (existing) return existing;

    const map = await this.glMapping.resolve(input.companyId);
    const [debit, credit, journal] = await Promise.all([
      tx.accAccount.findFirst({
        where: {
          companyId: input.companyId,
          code: map.payroll,
          deletedAt: null,
          active: true,
        },
      }),
      tx.accAccount.findFirst({
        where: {
          companyId: input.companyId,
          code: map.employeeAdvance,
          deletedAt: null,
          active: true,
        },
      }),
      tx.accJournal.findFirst({
        where: {
          companyId: input.companyId,
          code: DEFAULT_GL_CODES.payrollJournal,
          active: true,
          deletedAt: null,
        },
      }),
    ]);
    if (!debit || !credit) {
      throw new AccountingException(
        ACCOUNTING_ERROR_CODES.ACCOUNT_NOT_FOUND,
        `Compte de retenue d'avance introuvable (${!debit ? map.payroll : map.employeeAdvance}). Vérifiez le plan comptable.`,
        HttpStatus.CONFLICT,
      );
    }
    if (!journal) {
      throw new AccountingException(
        ACCOUNTING_ERROR_CODES.JOURNAL_NOT_FOUND,
        'Journal de paie (SAL) introuvable.',
        HttpStatus.CONFLICT,
      );
    }

    const entryDate = lastDayOfYm(input.periodYm);
    const date = new Date(entryDate);
    const period = await tx.accFiscalPeriod.findFirst({
      where: {
        companyId: input.companyId,
        deletedAt: null,
        startDate: { lte: date },
        endDate: { gte: date },
      },
      orderBy: { startDate: 'desc' },
    });
    if (!period) {
      throw new AccountingException(
        ACCOUNTING_ERROR_CODES.PERIOD_NOT_FOUND,
        `Aucune période comptable ouverte pour ${input.periodYm}.`,
        HttpStatus.CONFLICT,
      );
    }

    const description = `Retenue avances sur salaire ${input.bulletinNumber}`;
    const lines: Array<{
      accountId: string;
      debit: number;
      credit: number;
      lineNo: number;
      memo: string;
    }> = [
      {
        accountId: debit.id,
        debit: input.amount,
        credit: 0,
        lineNo: 1,
        memo: description,
      },
    ];
    let lineNo = 2;
    for (const [, group] of input.byAdvance) {
      lines.push({
        accountId: credit.id,
        debit: 0,
        credit: group.amount,
        lineNo: lineNo++,
        memo: `Avance ${group.number}`,
      });
    }

    const entry = await this.accounting.createEntry(
      input.companyId,
      {
        journalId: journal.id,
        periodId: period.id,
        entryDate,
        description,
        sourceType: 'hr_advance_deduction',
        sourceId: input.bulletinId,
        lines,
      },
      tx,
    );
    const posted = await this.accounting.postEntry(
      input.companyId,
      entry.id,
      tx,
    );
    return { id: posted.id, number: posted.number };
  }

  private async findRow(companyId: string, id: string): Promise<AdvanceRow> {
    const row = await this.prisma.hrAdvance.findFirst({
      where: { id, companyId, deletedAt: null },
      include: ADVANCE_INCLUDE,
    });
    if (!row) {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_NOT_FOUND,
        'Advance not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return row;
  }

  private async lockRow(
    tx: Prisma.TransactionClient,
    companyId: string,
    id: string,
  ) {
    await tx.$queryRaw(Prisma.sql`
      SELECT id FROM hr_advance
      WHERE id = ${id}::uuid AND company_id = ${companyId}::uuid
        AND deleted_at IS NULL
      FOR UPDATE
    `);
    const row = await tx.hrAdvance.findFirst({
      where: { id, companyId, deletedAt: null },
    });
    if (!row) {
      throw new HrException(
        HR_ERROR_CODES.ADVANCE_NOT_FOUND,
        'Advance not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return row;
  }
}

function groupByAdvance(
  chosen: Array<{
    row: {
      id: string;
      advanceId: string;
      advance: { number: string };
    };
    amount: number;
  }>,
): Map<string, { number: string; amount: number; ids: string[] }> {
  const map = new Map<
    string,
    { number: string; amount: number; ids: string[] }
  >();
  for (const entry of chosen) {
    const current = map.get(entry.row.advanceId) ?? {
      number: entry.row.advance.number,
      amount: 0,
      ids: [],
    };
    current.amount = round3(current.amount + entry.amount);
    current.ids.push(entry.row.id);
    map.set(entry.row.advanceId, current);
  }
  return map;
}

function serializeAdvance(row: AdvanceRow): HrAdvanceDto {
  const installments = row.installments.map((line) => ({
    id: line.id,
    seq: line.seq,
    dueYm: line.dueYm,
    amount: line.amount.toFixed(3),
    status: line.status,
    bulletinId: line.bulletinId,
    deductedAt: line.deductedAt ? line.deductedAt.toISOString() : null,
  }));
  const deducted = round3(
    row.installments
      .filter((line) => line.status === HrAdvanceInstallmentStatus.DEDUCTED)
      .reduce((sum, line) => sum + Number(line.amount), 0),
  );
  return {
    id: row.id,
    number: row.number,
    employeeId: row.employeeId,
    employeeName: row.employee.displayName,
    employeeMatricule: row.employee.matricule,
    amount: row.amount.toFixed(3),
    currency: row.currency,
    installmentsCount: row.installmentsCount,
    firstDueYm: row.firstDueYm,
    reason: row.reason,
    notes: row.notes,
    status: row.status,
    decidedAt: row.decidedAt ? row.decidedAt.toISOString() : null,
    decisionNote: row.decisionNote,
    disbursedAt: row.disbursedAt ? row.disbursedAt.toISOString() : null,
    disbursementMethod: row.disbursementMethod,
    cshDisbursementId: row.cshDisbursementId,
    finPaymentId: row.finPaymentId,
    disbursementGlEntryId: row.disbursementGlEntryId,
    remaining: round3(Math.max(0, Number(row.amount) - deducted)).toFixed(3),
    deducted: deducted.toFixed(3),
    installments,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
