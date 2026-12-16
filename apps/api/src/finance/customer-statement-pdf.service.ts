import {
  BadRequestException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import { DocLinkType, DocVisibility } from '@prisma/client';
import { SealedPdfService } from '../doc-seal/sealed-pdf.service';
import { DOC_SEAL_TYPES } from '../doc-seal/doc-seal.constants';
import { DocumentsService } from '../documents/documents.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  CustomerStatementDto,
  CustomerStatementService,
  type StatementPeriod,
} from './customer-statement.service';
import { FINANCE_ERROR_CODES } from './finance.constants';
import { FinanceException } from './finance.exception';

export type CustomerStatementPdfResult = {
  buffer: Buffer;
  documentId: string;
  filename: string;
  statement: CustomerStatementDto;
};

export const STATEMENT_SECTIONS = ['MOUVEMENTS', 'INVOICES'] as const;
export type StatementSection = (typeof STATEMENT_SECTIONS)[number];

/** Normalise la section demandée ; `null` = relevé complet. */
export function parseStatementSection(value: unknown): StatementSection | null {
  if (typeof value !== 'string' || !value.trim()) return null;
  const normalized = value.trim().toUpperCase();
  if ((STATEMENT_SECTIONS as readonly string[]).includes(normalized)) {
    return normalized as StatementSection;
  }
  throw new BadRequestException(
    `Section de relevé invalide : ${value} (attendu : MOUVEMENTS ou INVOICES).`,
  );
}

