import assert from 'node:assert/strict';
import { renderInvoiceHtml } from './invoice-pdf.service';

function baseModel(overrides: Record<string, unknown> = {}) {
  return {
    number: 'INV-2026-0001',
    label: 'Facture SO-1 · SH-1',
    status: 'ISSUED',
    currency: 'TND',
    issuedAt: '2026-09-18',
    dueDate: null,
    company: {
      legalName: 'FATTORIE COVELLI GROUP sarl',
      addressLine1: '3ET, "GOLDEN TOWERS" B 3-5',
      addressLine2: null,
      city: '1082, CENTRE URBAN DU NORD',
      phone: '+216 71537867',
      email: 'fattoriecovelligroup@gmail.com',
      website: 'www.fattoriecovelli.it',
      fiscalMatricule: '1327082/N/A/M/000',
      factorySite: 'SANHAJA KM 8 Route de Bizerte',
      logoDataUri: null,
    },
    customerName: 'Fromagerie Demo',
    customerCode: 'C-DEMO',
    customerTaxId: '000907/N/P/000',
    customerPaymentTerms: '2 PAIEMENT DIRECT',
    customerSalesRep: null,
    shippingAddress: { line1: '12 rue de test', line2: null, city: 'Tunis' },
    orderNumber: 'SO-1',
    warehouseCode: 'DEP-01',
    shipment: null,
    amountHt: '100.000',
    amountTax: '19.000',
    amountFodec: '0.000',
    amountTimbre: '0.000',
    amountTotal: '119.000',
    amountPaid: '0.000',
    lines: [
      {
        lineNo: 1,
        sku: 'FR-1',
        description: 'Fromage',
        uom: 'KG',
        qty: '10.000',
        lot: 'L2026-01',
        unitPriceHt: '10.000',
        discountPct: '10.00',
        unitNet: '9.000',
        amountHt: '90.000',
        taxCode: 'TVA19',
        amountTax: '17.100',
      },
    ],
    taxSummary: [
      { code: 'TVA19', label: 'TVA 19%', amountHt: '90.000', amountTax: '17.100' },
    ],
    ...overrides,
  };
}

describe('InvoicePdfService HTML (D315, layout D338)', () => {
  it('renders the FATTURA layout with emitter, lines and net to pay', () => {
    const html = renderInvoiceHtml(baseModel());
    assert.match(html, /FATTURA/);
    assert.match(html, /INV-2026-0001/);
    assert.match(html, /FATTORIE COVELLI GROUP sarl/);
    assert.match(html, /1327082\/N\/A\/M\/000/);
    assert.match(html, /Spett\.le/);
    assert.match(html, /C-DEMO/);
    assert.match(html, /L2026-01/);
    assert.match(html, /PRIX NET/);
    assert.match(html, /Total net a payer/);
    assert.match(html, /SIGNATURE du Client/);
    assert.match(html, /CONDITIONS GENERALES DE VENTE/);
  });

  it('hides zero FODEC/timbre rows', () => {
    const html = renderInvoiceHtml(baseModel());
    assert.doesNotMatch(html, /FODEC/);
    assert.doesNotMatch(html, /Timbre/);
  });

  it('shows FODEC/timbre rows only when amounts > 0', () => {
    const html = renderInvoiceHtml(
      baseModel({
        amountFodec: '1.000',
        amountTimbre: '0.600',
        amountTotal: '120.600',
        lines: [],
        taxSummary: [],
      }),
    );
    assert.match(html, /FODEC/);
    assert.match(html, /Timbre/);
  });

  it('subtracts advances from the total net a payer', () => {
    const html = renderInvoiceHtml(
      baseModel({ amountPaid: '19.000' }),
    );
    assert.match(html, /advances/);
    assert.match(html, /100,000/); // 119.000 - 19.000
  });

  it('renders exonerated tax summary as ESENTE', () => {
    const html = renderInvoiceHtml(
      baseModel({
        amountTax: '0.000',
        amountTotal: '100.000',
        taxSummary: [{ code: 'EXO', label: 'Exonéré', amountHt: '100.000', amountTax: '0.000' }],
      }),
    );
    assert.match(html, /ESENTE/);
  });
});
