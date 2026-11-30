import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { AccEntryStatus, Prisma } from '@prisma/client';
import {
  ACCOUNTING_ERROR_CODES,
  DEFAULT_GL_CODES,
} from '../accounting/accounting.constants';
import { AccountingException } from '../accounting/accounting.exception';
import { AccountingGlMappingResolver } from '../accounting/accounting-gl-mapping.resolver';
import { AccountingService } from '../accounting/accounting.service';
import { PrismaService } from '../prisma/prisma.service';
import { round3 } from '../tax/tax.service';
import { currentPeriodYm, normalizePeriodYm } from './cnss-calc';
import { lastDayOfYm } from './hr-advance.service';
import { HR_ERROR_CODES } from './hr.constants';
import { HrException } from './hr.exception';

export const PAYROLL_GL_SOURCE = 'hr_bulletin';

export type PayrollPostBulletinResult = {
  outcome: 'posted' | 'existing';
  bulletinId: string;
  bulletinNumber: string;
  entryId: string;
  entryNumber: string;
};

export type PayrollPostPeriodResultDto = {
  periodYm: string;
  posted: PayrollPostBulletinResult[];
  existing: PayrollPostBulletinResult[];
  failed: Array<{
    bulletinId: string;
    bulletinNumber: string;
    code: string;
    message: string;
  }>;
};

export type PayrollPostingStatusDto = {
  periodYm: string;
  items: Array<{
    bulletinId: string;
    bulletinNumber: string;
    entryId: string;
    entryNumber: string;
  }>;
};

/**
 * P3 — Écritures comptables de paie (journal SAL).
 * Dr 641 (brut) + Dr 645 (CNSS patronale)
 * Cr 421 (net dû) + Cr 431 (CNSS salarié + patronale) + Cr 447 (IRPP).
 * La retenue d'avance est déjà comptabilisée séparément (Dr 421 / Cr 425).
 */
@Injectable()
export class PayrollGlPostingService {
  private readonly logger = new Logger(PayrollGlPostingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingService,
    private readonly glMapping: AccountingGlMappingResolver,
  ) {}

  async postBulletin(
    companyId: string,
    bulletinId: string,
  ): Promise<PayrollPostBulletinResult> {
    return this.prisma.$transaction((tx) =>
      this.postOne(tx, companyId, bulletinId),
    );
  }

  async postPeriod(
    companyId: string,
    periodYmRaw?: string,
  ): Promise<PayrollPostPeriodResultDto> {
    const periodYm = this.requirePeriod(periodYmRaw);
    const bulletins = await this.prisma.hrBulletin.findMany({
      where: { companyId, periodYm, deletedAt: null },
      select: { id: true, number: true },
      orderBy: { number: 'asc' },
    });
    const out: PayrollPostPeriodResultDto = {
      periodYm,
      posted: [],
      existing: [],
      failed: [],
    };
    for (const bulletin of bulletins) {
      try {
        const result = await this.postBulletin(companyId, bulletin.id);
        if (result.outcome === 'posted') out.posted.push(result);
        else out.existing.push(result);
      } catch (error) {
        const code =
          error instanceof HrException || error instanceof AccountingException
            ? error.code
            : 'PAYROLL.GL_POST_FAILED';
        const message =
          error instanceof Error
            ? error.message
            : 'Comptabilisation impossible.';
        this.logger.warn(
          `Payroll GL post failed for ${bulletin.number}: ${code} ${message}`,
        );
        out.failed.push({
          bulletinId: bulletin.id,
          bulletinNumber: bulletin.number,
          code,
          message,
        });
      }
    }
    return out;
  }

  async postingStatus(
    companyId: string,
    periodYmRaw?: string,
  ): Promise<PayrollPostingStatusDto> {
    const periodYm = this.requirePeriod(periodYmRaw);
    const bulletins = await this.prisma.hrBulletin.findMany({
      where: { companyId, periodYm, deletedAt: null },
      select: { id: true, number: true },
    });
    if (bulletins.length === 0) return { periodYm, items: [] };
    const entries = await this.prisma.accJournalEntry.findMany({
      where: {
        companyId,
        sourceType: PAYROLL_GL_SOURCE,
        sourceId: { in: bulletins.map((b) => b.id) },
        status: AccEntryStatus.POSTED,
        deletedAt: null,
      },
      select: { id: true, number: true, sourceId: true },
    });
    const byBulletin = new Map(entries.map((e) => [e.sourceId, e]));
    return {
      periodYm,
      items: bulletins
        .filter((b) => byBulletin.has(b.id))
        .map((b) => {
          const entry = byBulletin.get(b.id)!;
          return {
            bulletinId: b.id,
            bulletinNumber: b.number,
            entryId: entry.id,
            entryNumber: entry.number,
          };
        }),
    };
  }

