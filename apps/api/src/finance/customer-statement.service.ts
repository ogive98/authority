import { HttpStatus, Injectable } from '@nestjs/common';
import {
  FinCreditNoteStatus,
  FinInvoiceStatus,
  FinOpenItemSide,
  FinPaymentStatus,
} from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FINANCE_ERROR_CODES } from './finance.constants';
import { FinanceException } from './finance.exception';

export type CustomerStatementRowKind =
  | 'OPEN_ITEM'
  | 'INVOICE'
  | 'CREDIT_NOTE'
  | 'PAYMENT'
  | 'ALLOCATION';

export type CustomerStatementRow = {
  id: string;
  kind: CustomerStatementRowKind;
  date: string;
  label: string;
  number: string;
  invoiceNumber: string | null;
  dueDate: string | null;
  debit: string;
  credit: string;
  balance: string;
  method: string | null;
  reference: string | null;
};

export type CustomerStatementInvoiceRow = {
  id: string;
  number: string;
  date: string;
  dueDate: string | null;
  amountTotal: string;
  amountPaid: string;
  amountCredited: string;
  remaining: string;
  currency: string;
};

export type CustomerStatementDto = {
  customer: {
    id: string;
    code: string;
    name: string;
    taxId: string | null;
  };
  currency: string;
  from: string | null;
  to: string | null;
  generatedAt: string;
  openingBalance: string;
  totalDebit: string;
  totalCredit: string;
  closingBalance: string;
  rows: CustomerStatementRow[];
  invoices: CustomerStatementInvoiceRow[];
};

export type StatementSourceInvoice = {
  id: string;
  number: string;
  date: string;
  dueDate: string | null;
  amountTotal: number;
  currency: string;
  amountPaid: number;
  amountCredited: number;
  remaining: number;
};

export type StatementSourceCreditNote = {
  id: string;
  number: string;
  invoiceNumber: string | null;
  date: string;
  amountTotal: number;
  currency: string;
};

export type StatementSourcePayment = {
  id: string;
  number: string;
  date: string;
  amount: number;
  currency: string;
  method: string | null;
  reference: string | null;
};

export type StatementSourceOpenItem = {
  id: string;
  number: string;
  date: string;
  dueDate: string | null;
  amountTotal: number;
  currency: string;
};

export type StatementSourceAllocation = {
  id: string;
  date: string;
  amount: number;
  currency: string;
  note: string | null;
};

export type StatementSource = {
  invoices: StatementSourceInvoice[];
  creditNotes: StatementSourceCreditNote[];
  payments: StatementSourcePayment[];
  openItems: StatementSourceOpenItem[];
  manualAllocations: StatementSourceAllocation[];
};

export type StatementPeriod = {
  from: string | null;
  to: string | null;
};

const KIND_RANK: Record<CustomerStatementRowKind, number> = {
  OPEN_ITEM: 0,
  INVOICE: 1,
  CREDIT_NOTE: 2,
  PAYMENT: 3,
  ALLOCATION: 4,
};

function round3(n: number): number {
  return Math.round(n * 1000) / 1000;
}

function dec3(n: number): string {
  return round3(n).toFixed(3);
}

function assertPeriod(value: string | null, field: string): void {
  if (value == null) return;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    throw new FinanceException(
      FINANCE_ERROR_CODES.STATEMENT_PERIOD_INVALID,
      `${field} must be YYYY-MM-DD.`,
      HttpStatus.BAD_REQUEST,
    );
  }
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new FinanceException(
      FINANCE_ERROR_CODES.STATEMENT_PERIOD_INVALID,
      `${field} is not a valid date.`,
      HttpStatus.BAD_REQUEST,
    );
  }
}

