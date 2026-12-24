import { tunisDateIso } from '../common/tunis-date';
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { DocLinkType, DocVisibility } from '@prisma/client';
import { DocumentsService } from '../documents/documents.service';
import { PrismaService } from '../prisma/prisma.service';
import { SealedPdfService } from '../doc-seal/sealed-pdf.service';
import { DOC_SEAL_TYPES } from '../doc-seal/doc-seal.constants';
import { FINANCE_ERROR_CODES } from './finance.constants';
import { FinanceException } from './finance.exception';

export type CreditNotePdfModel = {
  number: string;
  status: string;
  currency: string;
  issuedAt: string | null;
  createdAt: string;
  reason: string | null;
  notes: string | null;
  company: {
    legalName: string;
    addressLine1: string | null;
    addressLine2: string | null;
    city: string | null;
    phone: string | null;
    email: string | null;
    website: string | null;
    fiscalMatricule: string | null;
    logoDataUri: string | null;
  };
  customer: {
    name: string;
    code: string | null;
    taxId: string | null;
    addressLines: string[];
  };
  invoice: {
    number: string;
    issuedAt: string | null;
  };
  amountHt: string;
  amountTax: string;
  amountFodec: string;
  amountTimbre: string;
  amountTotal: string;
  amountAppliedToAr: string;
  amountUnapplied: string;
  lines: Array<{
    lineNo: number;
    description: string;
    qty: string;
    unitPriceHt: string;
    taxCode: string | null;
    amountHt: string;
    amountTax: string;
    amountTtc: string;
  }>;
};

/** D354 — PDF serveur des avoirs (rendu des montants figés). */
@Injectable()
export class CreditNotePdfService {
  private readonly logger = new Logger(CreditNotePdfService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
    private readonly sealedPdf: SealedPdfService,
  ) {}

  async generate(
    companyId: string,
    creditNoteId: string,
    actorUserId?: string | null,
  ): Promise<{ buffer: Buffer; filename: string; number: string }> {
    const model = await this.loadModel(companyId, creditNoteId);
    const buffer = await this.htmlToPdf(
      renderCreditNoteHtml(model),
      companyId,
      creditNoteId,
      actorUserId,
      model.number,
      model,
    );
    return {
      buffer,
      filename: `avoir-${model.number}.pdf`,
      number: model.number,
    };
  }