type CompanyBlock = {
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

function esc(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function money(value: string): string {
  const n = Number(value);
  if (!Number.isFinite(n)) return esc(value);
  return n.toLocaleString('fr-FR', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

function dateFr(iso: string | null): string {
  if (!iso) return '';
  const parts = iso.slice(0, 10).split('-');
  return parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : iso;
}

function dateTimeFr(iso: string): string {
  return new Intl.DateTimeFormat('fr-TN', {
    timeZone: 'Africa/Tunis',
    hourCycle: 'h23',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(iso));
}

function safeFilenamePart(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
}

export function renderCustomerStatementHtml(
  statement: CustomerStatementDto,
  company: CompanyBlock,
  section: StatementSection | null = null,
): string {
  const showMovements = section === null || section === 'MOUVEMENTS';
  const showInvoices = section === null || section === 'INVOICES';
  const docTitle =
    section === 'MOUVEMENTS'
      ? 'RELEVÉ DE COMPTE — MOUVEMENTS'
      : section === 'INVOICES'
        ? 'RELEVÉ DE COMPTE — SITUATION DES FACTURES'
        : 'RELEVÉ DE COMPTE';
  const currencyLabel =
    statement.currency === 'TND' ? 'D.T.' : statement.currency;
  const period =
    statement.from || statement.to
      ? `Période : ${statement.from ? dateFr(statement.from) : '…'} → ${
          statement.to ? dateFr(statement.to) : '…'
        }`
      : 'Historique complet';
  const companyLines = [
    company.addressLine1,
    company.addressLine2,
    company.city,
  ]
    .filter((v): v is string => Boolean(v?.trim()))
    .map((v) => esc(v.trim()));

  const rows = statement.rows
    .map((row) => {
      const isCredit = row.kind !== 'INVOICE' && row.kind !== 'OPEN_ITEM';
      return `<tr>
        <td class="c">${esc(dateFr(row.date))}</td>
        <td>${esc(row.label)}${
          row.reference
            ? `<br/><span class="muted">${esc(row.reference)}</span>`
            : ''
        }</td>
        <td class="mono">${esc(row.number)}</td>
        <td class="mono">${row.invoiceNumber && row.invoiceNumber !== row.number ? esc(row.invoiceNumber) : ''}</td>
        <td class="c">${row.dueDate ? esc(dateFr(row.dueDate)) : ''}</td>
        <td class="n">${row.kind === 'INVOICE' || row.kind === 'OPEN_ITEM' ? money(row.debit) : ''}</td>
        <td class="n">${row.kind === 'CREDIT_NOTE' ? money(row.credit) : ''}</td>
        <td class="n">${isCredit && row.kind !== 'CREDIT_NOTE' ? money(row.credit) : ''}</td>
        <td class="n">${money(row.balance)}</td>
      </tr>`;
    })
    .join('\n');

  const invoiceRows = statement.invoices
    .map(
      (invoice) => `<tr>
        <td class="mono">${esc(invoice.number)}</td>
        <td class="c">${esc(dateFr(invoice.date))}</td>
        <td class="c">${invoice.dueDate ? esc(dateFr(invoice.dueDate)) : ''}</td>
        <td class="n">${money(invoice.amountTotal)}</td>
        <td class="n">${money(invoice.amountPaid)}</td>
        <td class="n">${money(invoice.amountCredited)}</td>
        <td class="n strong">${money(invoice.remaining)}</td>
      </tr>`,
    )
    .join('\n');

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<title>${esc(docTitle)} ${esc(statement.customer.code)}</title>
<style>
  @page {
    size: A4; margin: 10mm;
    @bottom-right { content: "Page " counter(page) " / " counter(pages); font: 7pt Arial; }
  }
  * { box-sizing: border-box; }
  body { font-family: Arial, Helvetica, sans-serif; font-size: 8pt; color: #000; margin: 0; }
  table { width: 100%; border-collapse: collapse; }
  td, th { border: 1px solid #000; padding: 2pt 3pt; vertical-align: top; }
  th { font-size: 7pt; font-weight: 700; text-align: left; background: #f2f2f2; }
  td.n { text-align: right; font-variant-numeric: tabular-nums; white-space: nowrap; }
  td.c { text-align: center; }
  td.mono { font-family: "Courier New", monospace; font-size: 7pt; }
  td.strong { font-weight: 700; }
  .muted { font-size: 6.5pt; color: #444; }
  .head { display: flex; justify-content: space-between; gap: 10pt; margin-bottom: 6pt; break-inside: avoid; }
  .head-left { width: 55%; }
  .head-right { width: 45%; text-align: right; }
  .logo { display: block; height: auto; width: auto; max-height: 60pt; max-width: 130pt; margin: 0 0 3pt; object-fit: contain; }
  .company-name { font-size: 11pt; font-weight: 700; }
  .company-line { font-size: 7pt; }
  .doc-title { font-size: 14pt; font-weight: 700; letter-spacing: 0.4pt; }
  .customer-box { border: 1px solid #000; padding: 5pt; text-align: left; margin-top: 4pt; }
  .kpis { margin: 6pt 0; }
  .kpis td { width: 25%; }
  .kpis .label { font-size: 6.5pt; text-transform: uppercase; color: #333; }
  .kpis .value { font-size: 10pt; font-weight: 700; }
  .section-title { font-size: 9pt; font-weight: 700; margin: 10pt 0 3pt; }
  .ledger thead { display: table-header-group; }
  .ledger tr { break-inside: avoid; }
  .totals td { font-weight: 700; }
  .foot { margin-top: 8pt; font-size: 6.5pt; color: #333; }
</style>
</head>
<body>
  <div class="head">
    <div class="head-left">
      ${company.logoDataUri ? `<img class="logo" src="${esc(company.logoDataUri)}" alt="Logo société"/>` : ''}
      <div class="company-name">${esc(company.legalName)}</div>
      ${companyLines.map((line) => `<div class="company-line">${line}</div>`).join('')}
      ${company.fiscalMatricule ? `<div class="company-line">Matricule fiscal : ${esc(company.fiscalMatricule)}</div>` : ''}
      ${company.phone ? `<div class="company-line">Tél : ${esc(company.phone)}</div>` : ''}
      ${
        company.website || company.email
          ? `<div class="company-line">${[company.website, company.email]
              .filter((v): v is string => Boolean(v?.trim()))
              .map((v) => esc(v.trim()))
              .join(' — ')}</div>`
          : ''
      }
    </div>
    <div class="head-right">
      <div class="doc-title">${esc(docTitle)}</div>
      <div>${esc(period)}</div>
      <div>Édité le ${esc(dateTimeFr(statement.generatedAt))}</div>
      <div class="customer-box">
        <div><b>${esc(statement.customer.name)}</b></div>
        <div>Code client : ${esc(statement.customer.code)}</div>
        ${statement.customer.taxId ? `<div>Matricule fiscal : ${esc(statement.customer.taxId)}</div>` : ''}
        <div>Devise : ${esc(currencyLabel)}</div>
      </div>
    </div>
  </div>

  <table class="kpis">
    <tr>
      <td><div class="label">Solde d'ouverture</div><div class="value">${money(statement.openingBalance)}</div></td>
      <td><div class="label">Total facturé</div><div class="value">${money(statement.totalDebit)}</div></td>
      <td><div class="label">Total avoirs + encaissements</div><div class="value">${money(statement.totalCredit)}</div></td>
      <td><div class="label">Solde dû</div><div class="value">${money(statement.closingBalance)}</div></td>
    </tr>
  </table>

  ${
    showMovements
      ? `<div class="section-title">Mouvements</div>
  <table class="ledger">
    <thead>
      <tr>
        <th style="width:9%">Date</th>
        <th style="width:18%">Type d'opération</th>
        <th style="width:13%">N°</th>
        <th style="width:11%">Facture</th>
        <th style="width:9%">Échéance</th>
        <th style="width:10%">Montant facture</th>
        <th style="width:9%">Avoir</th>
        <th style="width:11%">Encaissement</th>
        <th style="width:10%">Solde</th>
      </tr>
    </thead>
    <tbody>
      ${
        statement.rows.length === 0
          ? '<tr><td colspan="9" class="c">Aucun mouvement sur la période.</td></tr>'
          : rows
      }
    </tbody>
    <tfoot>
      <tr class="totals">
        <td colspan="5">Totaux de la période</td>
        <td class="n">${money(statement.totalDebit)}</td>
        <td class="n" colspan="2">${money(statement.totalCredit)}</td>
        <td class="n">${money(statement.closingBalance)}</td>
      </tr>
    </tfoot>
  </table>`
      : ''
  }

  ${
    showInvoices
      ? `<div class="section-title">Situation des factures de la période</div>
  <table>
    <thead>
      <tr>
        <th style="width:20%">N° facture</th>
        <th style="width:12%">Date</th>
        <th style="width:12%">Échéance</th>
        <th style="width:14%">Montant TTC</th>
        <th style="width:14%">Encaissé</th>
        <th style="width:14%">Avoirs</th>
        <th style="width:14%">Reste dû</th>
      </tr>
    </thead>
    <tbody>
      ${
        statement.invoices.length === 0
          ? '<tr><td colspan="7" class="c">Aucune facture sur la période.</td></tr>'
          : invoiceRows
      }
    </tbody>
  </table>`
      : ''
  }

  <div class="foot">
    Relevé établi à partir des factures émises, avoirs émis et encaissements enregistrés.
    Les documents en brouillon, annulés ou non encaissés sont exclus.
    Ce relevé est un document de gestion interne — il ne vaut pas facture.
  </div>
</body>
</html>`;
}

@Injectable()
export class CustomerStatementPdfService {
  private readonly logger = new Logger(CustomerStatementPdfService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly statements: CustomerStatementService,
    private readonly documents: DocumentsService,
    private readonly sealedPdf: SealedPdfService,
  ) {}

  async generateAndPersist(
    companyId: string,
    actorUserId: string,
    customerId: string,
    period: StatementPeriod = { from: null, to: null },
    section: StatementSection | null = null,
  ): Promise<CustomerStatementPdfResult> {
    const statement = await this.statements.get(companyId, customerId, period);
    const company = await this.loadCompany(companyId);
    const html = renderCustomerStatementHtml(statement, company, section);

    const periodPart =
      statement.from || statement.to
        ? `-${statement.from ?? 'debut'}-${statement.to ?? 'aujourdhui'}`
        : '';
    const sectionPart =
      section === 'MOUVEMENTS'
        ? '-mouvements'
        : section === 'INVOICES'
          ? '-factures'
          : '';
    const docNumber = `RELEVE-${customerId}${sectionPart}${periodPart}`;
    const buffer = await this.renderPdf(
      html,
      companyId,
      customerId,
      docNumber,
      actorUserId,
      { statement, company, section, docNumber },
    );

    const filename = `releve-${safeFilenamePart(statement.customer.code) || 'client'}${sectionPart}${periodPart}.pdf`;
    const title = [
      section === 'MOUVEMENTS'
        ? `Mouvements du relevé ${statement.customer.code}`
        : section === 'INVOICES'
          ? `Situation des factures — relevé ${statement.customer.code}`
          : `Relevé de compte ${statement.customer.code}`,
      statement.from || statement.to
        ? `du ${statement.from ?? '…'} au ${statement.to ?? '…'}`
        : null,
    ]
      .filter((v): v is string => Boolean(v))
      .join(' ')
      .slice(0, 200);

    const document = await this.documents.createFromUpload(
      companyId,
      actorUserId,
      { buffer, mimetype: 'application/pdf', originalname: filename },
      {
        title,
        visibility: DocVisibility.INTERNAL,
        linkType: DocLinkType.CUSTOMER,
        linkId: customerId,
      },
    );

    return {
      buffer,
      documentId: document.id,
      filename,
      statement,
    };
  }

  private async renderPdf(
    html: string,
    companyId: string,
    customerId: string,
    docNumber: string,
    actorUserId: string,
    templateModel?: unknown,
  ): Promise<Buffer> {
    try {
      return await this.sealedPdf.renderSealed({
        html,
        companyId,
        docNumber,
        docType: DOC_SEAL_TYPES.STATEMENT,
        moduleRef: customerId,
        issuedByUserId: actorUserId,
        templateModel,
        margin: {
          top: '10mm',
          bottom: '10mm',
          left: '10mm',
          right: '10mm',
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`statement pdf render failed: ${msg}`);
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_STATUS,
        msg,
        HttpStatus.SERVICE_UNAVAILABLE,
      );
    }
  }

  private async loadCompany(companyId: string): Promise<CompanyBlock> {
    const company = await this.prisma.orgCompany.findFirst({
      where: { id: companyId },
      select: {
        legalName: true,
        addressLine1: true,
        addressLine2: true,
        city: true,
        phone: true,
        email: true,
        website: true,
        fiscalMatricule: true,
        logoDocumentId: true,
      },
    });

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

    return {
      legalName: company?.legalName?.trim() || 'AUTHORITY',
      addressLine1: company?.addressLine1 ?? null,
      addressLine2: company?.addressLine2 ?? null,
      city: company?.city ?? null,
      phone: company?.phone ?? null,
      email: company?.email ?? null,
      website: company?.website ?? null,
      fiscalMatricule: company?.fiscalMatricule ?? null,
      logoDataUri,
    };
  }
}