function resolveCurrency(source: StatementSource): string {
  const currencies = new Set<string>();
  for (const row of [
    ...source.invoices,
    ...source.creditNotes,
    ...source.payments,
    ...source.openItems,
    ...source.manualAllocations,
  ]) {
    const code = row.currency?.trim().toUpperCase();
    if (code) currencies.add(code);
  }
  if (currencies.size > 1) {
    throw new FinanceException(
      FINANCE_ERROR_CODES.STATEMENT_MULTI_CURRENCY,
      `Statement spans several currencies (${[...currencies].sort().join(', ')}) — filter or convert first.`,
      HttpStatus.CONFLICT,
    );
  }
  return [...currencies][0] ?? 'TND';
}

/**
 * D349 — chronological customer ledger.
 * Debit: issued invoices + manual AR open items.
 * Credit: issued credit notes + posted payments + manual allocations.
 * Draft, cancelled and non-posted records never reach the statement.
 */
export function buildCustomerStatement(
  customer: CustomerStatementDto['customer'],
  source: StatementSource,
  period: StatementPeriod,
  generatedAt: Date,
): CustomerStatementDto {
  assertPeriod(period.from, 'from');
  assertPeriod(period.to, 'to');
  if (period.from && period.to && period.from > period.to) {
    throw new FinanceException(
      FINANCE_ERROR_CODES.STATEMENT_PERIOD_INVALID,
      'from must be before or equal to to.',
      HttpStatus.BAD_REQUEST,
    );
  }

  const currency = resolveCurrency(source);

  type DraftRow = Omit<CustomerStatementRow, 'balance'>;
  const operations: DraftRow[] = [
    ...source.openItems.map((item) => ({
      id: `open_item:${item.id}`,
      kind: 'OPEN_ITEM' as const,
      date: item.date,
      label: 'Créance diverse',
      number: item.number,
      invoiceNumber: null,
      dueDate: item.dueDate,
      debit: dec3(item.amountTotal),
      credit: dec3(0),
      method: null,
      reference: null,
    })),
    ...source.invoices.map((invoice) => ({
      id: `invoice:${invoice.id}`,
      kind: 'INVOICE' as const,
      date: invoice.date,
      label: 'Facture émise',
      number: invoice.number,
      invoiceNumber: invoice.number,
      dueDate: invoice.dueDate,
      debit: dec3(invoice.amountTotal),
      credit: dec3(0),
      method: null,
      reference: null,
    })),
    ...source.creditNotes.map((note) => ({
      id: `credit_note:${note.id}`,
      kind: 'CREDIT_NOTE' as const,
      date: note.date,
      label: 'Avoir',
      number: note.number,
      invoiceNumber: note.invoiceNumber,
      dueDate: null,
      debit: dec3(0),
      credit: dec3(note.amountTotal),
      method: null,
      reference: null,
    })),
    ...source.payments.map((payment) => ({
      id: `payment:${payment.id}`,
      kind: 'PAYMENT' as const,
      date: payment.date,
      label: 'Encaissement',
      number: payment.number,
      invoiceNumber: null,
      dueDate: null,
      debit: dec3(0),
      credit: dec3(payment.amount),
      method: payment.method,
      reference: payment.reference,
    })),
    ...source.manualAllocations.map((allocation) => ({
      id: `allocation:${allocation.id}`,
      kind: 'ALLOCATION' as const,
      date: allocation.date,
      label: 'Affectation manuelle',
      number: '—',
      invoiceNumber: null,
      dueDate: null,
      debit: dec3(0),
      credit: dec3(allocation.amount),
      method: null,
      reference: allocation.note,
    })),
  ];

  operations.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? -1 : 1;
    const rank = KIND_RANK[a.kind] - KIND_RANK[b.kind];
    if (rank !== 0) return rank;
    return a.number.localeCompare(b.number);
  });

  let opening = 0;
  let running = 0;
  let totalDebit = 0;
  let totalCredit = 0;
  const rows: CustomerStatementRow[] = [];

  for (const operation of operations) {
    const debit = round3(Number(operation.debit));
    const credit = round3(Number(operation.credit));
    if (period.from && operation.date < period.from) {
      opening = round3(opening + debit - credit);
      running = opening;
      continue;
    }
    if (period.to && operation.date > period.to) continue;
    totalDebit = round3(totalDebit + debit);
    totalCredit = round3(totalCredit + credit);
    running = round3(running + debit - credit);
    rows.push({ ...operation, balance: dec3(running) });
  }

  return {
    customer,
    currency,
    from: period.from,
    to: period.to,
    generatedAt: generatedAt.toISOString(),
    openingBalance: dec3(opening),
    totalDebit: dec3(totalDebit),
    totalCredit: dec3(totalCredit),
    closingBalance: dec3(running),
    rows,
    invoices: source.invoices
      .filter((invoice) => {
        if (period.from && invoice.date < period.from) return false;
        if (period.to && invoice.date > period.to) return false;
        return true;
      })
      .map((invoice) => ({
        id: invoice.id,
        number: invoice.number,
        date: invoice.date,
        dueDate: invoice.dueDate,
        amountTotal: dec3(invoice.amountTotal),
        amountPaid: dec3(invoice.amountPaid),
        amountCredited: dec3(invoice.amountCredited),
        remaining: dec3(Math.max(0, invoice.remaining)),
        currency: invoice.currency,
      })),
  };
}

