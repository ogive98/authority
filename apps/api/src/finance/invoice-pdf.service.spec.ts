import assert from 'node:assert/strict';

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../documents/documents.service', () => ({
  DocumentsService: class {},
}));
jest.mock('../audit/outbox.service', () => ({ OutboxService: class {} }));
jest.mock('../common/pdf-renderer.service', () => ({
  PdfRendererService: class {},
}));

import { renderInvoiceHtml, type InvoicePdfModel } from './invoice-pdf.service';
import { INVOICE_PRINT_DEFAULTS } from './invoice-print-settings.constants';

function baseModel(overrides: Partial<InvoicePdfModel> = {}): InvoicePdfModel {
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
    customerPrintSettings: {},
    printTexts: { ...INVOICE_PRINT_DEFAULTS },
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
      {
        code: 'TVA19',
        label: 'TVA 19%',
        amountHt: '90.000',
        amountTax: '17.100',
      },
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
    const html = renderInvoiceHtml(baseModel({ amountPaid: '19.000' }));
    assert.match(html, /advances/);
    assert.match(html, /100,000/); // 119.000 - 19.000
  });

  it('renders exonerated tax summary as ESENTE', () => {
    const html = renderInvoiceHtml(
      baseModel({
        amountTax: '0.000',
        amountTotal: '100.000',
        taxSummary: [
          {
            code: 'EXO',
            label: 'Exonéré',
            amountHt: '100.000',
            amountTax: '0.000',
          },
        ],
      }),
    );
    assert.match(html, /ESENTE/);
  });

  it.each([0, 1, 2])('keeps the product grid with %i lines', (count) => {
    const model = baseModel();
    model.lines = Array.from({ length: count }, () => ({ ...model.lines[0] }));
    const html = renderInvoiceHtml(model);
    expect(html).toContain('height: 85mm');
    expect(html).toContain('<tr class="grid-space" aria-hidden="true">');
    expect(html.match(/class="product-row"/g) ?? []).toHaveLength(count);
    expect(html).not.toContain('overflow: hidden');
    expect(html).not.toContain('<br/>1</td>');
    expect(html).toContain('counter(pages)');
  });

  it('prints client fields and due date without changing totals', () => {
    const model = baseModel({
      dueDate: '2026-10-31',
      customerPrintSettings: {
        bank: 'BANQUE CLIENT',
        packagingContribution: '999,000',
        transportFees: '888,000',
        totalFees: '1887,000',
        transportBy: 'Client',
        productAppearance: 'Réfrigérés',
        transportReason: 'VENTE',
        packageCount: '4',
        weightKg: '20',
        transportMode: 'Camion frigorifique',
      },
    });
    const before = JSON.stringify(model);
    const html = renderInvoiceHtml(model);
    for (const value of Object.values(model.customerPrintSettings))
      expect(html).toContain(value);
    expect(html).toContain('31-10-2026');
    expect(html).toMatch(/Total net a payer<\/td><td class="n">119,000/);
    expect(JSON.stringify(model)).toBe(before);
  });

  it('escapes configurable text and permits empty mentions', () => {
    const html = renderInvoiceHtml(
      baseModel({
        customerPrintSettings: { bank: '<img src=x onerror=alert(1)>' },
        printTexts: {
          terms: '<script>alert(1)</script>\nSuite',
          healthNotice: '',
          claimsNotice: '',
          taxNotice: '',
        },
      }),
    );
    expect(html).toContain('&lt;script&gt;alert(1)&lt;/script&gt;');
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<script>');
    expect(html).not.toContain(INVOICE_PRINT_DEFAULTS.taxNotice);
    expect(html).not.toContain(INVOICE_PRINT_DEFAULTS.healthNotice);
    expect(html).not.toContain(INVOICE_PRINT_DEFAULTS.terms);
  });

  it('keeps every product and long descriptions on multipage invoices', () => {
    const model = baseModel();
    model.lines = Array.from({ length: 80 }, (_, i) => ({
      ...model.lines[0],
      lineNo: i + 1,
      description: `PRODUIT-${i + 1} ${'Description détaillée '.repeat(15)}`,
    }));
    const html = renderInvoiceHtml(model);
    expect(html.match(/class="product-row"/g)).toHaveLength(80);
    expect(html).toContain('PRODUIT-80');
    expect(html).toContain('Description détaillée '.repeat(15));
  });

  it('prints shipment times in Tunisia and keeps the transport mode separate', () => {
    const html = renderInvoiceHtml(
      baseModel({
        shipment: {
          number: 'BL-42',
          driverLabel: 'Livraison',
          dispatchedAt: '2026-10-26T09:30:00Z',
          completedAt: '2026-10-26T12:00:00Z',
        },
        customerPrintSettings: { transportMode: 'Camion' },
      }),
    );
    expect(html).toContain('BL-42');
    expect(html).toContain('10:30');
    expect(html).toContain('13:00');
    expect(html).toContain('<td class="small">Camion</td>');
  });
});
