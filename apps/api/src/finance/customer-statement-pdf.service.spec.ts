import { BadRequestException } from '@nestjs/common';
import {
  parseStatementSection,
  renderCustomerStatementHtml,
} from './customer-statement-pdf.service';
import type { CustomerStatementDto } from './customer-statement.service';

const statement: CustomerStatementDto = {
  customer: {
    id: 'c1',
    code: 'C-ATLAS',
    name: 'Atlas Distribution',
    taxId: '1234567/A',
  },
  currency: 'TND',
  from: null,
  to: null,
  generatedAt: '2026-11-04T09:00:00.000Z',
  openingBalance: '0.000',
  totalDebit: '105.000',
  totalCredit: '0.000',
  closingBalance: '105.000',
  rows: [
    {
      id: 'r1',
      kind: 'INVOICE',
      date: '2026-11-03',
      label: 'Facture',
      number: 'INV-2026-0030',
      invoiceNumber: 'INV-2026-0030',
      dueDate: '2026-12-03',
      debit: '105.000',
      credit: '0.000',
      balance: '105.000',
      method: null,
      reference: null,
    },
  ],
  invoices: [
    {
      id: 'i1',
      number: 'INV-2026-0030',
      date: '2026-11-03',
      dueDate: '2026-12-03',
      amountTotal: '127.500',
      amountPaid: '0.000',
      amountCredited: '0.000',
      remaining: '127.500',
      currency: 'TND',
    },
  ],
};

const company = {
  legalName: 'Fattorie Covelli',
  addressLine1: null,
  addressLine2: null,
  city: null,
  phone: null,
  email: null,
  website: null,
  fiscalMatricule: null,
  logoDataUri: null,
};

describe('renderCustomerStatementHtml — sections', () => {
  it('renders both tables for the full statement', () => {
    const html = renderCustomerStatementHtml(statement, company);
    expect(html).toContain('Mouvements');
    expect(html).toContain('Situation des factures de la période');
    expect(html).toContain('INV-2026-0030');
  });

  it('keeps only the movements table when section = MOUVEMENTS', () => {
    const html = renderCustomerStatementHtml(statement, company, 'MOUVEMENTS');
    expect(html).toContain('RELEVÉ DE COMPTE — MOUVEMENTS');
    expect(html).toContain('Mouvements');
    expect(html).not.toContain('Situation des factures de la période');
  });

  it('keeps only the invoice table when section = INVOICES', () => {
    const html = renderCustomerStatementHtml(statement, company, 'INVOICES');
    expect(html).toContain('RELEVÉ DE COMPTE — SITUATION DES FACTURES');
    expect(html).toContain('Situation des factures de la période');
    expect(html).not.toContain('Type d&#039;opération');
    expect(html).not.toContain("Type d'opération");
  });
});

describe('parseStatementSection', () => {
  it('accepts both sections case-insensitively', () => {
    expect(parseStatementSection('mouvements')).toBe('MOUVEMENTS');
    expect(parseStatementSection(' INVOICES ')).toBe('INVOICES');
  });

  it('returns null for an empty value', () => {
    expect(parseStatementSection(undefined)).toBeNull();
    expect(parseStatementSection('')).toBeNull();
  });

  it('rejects an unknown section', () => {
    expect(() => parseStatementSection('BAD')).toThrow(BadRequestException);
  });
});