function dateOnly(value: Date | null): string | null {
  return value ? value.toISOString().slice(0, 10) : null;
}

@Injectable()
export class CustomerStatementService {
  constructor(private readonly prisma: PrismaService) {}

  async get(
    companyId: string,
    customerId: string,
    period: StatementPeriod = { from: null, to: null },
  ): Promise<CustomerStatementDto> {
    assertPeriod(period.from, 'from');
    assertPeriod(period.to, 'to');
    if (period.from && period.to && period.from > period.to) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.STATEMENT_PERIOD_INVALID,
        'from must be before or equal to to.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const customer = await this.prisma.cusCustomer.findFirst({
      where: { id: customerId, companyId, deletedAt: null },
      select: {
        id: true,
        code: true,
        party: { select: { legalName: true, taxId: true } },
      },
    });
    if (!customer) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.CUSTOMER_NOT_FOUND,
        'Customer not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    const [invoices, creditNotes, payments, openItems] = await Promise.all([
      this.prisma.finInvoice.findMany({
        where: {
          companyId,
          customerId,
          deletedAt: null,
          status: FinInvoiceStatus.ISSUED,
        },
        select: {
          id: true,
          number: true,
          currency: true,
          amountTotal: true,
          issuedAt: true,
          dueDate: true,
          createdAt: true,
          openItems: {
            where: { deletedAt: null },
            select: { id: true, amountOpen: true },
          },
        },
        orderBy: [{ issuedAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.finCreditNote.findMany({
        where: {
          companyId,
          customerId,
          deletedAt: null,
          status: FinCreditNoteStatus.ISSUED,
        },
        select: {
          id: true,
          number: true,
          invoiceId: true,
          currency: true,
          amountTotal: true,
          amountAppliedToAr: true,
          issuedAt: true,
          createdAt: true,
        },
        orderBy: [{ issuedAt: 'asc' }, { createdAt: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.finPayment.findMany({
        where: {
          companyId,
          customerId,
          deletedAt: null,
          status: FinPaymentStatus.POSTED,
        },
        select: {
          id: true,
          number: true,
          currency: true,
          amount: true,
          method: true,
          reference: true,
          paymentDate: true,
          createdAt: true,
        },
        orderBy: [
          { paymentDate: 'asc' },
          { createdAt: 'asc' },
          { id: 'asc' },
        ],
      }),
      this.prisma.finOpenItem.findMany({
        where: {
          companyId,
          customerId,
          deletedAt: null,
          side: FinOpenItemSide.AR,
          invoiceId: null,
        },
        select: {
          id: true,
          number: true,
          currency: true,
          amountTotal: true,
          dueDate: true,
          createdAt: true,
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
      }),
    ]);

    const invoiceOpenItemIds = invoices.flatMap((invoice) =>
      invoice.openItems.map((item) => item.id),
    );
    const openItemIds = [
      ...new Set([...invoiceOpenItemIds, ...openItems.map((item) => item.id)]),
    ];

    const allocations = openItemIds.length
      ? await this.prisma.finAllocation.findMany({
          where: { companyId, openItemId: { in: openItemIds } },
          select: {
            id: true,
            openItemId: true,
            paymentId: true,
            amount: true,
            paidAt: true,
            note: true,
          },
          orderBy: [{ paidAt: 'asc' }, { id: 'asc' }],
        })
      : [];

    const paidByOpenItem = new Map<string, number>();
    for (const allocation of allocations) {
      paidByOpenItem.set(
        allocation.openItemId,
        round3(
          (paidByOpenItem.get(allocation.openItemId) ?? 0) +
            Number(allocation.amount),
        ),
      );
    }

    const currencyByOpenItem = new Map<string, string>();
    for (const invoice of invoices) {
      for (const item of invoice.openItems) {
        currencyByOpenItem.set(item.id, invoice.currency);
      }
    }
    for (const item of openItems) {
      currencyByOpenItem.set(item.id, item.currency);
    }

    const creditedByInvoice = new Map<string, number>();
    for (const note of creditNotes) {
      creditedByInvoice.set(
        note.invoiceId,
        round3(
          (creditedByInvoice.get(note.invoiceId) ?? 0) +
            Number(note.amountAppliedToAr),
        ),
      );
    }

    const invoiceNumberById = new Map(
      invoices.map((invoice) => [invoice.id, invoice.number]),
    );

    const source: StatementSource = {
      invoices: invoices.map((invoice) => {
        const item = invoice.openItems[0] ?? null;
        const amountTotal = Number(invoice.amountTotal);
        const amountPaid = item ? (paidByOpenItem.get(item.id) ?? 0) : 0;
        const amountCredited = creditedByInvoice.get(invoice.id) ?? 0;
        const remaining = item
          ? Number(item.amountOpen)
          : Math.max(0, amountTotal - amountPaid - amountCredited);
        return {
          id: invoice.id,
          number: invoice.number,
          date: dateOnly(invoice.issuedAt ?? invoice.createdAt) ?? '',
          dueDate: dateOnly(invoice.dueDate),
          amountTotal,
          currency: invoice.currency,
          amountPaid,
          amountCredited,
          remaining,
        };
      }),
      creditNotes: creditNotes.map((note) => ({
        id: note.id,
        number: note.number,
        invoiceNumber: invoiceNumberById.get(note.invoiceId) ?? null,
        date: dateOnly(note.issuedAt ?? note.createdAt) ?? '',
        amountTotal: Number(note.amountTotal),
        currency: note.currency,
      })),
      payments: payments.map((payment) => ({
        id: payment.id,
        number: payment.number,
        date: dateOnly(payment.paymentDate ?? payment.createdAt) ?? '',
        amount: Number(payment.amount),
        currency: payment.currency,
        method: payment.method,
        reference: payment.reference,
      })),
      openItems: openItems.map((item) => ({
        id: item.id,
        number: item.number,
        date: dateOnly(item.createdAt) ?? '',
        dueDate: dateOnly(item.dueDate),
        amountTotal: Number(item.amountTotal),
        currency: item.currency,
      })),
      manualAllocations: allocations
        .filter((allocation) => allocation.paymentId == null)
        .map((allocation) => ({
          id: allocation.id,
          date: dateOnly(allocation.paidAt) ?? '',
          amount: Number(allocation.amount),
          currency:
            currencyByOpenItem.get(allocation.openItemId)?.toUpperCase() ??
            'TND',
          note: allocation.note,
        })),
    };

    return buildCustomerStatement(
      {
        id: customer.id,
        code: customer.code,
        name: customer.party.legalName?.trim() || customer.code,
        taxId: customer.party.taxId ?? null,
      },
      source,
      period,
      new Date(),
    );
  }
}
