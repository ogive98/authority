import {
  ConflictException,
  HttpStatus,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { AccEntryStatus, AccPeriodStatus, Prisma } from '@prisma/client';
import {
  assertInvoiceWeighed,
  invoiceIdFromAccountingSource,
} from '../common/invoice-weighing';
import { PrismaService } from '../prisma/prisma.service';
import { AccountingService } from './accounting.service';
import { AccountingGlMappingResolver } from './accounting-gl-mapping.resolver';
import { ACCOUNTING_ERROR_CODES } from './accounting.constants';
import { AccountingException } from './accounting.exception';

export type FinanceGlPostResult =
  | { outcome: 'posted'; entryId: string; number: string }
  | { outcome: 'existing'; entryId: string; number: string }
  | { outcome: 'skipped'; reason: string };

/**
 * Deterministic Finance → GL posting (amounts as-recorded, no tax invention).
 * Idempotent on sourceType + sourceId. CoA codes from company prefs (D179).
 */
@Injectable()
export class FinanceGlPostingService {
  private readonly logger = new Logger(FinanceGlPostingService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly accounting: AccountingService,
    private readonly glMapping: AccountingGlMappingResolver,
  ) {}

  /** Invoice issued → Dr Clients TTC / Cr Ventes HT [/ Cr TVA as-recorded]. */
  async postInvoiceIssued(
    companyId: string,
    input: {
      sourceId: string;
      invoiceId: string;
      /** TTC — always required for AR. */
      amount: number;
      amountHt?: number;
      amountTax?: number;
      /** FODEC as-recorded — own GL line only when Prefs CoA filled (D336). */
      amountFodec?: number;
      /** Timbre as-recorded — own GL line only when Prefs CoA filled (D336). */
      amountTimbre?: number;
      entryDate: string;
      description?: string;
    },
  ): Promise<FinanceGlPostResult> {
    await assertInvoiceWeighed(this.prisma, companyId, input.invoiceId);
    const amountTtc = round3(input.amount);
    if (amountTtc <= 0) {
      return { outcome: 'skipped', reason: 'non-positive amount' };
    }

    const existing = await this.findBySource(
      companyId,
      'fin_invoice',
      input.sourceId,
    );
    if (existing) {
      await this.syncOrderAccounted(companyId, input.invoiceId, new Date());
      return {
        outcome: 'existing',
        entryId: existing.id,
        number: existing.number,
      };
    }

    const map = await this.glMapping.resolve(companyId);
    const tax = round3(input.amountTax ?? 0);
    const fodec = round3(input.amountFodec ?? 0);
    const timbre = round3(input.amountTimbre ?? 0);
    const ht =
      input.amountHt != null
        ? round3(input.amountHt)
        : round3(amountTtc - tax - fodec - timbre);

    // D336 — FODEC/timbre without a Prefs CoA code ride the VAT line.
    const fodecOnOwn = fodec > 0 && !!map.fodec;
    const timbreOnOwn = timbre > 0 && !!map.timbre;
    const mergedVat =
      tax + (fodecOnOwn ? 0 : fodec) + (timbreOnOwn ? 0 : timbre);

    // Split as soon as any tax component exists — FODEC/timbre can be
    // non-zero when VAT is zero and must not be buried in revenue.
    const useVatSplit =
      tax + fodec + timbre > 0 &&
      Math.abs(round3(ht + tax + fodec + timbre) - amountTtc) < 0.002;

    if (useVatSplit) {
      const codes = [map.ar, map.revenue];
      if (mergedVat > 0) codes.push(map.vat);
      if (fodecOnOwn) codes.push(map.fodec);
      if (timbreOnOwn) codes.push(map.timbre);
      const accounts = await this.resolveAccounts(companyId, codes);
      if (!accounts) {
        return {
          outcome: 'skipped',
          reason: `missing CoA ${codes.join('/')}`,
        };
      }
      const lines: {
        accountId: string;
        debit: number;
        credit: number;
        lineNo: number;
        memo?: string;
      }[] = [
        {
          accountId: accounts[map.ar],
          debit: amountTtc,
          credit: 0,
          lineNo: 1,
          memo: 'AR TTC',
        },
        {
          accountId: accounts[map.revenue],
          debit: 0,
          credit: ht,
          lineNo: 2,
          memo: 'Revenue HT',
        },
      ];
      if (mergedVat > 0) {
        lines.push({
          accountId: accounts[map.vat],
          debit: 0,
          credit: mergedVat,
          lineNo: lines.length + 1,
          memo: 'VAT as-recorded',
        });
      }
      if (fodecOnOwn) {
        lines.push({
          accountId: accounts[map.fodec],
          debit: 0,
          credit: fodec,
          lineNo: lines.length + 1,
          memo: 'FODEC as-recorded',
        });
      }
      if (timbreOnOwn) {
        lines.push({
          accountId: accounts[map.timbre],
          debit: 0,
          credit: timbre,
          lineNo: lines.length + 1,
          memo: 'Timbre as-recorded',
        });
      }
      const result = await this.createAndPost(companyId, {
        sourceType: 'fin_invoice',
        sourceId: input.sourceId,
        entryDate: input.entryDate,
        description: `invoice:${input.invoiceId}`,
        journalCode: map.salesJournal,
        lines,
      });
      if (result.outcome !== 'skipped') {
        await this.syncOrderAccounted(companyId, input.invoiceId, new Date());
      }
      return result;
    }

    const accounts = await this.resolveAccounts(companyId, [
      map.ar,
      map.revenue,
    ]);
    if (!accounts) {
      return {
        outcome: 'skipped',
        reason: `missing CoA ${map.ar}/${map.revenue}`,
      };
    }

    const result = await this.createAndPost(companyId, {
      sourceType: 'fin_invoice',
      sourceId: input.sourceId,
      entryDate: input.entryDate,
      description: `invoice:${input.invoiceId}`,
      journalCode: map.salesJournal,
      lines: [
        {
          accountId: accounts[map.ar],
          debit: amountTtc,
          credit: 0,
          lineNo: 1,
          memo: 'AR',
        },
        {
          accountId: accounts[map.revenue],
          debit: 0,
          credit: amountTtc,
          lineNo: 2,
          memo: 'Revenue',
        },
      ],
    });
    if (result.outcome !== 'skipped') {
      await this.syncOrderAccounted(companyId, input.invoiceId, new Date());
    }
    return result;
  }

  /** Credit note issued → Cr Clients TTC / Dr Ventes HT [/ Dr TVA] (inverse of invoice). */
  async postCreditNoteIssued(
    companyId: string,
    input: {
      sourceId: string;
      creditNoteId: string;
      /** TTC — always required for AR credit. */
      amount: number;
      amountHt?: number;
      amountTax?: number;
      /** FODEC as-recorded — own GL line only when Prefs CoA filled (D336 parity). */
      amountFodec?: number;
      /** Timbre as-recorded — own GL line only when Prefs CoA filled (D336 parity). */
      amountTimbre?: number;
      entryDate: string;
      description?: string;
    },
  ): Promise<FinanceGlPostResult> {
    const amountTtc = round3(input.amount);
    if (amountTtc <= 0) {
      return { outcome: 'skipped', reason: 'non-positive amount' };
    }

    const existing = await this.findBySource(
      companyId,
      'fin_credit_note',
      input.sourceId,
    );
    if (existing) {
      return {
        outcome: 'existing',
        entryId: existing.id,
        number: existing.number,
      };
    }

    const map = await this.glMapping.resolve(companyId);
    const tax = round3(input.amountTax ?? 0);
    const fodec = round3(input.amountFodec ?? 0);
    const timbre = round3(input.amountTimbre ?? 0);
    const ht =
      input.amountHt != null
        ? round3(input.amountHt)
        : round3(amountTtc - tax - fodec - timbre);

    // Same D336 rules as the invoice: FODEC/timbre without a Prefs CoA
    // code ride the VAT line, never revenue.
    const fodecOnOwn = fodec > 0 && !!map.fodec;
    const timbreOnOwn = timbre > 0 && !!map.timbre;
    const mergedVat =
      tax + (fodecOnOwn ? 0 : fodec) + (timbreOnOwn ? 0 : timbre);

    const useVatSplit =
      tax + fodec + timbre > 0 &&
      Math.abs(round3(ht + tax + fodec + timbre) - amountTtc) < 0.002;

    if (useVatSplit) {
      const codes = [map.ar, map.revenue];
      if (mergedVat > 0) codes.push(map.vat);
      if (fodecOnOwn) codes.push(map.fodec);
      if (timbreOnOwn) codes.push(map.timbre);
      const accounts = await this.resolveAccounts(companyId, codes);
      if (!accounts) {
        return {
          outcome: 'skipped',
          reason: `missing CoA ${codes.join('/')}`,
        };
      }
      const lines: {
        accountId: string;
        debit: number;
        credit: number;
        lineNo: number;
        memo?: string;
      }[] = [
        {
          accountId: accounts[map.ar],
          debit: 0,
          credit: amountTtc,
          lineNo: 1,
          memo: 'AR credit TTC',
        },
        {
          accountId: accounts[map.revenue],
          debit: ht,
          credit: 0,
          lineNo: 2,
          memo: 'Revenue reverse HT',
        },
      ];
      if (mergedVat > 0) {
        lines.push({
          accountId: accounts[map.vat],
          debit: mergedVat,
          credit: 0,
          lineNo: lines.length + 1,
          memo: 'VAT reverse as-recorded',
        });
      }
      if (fodecOnOwn) {
        lines.push({
          accountId: accounts[map.fodec],
          debit: fodec,
          credit: 0,
          lineNo: lines.length + 1,
          memo: 'FODEC reverse as-recorded',
        });
      }
      if (timbreOnOwn) {
        lines.push({
          accountId: accounts[map.timbre],
          debit: timbre,
          credit: 0,
          lineNo: lines.length + 1,
          memo: 'Timbre reverse as-recorded',
        });
      }
      return this.createAndPost(companyId, {
        sourceType: 'fin_credit_note',
        sourceId: input.sourceId,
        entryDate: input.entryDate,
        description: input.description ?? `credit_note:${input.creditNoteId}`,
        journalCode: map.salesJournal,
        lines,
      });
    }

    const accounts = await this.resolveAccounts(companyId, [
      map.ar,
      map.revenue,
    ]);
    if (!accounts) {
      return {
        outcome: 'skipped',
        reason: `missing CoA ${map.ar}/${map.revenue}`,
      };
    }

    return this.createAndPost(companyId, {
      sourceType: 'fin_credit_note',
      sourceId: input.sourceId,
      entryDate: input.entryDate,
      description: input.description ?? `credit_note:${input.creditNoteId}`,
      journalCode: map.salesJournal,
      lines: [
        {
          accountId: accounts[map.ar],
          debit: 0,
          credit: amountTtc,
          lineNo: 1,
          memo: 'AR credit',
        },
        {
          accountId: accounts[map.revenue],
          debit: amountTtc,
          credit: 0,
          lineNo: 2,
          memo: 'Revenue reverse',
        },
      ],
    });
  }

  /**
   * Décomptabilisation facture — reverse all POSTED fin_invoice GL rows for invoice.
   * Idempotent on reverseSourceId.
   */
  async reverseInvoiceIssued(
    companyId: string,
    input: { invoiceId: string; reverseSourceId: string },
  ): Promise<FinanceGlPostResult> {
    const already = await this.findBySource(
      companyId,
      'fin_invoice_deaccount',
      input.reverseSourceId,
    );
    if (already) {
      await this.syncOrderAccounted(companyId, input.invoiceId, null);
      return {
        outcome: 'existing',
        entryId: already.id,
        number: already.number,
      };
    }

    const marker = `invoice:${input.invoiceId}`;
    const targets = await this.prisma.accJournalEntry.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: AccEntryStatus.POSTED,
        sourceType: 'fin_invoice',
        OR: [
          { description: marker },
          { description: { startsWith: `${marker}` } },
        ],
      },
      orderBy: { createdAt: 'asc' },
    });

    if (targets.length === 0) {
      return { outcome: 'skipped', reason: 'no posted invoice GL to reverse' };
    }

    let last: { id: string; number: string } = {
      id: targets[0].id,
      number: targets[0].number,
    };
    for (const entry of targets) {
      try {
        const reversed = await this.accounting.reverseEntry(
          companyId,
          entry.id,
        );
        last = { id: reversed.id, number: reversed.number };
      } catch (error) {
        this.logger.warn(
          `GL deaccount failed for ${entry.number}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        return { outcome: 'skipped', reason: 'reverse failed' };
      }
    }

    await this.prisma.accJournalEntry.update({
      where: { id: last.id },
      data: {
        sourceType: 'fin_invoice_deaccount',
        sourceId: input.reverseSourceId,
      },
    });
    await this.syncOrderAccounted(companyId, input.invoiceId, null);

    return {
      outcome: 'posted',
      entryId: last.id,
      number: last.number,
    };
  }

  /**
   * Payment receipt → Dr Caisse/Banque / Cr Clients (mapped codes).
   * CASH uses `accounting.gl.cash` + `cash_journal` (D328); other methods keep
   * the bank seat. Idempotent per payment (sourceType `fin_payment`).
   */
  async postPaymentAllocated(
    companyId: string,
    input: {
      /** Deprecated — idempotency is now keyed by `paymentId`. */
      sourceId?: string;
      paymentId: string;
      amount: number;
      entryDate: string;
      method?: string | null;
    },
  ): Promise<FinanceGlPostResult> {
    const amount = round3(input.amount);
    if (amount <= 0) {
      return { outcome: 'skipped', reason: 'non-positive amount' };
    }

    const existing = await this.findBySource(
      companyId,
      'fin_payment',
      input.paymentId,
    );
    if (existing) {
      return {
        outcome: 'existing',
        entryId: existing.id,
        number: existing.number,
      };
    }

    const map = await this.glMapping.resolve(companyId);
    const isCash = input.method === 'CASH';
    const debitCode = isCash ? map.cash : map.bank;
    const journalCode = isCash ? map.cashJournal : map.bankJournal;
    const accounts = await this.resolveAccounts(companyId, [debitCode, map.ar]);
    if (!accounts) {
      return {
        outcome: 'skipped',
        reason: `missing CoA ${debitCode}/${map.ar}`,
      };
    }

    return this.createAndPost(companyId, {
      sourceType: 'fin_payment',
      sourceId: input.paymentId,
      entryDate: input.entryDate,
      description: `payment:${input.paymentId}`,
      journalCode,
      lines: [
        {
          accountId: accounts[debitCode],
          debit: amount,
          credit: 0,
          lineNo: 1,
          memo: isCash ? 'Cash' : 'Bank',
        },
        {
          accountId: accounts[map.ar],
          debit: 0,
          credit: amount,
          lineNo: 2,
          memo: 'AR settle',
        },
      ],
    });
  }

  /**
   * Explicit bank fee (D193) — Dr Frais bancaires / Cr Banque.
   * Requires Prefs `accounting.gl.bank_fee` (empty = skip). Journal = bank_journal.
   */
  async postBankFee(
    companyId: string,
    input: {
      sourceId: string;
      statementLineId: string;
      amount: number;
      entryDate: string;
    },
  ): Promise<FinanceGlPostResult> {
    const amount = round3(Math.abs(input.amount));
    if (amount <= 0) {
      return { outcome: 'skipped', reason: 'non-positive amount' };
    }

    const existing = await this.findBySource(
      companyId,
      'fin_bank_fee',
      input.sourceId,
    );
    if (existing) {
      return {
        outcome: 'existing',
        entryId: existing.id,
        number: existing.number,
      };
    }

    const map = await this.glMapping.resolve(companyId);
    if (!map.bankFee.trim()) {
      return {
        outcome: 'skipped',
        reason: 'accounting.gl.bank_fee not configured',
      };
    }
    const accounts = await this.resolveAccounts(companyId, [
      map.bankFee,
      map.bank,
    ]);
    if (!accounts) {
      return {
        outcome: 'skipped',
        reason: `missing CoA ${map.bankFee}/${map.bank}`,
      };
    }

    return this.createAndPost(companyId, {
      sourceType: 'fin_bank_fee',
      sourceId: input.sourceId,
      entryDate: input.entryDate,
      description: `bank_fee:${input.statementLineId}`,
      journalCode: map.bankJournal,
      lines: [
        {
          accountId: accounts[map.bankFee],
          debit: amount,
          credit: 0,
          lineNo: 1,
          memo: 'Bank fee',
        },
        {
          accountId: accounts[map.bank],
          debit: 0,
          credit: amount,
          lineNo: 2,
          memo: 'Bank',
        },
      ],
    });
  }

  /**
   * AP bill posted (D273/D276) — Dr Charges / Cr Fournisseurs (TTC as-recorded).
   * If amountTax > 0 and Prefs `accounting.gl.vat_input` mapped:
   * Dr expense HT / Dr VAT input / Cr AP TTC. Never invent input-VAT CoA.
   */
  async postApBillPosted(
    companyId: string,
    input: {
      sourceId: string;
      billId: string;
      amount: number;
      entryDate: string;
      description?: string;
      amountHt?: number;
      amountTax?: number;
    },
  ): Promise<FinanceGlPostResult> {
    const amount = round3(input.amount);
    if (amount <= 0) {
      return { outcome: 'skipped', reason: 'non-positive amount' };
    }

    const existing = await this.findBySource(
      companyId,
      'fin_ap_bill',
      input.sourceId,
    );
    if (existing) {
      return {
        outcome: 'existing',
        entryId: existing.id,
        number: existing.number,
      };
    }

    const map = await this.glMapping.resolve(companyId);
    const tax = round3(input.amountTax ?? 0);
    const ht = round3(input.amountHt ?? 0);
    const vatCode = map.vatInput.trim();
    const splitVat = tax > 0 && ht > 0 && vatCode.length > 0;

    const accounts = await this.resolveAccounts(
      companyId,
      splitVat ? [map.expense, map.ap, vatCode] : [map.expense, map.ap],
    );
    if (!accounts) {
      if (splitVat) {
        const fallback = await this.resolveAccounts(companyId, [
          map.expense,
          map.ap,
        ]);
        if (!fallback) {
          return {
            outcome: 'skipped',
            reason: `missing CoA ${map.expense}/${map.ap}`,
          };
        }
        return this.postApBillTwoLine(companyId, input, amount, map, fallback);
      }
      return {
        outcome: 'skipped',
        reason: `missing CoA ${map.expense}/${map.ap}`,
      };
    }

    if (splitVat) {
      return this.createAndPost(companyId, {
        sourceType: 'fin_ap_bill',
        sourceId: input.sourceId,
        entryDate: input.entryDate,
        description: input.description ?? `ap_bill:${input.billId}`,
        journalCode: map.purchasesJournal,
        lines: [
          {
            accountId: accounts[map.expense],
            debit: ht,
            credit: 0,
            lineNo: 1,
            memo: 'AP expense HT',
          },
          {
            accountId: accounts[vatCode],
            debit: tax,
            credit: 0,
            lineNo: 2,
            memo: 'VAT deductible',
          },
          {
            accountId: accounts[map.ap],
            debit: 0,
            credit: amount,
            lineNo: 3,
            memo: 'AP liability TTC',
          },
        ],
      });
    }

    return this.postApBillTwoLine(companyId, input, amount, map, accounts);
  }

  private postApBillTwoLine(
    companyId: string,
    input: {
      sourceId: string;
      billId: string;
      entryDate: string;
      description?: string;
    },
    amount: number,
    map: { expense: string; ap: string; purchasesJournal: string },
    accounts: Record<string, string>,
  ): Promise<FinanceGlPostResult> {
    return this.createAndPost(companyId, {
      sourceType: 'fin_ap_bill',
      sourceId: input.sourceId,
      entryDate: input.entryDate,
      description: input.description ?? `ap_bill:${input.billId}`,
      journalCode: map.purchasesJournal,
      lines: [
        {
          accountId: accounts[map.expense],
          debit: amount,
          credit: 0,
          lineNo: 1,
          memo: 'AP expense',
        },
        {
          accountId: accounts[map.ap],
          debit: 0,
          credit: amount,
          lineNo: 2,
          memo: 'AP liability',
        },
      ],
    });
  }

  /**
   * AP bill cancelled — reverse POSTED fin_ap_bill GL rows (D273).
   * Idempotent on reverseSourceId.
   */
  async reverseApBillPosted(
    companyId: string,
    input: { billId: string; reverseSourceId: string },
  ): Promise<FinanceGlPostResult> {
    const already = await this.findBySource(
      companyId,
      'fin_ap_bill_cancel',
      input.reverseSourceId,
    );
    if (already) {
      return {
        outcome: 'existing',
        entryId: already.id,
        number: already.number,
      };
    }

    const marker = `ap_bill:${input.billId}`;
    const targets = await this.prisma.accJournalEntry.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: AccEntryStatus.POSTED,
        sourceType: 'fin_ap_bill',
        OR: [
          { description: marker },
          { description: { startsWith: `${marker}` } },
        ],
      },
      orderBy: { createdAt: 'asc' },
    });

    if (targets.length === 0) {
      return { outcome: 'skipped', reason: 'no posted AP bill GL to reverse' };
    }

    let last: { id: string; number: string } = {
      id: targets[0].id,
      number: targets[0].number,
    };
    for (const entry of targets) {
      try {
        const reversed = await this.accounting.reverseEntry(
          companyId,
          entry.id,
        );
        last = { id: reversed.id, number: reversed.number };
      } catch (error) {
        this.logger.warn(
          `GL AP bill reverse failed for ${entry.number}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        return { outcome: 'skipped', reason: 'reverse failed' };
      }
    }

    await this.prisma.accJournalEntry.update({
      where: { id: last.id },
      data: {
        sourceType: 'fin_ap_bill_cancel',
        sourceId: input.reverseSourceId,
      },
    });

    return {
      outcome: 'posted',
      entryId: last.id,
      number: last.number,
    };
  }

  /**
   * AP payment posted (D273/D275) — Dr Fournisseurs / Cr Banque (net).
   * RAS withheld requires Prefs `accounting.gl.ras` mapped to an active CoA:
   * Dr AP (gross) / Cr Banque (net) / Cr RAS (withheld). No two-line fallback.
   * Disbursements reuse this seat with `accountKind` (payroll 421 / expense 601
   * / advance 409) and `method` (CASH → Cr Caisse + journal CAI).
   */
  async postApPaymentPosted(
    companyId: string,
    input: {
      sourceId: string;
      apPaymentId: string;
      amount: number;
      entryDate: string;
      amountRas?: number;
      rasApplied?: boolean;
      /** CASH → Cr `accounting.gl.cash` + cash journal; otherwise bank. */
      method?: string | null;
      /** Debit seat; default AP (401). */
      accountKind?:
        'ap' | 'payroll' | 'expense' | 'advance' | 'employee_advance';
    },
  ): Promise<FinanceGlPostResult> {
    const recordedRas = input.amountRas ?? 0;
    const amount = round3(input.amount);
    const rasAmount = round3(recordedRas);
    const gross = round3(amount + rasAmount);
    if (
      !Number.isFinite(input.amount) ||
      !Number.isFinite(recordedRas) ||
      !Number.isFinite(amount) ||
      !Number.isFinite(rasAmount) ||
      !Number.isFinite(gross)
    ) {
      return { outcome: 'skipped', reason: 'non-finite amount' };
    }
    if (amount <= 0) {
      return { outcome: 'skipped', reason: 'non-positive amount' };
    }
    if (recordedRas < 0) {
      return { outcome: 'skipped', reason: 'negative RAS amount' };
    }
    if (input.rasApplied === true ? rasAmount <= 0 : recordedRas !== 0) {
      return { outcome: 'skipped', reason: 'inconsistent RAS amount' };
    }

    const existing = await this.findBySource(
      companyId,
      'fin_ap_payment',
      input.sourceId,
    );
    if (existing) {
      return {
        outcome: 'existing',
        entryId: existing.id,
        number: existing.number,
      };
    }

    const map = await this.glMapping.resolve(companyId);
    const kind = input.accountKind ?? 'ap';
    const isCash = input.method === 'CASH';
    const debitCode =
      kind === 'payroll'
        ? map.payroll
        : kind === 'expense'
          ? map.expense
          : kind === 'employee_advance'
            ? map.employeeAdvance
            : kind === 'advance'
              ? map.advance
              : map.ap;
    const creditCode = isCash ? map.cash : map.bank;
    const journalCode = isCash ? map.cashJournal : map.bankJournal;
    const debitMemo =
      kind === 'payroll'
        ? 'Payroll'
        : kind === 'expense'
          ? 'Expense'
          : kind === 'employee_advance'
            ? 'Advance (employee)'
            : kind === 'advance'
              ? 'Advance'
              : 'AP settle';
    const creditMemo = isCash ? 'Cash' : 'Bank';

    const rasCode = map.ras.trim();
    const splitRas = rasAmount > 0 && kind === 'ap';
    if (splitRas && !rasCode) {
      return {
        outcome: 'skipped',
        reason: 'accounting.gl.ras not configured',
      };
    }

    const codes = splitRas
      ? [debitCode, creditCode, rasCode]
      : [debitCode, creditCode];
    const accounts = await this.resolveAccounts(companyId, codes);
    if (!accounts) {
      return {
        outcome: 'skipped',
        reason: `missing CoA ${codes.join('/')}`,
      };
    }

    if (splitRas) {
      return this.createAndPost(companyId, {
        sourceType: 'fin_ap_payment',
        sourceId: input.sourceId,
        entryDate: input.entryDate,
        description: `ap_payment:${input.apPaymentId}`,
        journalCode,
        lines: [
          {
            accountId: accounts[debitCode],
            debit: gross,
            credit: 0,
            lineNo: 1,
            memo: 'AP settle (gross)',
          },
          {
            accountId: accounts[creditCode],
            debit: 0,
            credit: amount,
            lineNo: 2,
            memo: `${creditMemo} (net)`,
          },
          {
            accountId: accounts[rasCode],
            debit: 0,
            credit: rasAmount,
            lineNo: 3,
            memo: 'RAS withheld',
          },
        ],
      });
    }

    return this.postApPaymentTwoLine(
      companyId,
      input,
      amount,
      { debitCode, creditCode, journalCode, debitMemo, creditMemo },
      accounts,
    );
  }

  private postApPaymentTwoLine(
    companyId: string,
    input: { sourceId: string; apPaymentId: string; entryDate: string },
    amount: number,
    seat: {
      debitCode: string;
      creditCode: string;
      journalCode: string;
      debitMemo: string;
      creditMemo: string;
    },
    accounts: Record<string, string>,
  ): Promise<FinanceGlPostResult> {
    return this.createAndPost(companyId, {
      sourceType: 'fin_ap_payment',
      sourceId: input.sourceId,
      entryDate: input.entryDate,
      description: `ap_payment:${input.apPaymentId}`,
      journalCode: seat.journalCode,
      lines: [
        {
          accountId: accounts[seat.debitCode],
          debit: amount,
          credit: 0,
          lineNo: 1,
          memo: seat.debitMemo,
        },
        {
          accountId: accounts[seat.creditCode],
          debit: 0,
          credit: amount,
          lineNo: 2,
          memo: seat.creditMemo,
        },
      ],
    });
  }

  /** Reverse posted payment allocation GL (instrument reject or payment.reverse). */
  async reversePaymentOnInstrumentReject(
    companyId: string,
    input: {
      paymentId: string;
      rejectSourceId: string;
      /** Idempotency sourceType — default instrument reject. */
      sourceType?: 'fin_instrument_reject' | 'fin_payment_reverse';
    },
  ): Promise<FinanceGlPostResult> {
    const sourceType = input.sourceType ?? 'fin_instrument_reject';
    const already = await this.findBySource(
      companyId,
      sourceType,
      input.rejectSourceId,
    );
    if (already) {
      return {
        outcome: 'existing',
        entryId: already.id,
        number: already.number,
      };
    }

    const marker = `payment:${input.paymentId}`;
    const targets = await this.prisma.accJournalEntry.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: AccEntryStatus.POSTED,
        sourceType: { in: ['fin_payment_alloc', 'fin_payment'] },
        description: marker,
      },
      orderBy: { createdAt: 'asc' },
    });

    if (targets.length === 0) {
      return { outcome: 'skipped', reason: 'no posted payment GL to reverse' };
    }

    let last: { id: string; number: string } = {
      id: targets[0].id,
      number: targets[0].number,
    };
    for (const entry of targets) {
      try {
        const reversed = await this.accounting.reverseEntry(
          companyId,
          entry.id,
        );
        last = { id: reversed.id, number: reversed.number };
      } catch (error) {
        this.logger.warn(
          `GL reverse failed for ${entry.number}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
        return { outcome: 'skipped', reason: 'reverse failed' };
      }
    }

    await this.prisma.accJournalEntry.update({
      where: { id: last.id },
      data: {
        sourceType,
        sourceId: input.rejectSourceId,
      },
    });

    return {
      outcome: 'posted',
      entryId: last.id,
      number: last.number,
    };
  }

  private async findBySource(
    companyId: string,
    sourceType: string,
    sourceId: string,
    tx?: Prisma.TransactionClient,
  ) {
    const existing = await (tx ?? this.prisma).accJournalEntry.findFirst({
      where: {
        companyId,
        sourceType,
        sourceId,
        deletedAt: null,
        status: { in: [AccEntryStatus.POSTED, AccEntryStatus.DRAFT] },
      },
    });
    if (existing && existing.status !== AccEntryStatus.POSTED) {
      throw new AccountingException(
        ACCOUNTING_ERROR_CODES.INVALID_STATUS,
        `Finance GL entry ${existing.number} is ${existing.status}; POSTED required for source ${sourceType}:${sourceId}.`,
        HttpStatus.CONFLICT,
      );
    }
    return existing;
  }

  private async resolveAccounts(
    companyId: string,
    codes: string[],
  ): Promise<Record<string, string> | null> {
    const unique = [...new Set(codes)];
    const rows = await this.prisma.accAccount.findMany({
      where: {
        companyId,
        code: { in: unique },
        deletedAt: null,
        active: true,
      },
    });
    if (rows.length !== unique.length) return null;
    const map: Record<string, string> = {};
    for (const row of rows) map[row.code] = row.id;
    return map;
  }

  private async resolveJournalId(
    companyId: string,
    code: string,
  ): Promise<string | null> {
    const journal = await this.prisma.accJournal.findFirst({
      where: { companyId, code, deletedAt: null, active: true },
    });
    return journal?.id ?? null;
  }

  /**
   * Period for Finance→GL (D198): must cover entryDate and be OPEN.
   * No fallback to another month — closed covering period blocks posting.
   */
  private async resolvePeriodForPost(
    companyId: string,
    entryDate: string,
  ): Promise<{ ok: true; periodId: string } | { ok: false; reason: string }> {
    const d = new Date(`${entryDate}T00:00:00.000Z`);
    const covering = await this.prisma.accFiscalPeriod.findFirst({
      where: {
        companyId,
        deletedAt: null,
        startDate: { lte: d },
        endDate: { gte: d },
      },
    });
    if (!covering) {
      return { ok: false, reason: 'no fiscal period covering entry date' };
    }
    if (covering.status !== AccPeriodStatus.OPEN) {
      return {
        ok: false,
        reason: `ACC.PERIOD_CLOSED: period ${covering.code} is ${covering.status}`,
      };
    }
    return { ok: true, periodId: covering.id };
  }

  /** D343 — miroir du statut GL sur la commande liée (filtre « Comptabilisées »). */
  private async syncOrderAccounted(
    companyId: string,
    invoiceId: string,
    at: Date | null,
  ): Promise<void> {
    const invoice = await this.prisma.finInvoice.findFirst({
      where: { id: invoiceId, companyId },
      select: { salesOrderId: true },
    });
    if (!invoice?.salesOrderId) return;
    await this.prisma.salOrder.updateMany({
      where: { id: invoice.salesOrderId, companyId },
      data: { accountedAt: at },
    });
  }

  private async createAndPost(
    companyId: string,
    input: {
      sourceType: string;
      sourceId: string;
      entryDate: string;
      description: string;
      journalCode: string;
      lines: {
        accountId: string;
        debit: number;
        credit: number;
        lineNo: number;
        memo?: string;
      }[];
    },
  ): Promise<FinanceGlPostResult> {
    const journalId = await this.resolveJournalId(companyId, input.journalCode);
    if (!journalId) {
      return { outcome: 'skipped', reason: 'no active journal' };
    }
    const period = await this.resolvePeriodForPost(companyId, input.entryDate);
    if (!period.ok) {
      return { outcome: 'skipped', reason: period.reason };
    }

    try {
      return await this.prisma.$transaction(
        async (tx) => {
          await tx.$executeRaw(Prisma.sql`
          SELECT pg_advisory_xact_lock(hashtextextended(${`finance-gl:${companyId}:${input.sourceType}:${input.sourceId}`}, 0))
        `);
          if (input.sourceType.trim() === 'fin_invoice') {
            await assertInvoiceWeighed(
              tx,
              companyId,
              invoiceIdFromAccountingSource(input.sourceId, input.description),
              true,
            );
          }
          const existing = await this.findBySource(
            companyId,
            input.sourceType,
            input.sourceId,
            tx,
          );
          if (existing) {
            return {
              outcome: 'existing',
              entryId: existing.id,
              number: existing.number,
            };
          }
          const draft = await this.accounting.createEntry(
            companyId,
            {
              journalId,
              periodId: period.periodId,
              entryDate: input.entryDate,
              description: input.description,
              sourceType: input.sourceType,
              sourceId: input.sourceId,
              lines: input.lines,
            },
            tx,
          );
          const posted = await this.accounting.postEntry(
            companyId,
            draft.id,
            tx,
          );
          return {
            outcome: 'posted',
            entryId: posted.id,
            number: posted.number,
          };
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
      );
    } catch (error) {
      const isInvoice = input.sourceType.trim() === 'fin_invoice';
      if (
        isInvoice &&
        (error instanceof ConflictException ||
          error instanceof NotFoundException)
      ) {
        throw error;
      }
      const again = isInvoice
        ? await this.prisma.$transaction(
            async (tx) => {
              await assertInvoiceWeighed(
                tx,
                companyId,
                invoiceIdFromAccountingSource(
                  input.sourceId,
                  input.description,
                ),
                true,
              );
              return this.findBySource(
                companyId,
                input.sourceType,
                input.sourceId,
                tx,
              );
            },
            { isolationLevel: Prisma.TransactionIsolationLevel.ReadCommitted },
          )
        : await this.findBySource(companyId, input.sourceType, input.sourceId);
      if (again) {
        return {
          outcome: 'existing',
          entryId: again.id,
          number: again.number,
        };
      }
      this.logger.warn(
        `GL post skipped: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
      return {
        outcome: 'skipped',
        reason: error instanceof Error ? error.message : 'post failed',
      };
    }
  }
}

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}
