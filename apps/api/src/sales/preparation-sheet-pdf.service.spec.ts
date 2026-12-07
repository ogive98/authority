import assert from 'node:assert/strict';
import { PreparationSheetPdfService } from './preparation-sheet-pdf.service';
import type { SalesPreparationSheet } from './sales.service';

function sheet(): SalesPreparationSheet {
  return {
    date: '2026-10-23',
    drivers: [
      {
        driverId: 'e1',
        driverLabel: 'Zouhaier',
        orders: [
          {
            orderId: 'o1',
            number: 'SO-1',
            customerId: 'c1',
            customerCode: 'C-1',
            customerName: 'Fromagerie Demo',
            requestedDate: '2026-10-23',
            stockShortage: false,
            version: 1,
            lines: [
              {
                productId: 'p1',
                sku: 'FR-1',
                name: 'Mozzarella',
                uom: 'kg',
                qty: '5.000',
                deliveredQty: '0.000',
                remainingQty: '5.000',
                availableQty: '10.000',
                unitPrice: '12.500',
                lineTotal: '62.500',
              },
              {
                productId: 'p2',
                sku: 'FR-2',
                name: 'Burrata',
                uom: 'kg',
                qty: '66.000',
                deliveredQty: '0.000',
                remainingQty: '66.000',
                availableQty: '80.000',
                unitPrice: '15.000',
                lineTotal: '990.000',
              },
            ],
          },
          {
            orderId: 'o2',
            number: 'SO-2',
            customerId: 'c2',
            customerCode: 'C-2',
            customerName: 'Carrefour Sfax',
            requestedDate: '2026-10-23',
            stockShortage: false,
            version: 1,
            lines: [
              {
                productId: 'p1',
                sku: 'FR-1',
                name: 'Mozzarella',
                uom: 'kg',
                qty: '10.000',
                deliveredQty: '0.000',
                remainingQty: '10.000',
                availableQty: '10.000',
                unitPrice: '12.500',
                lineTotal: '125.000',
              },
            ],
          },
        ],
        clients: [
          {
            customerId: 'c1',
            customerCode: 'C-1',
            customerName: 'Fromagerie Demo',
            orderIds: ['o1'],
            totals: {
              orderCount: 1,
              lineCount: 2,
              qtyByUom: [{ uom: 'kg', ordered: '71.000', remaining: '71.000' }],
              amounts: [{ currency: 'TND', total: '1052.500' }],
            },
          },
          {
            customerId: 'c2',
            customerCode: 'C-2',
            customerName: 'Carrefour Sfax',
            orderIds: ['o2'],
            totals: {
              orderCount: 1,
              lineCount: 1,
              qtyByUom: [{ uom: 'kg', ordered: '10.000', remaining: '10.000' }],
              amounts: [{ currency: 'TND', total: '125.000' }],
            },
          },
        ],
        totals: {
          orderCount: 2,
          lineCount: 3,
          qtyByUom: [{ uom: 'kg', ordered: '81.000', remaining: '81.000' }],
          amounts: [{ currency: 'TND', total: '1177.500' }],
        },
      },
    ],
    totals: {
      orderCount: 2,
      lineCount: 3,
      qtyByUom: [{ uom: 'kg', ordered: '81.000', remaining: '81.000' }],
      amounts: [{ currency: 'TND', total: '1177.500' }],
    },
  };
}

