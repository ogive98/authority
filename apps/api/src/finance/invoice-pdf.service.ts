import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { DocLinkType, DocVisibility, FinInvoiceStatus } from '@prisma/client';
import { DocumentsService } from '../documents/documents.service';
import { PrismaService } from '../prisma/prisma.service';
import { PdfRendererService } from '../common/pdf-renderer.service';
import { OutboxService } from '../audit/outbox.service';
import { FINANCE_ERROR_CODES, FINANCE_EVENT_TYPES } from './finance.constants';
import { FinanceException } from './finance.exception';

export type InvoicePdfModel = {
  number: string;
  label: string | null;
  status: string;
  currency: string;
  issuedAt: string | null;
  dueDate: string | null;
  /** D338 — emitter block (company fiche). */
  company: {
    legalName: string;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    phone: string | null;
    email: string | null;
    website: string | null;
    fiscalMatricule: string | null;
    factorySite: string | null;
    logoDataUri: string | null;
  };
  customerName: string;
  customerCode: string | null;
  customerTaxId: string | null;
  customerPaymentTerms: string | null;
  customerSalesRep: string | null;
  shippingAddress: {
    line1: string;
    line2: string | null;
    city: string | null;
  } | null;
  orderNumber: string | null;
  warehouseCode: string | null;
  shipment: {
    number: string;
    driverLabel: string | null;
    dispatchedAt: string | null;
    completedAt: string | null;
  } | null;
  amountHt: string;
  amountTax: string;
  amountFodec: string;
  amountTimbre: string;
  amountTotal: string;
  /** D338 — payments already allocated to this invoice (advances). */
  amountPaid: string;
  lines: Array<{
    lineNo: number;
    sku: string | null;
    description: string;
    uom: string | null;
    qty: string;
    lot: string | null;
    unitPriceHt: string;
    discountPct: string | null;
    unitNet: string;
    amountHt: string;
    taxCode: string | null;
    amountTax: string;
  }>;
  taxSummary: Array<{
    code: string;
    label: string;
    amountHt: string;
    amountTax: string;
  }>;
};

/**
 * Commercial invoice PDF (D315, layout D338) — HTML → Chromium.
 * Faithful reproduction of the FATTURA model used by the fromagerie:
 * emitter block with logo, Spett.le shipping address, document band,
 * lines with code/U.M/lot/remise %/PRIX NET, TVA block, totals with
 * timbre + advances + Total net a payer, transport block, general
 * conditions, customer signature. Renders frozen amounts only.
 */
@Injectable()
export class InvoicePdfService {
  private readonly logger = new Logger(InvoicePdfService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
    private readonly outbox: OutboxService,
    private readonly pdfRenderer: PdfRendererService,
  ) {}

  async generateAndPersist(
    companyId: string,
    actorUserId: string,
    invoiceId: string,
  ): Promise<{ buffer: Buffer; documentId: string; filename: string }> {
    const model = await this.loadModel(companyId, invoiceId);
    const html = renderInvoiceHtml(model);
    const buffer = await this.htmlToPdf(html);
    const filename = `facture-${model.number}.pdf`;

    const doc = await this.documents.createFromUpload(
      companyId,
      actorUserId,
      {
        buffer,
        mimetype: 'application/pdf',
        originalname: filename,
      },
      {
        title: `Facture ${model.number}`,
        visibility: DocVisibility.INTERNAL,
        linkType: DocLinkType.FIN_INVOICE,
        linkId: invoiceId,
      },
    );

    await this.prisma.$transaction(async (tx) => {
      await tx.finInvoice.update({
        where: { id: invoiceId },
        data: {
          pdfDocumentId: doc.id,
          version: { increment: 1 },
        },
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'fin_invoice',
        aggregateId: invoiceId,
        eventType: FINANCE_EVENT_TYPES.INVOICE_PDF_GENERATED,
        payloadJson: {
          invoiceId,
          documentId: doc.id,
          number: model.number,
        },
      });
    });

    return { buffer, documentId: doc.id, filename };
  }

