import {
  ConflictException,
  HttpStatus,
  NotFoundException,
} from '@nestjs/common';
import { AccEntryStatus, FinInvoiceStatus, Prisma } from '@prisma/client';
import { assertInvoiceWeighed } from '../common/invoice-weighing';
import {
  ACCOUNTING_ERROR_CODES,
  DEFAULT_GL_CODES,
} from './accounting.constants';
import { AccountingException } from './accounting.exception';
import { FinanceGlPostingService } from './finance-gl-posting.service';

// Unit tests use mocked persistence and must not load local environment files.
jest.mock('../load-env', () => ({}));

function withTransaction<T extends object>(prisma: T) {
  return Object.assign(prisma, {
    $executeRaw: jest.fn().mockResolvedValue(1),
    $queryRaw: jest.fn().mockResolvedValue([]),
    $transaction: jest.fn(async (work: (tx: T) => Promise<unknown>) =>
      work(prisma),
    ),
  });
}

describe('FinanceGlPostingService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const glMapping = {
    resolve: jest.fn().mockResolvedValue({
      ar: DEFAULT_GL_CODES.ar,
      bank: DEFAULT_GL_CODES.bank,
      revenue: DEFAULT_GL_CODES.revenue,
      vat: DEFAULT_GL_CODES.vat,
      ap: DEFAULT_GL_CODES.ap,
      expense: DEFAULT_GL_CODES.expense,
      bankFee: '',
      salesJournal: DEFAULT_GL_CODES.salesJournal,
      bankJournal: DEFAULT_GL_CODES.bankJournal,
      purchasesJournal: DEFAULT_GL_CODES.purchasesJournal,
      ras: '',
      vatInput: '',
      fodec: '',
      timbre: '',
    }),
  };

  function nonWeighableInvoice() {
    return {
      id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      companyId,
      status: FinInvoiceStatus.ISSUED,
      deletedAt: null,
      salesOrderId: null,
      lines: [
        {
          id: 'line-1',
          companyId,
          lineType: 'PRODUCT',
          qty: new Prisma.Decimal(2),
          weighedQty: null,
          weighedAt: null,
          weighedByUserId: null,
          product: { companyId, weighAtInvoicing: false },
        },
      ],
    };
  }

  it('skips invoice post when CoA missing', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accAccount: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const accounting = {
      createEntry: jest.fn(),
      postEntry: jest.fn(),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postInvoiceIssued(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      invoiceId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      amount: 100,
      entryDate: '2026-09-07',
    });
    expect(result).toEqual({
      outcome: 'skipped',
      reason: 'missing CoA 411/701',
    });
    expect(accounting.createEntry).not.toHaveBeenCalled();
  });

  it('returns existing when source already posted', async () => {
    const prisma = {
      accJournalEntry: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'je-1',
          number: 'JE-2026-0001',
          status: AccEntryStatus.POSTED,
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn(),
      postEntry: jest.fn(),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postPaymentAllocated(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      paymentId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      amount: 40,
      entryDate: '2026-09-07',
    });
    expect(result.outcome).toBe('existing');
    expect(accounting.createEntry).not.toHaveBeenCalled();
  });

  it('posts VAT split when HT+tax as-recorded and CoA present', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '411', id: 'a-ar' },
          { code: '701', id: 'a-rev' },
          { code: '4367', id: 'a-vat' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-ven' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-1',
          code: '2026-09',
          status: 'OPEN',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'draft-1' }),
      postEntry: jest.fn().mockResolvedValue({
        id: 'posted-1',
        number: 'JE-1',
        status: AccEntryStatus.POSTED,
      }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postInvoiceIssued(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      invoiceId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      amount: 119,
      amountHt: 100,
      amountTax: 19,
      entryDate: '2026-09-07',
    });
    expect(result.outcome).toBe('posted');
    expect(accounting.createEntry).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        lines: expect.arrayContaining([
          expect.objectContaining({ debit: 119, memo: 'AR TTC' }),
          expect.objectContaining({ credit: 100, memo: 'Revenue HT' }),
          expect.objectContaining({ credit: 19, memo: 'VAT as-recorded' }),
        ]),
      }),
      prisma,
    );
  });

  it('merges FODEC/timbre into VAT line when no Prefs CoA (D336)', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '411', id: 'a-ar' },
          { code: '701', id: 'a-rev' },
          { code: '4367', id: 'a-vat' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-ven' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-1',
          code: '2026-09',
          status: 'OPEN',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'draft-1' }),
      postEntry: jest.fn().mockResolvedValue({
        id: 'posted-1',
        number: 'JE-1',
        status: AccEntryStatus.POSTED,
      }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postInvoiceIssued(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      invoiceId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      amount: 121.5,
      amountHt: 100,
      amountTax: 19,
      amountFodec: 1,
      amountTimbre: 1.5,
      entryDate: '2026-09-07',
    });
    expect(result.outcome).toBe('posted');
    expect(accounting.createEntry).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        lines: expect.arrayContaining([
          expect.objectContaining({ debit: 121.5, memo: 'AR TTC' }),
          expect.objectContaining({ credit: 100, memo: 'Revenue HT' }),
          expect.objectContaining({ credit: 21.5, memo: 'VAT as-recorded' }),
        ]),
      }),
      prisma,
    );
    const postedLines = accounting.createEntry.mock.calls[0][1].lines;
    expect(
      postedLines.find(
        (l: { memo?: string }) => l.memo === 'FODEC as-recorded',
      ),
    ).toBeUndefined();
    expect(
      postedLines.find(
        (l: { memo?: string }) => l.memo === 'Timbre as-recorded',
      ),
    ).toBeUndefined();
  });

  it('posts FODEC/timbre on own lines when Prefs CoA filled (D336)', async () => {
    glMapping.resolve.mockResolvedValueOnce({
      ar: DEFAULT_GL_CODES.ar,
      bank: DEFAULT_GL_CODES.bank,
      revenue: DEFAULT_GL_CODES.revenue,
      vat: DEFAULT_GL_CODES.vat,
      ap: DEFAULT_GL_CODES.ap,
      expense: DEFAULT_GL_CODES.expense,
      bankFee: '',
      salesJournal: DEFAULT_GL_CODES.salesJournal,
      bankJournal: DEFAULT_GL_CODES.bankJournal,
      purchasesJournal: DEFAULT_GL_CODES.purchasesJournal,
      ras: '',
      vatInput: '',
      fodec: '4368',
      timbre: '4369',
    });
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '411', id: 'a-ar' },
          { code: '701', id: 'a-rev' },
          { code: '4367', id: 'a-vat' },
          { code: '4368', id: 'a-fodec' },
          { code: '4369', id: 'a-timbre' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-ven' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-1',
          code: '2026-09',
          status: 'OPEN',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'draft-1' }),
      postEntry: jest.fn().mockResolvedValue({
        id: 'posted-1',
        number: 'JE-1',
        status: AccEntryStatus.POSTED,
      }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postInvoiceIssued(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      invoiceId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      amount: 121.5,
      amountHt: 100,
      amountTax: 19,
      amountFodec: 1,
      amountTimbre: 1.5,
      entryDate: '2026-09-07',
    });
    expect(result.outcome).toBe('posted');
    expect(accounting.createEntry).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        lines: expect.arrayContaining([
          expect.objectContaining({ debit: 121.5, memo: 'AR TTC' }),
          expect.objectContaining({ credit: 100, memo: 'Revenue HT' }),
          expect.objectContaining({ credit: 19, memo: 'VAT as-recorded' }),
          expect.objectContaining({
            accountId: 'a-fodec',
            credit: 1,
            memo: 'FODEC as-recorded',
          }),
          expect.objectContaining({
            accountId: 'a-timbre',
            credit: 1.5,
            memo: 'Timbre as-recorded',
          }),
        ]),
      }),
      prisma,
    );
  });

  it('posts credit note VAT split as inverse of invoice', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '411', id: 'a-ar' },
          { code: '701', id: 'a-rev' },
          { code: '4367', id: 'a-vat' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-ven' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-1',
          code: '2026-09',
          status: 'OPEN',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'draft-cn' }),
      postEntry: jest.fn().mockResolvedValue({
        id: 'posted-cn',
        number: 'JE-CN',
        status: AccEntryStatus.POSTED,
      }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postCreditNoteIssued(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      creditNoteId: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
      amount: 119,
      amountHt: 100,
      amountTax: 19,
      entryDate: '2026-09-11',
    });
    expect(result.outcome).toBe('posted');
    expect(accounting.createEntry).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        sourceType: 'fin_credit_note',
        lines: expect.arrayContaining([
          expect.objectContaining({ credit: 119, memo: 'AR credit TTC' }),
          expect.objectContaining({ debit: 100, memo: 'Revenue reverse HT' }),
          expect.objectContaining({
            debit: 19,
            memo: 'VAT reverse as-recorded',
          }),
        ]),
      }),
      prisma,
    );
  });

  it('posts credit note FODEC/timbre on own lines (D336 parity)', async () => {
    glMapping.resolve.mockResolvedValueOnce({
      ar: DEFAULT_GL_CODES.ar,
      bank: DEFAULT_GL_CODES.bank,
      revenue: DEFAULT_GL_CODES.revenue,
      vat: DEFAULT_GL_CODES.vat,
      ap: DEFAULT_GL_CODES.ap,
      expense: DEFAULT_GL_CODES.expense,
      bankFee: '',
      salesJournal: DEFAULT_GL_CODES.salesJournal,
      bankJournal: DEFAULT_GL_CODES.bankJournal,
      purchasesJournal: DEFAULT_GL_CODES.purchasesJournal,
      ras: '',
      vatInput: '',
      fodec: '4368',
      timbre: '4369',
    });
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '411', id: 'a-ar' },
          { code: '701', id: 'a-rev' },
          { code: '4367', id: 'a-vat' },
          { code: '4368', id: 'a-fodec' },
          { code: '4369', id: 'a-timbre' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-ven' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-1',
          code: '2026-09',
          status: 'OPEN',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'draft-cn' }),
      postEntry: jest.fn().mockResolvedValue({
        id: 'posted-cn',
        number: 'JE-CN',
        status: AccEntryStatus.POSTED,
      }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postCreditNoteIssued(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      creditNoteId: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
      amount: 121.5,
      amountHt: 100,
      amountTax: 19,
      amountFodec: 1,
      amountTimbre: 1.5,
      entryDate: '2026-09-11',
    });
    expect(result.outcome).toBe('posted');
    const postedLines = accounting.createEntry.mock.calls[0][1].lines;
    expect(postedLines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ credit: 121.5, memo: 'AR credit TTC' }),
        expect.objectContaining({ debit: 100, memo: 'Revenue reverse HT' }),
        expect.objectContaining({
          accountId: 'a-vat',
          debit: 19,
          memo: 'VAT reverse as-recorded',
        }),
        expect.objectContaining({
          accountId: 'a-fodec',
          debit: 1,
          memo: 'FODEC reverse as-recorded',
        }),
        expect.objectContaining({
          accountId: 'a-timbre',
          debit: 1.5,
          memo: 'Timbre reverse as-recorded',
        }),
      ]),
    );
  });

  it('merges credit note FODEC/timbre into VAT when Prefs CoA empty', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '411', id: 'a-ar' },
          { code: '701', id: 'a-rev' },
          { code: '4367', id: 'a-vat' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-ven' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-1',
          code: '2026-09',
          status: 'OPEN',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'draft-cn2' }),
      postEntry: jest.fn().mockResolvedValue({
        id: 'posted-cn2',
        number: 'JE-CN2',
        status: AccEntryStatus.POSTED,
      }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postCreditNoteIssued(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      creditNoteId: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
      amount: 121.5,
      amountHt: 100,
      amountTax: 19,
      amountFodec: 1,
      amountTimbre: 1.5,
      entryDate: '2026-09-11',
    });
    expect(result.outcome).toBe('posted');
    const postedLines = accounting.createEntry.mock.calls[0][1].lines;
    expect(
      postedLines.find(
        (l: { memo?: string }) =>
          l.memo === 'FODEC reverse as-recorded' ||
          l.memo === 'Timbre reverse as-recorded',
      ),
    ).toBeUndefined();
    expect(postedLines).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ accountId: 'a-vat', debit: 21.5 }),
      ]),
    );
  });

  it('skips bank fee when Prefs bank_fee empty', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const accounting = {
      createEntry: jest.fn(),
      postEntry: jest.fn(),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postBankFee(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      statementLineId: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
      amount: 5.25,
      entryDate: '2026-09-11',
    });
    expect(result).toEqual({
      outcome: 'skipped',
      reason: 'accounting.gl.bank_fee not configured',
    });
    expect(accounting.createEntry).not.toHaveBeenCalled();
  });

  it('posts bank fee Dr fee / Cr bank when mapped', async () => {
    glMapping.resolve.mockResolvedValueOnce({
      ar: DEFAULT_GL_CODES.ar,
      bank: DEFAULT_GL_CODES.bank,
      revenue: DEFAULT_GL_CODES.revenue,
      vat: DEFAULT_GL_CODES.vat,
      bankFee: '627',
      salesJournal: DEFAULT_GL_CODES.salesJournal,
      bankJournal: DEFAULT_GL_CODES.bankJournal,
    });
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '627', id: 'a-fee' },
          { code: '512', id: 'a-bank' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-bq' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-open',
          code: '2026-09',
          status: 'OPEN',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'draft-fee' }),
      postEntry: jest.fn().mockResolvedValue({
        id: 'posted-fee',
        number: 'JE-FEE',
        status: AccEntryStatus.POSTED,
      }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postBankFee(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      statementLineId: 'dddddddd-dddd-dddd-dddd-dddddddddddd',
      amount: -5.25,
      entryDate: '2026-09-11',
    });
    expect(result.outcome).toBe('posted');
    expect(accounting.createEntry).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        sourceType: 'fin_bank_fee',
        journalId: 'j-bq',
        lines: [
          expect.objectContaining({
            accountId: 'a-fee',
            debit: 5.25,
            credit: 0,
          }),
          expect.objectContaining({
            accountId: 'a-bank',
            debit: 0,
            credit: 5.25,
          }),
        ],
      }),
      prisma,
    );
  });

  it('deaccounts invoice GL via reverse', async () => {
    const prisma = {
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accJournalEntry: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: 'je-1', number: 'JE-1', status: AccEntryStatus.POSTED },
          ]),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const accounting = {
      createEntry: jest.fn(),
      postEntry: jest.fn(),
      reverseEntry: jest.fn().mockResolvedValue({
        id: 'rev-1',
        number: 'JE-2',
        status: AccEntryStatus.POSTED,
      }),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const invoiceId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const result = await svc.reverseInvoiceIssued(companyId, {
      invoiceId,
      reverseSourceId: `manual-deaccount:${invoiceId}`,
    });
    expect(result).toEqual({
      outcome: 'posted',
      entryId: 'rev-1',
      number: 'JE-2',
    });
    expect(accounting.reverseEntry).toHaveBeenCalledWith(companyId, 'je-1');
  });

  it('skips Finance→GL when covering fiscal period is CLOSED (D198)', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '411', id: 'a-ar' },
          { code: '701', id: 'a-rev' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-ven' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-closed',
          code: '2026-09',
          status: 'CLOSED',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn(),
      postEntry: jest.fn(),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postPaymentAllocated(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      paymentId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      amount: 40,
      entryDate: '2026-09-07',
    });
    expect(result).toEqual({
      outcome: 'skipped',
      reason: 'ACC.PERIOD_CLOSED: period 2026-09 is CLOSED',
    });
    expect(accounting.createEntry).not.toHaveBeenCalled();
  });

  it('posts AP bill Dr expense / Cr AP when CoA present (D273)', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '601', id: 'a-exp' },
          { code: '401', id: 'a-ap' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-ach' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-open',
          code: '2026-09',
          status: 'OPEN',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'draft-1' }),
      postEntry: jest.fn().mockResolvedValue({
        id: 'je-ap',
        number: 'JE-AP-1',
        status: AccEntryStatus.POSTED,
      }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postApBillPosted(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      billId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      amount: 250,
      entryDate: '2026-09-15',
    });
    expect(result).toEqual({
      outcome: 'posted',
      entryId: 'je-ap',
      number: 'JE-AP-1',
    });
    expect(accounting.createEntry).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        sourceType: 'fin_ap_bill',
        journalId: 'j-ach',
        lines: [
          expect.objectContaining({
            accountId: 'a-exp',
            debit: 250,
            credit: 0,
          }),
          expect.objectContaining({
            accountId: 'a-ap',
            debit: 0,
            credit: 250,
          }),
        ],
      }),
      prisma,
    );
  });

  it('posts AP bill VAT split when Prefs vat_input mapped (D276)', async () => {
    glMapping.resolve.mockResolvedValueOnce({
      ar: DEFAULT_GL_CODES.ar,
      bank: DEFAULT_GL_CODES.bank,
      revenue: DEFAULT_GL_CODES.revenue,
      vat: DEFAULT_GL_CODES.vat,
      ap: DEFAULT_GL_CODES.ap,
      expense: DEFAULT_GL_CODES.expense,
      bankFee: '',
      ras: '',
      vatInput: '4366',
      salesJournal: DEFAULT_GL_CODES.salesJournal,
      bankJournal: DEFAULT_GL_CODES.bankJournal,
      purchasesJournal: DEFAULT_GL_CODES.purchasesJournal,
    });
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '601', id: 'a-exp' },
          { code: '401', id: 'a-ap' },
          { code: '4366', id: 'a-vat-in' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-ach' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-open',
          code: '2026-09',
          status: 'OPEN',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'draft-vat' }),
      postEntry: jest.fn().mockResolvedValue({
        id: 'je-vat',
        number: 'JE-VAT-IN',
        status: AccEntryStatus.POSTED,
      }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    await svc.postApBillPosted(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaac',
      billId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbd',
      amount: 119,
      amountHt: 100,
      amountTax: 19,
      entryDate: '2026-09-16',
    });
    expect(accounting.createEntry).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        lines: [
          expect.objectContaining({ accountId: 'a-exp', debit: 100 }),
          expect.objectContaining({ accountId: 'a-vat-in', debit: 19 }),
          expect.objectContaining({ accountId: 'a-ap', credit: 119 }),
        ],
      }),
      prisma,
    );
  });

  it('keeps two-line AP bill TTC when vat_input Prefs empty (D276)', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '601', id: 'a-exp' },
          { code: '401', id: 'a-ap' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-ach' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-open',
          code: '2026-09',
          status: 'OPEN',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'draft-ttc' }),
      postEntry: jest.fn().mockResolvedValue({
        id: 'je-ttc',
        number: 'JE-TTC',
        status: AccEntryStatus.POSTED,
      }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    await svc.postApBillPosted(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaad',
      billId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbe',
      amount: 119,
      amountHt: 100,
      amountTax: 19,
      entryDate: '2026-09-16',
    });
    expect(accounting.createEntry).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        lines: [
          expect.objectContaining({ accountId: 'a-exp', debit: 119 }),
          expect.objectContaining({ accountId: 'a-ap', credit: 119 }),
        ],
      }),
      prisma,
    );
  });

  it('posts AP payment Dr AP / Cr bank (D273)', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '401', id: 'a-ap' },
          { code: '512', id: 'a-bank' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-bq' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-open',
          code: '2026-09',
          status: 'OPEN',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'draft-2' }),
      postEntry: jest.fn().mockResolvedValue({
        id: 'je-pay',
        number: 'JE-AP-PAY',
        status: AccEntryStatus.POSTED,
      }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postApPaymentPosted(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      apPaymentId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      amount: 100,
      entryDate: '2026-09-15',
    });
    expect(result).toEqual({
      outcome: 'posted',
      entryId: 'je-pay',
      number: 'JE-AP-PAY',
    });
    expect(accounting.createEntry).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        sourceType: 'fin_ap_payment',
        lines: [
          expect.objectContaining({
            accountId: 'a-ap',
            debit: 100,
          }),
          expect.objectContaining({
            accountId: 'a-bank',
            credit: 100,
          }),
        ],
      }),
      prisma,
    );
  });

  it('posts AP payment RAS split when Prefs ras mapped', async () => {
    glMapping.resolve.mockResolvedValueOnce({
      ar: DEFAULT_GL_CODES.ar,
      bank: DEFAULT_GL_CODES.bank,
      revenue: DEFAULT_GL_CODES.revenue,
      vat: DEFAULT_GL_CODES.vat,
      ap: DEFAULT_GL_CODES.ap,
      expense: DEFAULT_GL_CODES.expense,
      bankFee: '',
      ras: '4326',
      vatInput: '',
      salesJournal: DEFAULT_GL_CODES.salesJournal,
      bankJournal: DEFAULT_GL_CODES.bankJournal,
      purchasesJournal: DEFAULT_GL_CODES.purchasesJournal,
    });
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue(nonWeighableInvoice()),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accAccount: {
        findMany: jest.fn().mockResolvedValue([
          { code: '401', id: 'a-ap' },
          { code: '512', id: 'a-bank' },
          { code: '4326', id: 'a-ras' },
        ]),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-bq' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'p-open',
          code: '2026-09',
          status: 'OPEN',
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'draft-ras' }),
      postEntry: jest.fn().mockResolvedValue({
        id: 'je-ras',
        number: 'JE-RAS',
        status: AccEntryStatus.POSTED,
      }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      withTransaction(prisma) as never,
      accounting as never,
      glMapping as never,
    );
    const result = await svc.postApPaymentPosted(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      apPaymentId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      amount: 950,
      amountRas: 50,
      rasApplied: true,
      entryDate: '2026-09-16',
    });
    expect(result.outcome).toBe('posted');
    expect(accounting.createEntry).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        lines: [
          expect.objectContaining({ accountId: 'a-ap', debit: 1000 }),
          expect.objectContaining({ accountId: 'a-bank', credit: 950 }),
          expect.objectContaining({ accountId: 'a-ras', credit: 50 }),
        ],
      }),
      prisma,
    );
  });

  describe('garde de pesée facture', () => {
    const invoiceId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
    const input = {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      invoiceId,
      amount: 119,
      amountHt: 100,
      amountTax: 19,
      entryDate: '2026-09-07',
      description: 'Libellé libre sans identité de facture',
    };
    const posted = {
      id: 'posted-1',
      number: 'JE-1',
      status: AccEntryStatus.POSTED,
    };
    const weightError = {
      status: HttpStatus.CONFLICT,
      response: expect.objectContaining({
        code: 'FINANCE.INVOICE_WEIGHT_REQUIRED',
        message: expect.stringContaining('Pesée obligatoire') as unknown,
      }) as unknown,
    };

    function line(
      weighedQty: Prisma.Decimal | string | number | null | undefined = null,
    ) {
      return {
        ...nonWeighableInvoice().lines[0],
        weighedQty,
        weighedAt: new Date('2026-09-07T10:00:00Z') as Date | null,
        weighedByUserId: 'cccccccc-cccc-cccc-cccc-cccccccccccc' as
          string | null,
        product: { companyId, weighAtInvoicing: true },
      };
    }

    function setup(lines: Array<Record<string, any>> = [line()]) {
      const invoice = {
        ...nonWeighableInvoice(),
        salesOrderId: 'order-1',
        lines,
      };
      const tx = {
        $executeRaw: jest.fn().mockResolvedValue(1),
        $queryRaw: jest
          .fn<Promise<unknown[]>, [Prisma.Sql]>()
          .mockResolvedValue([]),
        finInvoice: { findFirst: jest.fn().mockResolvedValue(invoice) },
        accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      };
      const prisma = {
        finInvoice: { findFirst: jest.fn().mockResolvedValue(invoice) },
        accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
        salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
        accAccount: {
          findMany: jest.fn().mockResolvedValue([
            { code: '411', id: 'ar' },
            { code: '701', id: 'revenue' },
            { code: '4367', id: 'vat' },
          ]),
        },
        accJournal: {
          findFirst: jest.fn().mockResolvedValue({ id: 'journal' }),
        },
        accFiscalPeriod: {
          findFirst: jest
            .fn()
            .mockResolvedValue({ id: 'period', status: 'OPEN' }),
        },
        $transaction: jest.fn(
          async (work: (client: typeof tx) => Promise<unknown>) => work(tx),
        ),
      };
      const accounting = {
        createEntry: jest.fn().mockResolvedValue({ id: 'draft-1' }),
        postEntry: jest.fn().mockResolvedValue(posted),
      };
      const mapping = {
        resolve: jest
          .fn()
          .mockResolvedValue({ ...DEFAULT_GL_CODES, fodec: '', timbre: '' }),
      };
      const svc = new FinanceGlPostingService(
        prisma as never,
        accounting as never,
        mapping as never,
      );
      return { svc, prisma, tx, accounting, mapping, invoice };
    }

    function expectNoPosting(h: ReturnType<typeof setup>) {
      expect(h.accounting.createEntry).not.toHaveBeenCalled();
      expect(h.accounting.postEntry).not.toHaveBeenCalled();
      expect(h.prisma.salOrder.updateMany).not.toHaveBeenCalled();
    }

    it.each([
      { nom: 'absent', lines: [{ ...line(), weighedQty: undefined }] },
      { nom: 'null', lines: [line(null)] },
      { nom: 'vide', lines: [line('')] },
      { nom: 'zéro', lines: [line(0)] },
      { nom: 'zéro texte', lines: [line('0.000')] },
      { nom: 'négatif', lines: [line(-1)] },
      {
        nom: 'partiel',
        lines: [line(new Prisma.Decimal(2)), { ...line(), id: 'line-2' }],
      },
      { nom: 'sans date', lines: [{ ...line(2), weighedAt: null }] },
      { nom: 'sans opérateur', lines: [{ ...line(2), weighedByUserId: null }] },
    ])('bloque le poids $nom avant tout effet comptable', async ({ lines }) => {
      const h = setup(lines);
      await expect(
        h.svc.postInvoiceIssued(companyId, input),
      ).rejects.toMatchObject(weightError);
      expectNoPosting(h);
      expect(h.prisma.accJournalEntry.findFirst).not.toHaveBeenCalled();
      expect(h.mapping.resolve).not.toHaveBeenCalled();
      expect(h.prisma.$transaction).not.toHaveBeenCalled();
    });

    it.each([0, -1])('garde la pesée avant le montant %s', async (amount) => {
      const h = setup();
      await expect(
        h.svc.postInvoiceIssued(companyId, { ...input, amount }),
      ).rejects.toMatchObject(weightError);
      expectNoPosting(h);
    });

    it('bloque même une facture déjà comptabilisée sans synchroniser la commande', async () => {
      const h = setup();
      h.prisma.accJournalEntry.findFirst.mockResolvedValue(posted);
      await expect(
        h.svc.postInvoiceIssued(companyId, input),
      ).rejects.toMatchObject(weightError);
      expect(h.prisma.accJournalEntry.findFirst).not.toHaveBeenCalled();
      expectNoPosting(h);
    });

    it.each(['complet', 'non pesable'])(
      'autorise %s sans modifier les montants ni les quantités',
      async (state) => {
        const lines =
          state === 'complet'
            ? [
                line(new Prisma.Decimal('3.125')),
                { ...line(new Prisma.Decimal('0.250')), id: 'line-2' },
              ]
            : [{ ...line(), product: { companyId, weighAtInvoicing: false } }];
        const h = setup(lines);
        const before = JSON.stringify(h.invoice);
        await expect(
          h.svc.postInvoiceIssued(companyId, input),
        ).resolves.toMatchObject({ outcome: 'posted' });
        expect(h.accounting.createEntry).toHaveBeenCalledWith(
          companyId,
          expect.objectContaining({
            sourceId: input.sourceId,
            description: `invoice:${invoiceId}`,
            lines: [
              expect.objectContaining({ debit: 119, credit: 0 }),
              expect.objectContaining({ debit: 0, credit: 100 }),
              expect.objectContaining({ debit: 0, credit: 19 }),
            ],
          }),
          h.tx,
        );
        expect(h.accounting.postEntry).toHaveBeenCalledWith(
          companyId,
          'draft-1',
          h.tx,
        );
        expect(JSON.stringify(h.invoice)).toBe(before);
        expect(h.tx.finInvoice.findFirst).toHaveBeenCalledWith(
          expect.objectContaining({
            where: { id: invoiceId, companyId, deletedAt: null },
          }),
        );
        expect(h.tx.$queryRaw.mock.calls[0][0].text).toContain('FOR UPDATE');
        expect(h.tx.$queryRaw.mock.calls[0][0].values).toEqual([
          invoiceId,
          companyId,
        ]);
        expect(h.tx.$queryRaw.mock.calls[1][0].text).toContain(
          'FOR SHARE OF p',
        );
        expect(h.tx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
          h.tx.finInvoice.findFirst.mock.invocationCallOrder[0],
        );
        expect(
          h.tx.finInvoice.findFirst.mock.invocationCallOrder[0],
        ).toBeLessThan(
          h.tx.accJournalEntry.findFirst.mock.invocationCallOrder[0],
        );
        expect(h.prisma.salOrder.updateMany).toHaveBeenCalledTimes(1);
      },
    );

    it('canonise aussi la description du posting sans TVA', async () => {
      const h = setup([line(2)]);
      h.prisma.accAccount.findMany.mockResolvedValue([
        { code: '411', id: 'ar' },
        { code: '701', id: 'revenue' },
      ]);
      await expect(
        h.svc.postInvoiceIssued(companyId, {
          ...input,
          amount: 100,
          amountTax: 0,
        }),
      ).resolves.toMatchObject({ outcome: 'posted' });
      expect(h.accounting.createEntry.mock.calls[0][1].description).toBe(
        `invoice:${invoiceId}`,
      );
    });

    it('conserve existing lorsque la pesée est valide', async () => {
      const h = setup([line(2)]);
      h.prisma.accJournalEntry.findFirst.mockResolvedValue(posted);
      await expect(
        h.svc.postInvoiceIssued(companyId, input),
      ).resolves.toMatchObject({ outcome: 'existing' });
      expect(h.accounting.createEntry).not.toHaveBeenCalled();
      expect(h.prisma.salOrder.updateMany).toHaveBeenCalledTimes(1);
    });

    it('vérifie la pesée verrouillée avant existing dans la transaction', async () => {
      const h = setup([line(2)]);
      h.tx.accJournalEntry.findFirst.mockResolvedValue(posted);
      await expect(
        h.svc.postInvoiceIssued(companyId, input),
      ).resolves.toMatchObject({ outcome: 'existing' });
      expect(
        h.tx.finInvoice.findFirst.mock.invocationCallOrder[0],
      ).toBeLessThan(
        h.tx.accJournalEntry.findFirst.mock.invocationCallOrder[0],
      );
      expect(h.tx.$queryRaw).toHaveBeenCalledTimes(2);
      expect(h.accounting.createEntry).not.toHaveBeenCalled();
    });

    it.each(['poids retiré', 'facture supprimée'])(
      'ne convertit pas la garde transactionnelle en existing : %s',
      async (state) => {
        const h = setup([line(2)]);
        h.tx.finInvoice.findFirst.mockResolvedValue(
          state === 'facture supprimée'
            ? null
            : { ...h.invoice, lines: [line()] },
        );
        h.tx.accJournalEntry.findFirst.mockResolvedValue(posted);
        h.prisma.accJournalEntry.findFirst
          .mockResolvedValueOnce(null)
          .mockResolvedValue(posted);
        const result = h.svc.postInvoiceIssued(companyId, input);
        await expect(result).rejects.toBeInstanceOf(
          state === 'facture supprimée' ? NotFoundException : ConflictException,
        );
        if (state === 'poids retiré')
          await expect(result).rejects.toMatchObject(weightError);
        expect(h.prisma.accJournalEntry.findFirst).toHaveBeenCalledTimes(1);
        expect(h.tx.accJournalEntry.findFirst).not.toHaveBeenCalled();
        expectNoPosting(h);
      },
    );

    it.each(['createEntry', 'postEntry'] as const)(
      'propage aussi la garde réelle levée par %s sans récupération existing',
      async (method) => {
        const h = setup([line(2)]);
        h.prisma.accJournalEntry.findFirst
          .mockResolvedValueOnce(null)
          .mockResolvedValue(posted);
        h.tx.accJournalEntry.findFirst
          .mockResolvedValueOnce(null)
          .mockResolvedValue(posted);
        h.accounting[method].mockImplementation(async () => {
          h.tx.finInvoice.findFirst
            .mockResolvedValueOnce({ ...h.invoice, lines: [line()] })
            .mockResolvedValue(h.invoice);
          await assertInvoiceWeighed(h.tx as never, companyId, invoiceId, true);
        });
        await expect(
          h.svc.postInvoiceIssued(companyId, input),
        ).rejects.toMatchObject(weightError);
        expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
        expect(h.prisma.accJournalEntry.findFirst).toHaveBeenCalledTimes(1);
        expect(h.tx.accJournalEntry.findFirst).toHaveBeenCalledTimes(1);
        expect(h.prisma.salOrder.updateMany).not.toHaveBeenCalled();
      },
    );

    it('revérifie la facture sous verrou avant de récupérer existing après une autre erreur', async () => {
      const h = setup([line(2)]);
      h.tx.finInvoice.findFirst
        .mockResolvedValueOnce(h.invoice)
        .mockResolvedValue({ ...h.invoice, lines: [line()] });
      h.tx.accJournalEntry.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValue(posted);
      h.accounting.createEntry.mockRejectedValue(
        new Error('conflit concurrent'),
      );
      await expect(
        h.svc.postInvoiceIssued(companyId, input),
      ).rejects.toMatchObject(weightError);
      expect(h.prisma.accJournalEntry.findFirst).toHaveBeenCalledTimes(1);
      expect(h.tx.accJournalEntry.findFirst).toHaveBeenCalledTimes(1);
      expect(h.prisma.$transaction).toHaveBeenCalledTimes(2);
      expect(h.tx.$queryRaw).toHaveBeenCalledTimes(4);
      expect(h.accounting.postEntry).not.toHaveBeenCalled();
      expect(h.prisma.salOrder.updateMany).not.toHaveBeenCalled();
    });

    it('récupère existing après une autre erreur uniquement si la pesée reste valide', async () => {
      const h = setup([line(2)]);
      h.tx.accJournalEntry.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValue(posted);
      h.accounting.createEntry.mockRejectedValue(
        new Error('conflit concurrent'),
      );
      await expect(
        h.svc.postInvoiceIssued(companyId, input),
      ).resolves.toMatchObject({ outcome: 'existing' });
      expect(h.prisma.$transaction).toHaveBeenCalledTimes(2);
      expect(h.tx.$queryRaw).toHaveBeenCalledTimes(4);
      expect(
        h.tx.finInvoice.findFirst.mock.invocationCallOrder[1],
      ).toBeLessThan(
        h.tx.accJournalEntry.findFirst.mock.invocationCallOrder[1],
      );
      expect(h.prisma.salOrder.updateMany).toHaveBeenCalledTimes(1);
    });
  });

  describe('AP payment posting prerequisites', () => {
    const payment = {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaab',
      apPaymentId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbc',
      amount: 950,
      amountRas: 50,
      rasApplied: true,
      entryDate: '2026-09-16',
    };
    const posted = {
      id: 'je-pay',
      number: 'JE-AP-PAY',
      status: AccEntryStatus.POSTED,
    };
    const draft = {
      id: 'draft-pay',
      number: 'JE-DRAFT',
      status: AccEntryStatus.DRAFT,
    };

    function setup(rasCode = '4326') {
      const accounts = [
        { code: '401', id: 'a-ap', active: true },
        { code: '512', id: 'a-bank', active: true },
        { code: '4326', id: 'a-ras', active: true },
      ];
      const journals = [
        { code: 'AAA', id: 'j-other', active: true },
        { code: 'BQ-AP', id: 'j-requested', active: true },
        { code: DEFAULT_GL_CODES.bankJournal, id: 'j-default', active: true },
      ];
      const prisma = {
        accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
        accAccount: {
          findMany: jest
            .fn()
            .mockImplementation(
              async ({
                where,
              }: {
                where: { code: { in: string[] }; active: boolean };
              }) =>
                accounts.filter(
                  (account) =>
                    where.code.in.includes(account.code) &&
                    account.active === where.active,
                ),
            ),
        },
        accJournal: {
          findFirst: jest
            .fn()
            .mockImplementation(
              async ({
                where,
              }: {
                where: { code?: string; active: boolean };
              }) =>
                journals.find(
                  (journal) =>
                    (!where.code || journal.code === where.code) &&
                    journal.active === where.active,
                ) ?? null,
            ),
        },
        accFiscalPeriod: {
          findFirst: jest.fn().mockResolvedValue({
            id: 'p-open',
            code: '2026-09',
            status: 'OPEN',
          }),
        },
      };
      const accounting = {
        createEntry: jest.fn().mockResolvedValue(draft),
        postEntry: jest.fn().mockResolvedValue(posted),
      };
      const mapping = {
        resolve: jest.fn().mockResolvedValue({
          ...DEFAULT_GL_CODES,
          ras: rasCode,
          bankJournal: 'BQ-AP',
        }),
      };
      const transactional = withTransaction(prisma);
      const svc = new FinanceGlPostingService(
        transactional as never,
        accounting as never,
        mapping as never,
      );
      return {
        svc,
        prisma: transactional,
        accounting,
        mapping,
        accounts,
        journals,
      };
    }

    it.each([
      { name: 'NaN net', input: { amount: NaN }, reason: 'non-finite amount' },
      {
        name: 'infinite net',
        input: { amount: Infinity },
        reason: 'non-finite amount',
      },
      {
        name: 'negative infinite net',
        input: { amount: -Infinity },
        reason: 'non-finite amount',
      },
      {
        name: 'net rounding overflow',
        input: { amount: Number.MAX_VALUE },
        reason: 'non-finite amount',
      },
      {
        name: 'gross rounding overflow',
        input: { amount: 1e305, amountRas: 1e305 },
        reason: 'non-finite amount',
      },
      { name: 'zero net', input: { amount: 0 }, reason: 'non-positive amount' },
      {
        name: 'negative net',
        input: { amount: -1 },
        reason: 'non-positive amount',
      },
      {
        name: 'tiny negative net',
        input: { amount: -0.0001 },
        reason: 'non-positive amount',
      },
      {
        name: 'net rounding to zero',
        input: { amount: 0.0001 },
        reason: 'non-positive amount',
      },
      {
        name: 'RAS without flag',
        input: { rasApplied: undefined },
        reason: 'inconsistent RAS amount',
      },
      {
        name: 'RAS with false flag',
        input: { rasApplied: false },
        reason: 'inconsistent RAS amount',
      },
      {
        name: 'zero RAS with true flag',
        input: { amountRas: 0 },
        reason: 'inconsistent RAS amount',
      },
      {
        name: 'missing RAS with true flag',
        input: { amountRas: undefined },
        reason: 'inconsistent RAS amount',
      },
      {
        name: 'RAS rounding to zero with true flag',
        input: { amountRas: 0.0001 },
        reason: 'inconsistent RAS amount',
      },
      {
        name: 'RAS rounding to zero with false flag',
        input: { amountRas: 0.0001, rasApplied: false },
        reason: 'inconsistent RAS amount',
      },
    ])('skips $name before any posting lookup', async ({ input, reason }) => {
      const { svc, prisma, accounting, mapping } = setup();
      expect(
        await svc.postApPaymentPosted(companyId, { ...payment, ...input }),
      ).toEqual({ outcome: 'skipped', reason });
      expect(prisma.accJournalEntry.findFirst).not.toHaveBeenCalled();
      expect(mapping.resolve).not.toHaveBeenCalled();
      expect(accounting.createEntry).not.toHaveBeenCalled();
      expect(accounting.postEntry).not.toHaveBeenCalled();
    });

    describe.each([true, false])(
      'invalid RAS with rasApplied=%s',
      (rasApplied) => {
        it.each([
          [NaN, 'non-finite amount'],
          [Infinity, 'non-finite amount'],
          [-Infinity, 'non-finite amount'],
          [Number.MAX_VALUE, 'non-finite amount'],
          [-1, 'negative RAS amount'],
          [-0.0001, 'negative RAS amount'],
        ])('skips RAS %s', async (amountRas, reason) => {
          const { svc, prisma, accounting } = setup();
          expect(
            await svc.postApPaymentPosted(companyId, {
              ...payment,
              amountRas,
              rasApplied,
            }),
          ).toEqual({ outcome: 'skipped', reason });
          expect(prisma.accJournalEntry.findFirst).not.toHaveBeenCalled();
          expect(accounting.createEntry).not.toHaveBeenCalled();
          expect(accounting.postEntry).not.toHaveBeenCalled();
        });
      },
    );

    it.each(['', '   '])(
      'skips withheld RAS when code is %j',
      async (rasCode) => {
        const { svc, prisma, accounting } = setup(rasCode);
        expect(await svc.postApPaymentPosted(companyId, payment)).toEqual({
          outcome: 'skipped',
          reason: 'accounting.gl.ras not configured',
        });
        expect(prisma.accAccount.findMany).not.toHaveBeenCalled();
        expect(accounting.createEntry).not.toHaveBeenCalled();
        expect(accounting.postEntry).not.toHaveBeenCalled();
      },
    );

    it.each(['missing', 'inactive'])(
      'skips %s RAS account without fallback',
      async (state) => {
        const { svc, prisma, accounting, accounts } = setup();
        if (state === 'missing') accounts.pop();
        else accounts[2].active = false;
        expect(await svc.postApPaymentPosted(companyId, payment)).toEqual({
          outcome: 'skipped',
          reason: 'missing CoA 401/512/4326',
        });
        expect(prisma.accAccount.findMany).toHaveBeenCalledTimes(1);
        expect(prisma.accAccount.findMany).toHaveBeenCalledWith({
          where: {
            companyId,
            code: { in: ['401', '512', '4326'] },
            deletedAt: null,
            active: true,
          },
        });
        expect(accounting.createEntry).not.toHaveBeenCalled();
        expect(accounting.postEntry).not.toHaveBeenCalled();
      },
    );

    it.each([
      { amountRas: 0, rasApplied: false },
      { amountRas: undefined, rasApplied: undefined },
    ])('posts exactly two lines without RAS (%j)', async (input) => {
      const { svc, prisma, accounting } = setup('');
      expect(
        await svc.postApPaymentPosted(companyId, { ...payment, ...input }),
      ).toEqual({
        outcome: 'posted',
        entryId: posted.id,
        number: posted.number,
      });
      expect(accounting.createEntry).toHaveBeenCalledWith(
        companyId,
        expect.objectContaining({
          lines: [
            {
              accountId: 'a-ap',
              debit: 950,
              credit: 0,
              lineNo: 1,
              memo: 'AP settle',
            },
            {
              accountId: 'a-bank',
              debit: 0,
              credit: 950,
              lineNo: 2,
              memo: 'Bank',
            },
          ],
        }),
        prisma,
      );
      expect(accounting.postEntry).toHaveBeenCalledWith(
        companyId,
        draft.id,
        prisma,
      );
    });

    it('débite le personnel et crédite la caisse pour un salaire en espèces', async () => {
      const { svc, prisma, accounting, accounts, journals } = setup('');
      accounts.push({
        code: DEFAULT_GL_CODES.payroll,
        id: 'a-payroll',
        active: true,
      });
      accounts.push({
        code: DEFAULT_GL_CODES.cash,
        id: 'a-cash',
        active: true,
      });
      journals.push({
        code: DEFAULT_GL_CODES.cashJournal,
        id: 'j-cash',
        active: true,
      });

      expect(
        await svc.postApPaymentPosted(companyId, {
          sourceId: payment.sourceId,
          apPaymentId: payment.apPaymentId,
          amount: 1200,
          entryDate: '2026-09-30',
          method: 'CASH',
          accountKind: 'payroll',
        }),
      ).toEqual({
        outcome: 'posted',
        entryId: posted.id,
        number: posted.number,
      });
      expect(accounting.createEntry).toHaveBeenCalledWith(
        companyId,
        expect.objectContaining({
          journalId: 'j-cash',
          lines: [
            {
              accountId: 'a-payroll',
              debit: 1200,
              credit: 0,
              lineNo: 1,
              memo: 'Payroll',
            },
            {
              accountId: 'a-cash',
              debit: 0,
              credit: 1200,
              lineNo: 2,
              memo: 'Cash',
            },
          ],
        }),
        prisma,
      );
    });

    it('posts gross/net/RAS to exactly the requested active journal', async () => {
      const { svc, prisma, accounting } = setup();
      expect(await svc.postApPaymentPosted(companyId, payment)).toEqual({
        outcome: 'posted',
        entryId: posted.id,
        number: posted.number,
      });
      expect(prisma.accJournal.findFirst).toHaveBeenCalledTimes(1);
      expect(prisma.accJournal.findFirst).toHaveBeenCalledWith({
        where: { companyId, code: 'BQ-AP', deletedAt: null, active: true },
      });
      expect(accounting.createEntry).toHaveBeenCalledWith(
        companyId,
        expect.objectContaining({
          sourceType: 'fin_ap_payment',
          sourceId: payment.sourceId,
          journalId: 'j-requested',
          lines: [
            {
              accountId: 'a-ap',
              debit: 1000,
              credit: 0,
              lineNo: 1,
              memo: 'AP settle (gross)',
            },
            {
              accountId: 'a-bank',
              debit: 0,
              credit: 950,
              lineNo: 2,
              memo: 'Bank (net)',
            },
            {
              accountId: 'a-ras',
              debit: 0,
              credit: 50,
              lineNo: 3,
              memo: 'RAS withheld',
            },
          ],
        }),
        prisma,
      );
      expect(accounting.postEntry).toHaveBeenCalledWith(
        companyId,
        draft.id,
        prisma,
      );
    });

    it.each(['missing', 'inactive'])(
      'skips %s requested journal despite other active journals',
      async (state) => {
        const { svc, prisma, accounting, journals } = setup();
        if (state === 'missing') journals.splice(1, 1);
        else journals[1].active = false;
        expect(await svc.postApPaymentPosted(companyId, payment)).toEqual({
          outcome: 'skipped',
          reason: 'no active journal',
        });
        expect(prisma.accJournal.findFirst).toHaveBeenCalledTimes(1);
        expect(prisma.accJournal.findFirst).toHaveBeenCalledWith({
          where: { companyId, code: 'BQ-AP', deletedAt: null, active: true },
        });
        expect(prisma.accFiscalPeriod.findFirst).not.toHaveBeenCalled();
        expect(accounting.createEntry).not.toHaveBeenCalled();
        expect(accounting.postEntry).not.toHaveBeenCalled();
      },
    );

    it('blocks an existing DRAFT without creating or posting a duplicate', async () => {
      const { svc, prisma, accounting, mapping } = setup();
      prisma.accJournalEntry.findFirst.mockResolvedValue(draft);
      const result = svc.postApPaymentPosted(companyId, payment);
      await expect(result).rejects.toBeInstanceOf(AccountingException);
      await expect(result).rejects.toMatchObject({
        code: ACCOUNTING_ERROR_CODES.INVALID_STATUS,
        status: HttpStatus.CONFLICT,
        message: expect.stringContaining('DRAFT'),
      });
      expect(prisma.accJournalEntry.findFirst).toHaveBeenCalledWith({
        where: {
          companyId,
          sourceType: 'fin_ap_payment',
          sourceId: payment.sourceId,
          deletedAt: null,
          status: { in: [AccEntryStatus.POSTED, AccEntryStatus.DRAFT] },
        },
      });
      expect(mapping.resolve).not.toHaveBeenCalled();
      expect(accounting.createEntry).not.toHaveBeenCalled();
      expect(accounting.postEntry).not.toHaveBeenCalled();
    });

    it.each(['createEntry', 'postEntry'] as const)(
      'blocks DRAFT found after %s failure',
      async (method) => {
        const { svc, prisma, accounting } = setup();
        prisma.accJournalEntry.findFirst
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(null)
          .mockResolvedValueOnce(draft);
        accounting[method].mockRejectedValue(new Error('posting failed'));
        const result = svc.postApPaymentPosted(companyId, payment);
        await expect(result).rejects.toBeInstanceOf(AccountingException);
        await expect(result).rejects.toMatchObject({
          code: ACCOUNTING_ERROR_CODES.INVALID_STATUS,
          status: HttpStatus.CONFLICT,
          message: expect.stringContaining('DRAFT'),
        });
        expect(prisma.accJournalEntry.findFirst).toHaveBeenCalledTimes(3);
        expect(accounting.createEntry).toHaveBeenCalledTimes(1);
        expect(accounting.postEntry).toHaveBeenCalledTimes(
          method === 'postEntry' ? 1 : 0,
        );
      },
    );

    it('returns an existing POSTED entry without creating a duplicate', async () => {
      const { svc, prisma, accounting } = setup();
      prisma.accJournalEntry.findFirst.mockResolvedValue(posted);
      expect(await svc.postApPaymentPosted(companyId, payment)).toEqual({
        outcome: 'existing',
        entryId: posted.id,
        number: posted.number,
      });
      expect(accounting.createEntry).not.toHaveBeenCalled();
      expect(accounting.postEntry).not.toHaveBeenCalled();
    });

    it('recovers only a POSTED entry after posting fails', async () => {
      const { svc, prisma, accounting } = setup();
      prisma.accJournalEntry.findFirst
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(posted);
      accounting.postEntry.mockRejectedValue(new Error('post conflict'));
      expect(await svc.postApPaymentPosted(companyId, payment)).toEqual({
        outcome: 'existing',
        entryId: posted.id,
        number: posted.number,
      });
      expect(prisma.accJournalEntry.findFirst).toHaveBeenCalledTimes(3);
      expect(accounting.createEntry).toHaveBeenCalledTimes(1);
      expect(accounting.postEntry).toHaveBeenCalledTimes(1);
    });

    it('rechecks the source under a transaction lock before creating anything', async () => {
      const h = setup();
      const tx = {
        ...h.prisma,
        $executeRaw: jest.fn().mockResolvedValue(1),
        accJournalEntry: { findFirst: jest.fn().mockResolvedValue(posted) },
      };
      h.prisma.$transaction.mockImplementation(async (work) => work(tx));
      expect(await h.svc.postApPaymentPosted(companyId, payment)).toEqual({
        outcome: 'existing',
        entryId: posted.id,
        number: posted.number,
      });
      expect(tx.$executeRaw.mock.calls[0][0].text).toContain(
        'pg_advisory_xact_lock',
      );
      expect(tx.$executeRaw.mock.calls[0][0].values).toEqual([
        `finance-gl:${companyId}:fin_ap_payment:${payment.sourceId}`,
      ]);
      expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
        tx.accJournalEntry.findFirst.mock.invocationCallOrder[0],
      );
      expect(h.accounting.createEntry).not.toHaveBeenCalled();
      expect(h.accounting.postEntry).not.toHaveBeenCalled();
    });

    it('keeps skipped errors when no entry exists after posting fails', async () => {
      const { svc, accounting } = setup();
      accounting.postEntry.mockRejectedValue(new Error('posting failed'));
      expect(await svc.postApPaymentPosted(companyId, payment)).toEqual({
        outcome: 'skipped',
        reason: 'posting failed',
      });
      expect(accounting.createEntry).toHaveBeenCalledTimes(1);
      expect(accounting.postEntry).toHaveBeenCalledTimes(1);
    });
  });
});
