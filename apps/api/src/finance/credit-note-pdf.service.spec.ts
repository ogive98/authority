import assert from 'node:assert/strict';

jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../documents/documents.service', () => ({
  DocumentsService: class {},
}));
jest.mock('../common/pdf-renderer.service', () => ({
  PdfRendererService: class {},
}));

import {
  renderCreditNoteHtml,
  type CreditNotePdfModel,
} from './credit-note-pdf.service';

function baseModel(
  overrides: Partial<CreditNotePdfModel> = {},
): CreditNotePdfModel {
  return {
    number: 'AV-2026-0007',
    status: 'ISSUED',
    currency: 'TND',
    issuedAt: '2026-10-02',
    createdAt: '2026-10-01T09:30:00.000Z',
    reason: 'Retour marchandise non conforme',
    notes: null,
    company: {
      legalName: 'FATTORIE COVELLI GROUP sarl',
      addressLine1: '3ET, "GOLDEN TOWERS" B 3-5',
      addressLine2: null,
      city: '1082, CENTRE URBAN DU NORD',
      phone: '+216 71537867',
      email: 'contact@example.tn',
      website: null,
      fiscalMatricule: '1327082/N/A/M/000',
      logoDataUri: null,
    },
    customer: {
      name: 'Fromagerie Demo',
      code: 'C-DEMO',
      taxId: '000907/N/P/000',
      addressLines: ['12 rue de la Laiterie', 'Bizerte'],
    },
    invoice: {
      number: 'INV-2026-0001',
      issuedAt: '2026-09-18',
    },
    amountHt: '30',
    amountTax: '5.7',
    amountFodec: '0.3',
    amountTimbre: '0.6',
    amountTotal: '36.6',
    amountAppliedToAr: '20',
    amountUnapplied: '16.6',
    lines: [
      {
        lineNo: 1,
        description: 'Mozzarella fior di latte',
        qty: '10',
        unitPriceHt: '3',
        taxCode: 'TVA19',
        amountHt: '30',
        amountTax: '5.7',
        amountTtc: '35.7',
      },
    ],
    ...overrides,
  };
}

describe('renderCreditNoteHtml', () => {
  it('renders the title, number, invoice reference and status', () => {
    const html = renderCreditNoteHtml(baseModel());
    assert.match(html, /<title>AVOIR AV-2026-0007<\/title>/);
    assert.match(
      html,
      /Facture d'origine : <b>INV-2026-0001<\/b> du 18-09-2026/,
    );
    assert.match(html, /Statut : Émis/);
    assert.match(html, /Date : 02-10-2026/);
    assert.doesNotMatch(html, /class="watermark"/);
  });

  it('prints the frozen amounts with FODEC and Timbre surcharges', () => {
    const html = renderCreditNoteHtml(baseModel());
    assert.match(html, /Total HT<\/td><td class="n">30,000 D\.T\./);
    assert.match(html, /Total TVA<\/td><td class="n">5,700 D\.T\./);
    assert.match(html, /<td>FODEC<\/td><td class="n">0,300 D\.T\./);
    assert.match(html, /<td>Timbre<\/td><td class="n">0,600 D\.T\./);
    assert.match(html, /Total avoir TTC<\/td><td class="n">36,600 D\.T\./);
    assert.match(html, /Appliqué sur créance<\/td><td class="n">20,000 D\.T\./);
    assert.match(
      html,
      /Crédit client non appliqué<\/td><td class="n">16,600 D\.T\./,
    );
  });

  it('hides zero surcharges', () => {
    const html = renderCreditNoteHtml(
      baseModel({ amountFodec: '0', amountTimbre: '0' }),
    );
    assert.doesNotMatch(html, /<td>FODEC<\/td>/);
    assert.doesNotMatch(html, /<td>Timbre<\/td>/);
  });

  it('renders credit note lines with tax code and escaped description', () => {
    const html = renderCreditNoteHtml(
      baseModel({
        lines: [
          {
            lineNo: 1,
            description: '<script>alert("x")</script> & filone',
            qty: '2',
            unitPriceHt: '4.5',
            taxCode: 'TVA7',
            amountHt: '9',
            amountTax: '0.63',
            amountTtc: '9.63',
          },
        ],
      }),
    );
    assert.match(
      html,
      /&lt;script&gt;alert\(&quot;x&quot;\)&lt;\/script&gt; &amp; filone/,
    );
    assert.doesNotMatch(html, /<script>alert/);
    assert.match(html, /<td class="c">TVA7<\/td>/);
  });

  it('escapes customer, company and invoice identifiers', () => {
    const html = renderCreditNoteHtml(
      baseModel({
        customer: {
          name: 'Client <b>X</b>',
          code: 'C"1',
          taxId: null,
          addressLines: ['Rue & Co'],
        },
        invoice: { number: 'INV<1>', issuedAt: null },
      }),
    );
    assert.match(html, /Client &lt;b&gt;X&lt;\/b&gt;/);
    assert.match(html, /Code : C&quot;1/);
    assert.match(html, /Rue &amp; Co/);
    assert.match(html, /Facture d'origine : <b>INV&lt;1&gt;<\/b>/);
  });

  it('watermarks drafts and cancelled credit notes', () => {
    const draft = renderCreditNoteHtml(baseModel({ status: 'DRAFT' }));
    assert.match(draft, /<div class="watermark">BROUILLON — NON ÉMIS<\/div>/);
    assert.match(draft, /Statut : Brouillon/);

    const cancelled = renderCreditNoteHtml(baseModel({ status: 'CANCELLED' }));
    assert.match(cancelled, /<div class="watermark">ANNULÉ<\/div>/);
  });

  it('falls back to the creation date when issuedAt is missing', () => {
    const html = renderCreditNoteHtml(baseModel({ issuedAt: null }));
    assert.match(html, /Date : 01-10-2026/);
  });

  it('renders an empty state when the credit note has no line', () => {
    const html = renderCreditNoteHtml(baseModel({ lines: [] }));
    assert.match(html, /<td colspan="8">Aucune ligne\.<\/td>/);
  });
});
