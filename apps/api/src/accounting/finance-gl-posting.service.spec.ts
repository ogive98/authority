import { DEFAULT_GL_CODES } from './accounting.constants';
import { FinanceGlPostingService } from './finance-gl-posting.service';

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

  it('skips invoice post when CoA missing', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      prisma as never,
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
        }),
      },
    };
    const accounting = {
      createEntry: jest.fn(),
      postEntry: jest.fn(),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'posted-1', number: 'JE-1' }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
    );
  });

  it('merges FODEC/timbre into VAT line when no Prefs CoA (D336)', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'posted-1', number: 'JE-1' }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'posted-1', number: 'JE-1' }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
    );
  });

  it('posts credit note VAT split as inverse of invoice', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'posted-cn', number: 'JE-CN' }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
    );
  });

  it('skips bank fee when Prefs bank_fee empty', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    const accounting = {
      createEntry: jest.fn(),
      postEntry: jest.fn(),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'posted-fee', number: 'JE-FEE' }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
    );
  });

  it('deaccounts invoice GL via reverse', async () => {
    const prisma = {
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
      },
      salOrder: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      accJournalEntry: {
        findFirst: jest.fn().mockResolvedValue(null),
        findMany: jest.fn().mockResolvedValue([
          { id: 'je-1', number: 'JE-1' },
        ]),
        update: jest.fn().mockResolvedValue({}),
      },
    };
    const accounting = {
      createEntry: jest.fn(),
      postEntry: jest.fn(),
      reverseEntry: jest
        .fn()
        .mockResolvedValue({ id: 'rev-1', number: 'JE-2' }),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      prisma as never,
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
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'je-ap', number: 'JE-AP-1' }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'je-vat', number: 'JE-VAT-IN' }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
    );
  });

  it('keeps two-line AP bill TTC when vat_input Prefs empty (D276)', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'je-ttc', number: 'JE-TTC' }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
    );
  });

  it('posts AP payment Dr AP / Cr bank (D273)', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'je-pay', number: 'JE-AP-PAY' }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'je-ras', number: 'JE-RAS' }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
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
    );
  });

  it('keeps two-line AP payment when RAS applied but Prefs ras empty', async () => {
    const prisma = {
      accJournalEntry: { findFirst: jest.fn().mockResolvedValue(null) },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue({ salesOrderId: null }),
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
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'je-pay', number: 'JE-AP-PAY' }),
      reverseEntry: jest.fn(),
    };
    const svc = new FinanceGlPostingService(
      prisma as never,
      accounting as never,
      glMapping as never,
    );
    await svc.postApPaymentPosted(companyId, {
      sourceId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaab',
      apPaymentId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbc',
      amount: 950,
      amountRas: 50,
      rasApplied: true,
      entryDate: '2026-09-16',
    });
    expect(accounting.createEntry).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        lines: [
          expect.objectContaining({ accountId: 'a-ap', debit: 950 }),
          expect.objectContaining({ accountId: 'a-bank', credit: 950 }),
        ],
      }),
    );
  });
});
