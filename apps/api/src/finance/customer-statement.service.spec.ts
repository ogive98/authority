import { HttpStatus } from '@nestjs/common';
import {
  buildCustomerStatement,
  type StatementSource,
} from './customer-statement.service';
import { FINANCE_ERROR_CODES } from './finance.constants';
import { FinanceException } from './finance.exception';

const CUSTOMER = {
  id: 'c1',
  code: 'CLI-001',
  name: 'Client Test',
  taxId: '1234567',
};

function emptySource(): StatementSource {
  return {
    invoices: [],
    creditNotes: [],
    payments: [],
    openItems: [],
    manualAllocations: [],
  };
}

describe('buildCustomerStatement (D349)', () => {
  it('runs a partial payment through the ledger', () => {
    const source: StatementSource = {
      ...emptySource(),
      invoices: [
        {
          id: 'inv1',
          number: 'FA-2026-0001',
          date: '2026-03-01',
          dueDate: '2026-03-31',
          amountTotal: 100,
          currency: 'TND',
          amountPaid: 40,
          amountCredited: 0,
          remaining: 60,
        },
      ],
      payments: [
        {
          id: 'p1',
          number: 'ENC-2026-0001',
          date: '2026-03-10',
          amount: 40,
          currency: 'TND',
          method: 'CASH',
          reference: null,
        },
      ],
    };

    const statement = buildCustomerStatement(
      CUSTOMER,
      source,
      { from: null, to: null },
      new Date('2026-03-31T10:00:00.000Z'),
    );

    expect(statement.rows.map((r) => r.kind)).toEqual(['INVOICE', 'PAYMENT']);
    expect(statement.rows[0].balance).toBe('100.000');
    expect(statement.rows[1].balance).toBe('60.000');
    expect(statement.totalDebit).toBe('100.000');
    expect(statement.totalCredit).toBe('40.000');
    expect(statement.closingBalance).toBe('60.000');
    expect(statement.invoices[0].amountPaid).toBe('40.000');
    expect(statement.invoices[0].remaining).toBe('60.000');
  });

  it('applies a credit note and keeps the invoice balance aligned', () => {
    const source: StatementSource = {
      ...emptySource(),
      invoices: [
        {
          id: 'inv1',
          number: 'FA-2026-0002',
          date: '2026-03-01',
          dueDate: null,
          amountTotal: 100,
          currency: 'TND',
          amountPaid: 20,
          amountCredited: 30,
          remaining: 50,
        },
      ],
      creditNotes: [
        {
          id: 'cn1',
          number: 'AV-2026-0001',
          invoiceNumber: 'FA-2026-0002',
          date: '2026-03-05',
          amountTotal: 30,
          currency: 'TND',
        },
      ],
      payments: [
        {
          id: 'p1',
          number: 'ENC-2026-0002',
          date: '2026-03-06',
          amount: 20,
          currency: 'TND',
          method: 'BANK_TRANSFER',
          reference: 'VIR-1',
        },
      ],
    };

    const statement = buildCustomerStatement(
      CUSTOMER,
      source,
      { from: null, to: null },
      new Date('2026-03-31T10:00:00.000Z'),
    );

    expect(statement.rows.map((r) => r.kind)).toEqual([
      'INVOICE',
      'CREDIT_NOTE',
      'PAYMENT',
    ]);
    expect(statement.rows.map((r) => r.balance)).toEqual([
      '100.000',
      '70.000',
      '50.000',
    ]);
    expect(statement.rows[1].invoiceNumber).toBe('FA-2026-0002');
    expect(statement.invoices[0].amountCredited).toBe('30.000');
    expect(statement.invoices[0].remaining).toBe('50.000');
  });

  it('computes an opening balance before the period', () => {
    const source: StatementSource = {
      ...emptySource(),
      invoices: [
        {
          id: 'inv0',
          number: 'FA-2026-0001',
          date: '2026-01-15',
          dueDate: null,
          amountTotal: 200,
          currency: 'TND',
          amountPaid: 50,
          amountCredited: 0,
          remaining: 150,
        },
        {
          id: 'inv1',
          number: 'FA-2026-0002',
          date: '2026-02-10',
          dueDate: null,
          amountTotal: 80,
          currency: 'TND',
          amountPaid: 0,
          amountCredited: 0,
          remaining: 80,
        },
      ],
      payments: [
        {
          id: 'p1',
          number: 'ENC-2026-0001',
          date: '2026-01-20',
          amount: 50,
          currency: 'TND',
          method: 'CASH',
          reference: null,
        },
      ],
    };

    const statement = buildCustomerStatement(
      CUSTOMER,
      source,
      { from: '2026-02-01', to: '2026-02-28' },
      new Date('2026-02-28T10:00:00.000Z'),
    );

    expect(statement.openingBalance).toBe('150.000');
    expect(statement.rows).toHaveLength(1);
    expect(statement.rows[0].number).toBe('FA-2026-0002');
    expect(statement.rows[0].balance).toBe('230.000');
    expect(statement.closingBalance).toBe('230.000');
    expect(statement.totalDebit).toBe('80.000');
  });

  it('includes manual open items and manual allocations', () => {
    const source: StatementSource = {
      ...emptySource(),
      openItems: [
        {
          id: 'oi1',
          number: 'FIN-2026-0001',
          date: '2026-03-02',
          dueDate: null,
          amountTotal: 75,
          currency: 'TND',
        },
      ],
      manualAllocations: [
        {
          id: 'a1',
          date: '2026-03-03',
          amount: 25,
          currency: 'TND',
          note: 'Espèces remises au bureau',
        },
      ],
    };

    const statement = buildCustomerStatement(
      CUSTOMER,
      source,
      { from: null, to: null },
      new Date('2026-03-31T10:00:00.000Z'),
    );

    expect(statement.rows.map((r) => r.kind)).toEqual([
      'OPEN_ITEM',
      'ALLOCATION',
    ]);
    expect(statement.rows[1].balance).toBe('50.000');
    expect(statement.rows[1].reference).toBe('Espèces remises au bureau');
  });

  it('refuses to sum several currencies', () => {
    const source: StatementSource = {
      ...emptySource(),
      invoices: [
        {
          id: 'inv1',
          number: 'FA-1',
          date: '2026-03-01',
          dueDate: null,
          amountTotal: 10,
          currency: 'TND',
          amountPaid: 0,
          amountCredited: 0,
          remaining: 10,
        },
        {
          id: 'inv2',
          number: 'FA-2',
          date: '2026-03-01',
          dueDate: null,
          amountTotal: 10,
          currency: 'EUR',
          amountPaid: 0,
          amountCredited: 0,
          remaining: 10,
        },
      ],
    };

    try {
      buildCustomerStatement(
        CUSTOMER,
        source,
        { from: null, to: null },
        new Date(),
      );
      fail('expected FinanceException');
    } catch (error) {
      expect(error).toBeInstanceOf(FinanceException);
      const ex = error as FinanceException;
      expect(ex.code).toBe(FINANCE_ERROR_CODES.STATEMENT_MULTI_CURRENCY);
      expect(ex.getStatus()).toBe(HttpStatus.CONFLICT);
    }
  });

  it('rejects an invalid period', () => {
    expect(() =>
      buildCustomerStatement(
        CUSTOMER,
        emptySource(),
        { from: '2026-02-30', to: null },
        new Date(),
      ),
    ).toThrow(FinanceException);

    try {
      buildCustomerStatement(
        CUSTOMER,
        emptySource(),
        { from: '2026-03-10', to: '2026-03-01' },
        new Date(),
      );
      fail('expected FinanceException');
    } catch (error) {
      expect((error as FinanceException).code).toBe(
        FINANCE_ERROR_CODES.STATEMENT_PERIOD_INVALID,
      );
    }
  });

  it('keeps millime rounding under control', () => {
    const source: StatementSource = {
      ...emptySource(),
      invoices: [
        {
          id: 'inv1',
          number: 'FA-1',
          date: '2026-03-01',
          dueDate: null,
          amountTotal: 0.1,
          currency: 'TND',
          amountPaid: 0,
          amountCredited: 0,
          remaining: 0.1,
        },
      ],
      payments: [
        {
          id: 'p1',
          number: 'ENC-1',
          date: '2026-03-02',
          amount: 0.2,
          currency: 'TND',
          method: 'CASH',
          reference: null,
        },
      ],
    };

    const statement = buildCustomerStatement(
      CUSTOMER,
      source,
      { from: null, to: null },
      new Date(),
    );

    expect(statement.closingBalance).toBe('-0.100');
  });
});