describe('PreparationSheetPdfService HTML (D339)', () => {
  const svc = new PreparationSheetPdfService(
    {} as never,
    {} as never,
    {} as never,
    {} as never,
  );

  it('renders a driver sheet with client lines, empty box and article totals', () => {
    const html = svc.renderHtml(sheet(), 'driver', 'e1');
    assert.match(html, /Livreur : Zouhaier/);
    assert.match(html, /Fromagerie Demo/);
    assert.match(html, /Carrefour Sfax/);
    assert.match(html, /Mozzarella/);
    assert.match(html, /5\.000 kg/);
    assert.match(html, /66\.000 kg/);
    assert.match(html, /Total des articles commandés — tous clients/);
    assert.match(html, />15 kg</);
    assert.match(html, /td class="box"/);
  });

  it('renders the general production sheet with per-driver and grand totals', () => {
    const html = svc.renderHtml(sheet(), 'general');
    assert.match(html, /Feuille de préparation générale — Production/);
    assert.match(html, /Zouhaier 15kg/);
    assert.match(html, /66/);
  });

  it('renders all = driver sections + general section', () => {
    const html = svc.renderHtml(sheet(), 'all');
    assert.match(html, /Livreur : Zouhaier/);
    assert.match(html, /Feuille de préparation générale — Production/);
  });

  it('escapes HTML in client and product names', () => {
    const s = sheet();
    s.drivers[0].clients[0].customerName = '<b>evil</b>';
    const html = svc.renderHtml(s, 'driver', 'e1');
    assert.doesNotMatch(html, /<b>evil<\/b>/);
    assert.match(html, /&lt;b&gt;evil&lt;\/b&gt;/);
  });

  it('agrège les totaux par client à travers plusieurs commandes', () => {
    const s = sheet();
    s.drivers[0].orders.push({
      orderId: 'o3',
      number: 'SO-3',
      customerId: 'c1',
      customerCode: 'C-1',
      customerName: 'Fromagerie Demo',
      requestedDate: '2026-10-23',
      stockShortage: false,
      version: 1,
      lines: [
        {
          productId: 'p1',
          sku: 'FR-1',
          name: 'Mozzarella',
          uom: 'kg',
          qty: '3.000',
          deliveredQty: '0.000',
          remainingQty: '3.000',
          availableQty: '10.000',
          unitPrice: '12.500',
          lineTotal: '37.500',
        },
        {
          productId: 'p3',
          sku: 'FR-3',
          name: 'Burrata pièce',
          uom: 'pcs',
          qty: '12.000',
          deliveredQty: '0.000',
          remainingQty: '12.000',
          availableQty: '20.000',
          unitPrice: '3.000',
          lineTotal: '36.000',
        },
      ],
    });
    const html = svc.renderHtml(s, 'driver', 'e1');
    assert.match(html, /Totaux par client/);
    assert.match(html, /8 kg/);
    assert.match(html, /12 pcs/);
    assert.match(html, /10 kg/);
    assert.match(html, /18 kg/);
  });
});

describe('PreparationSheetPdfService.sendByEmail (D339)', () => {
  function mocks(
    emp: { email: string | null; userEmail: string | null } | null,
  ) {
    const prisma = {
      hrEmployee: {
        findFirst: () =>
          emp
            ? {
                email: emp.email,
                displayName: 'Zouhaier',
                user: emp.userEmail ? { email: emp.userEmail } : null,
              }
            : null,
      },
    };
    const mail = {
      isConfigured: () => true,
      send: (...args: unknown[]) => {
        mail.sent.push(args);
      },
      sent: [] as unknown[][],
    };
    const inviteSettings = {
      resolve: () => ({ smtp: { host: 'smtp.x' } }),
    };
    const sealedPdf = {
      renderSealed: () => Buffer.from('%PDF-fake'),
    };
    const svc = new PreparationSheetPdfService(
      prisma as never,
      sealedPdf as never,
      mail as never,
      inviteSettings as never,
    );
    return { svc, mail };
  }

  it('sends the PDF to the employee HR email with attachment', async () => {
    const { svc, mail } = mocks({ email: 'z@ex.tn', userEmail: 'u@ex.tn' });
    const res = await svc.sendByEmail({
      companyId: 'c1',
      sheet: sheet(),
      employeeId: 'e1',
    });
    assert.equal(res.to, 'z@ex.tn');
    assert.equal(mail.sent.length, 1);
    const input = mail.sent[0][0] as {
      attachments: Array<{ filename: string; content: Buffer }>;
    };
    assert.equal(input.attachments.length, 1);
    assert.match(
      input.attachments[0].filename,
      /^feuille-preparation-Zouhaier-2026-10-23\.pdf$/,
    );
    assert.equal(input.attachments[0].content.toString(), '%PDF-fake');
  });

  it('falls back to the user account email when HR email is empty', async () => {
    const { svc } = mocks({ email: null, userEmail: 'u@ex.tn' });
    const res = await svc.sendByEmail({
      companyId: 'c1',
      sheet: sheet(),
      employeeId: 'e1',
    });
    assert.equal(res.to, 'u@ex.tn');
  });

  it('rejects when the employee has no email at all', async () => {
    const { svc } = mocks({ email: null, userEmail: null });
    await assert.rejects(
      svc.sendByEmail({ companyId: 'c1', sheet: sheet(), employeeId: 'e1' }),
      /pas d'adresse email/,
    );
  });

  it('rejects when the employee does not exist', async () => {
    const { svc } = mocks(null);
    await assert.rejects(
      svc.sendByEmail({ companyId: 'c1', sheet: sheet(), employeeId: 'e1' }),
      /introuvable/,
    );
  });
});