  private async postOne(
    tx: Prisma.TransactionClient,
    companyId: string,
    bulletinId: string,
  ): Promise<PayrollPostBulletinResult> {
    const bulletin = await tx.hrBulletin.findFirst({
      where: { id: bulletinId, companyId, deletedAt: null },
      include: { employee: { select: { displayName: true } } },
    });
    if (!bulletin) {
      throw new HrException(
        HR_ERROR_CODES.BULLETIN_NOT_FOUND,
        'Bulletin introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }

    const existing = await this.findPosted(tx, companyId, bulletin.id);
    if (existing) {
      return {
        outcome: 'existing',
        bulletinId: bulletin.id,
        bulletinNumber: bulletin.number,
        entryId: existing.id,
        entryNumber: existing.number,
      };
    }

    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtextextended(${`payroll-gl:${companyId}:${bulletin.id}`}, 0))`;
    const locked = await this.findPosted(tx, companyId, bulletin.id);
    if (locked) {
      return {
        outcome: 'existing',
        bulletinId: bulletin.id,
        bulletinNumber: bulletin.number,
        entryId: locked.id,
        entryNumber: locked.number,
      };
    }

    const map = await this.glMapping.resolve(companyId);
    const [expense, employerCharges, payroll, social, tax, journal] =
      await Promise.all([
        this.account(tx, companyId, map.payrollExpense),
        this.account(tx, companyId, map.payrollEmployerCharges),
        this.account(tx, companyId, map.payroll),
        this.account(tx, companyId, map.payrollSocial),
        this.account(tx, companyId, map.payrollTax),
        tx.accJournal.findFirst({
          where: {
            companyId,
            code: DEFAULT_GL_CODES.payrollJournal,
            active: true,
            deletedAt: null,
          },
        }),
      ]);
    const missing = [
      !expense ? map.payrollExpense : null,
      !employerCharges ? map.payrollEmployerCharges : null,
      !payroll ? map.payroll : null,
      !social ? map.payrollSocial : null,
      !tax ? map.payrollTax : null,
    ].filter((code): code is string => code !== null);
    if (missing.length > 0) {
      throw new AccountingException(
        ACCOUNTING_ERROR_CODES.ACCOUNT_NOT_FOUND,
        `Comptes de paie introuvables (${missing.join(', ')}). Vérifiez le plan comptable et les mappings GL.`,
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

    const entryDate = lastDayOfYm(bulletin.periodYm);
    const date = new Date(entryDate);
    const period = await tx.accFiscalPeriod.findFirst({
      where: {
        companyId,
        deletedAt: null,
        startDate: { lte: date },
        endDate: { gte: date },
      },
      orderBy: { startDate: 'desc' },
    });
    if (!period) {
      throw new AccountingException(
        ACCOUNTING_ERROR_CODES.PERIOD_NOT_FOUND,
        `Aucune période comptable ouverte pour ${bulletin.periodYm}.`,
        HttpStatus.CONFLICT,
      );
    }

    const wageBase = Number(bulletin.wageBase);
    const cnssEmployee = Number(bulletin.cnssEmployeeAmount);
    const cnssEmployer = Number(bulletin.cnssEmployerAmount);
    const irpp = Number(bulletin.irppMonthly);
    const netPay = Number(bulletin.netPay);

    const description = `Paie ${bulletin.number} — ${bulletin.employee.displayName}`;
    const lines: Array<{
      accountId: string;
      debit: number;
      credit: number;
      lineNo: number;
      memo: string;
    }> = [];
    let lineNo = 1;
    if (wageBase > 0) {
      lines.push({
        accountId: expense!.id,
        debit: wageBase,
        credit: 0,
        lineNo: lineNo++,
        memo: 'Salaires bruts',
      });
    }
    if (cnssEmployer > 0) {
      lines.push({
        accountId: employerCharges!.id,
        debit: cnssEmployer,
        credit: 0,
        lineNo: lineNo++,
        memo: 'Charges patronales CNSS',
      });
    }
    if (netPay > 0) {
      lines.push({
        accountId: payroll!.id,
        debit: 0,
        credit: netPay,
        lineNo: lineNo++,
        memo: 'Net à payer',
      });
    }
    if (cnssEmployee + cnssEmployer > 0) {
      lines.push({
        accountId: social!.id,
        debit: 0,
        credit: round3(cnssEmployee + cnssEmployer),
        lineNo: lineNo++,
        memo: 'CNSS à payer',
      });
    }
    if (irpp > 0) {
      lines.push({
        accountId: tax!.id,
        debit: 0,
        credit: irpp,
        lineNo: lineNo++,
        memo: 'IRPP à payer',
      });
    }

    const entry = await this.accounting.createEntry(
      companyId,
      {
        journalId: journal.id,
        periodId: period.id,
        entryDate,
        description,
        sourceType: PAYROLL_GL_SOURCE,
        sourceId: bulletin.id,
        lines,
      },
      tx,
    );
    const posted = await this.accounting.postEntry(companyId, entry.id, tx);
    return {
      outcome: 'posted',
      bulletinId: bulletin.id,
      bulletinNumber: bulletin.number,
      entryId: posted.id,
      entryNumber: posted.number,
    };
  }

  private findPosted(
    tx: Prisma.TransactionClient,
    companyId: string,
    bulletinId: string,
  ): Promise<{ id: string; number: string } | null> {
    return tx.accJournalEntry.findFirst({
      where: {
        companyId,
        sourceType: PAYROLL_GL_SOURCE,
        sourceId: bulletinId,
        deletedAt: null,
      },
      select: { id: true, number: true },
    });
  }

  private account(
    tx: Prisma.TransactionClient,
    companyId: string,
    code: string,
  ) {
    return tx.accAccount.findFirst({
      where: { companyId, code, active: true, deletedAt: null },
      select: { id: true },
    });
  }

  private requirePeriod(periodYmRaw?: string): string {
    const normalized = periodYmRaw ? normalizePeriodYm(periodYmRaw) : null;
    if (periodYmRaw && !normalized) {
      throw new HrException(
        HR_ERROR_CODES.BULLETIN_INVALID_PERIOD,
        'periodYm must be YYYY-MM.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return normalized ?? currentPeriodYm();
  }
}