  private async loadModel(
    companyId: string,
    invoiceId: string,
  ): Promise<InvoicePdfModel> {
    const row = await this.prisma.finInvoice.findFirst({
      where: { id: invoiceId, companyId, deletedAt: null },
      include: {
        lines: {
          where: { lineType: 'PRODUCT' },
          orderBy: { lineNo: 'asc' },
          include: { taxCode: { select: { code: true, label: true } } },
        },
        openItems: {
          where: { deletedAt: null },
          select: { id: true },
        },
      },
    });
    if (!row) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVOICE_NOT_FOUND,
        'Invoice not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (row.status !== FinInvoiceStatus.ISSUED) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_STATUS,
        'PDF is available for ISSUED invoices only.',
        HttpStatus.CONFLICT,
      );
    }

    const [customer, company, order, shipment, allocations, products] =
      await Promise.all([
        this.prisma.cusCustomer.findFirst({
          where: { id: row.customerId, companyId, deletedAt: null },
          include: {
            party: true,
            addresses: {
              where: { deletedAt: null },
              orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
            },
          },
        }),
        this.prisma.orgCompany.findFirst({ where: { id: companyId } }),
        row.salesOrderId
          ? this.prisma.salOrder.findFirst({
              where: { id: row.salesOrderId, companyId, deletedAt: null },
              select: { number: true, warehouseId: true },
            })
          : Promise.resolve(null),
        row.shipmentId
          ? this.prisma.dlvShipment.findFirst({
              where: { id: row.shipmentId, companyId, deletedAt: null },
            })
          : Promise.resolve(null),
        this.prisma.finAllocation.aggregate({
          where: {
            companyId,
            openItemId: { in: row.openItems.map((o) => o.id) },
          },
          _sum: { amount: true },
        }),
        this.prisma.prdProduct.findMany({
          where: {
            companyId,
            id: {
              in: [
                ...new Set(
                  row.lines
                    .map((l) => l.productId)
                    .filter((v): v is string => v != null),
                ),
              ],
            },
          },
          select: { id: true, sku: true },
        }),
      ]);

    let logoDataUri: string | null = null;
    if (company?.logoDocumentId) {
      try {
        const logo = await this.documents.getContent(
          companyId,
          company.logoDocumentId,
        );
        logoDataUri = `data:${logo.mime};base64,${logo.buffer.toString('base64')}`;
      } catch {
        this.logger.warn(
          `company logo document ${company.logoDocumentId} unreadable — skipped`,
        );
      }
    }

    const shipping =
      customer?.addresses.find(
        (a) => a.type === 'SHIPPING' || a.type === 'HQ',
      ) ??
      customer?.addresses.find((a) => a.type === 'BILLING') ??
      customer?.addresses[0] ??
      null;
    const skuById = new Map(products.map((p) => [p.id, p.sku]));
    const warehouse = order?.warehouseId
      ? await this.prisma.orgWarehouse.findFirst({
          where: { id: order.warehouseId, companyId, deletedAt: null },
          select: { code: true },
        })
      : null;
    const lines = row.lines.map((l) => {
      const unit = Number(l.unitPriceHt.toString());
      const discount = l.discountPct != null ? Number(l.discountPct) : 0;
      return {
        lineNo: l.lineNo,
        sku: (l.productId && skuById.get(l.productId)) || null,
        description: l.description,
        uom: l.uom ?? null,
        qty: l.qty.toString(),
        lot: l.lot ?? null,
        unitPriceHt: l.unitPriceHt.toString(),
        discountPct:
          l.discountPct != null ? Number(l.discountPct).toFixed(2) : null,
        unitNet: (unit * (1 - discount / 100)).toFixed(3),
        amountHt: l.amountHt.toString(),
        taxCode: l.taxCode?.code ?? null,
        amountTax: l.amountTax.toString(),
      };
    });

    const taxMap = new Map<string, InvoicePdfModel['taxSummary'][number]>();
    for (const l of row.lines) {
      const code = l.taxCode?.code ?? '—';
      const label = l.taxCode?.label ?? '';
      const existing = taxMap.get(code);
      if (existing) {
        existing.amountHt = (
          Number(existing.amountHt) + Number(l.amountHt.toString())
        ).toFixed(3);
        existing.amountTax = (
          Number(existing.amountTax) + Number(l.amountTax.toString())
        ).toFixed(3);
      } else {
        taxMap.set(code, {
          code,
          label,
          amountHt: l.amountHt.toString(),
          amountTax: l.amountTax.toString(),
        });
      }
    }

    return {
      number: row.number,
      label: row.label,
      status: row.status,
      currency: row.currency,
      issuedAt: row.issuedAt?.toISOString().slice(0, 10) ?? null,
      dueDate: row.dueDate ? row.dueDate.toISOString().slice(0, 10) : null,
      company: {
        legalName: company?.legalName ?? '',
        addressLine1: company?.addressLine1 ?? null,
        addressLine2: company?.addressLine2 ?? null,
        city: company?.city ?? null,
        phone: company?.phone ?? null,
        email: company?.email ?? null,
        website: company?.website ?? null,
        fiscalMatricule: company?.fiscalMatricule ?? null,
        factorySite: company?.factorySite ?? null,
        logoDataUri,
      },
      customerName:
        customer?.party.legalName?.trim() ||
        customer?.code ||
        row.customerId.slice(0, 8),
      customerCode: customer?.code ?? null,
      customerTaxId: customer?.party.taxId ?? null,
      customerPaymentTerms: customer?.paymentTerms ?? null,
      customerSalesRep: customer?.salesRep ?? null,
      shippingAddress: shipping
        ? {
            line1: shipping.line1,
            line2: shipping.line2 ?? null,
            city: shipping.city ?? null,
          }
        : null,
      orderNumber: order?.number ?? null,
      warehouseCode: warehouse?.code ?? null,
      shipment: shipment
        ? {
            number: shipment.number,
            driverLabel: shipment.driverLabel ?? shipment.preferredDriver,
            dispatchedAt: shipment.dispatchedAt?.toISOString() ?? null,
            completedAt: shipment.completedAt?.toISOString() ?? null,
          }
        : null,
      amountHt: row.amountHt.toString(),
      amountTax: row.amountTax.toString(),
      amountFodec: row.amountFodec.toString(),
      amountTimbre: row.amountTimbre.toString(),
      amountTotal: row.amountTotal.toString(),
      amountPaid: (allocations._sum.amount ?? 0).toString(),
      lines,
      taxSummary: [...taxMap.values()],
    };
  }

  private async htmlToPdf(html: string): Promise<Buffer> {
    try {
      return await this.pdfRenderer.render(html);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`pdf render failed: ${msg}`);
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_STATUS,
        msg,
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }
}

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