  /** Archive le PDF en GED (rattaché à la facture source → customerId résolu). */
  async generateAndPersist(
    companyId: string,
    actorUserId: string,
    creditNoteId: string,
  ): Promise<{ buffer: Buffer; documentId: string; filename: string }> {
    const generated = await this.generate(companyId, creditNoteId, actorUserId);
    const row = await this.prisma.finCreditNote.findFirst({
      where: { id: creditNoteId, companyId, deletedAt: null },
      select: { invoiceId: true, number: true },
    });
    if (!row) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.CREDIT_NOTE_NOT_FOUND,
        'Credit note not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    const doc = await this.documents.createFromUpload(
      companyId,
      actorUserId,
      {
        buffer: generated.buffer,
        mimetype: 'application/pdf',
        originalname: generated.filename,
      },
      {
        title: `Avoir ${row.number}`,
        visibility: DocVisibility.INTERNAL,
        linkType: DocLinkType.FIN_INVOICE,
        linkId: row.invoiceId,
      },
    );
    return {
      buffer: generated.buffer,
      documentId: doc.id,
      filename: generated.filename,
    };
  }

  private async loadModel(
    companyId: string,
    creditNoteId: string,
  ): Promise<CreditNotePdfModel> {
    const row = await this.prisma.finCreditNote.findFirst({
      where: { id: creditNoteId, companyId, deletedAt: null },
      include: {
        invoice: {
          select: {
            number: true,
            issuedAt: true,
            customerId: true,
          },
        },
        lines: {
          orderBy: { lineNo: 'asc' },
          include: { taxCode: { select: { code: true } } },
        },
      },
    });
    if (!row) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.CREDIT_NOTE_NOT_FOUND,
        'Credit note not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    const [customer, company] = await Promise.all([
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
    ]);

    let logoDataUri: string | null = null;
    if (company?.logoDocumentId) {
      try {
        const logo = await this.documents.getContent(
          companyId,
          company.logoDocumentId,
        );
        if (
          ['image/jpeg', 'image/png', 'image/webp', 'image/svg+xml'].includes(
            logo.mime,
          )
        ) {
          logoDataUri = `data:${logo.mime};base64,${logo.buffer.toString('base64')}`;
        }
      } catch {
        this.logger.warn(
          `company logo document ${company.logoDocumentId} unreadable — skipped`,
        );
      }
    }

    const address =
      customer?.addresses.find(
        (a) => a.type === 'BILLING' || a.type === 'HQ',
      ) ??
      customer?.addresses[0] ??
      null;

    return {
      number: row.number,
      status: row.status,
      currency: row.currency,
      issuedAt: (row.issuedAt ? tunisDateIso(row.issuedAt) : undefined) ?? null,
      createdAt: row.createdAt.toISOString(),
      reason: row.reason,
      notes: row.notes,
      company: {
        legalName: company?.legalName ?? '',
        addressLine1: company?.addressLine1 ?? null,
        addressLine2: company?.addressLine2 ?? null,
        city: company?.city ?? null,
        phone: company?.phone ?? null,
        email: company?.email ?? null,
        website: company?.website ?? null,
        fiscalMatricule: company?.fiscalMatricule ?? null,
        logoDataUri,
      },
      customer: {
        name:
          customer?.party.legalName?.trim() ||
          customer?.code ||
          row.customerId.slice(0, 8),
        code: customer?.code ?? null,
        taxId: customer?.party.taxId ?? null,
        addressLines: address
          ? [address.line1, address.line2, address.city].filter(
              (v): v is string => Boolean(v && v.trim()),
            )
          : [],
      },
      invoice: {
        number: row.invoice?.number ?? '—',
        issuedAt:
          (row.invoice?.issuedAt
            ? tunisDateIso(row.invoice?.issuedAt)
            : undefined) ?? null,
      },
      amountHt: row.amountHt.toString(),
      amountTax: row.amountTax.toString(),
      amountFodec: row.amountFodec.toString(),
      amountTimbre: row.amountTimbre.toString(),
      amountTotal: row.amountTotal.toString(),
      amountAppliedToAr: row.amountAppliedToAr.toString(),
      amountUnapplied: row.amountUnapplied.toString(),
      lines: row.lines.map((l) => ({
        lineNo: l.lineNo,
        description: l.description,
        qty: l.qty.toString(),
        unitPriceHt: l.unitPriceHt.toString(),
        taxCode: l.taxCode?.code ?? null,
        amountHt: l.amountHt.toString(),
        amountTax: l.amountTax.toString(),
        amountTtc: l.amountTtc.toString(),
      })),
    };
  }

  private async htmlToPdf(
    html: string,
    companyId: string,
    creditNoteId: string,
    actorUserId: string | null | undefined,
    docNumber: string,
    templateModel?: unknown,
  ): Promise<Buffer> {
    try {
      return await this.sealedPdf.renderSealed({
        html,
        companyId,
        docNumber,
        docType: DOC_SEAL_TYPES.CREDIT_NOTE,
        moduleRef: creditNoteId,
        issuedByUserId: actorUserId,
        templateModel,
        margin: {
          top: '8mm',
          bottom: '8mm',
          left: '8mm',
          right: '8mm',
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`credit note pdf render failed: ${msg}`);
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

function money(v: string): string {
  const n = Number(v);
  if (!Number.isFinite(n)) return esc(v);
  return n.toLocaleString('fr-FR', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

function dateFr(iso: string | null): string {
  if (!iso) return '';
  const d = iso.slice(0, 10).split('-');
  return d.length === 3 ? `${d[2]}-${d[1]}-${d[0]}` : iso.slice(0, 10);
}

const STATUS_LABEL: Record<string, string> = {
  DRAFT: 'Brouillon',
  ISSUED: 'Émis',
  CANCELLED: 'Annulé',
};

export function renderCreditNoteHtml(m: CreditNotePdfModel): string {
  const currency = m.currency === 'TND' ? 'D.T.' : m.currency;
  const statusLabel = STATUS_LABEL[m.status] ?? m.status;
  const watermark =
    m.status === 'DRAFT'
      ? 'BROUILLON — NON ÉMIS'
      : m.status === 'CANCELLED'
        ? 'ANNULÉ'
        : '';

  const companyLines = [
    m.company.addressLine1,
    m.company.addressLine2,
    m.company.city,
  ]
    .filter((v): v is string => Boolean(v && v.trim()))
    .map(esc)
    .join(' · ');

  const lineRows = m.lines
    .map(
      (l) => `<tr>
      <td class="c">${l.lineNo}</td>
      <td>${esc(l.description)}</td>
      <td class="n">${money(l.qty)}</td>
      <td class="n">${money(l.unitPriceHt)}</td>
      <td class="c">${l.taxCode ? esc(l.taxCode) : ''}</td>
      <td class="n">${money(l.amountHt)}</td>
      <td class="n">${money(l.amountTax)}</td>
      <td class="n">${money(l.amountTtc)}</td>
    </tr>`,
    )
    .join('\n');

  const surcharges: string[] = [];
  if (Number(m.amountFodec) > 0) {
    surcharges.push(
      `<tr><td>FODEC</td><td class="n">${money(m.amountFodec)} ${currency}</td></tr>`,
    );
  }
  if (Number(m.amountTimbre) > 0) {
    surcharges.push(
      `<tr><td>Timbre</td><td class="n">${money(m.amountTimbre)} ${currency}</td></tr>`,
    );
  }

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<title>AVOIR ${esc(m.number)}</title>
<style>
  @page {
    size: A4; margin: 10mm;
    @bottom-right { content: "Page " counter(page) " / " counter(pages); font: 7pt Arial; }
  }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 9pt; color: #000; margin: 0; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border: 1px solid #000; padding: 2pt 3.5pt; vertical-align: top; }
  th { font-size: 7.5pt; font-weight: 700; text-align: left; background: #f2f2f2; }
  td.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  td.c { text-align: center; }
  .head { display: flex; gap: 10pt; margin-bottom: 8pt; break-inside: avoid; }
  .head-left { width: 55%; }
  .head-right { flex: 1; text-align: right; }
  .logo { display: block; height: auto; width: auto; max-height: 70pt; max-width: 150pt; margin: 0 0 4pt; object-fit: contain; }
  .company-name { font-size: 12pt; font-weight: 700; }
  .company-line { font-size: 7.5pt; overflow-wrap: anywhere; }
  .doc-title { font-size: 17pt; font-weight: 700; letter-spacing: 0.5pt; }
  .doc-meta { font-size: 8pt; margin-top: 3pt; }
  .parties { display: flex; gap: 10pt; margin-bottom: 8pt; break-inside: avoid; }
  .party { flex: 1; border: 1px solid #000; border-radius: 6pt; padding: 6pt; min-height: 62pt; }
  .party h2 { font-size: 8pt; font-weight: 700; margin: 0 0 3pt; text-transform: uppercase; }
  .summary { margin-top: 8pt; width: 55%; margin-left: auto; break-inside: avoid; }
  .summary td { border: none; padding: 1.5pt 3pt; }
  .summary tr.total td { border-top: 1px solid #000; font-weight: 700; font-size: 10pt; }
  .watermark {
    position: fixed; inset: 0; display: flex; align-items: center; justify-content: center;
    font-size: 70pt; font-weight: 700; color: rgba(0,0,0,0.08);
    transform: rotate(-28deg); pointer-events: none; letter-spacing: 4pt;
  }
  .notices { margin-top: 10pt; font-size: 7.5pt; break-inside: avoid; }
</style>
</head>
<body>
${watermark ? `<div class="watermark">${esc(watermark)}</div>` : ''}
<div class="head">
  <div class="head-left">
    ${m.company.logoDataUri ? `<img class="logo" src="${m.company.logoDataUri}" alt=""/>` : ''}
    <div class="company-name">${esc(m.company.legalName)}</div>
    ${companyLines ? `<div class="company-line">${companyLines}</div>` : ''}
    ${m.company.fiscalMatricule ? `<div class="company-line">Matricule fiscal : ${esc(m.company.fiscalMatricule)}</div>` : ''}
    ${
      m.company.phone || m.company.email
        ? `<div class="company-line">${[m.company.phone, m.company.email]
            .filter((v): v is string => Boolean(v))
            .map(esc)
            .join(' · ')}</div>`
        : ''
    }
  </div>
  <div class="head-right">
    <div class="doc-title">AVOIR</div>
    <div class="doc-meta">N° <b>${esc(m.number)}</b></div>
    <div class="doc-meta">Date : ${esc(dateFr(m.issuedAt ?? m.createdAt))}</div>
    <div class="doc-meta">Statut : ${esc(statusLabel)}</div>
    <div class="doc-meta">Facture d'origine : <b>${esc(m.invoice.number)}</b>${m.invoice.issuedAt ? ` du ${esc(dateFr(m.invoice.issuedAt))}` : ''}</div>
  </div>
</div>

<div class="parties">
  <div class="party">
    <h2>Client</h2>
    <div><b>${esc(m.customer.name)}</b></div>
    ${m.customer.code ? `<div>Code : ${esc(m.customer.code)}</div>` : ''}
    ${m.customer.taxId ? `<div>Matricule fiscal : ${esc(m.customer.taxId)}</div>` : ''}
    ${m.customer.addressLines.map((l) => `<div>${esc(l)}</div>`).join('')}
  </div>
  <div class="party">
    <h2>Motif</h2>
    <div>${esc(m.reason?.trim() || '—')}</div>
    ${m.notes?.trim() ? `<div style="margin-top:3pt">${esc(m.notes.trim())}</div>` : ''}
  </div>
</div>

<table>
  <thead>
    <tr>
      <th class="c" style="width:5%">#</th>
      <th>Désignation</th>
      <th class="n" style="width:10%">Qté</th>
      <th class="n" style="width:13%">PU HT</th>
      <th class="c" style="width:9%">TVA</th>
      <th class="n" style="width:13%">HT</th>
      <th class="n" style="width:13%">TVA</th>
      <th class="n" style="width:13%">TTC</th>
    </tr>
  </thead>
  <tbody>
    ${lineRows || '<tr><td colspan="8">Aucune ligne.</td></tr>'}
  </tbody>
</table>

<table class="summary">
  <tr><td>Total HT</td><td class="n">${money(m.amountHt)} ${currency}</td></tr>
  <tr><td>Total TVA</td><td class="n">${money(m.amountTax)} ${currency}</td></tr>
  ${surcharges.join('\n')}
  <tr class="total"><td>Total avoir TTC</td><td class="n">${money(m.amountTotal)} ${currency}</td></tr>
  <tr><td>Appliqué sur créance</td><td class="n">${money(m.amountAppliedToAr)} ${currency}</td></tr>
  <tr><td>Crédit client non appliqué</td><td class="n">${money(m.amountUnapplied)} ${currency}</td></tr>
</table>

<div class="notices">
  <p>Avoir ${esc(m.number)} émis en déduction de la facture ${esc(m.invoice.number)}.
  Ce document ne restaure pas le stock et ne déclenche aucun remboursement automatique ;
  le solde non appliqué reste un crédit au compte du client.</p>
</div>
</body>
</html>`;
}