/** fr-TN money: 1 234,500 (3 decimals — millimes). */
function money(v: string): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return esc(v);
  return n.toLocaleString('fr-FR', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

/** DD-MM-YYYY. */
function dateFr(iso: string | null): string {
  if (!iso) return '';
  const d = iso.slice(0, 10).split('-');
  return d.length === 3 ? `${d[2]}-${d[1]}-${d[0]}` : iso.slice(0, 10);
}

export function renderInvoiceHtml(m: InvoicePdfModel): string {
  const fodec = Number(m.amountFodec);
  const timbre = Number(m.amountTimbre);
  const amountPaid = Number(m.amountPaid);
  const netToPay = Number(m.amountTotal) - amountPaid;
  const currencyLabel = m.currency === 'TND' ? 'D.T.' : m.currency;
  const companyLines = [
    m.company.addressLine1,
    m.company.addressLine2,
    m.company.city,
  ]
    .filter((v): v is string => v != null && v.trim() !== '')
    .map(esc);

  const lineRows = m.lines
    .map(
      (l) => `<tr>
      <td>${l.sku ? esc(l.sku) : ''}</td>
      <td>${esc(l.description)}</td>
      <td class="c">${l.uom ? esc(l.uom) : ''}</td>
      <td class="n">${money(l.qty)}</td>
      <td class="c">${l.lot ? esc(l.lot) : ''}</td>
      <td class="n">${money(l.unitPriceHt)}</td>
      <td class="n">${l.discountPct != null ? esc(l.discountPct) : ''}</td>
      <td class="n">${money(l.unitNet)}</td>
      <td class="n">${money(l.amountHt)}</td>
      <td class="c">${l.taxCode ? esc(l.taxCode) : ''}</td>
    </tr>`,
    )
    .join('\n');

  const taxRows = m.taxSummary
    .map((t) => {
      const ht = Number(t.amountHt);
      const rate =
        Number(t.amountTax) > 0 && ht > 0
          ? `${((Number(t.amountTax) / ht) * 100).toFixed(0)} %`
          : 'ESENTE';
      return `<tr>
        <td class="c">${esc(t.code)}</td>
        <td></td>
        <td class="n">${money(t.amountHt)}</td>
        <td class="c">${rate}</td>
        <td class="n">${money(t.amountTax)}</td>
      </tr>`;
    })
    .join('\n');

  const surchargeRows: string[] = [];
  if (fodec > 0) {
    surchargeRows.push(
      `<tr><td colspan="4">FODEC</td><td class="n">${money(m.amountFodec)}</td></tr>`,
    );
  }
  if (timbre > 0) {
    surchargeRows.push(
      `<tr><td colspan="4">Timbre</td><td class="n">${money(m.amountTimbre)}</td></tr>`,
    );
  }

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<title>FATTURA ${esc(m.number)}</title>
<style>
  @page { size: A4; margin: 8mm; }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 8.5pt; color: #000; margin: 0; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border: 1px solid #000; padding: 2pt 4pt; vertical-align: top; }
  th { font-size: 7pt; font-weight: 700; text-align: left; }
  td.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  td.c { text-align: center; }
  .no-border td, .no-border th { border: none; }
  .band td { border: 1px solid #000; }
  .head { display: flex; gap: 8pt; margin-bottom: 6pt; }
  .head-left { width: 46%; }
  .head-right { flex: 1; }
  .logo { max-height: 64pt; max-width: 150pt; }
  .company-name { font-size: 13pt; font-weight: 700; text-transform: uppercase; }
  .company-line { font-size: 8pt; }
  .spett { border: 1px solid #000; border-radius: 8pt; padding: 6pt; min-height: 90pt; }
  .spett-title { font-size: 9pt; font-weight: 700; }
  .lines { margin-top: 4pt; }
  .lines td, .lines th { font-size: 7.5pt; }
  .totals td { font-weight: 700; }
  .foot-mention { font-size: 7.5pt; font-style: italic; text-align: center; border: none; }
  .conditions { font-size: 6.5pt; line-height: 1.25; }
  .conditions b { text-transform: uppercase; }
  .sign { height: 34pt; }
  .small { font-size: 7pt; }
</style>
</head>
<body>

<div class="head">
  <div class="head-left">
    ${
      m.company.logoDataUri
        ? `<img class="logo" src="${m.company.logoDataUri}" alt="logo"/>`
        : ''
    }
    <div class="company-name">${esc(m.company.legalName)}</div>
    ${companyLines.map((l) => `<div class="company-line">${l}</div>`).join('')}
    ${
      m.company.fiscalMatricule
        ? `<div class="company-line">Matricul fiscal : ${esc(m.company.fiscalMatricule)}</div>`
        : ''
    }
    ${
      m.company.phone
        ? `<div class="company-line">Tel ${esc(m.company.phone)}</div>`
        : ''
    }
    ${
      m.company.factorySite
        ? `<div class="company-line">Site de L'Usine: ${esc(m.company.factorySite)}</div>`
        : ''
    }
    ${
      m.company.website || m.company.email
        ? `<div class="company-line">${[m.company.website, m.company.email]
            .filter((v): v is string => v != null && v.trim() !== '')
            .map(esc)
            .join(' — ')}</div>`
        : ''
    }
  </div>
  <div class="head-right">
    <div class="spett">
      <div class="spett-title">Spett.le</div>
      <div>${esc(m.customerName)}</div>
      ${
        m.shippingAddress
          ? `<div>${esc(m.shippingAddress.line1)}${
              m.shippingAddress.line2
                ? `<br/>${esc(m.shippingAddress.line2)}`
                : ''
            }${
              m.shippingAddress.city
                ? `<br/>${esc(m.shippingAddress.city)}`
                : ''
            }</div>`
          : ''
      }
    </div>
  </div>
</div>

<table class="band">
  <tr>
    <td style="width:34%"><span class="small">Type de document</span><br/><b>FATTURA</b></td>
    <td style="width:40%"><span class="small">Reference commission</span><br/>${
      m.orderNumber ? esc(m.orderNumber) : ''
    }</td>
    <td style="width:13%"><span class="small">Page</span><br/>1</td>
    <td style="width:13%"><span class="small">monnaie</span><br/>${esc(currencyLabel)}</td>
  </tr>
  <tr>
    <td><span class="small">Code client</span><br/>${
      m.customerCode ? esc(m.customerCode) : ''
    }</td>
    <td><span class="small">Matricule Fiscal</span><br/>${
      m.customerTaxId ? esc(m.customerTaxId) : ''
    }</td>
    <td colspan="2"><span class="small">Date</span><br/>${dateFr(m.issuedAt)}</td>
  </tr>
  <tr>
    <td><span class="small">mode de REGLEMENT</span><br/>${
      m.customerPaymentTerms ? esc(m.customerPaymentTerms) : ''
    }</td>
    <td><span class="small">Agent</span><br/>${
      m.customerSalesRep ? esc(m.customerSalesRep) : ''
    }</td>
    <td><span class="small">Code depot</span><br/>${
      m.warehouseCode ? esc(m.warehouseCode) : ''
    }</td>
    <td><span class="small">Numero facture</span><br/>${esc(m.number)}</td>
  </tr>
  <tr>
    <td colspan="2"><span class="small">Mode de règlement</span></td>
    <td><span class="small">LA DATE :</span></td>
    <td><span class="small">Signature a CONFIRM DE RECEPTION</span></td>
  </tr>
</table>

<table class="lines">
  <thead>
    <tr>
      <th style="width:8%">code prod.</th>
      <th style="width:30%">DESCRIPTION DE PRODUIT</th>
      <th style="width:5%">U.M</th>
      <th style="width:8%">Q.te</th>
      <th style="width:9%">lot</th>
      <th style="width:9%">Prix</th>
      <th style="width:7%">remise %</th>
      <th style="width:9%">PRIX NET</th>
      <th style="width:10%">montant HT</th>
      <th style="width:5%">Tva</th>
    </tr>
  </thead>
  <tbody>
    ${lineRows}
    <tr><td colspan="10" class="foot-mention">le montant final de la facture inclut toutes les taxes</td></tr>
  </tbody>
</table>

<table style="margin-top:4pt">
  <tr>
    <td style="width:58%">
      <table class="no-border">
        <tr>
          <th style="border:1px solid #000;width:12%">Cod.tva</th>
          <th style="border:1px solid #000;width:16%">frais</th>
          <th style="border:1px solid #000;width:26%">montant taxable</th>
          <th style="border:1px solid #000;width:20%">TVA</th>
          <th style="border:1px solid #000">montant TVA</th>
        </tr>
        ${taxRows}
      </table>
    </td>
    <td style="width:42%">
      <table>
        <tr><td>TOTAL TAXABLE</td><td class="n">${money(m.amountHt)}</td></tr>
        <tr><td>TOTAL TVA</td><td class="n">${money(m.amountTax)}</td></tr>
        ${surchargeRows.join('\n')}
        <tr class="totals"><td>total facture avec timbre</td><td class="n">${money(
          m.amountTotal,
        )}</td></tr>
        <tr><td>advances</td><td class="n">${
          amountPaid > 0 ? money(m.amountPaid) : '-'
        }</td></tr>
        <tr class="totals"><td>Total net a payer</td><td class="n">${money(
          netToPay.toFixed(3),
        )}</td></tr>
      </table>
    </td>
  </tr>
</table>

<table style="margin-top:2pt">
  <tr>
    <td class="small" style="width:50%">Tous nos produits sont testés et certifiés dans les règles de la santé</td>
    <td class="small" style="width:25%">Date : ${dateFr(m.issuedAt)}</td>
    <td class="small" style="width:25%">Nous acceptons pas le réclame apres 48 heures de livraison des marchandises</td>
  </tr>
</table>

<table style="margin-top:4pt">
  <tr>
    <th style="width:25%">ATTENTION DU TRANSPORT</th>
    <th style="width:25%">aspect exterior des produits</th>
    <th style="width:20%">raison du transport<br/>VENTE</th>
    <th style="width:30%">Signature conducteur</th>
  </tr>
  <tr class="sign">
    <td class="small">${
      m.shipment
        ? `${esc(m.shipment.driverLabel ?? '')}${
            m.shipment.driverLabel ? '<br/>' : ''
          }${esc(m.shipment.number)}`
        : ''
    }</td>
    <td></td>
    <td></td>
    <td></td>
  </tr>
  <tr>
    <th>Num. emballage</th>
    <th>poids KG</th>
    <th>transport</th>
    <th><span style="float:left">date et heure demarrage transport</span> <span style="float:right">date reception marchandise</span></th>
  </tr>
  <tr class="sign">
    <td></td>
    <td></td>
    <td class="small">${
      m.shipment?.dispatchedAt ? dateFr(m.shipment.dispatchedAt) : ''
    }${
      m.shipment?.completedAt ? ` — ${dateFr(m.shipment.completedAt)}` : ''
    }</td>
    <td></td>
  </tr>
</table>

<table style="margin-top:4pt">
  <tr>
    <td class="conditions" style="width:75%">
      <b>CONDITIONS GENERALES DE VENTE de sté ${esc(m.company.legalName)}</b><br/>
      Le défaut de payment entraine de plein droit l'exigibilité d'une pénalité de 10% des sommes dues + le frais + un
      intérêt de retard de 12% l'an et La suspension de l'exécution des commandes.<br/>
      Tout réclamation sur marchandise vendue est irrecevable après 48 heures de la Livraison.<br/>
      La signature du Client sur la présente emporte acceptation des présentes conditions et acceptation expresse
      tant de la facture que de la marchandise sans réserves aucunes, Toutes les contestations relèveront de la
      compétence exclusive du Tribunal de TUNIS. La signature de l'acheteur emporte acceptation de ces termes.
    </td>
    <td style="width:25%;vertical-align:top">SIGNATURE du Client</td>
  </tr>
</table>

</body>
</html>`;
}
