import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { DocLinkType, DocVisibility } from '@prisma/client';
import { AUDIT_ACTIONS } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { DocumentsService } from '../documents/documents.service';
import { SealedPdfService } from '../doc-seal/sealed-pdf.service';
import { DOC_SEAL_TYPES } from '../doc-seal/doc-seal.constants';
import { InviteSettingsResolver } from '../identity/invite-settings.resolver';
import { MailService } from '../mail/mail.service';
import { PrismaService } from '../prisma/prisma.service';

export type CashDocument = {
  buffer: Buffer;
  filename: string;
  documentId: string | null;
  title: string;
  number: string;
  amount: string;
  currency: string;
};

export type CashDocumentSent = {
  sentTo: string;
  documentId: string | null;
  filename: string;
};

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

type DocumentRow = {
  label: string;
  value: string;
  mono?: boolean;
  strong?: boolean;
};

type BeneficiaryBank = {
  bankName: string | null;
  rib: string | null;
  iban: string | null;
};

const METHOD_LABELS: Record<string, string> = {
  CASH: 'Espèces',
  BANK_TRANSFER: 'Virement bancaire',
  CARD: 'Carte',
  CHEQUE: 'Chèque',
  BILL_OF_EXCHANGE: 'Traite',
  OTHER: 'Autre',
};

const CATEGORY_LABELS: Record<string, string> = {
  SUPPLIER: 'Fournisseur',
  SALARY: 'Salaire',
  EXPENSE: 'Dépense interne',
  ADVANCE: 'Avance',
};

const PAYEE_LABELS: Record<string, string> = {
  SUPPLIER: 'Fournisseur',
  EMPLOYEE: 'Salarié',
  CUSTOMER: 'Client',
  OTHER: 'Autre',
};

function esc(value: string): string {
  return value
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

function dateFr(value: string): string {
  const parts = value.slice(0, 10).split('-');
  return parts.length === 3 ? `${parts[2]}-${parts[1]}-${parts[0]}` : value;
}

function dateTimeFr(value: string): string {
  return new Intl.DateTimeFormat('fr-TN', {
    timeZone: 'Africa/Tunis',
    hourCycle: 'h23',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(new Date(value));
}

type DisbursementDocSpec = {
  title: string;
  filePrefix: string;
  footer: string;
  signatureLabel: string | null;
};

/** Document contextuel : le mode de règlement dicte le titre et les mentions. */
function disbursementDocSpec(method: string): DisbursementDocSpec {
  switch (method) {
    case 'BANK_TRANSFER':
      return {
        title: 'ORDRE DE VIREMENT',
        filePrefix: 'ordre-virement',
        footer:
          'Ordre généré par AUTHORITY à partir du décaissement confirmé. Les coordonnées bancaires proviennent de la fiche bénéficiaire.',
        signatureLabel: 'Signature autorisée',
      };
    case 'CHEQUE':
      return {
        title: 'REÇU DE PAIEMENT PAR CHÈQUE',
        filePrefix: 'recu-cheque',
        footer:
          'Reçu généré par AUTHORITY à partir du décaissement confirmé. Le chèque reste archivé avec sa référence et son échéance.',
        signatureLabel: 'Signature du bénéficiaire',
      };
    case 'BILL_OF_EXCHANGE':
      return {
        title: 'REÇU DE PAIEMENT PAR TRAITE',
        filePrefix: 'recu-traite',
        footer:
          'Reçu généré par AUTHORITY à partir du décaissement confirmé. La traite reste suivie avec sa référence et son échéance.',
        signatureLabel: 'Signature du bénéficiaire',
      };
    case 'CASH':
      return {
        title: 'REÇU DE SORTIE DE CAISSE',
        filePrefix: 'recu-caisse-sortie',
        footer:
          'Reçu généré par AUTHORITY à partir du décaissement espèces confirmé. Document de gestion interne.',
        signatureLabel: 'Signature du bénéficiaire',
      };
    case 'CARD':
      return {
        title: 'TICKET DE PAIEMENT CARTE',
        filePrefix: 'ticket-carte',
        footer:
          'Ticket généré par AUTHORITY à partir du décaissement carte confirmé. Conservez la référence de transaction.',
        signatureLabel: null,
      };
    default:
      return {
        title: 'ATTESTATION DE PAIEMENT',
        filePrefix: 'attestation-paiement',
        footer:
          'Attestation générée par AUTHORITY à partir du décaissement confirmé.',
        signatureLabel: 'Signature autorisée',
      };
  }
}

function receiptTitle(method: string): string {
  switch (method) {
    case 'CHEQUE':
      return 'REÇU DE CHÈQUE';
    case 'BILL_OF_EXCHANGE':
      return 'REÇU DE TRAITE';
    case 'BANK_TRANSFER':
      return 'REÇU DE VIREMENT';
    case 'CARD':
      return 'REÇU DE PAIEMENT CARTE';
    default:
      return 'REÇU DE CAISSE';
  }
}

function receiptFilePrefix(method: string): string {
  switch (method) {
    case 'CHEQUE':
      return 'recu-cheque';
    case 'BILL_OF_EXCHANGE':
      return 'recu-traite';
    case 'BANK_TRANSFER':
      return 'recu-virement';
    case 'CARD':
      return 'recu-carte';
    default:
      return 'recu';
  }
}

function safeFilePart(value: string): string {
  return value.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '');
}

function renderDocumentHtml(opts: {
  title: string;
  subtitle: string;
  company: CompanyBlock;
  rows: DocumentRow[];
  amount: string;
  currency: string;
  notes: string | null;
  footer: string;
  signatureLabel?: string | null;
}): string {
  const {
    title,
    subtitle,
    company,
    rows,
    amount,
    currency,
    notes,
    footer,
    signatureLabel,
  } = opts;
  const companyLines = [
    company.addressLine1,
    company.addressLine2,
    company.city,
  ]
    .filter((v): v is string => Boolean(v?.trim()))
    .map((v) => esc(v.trim()));

  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8"/>
<title>${esc(title)} ${esc(subtitle)}</title>
<style>
  @page { size: A4; margin: 14mm; }
  * { box-sizing: border-box; }
  body { font-family: Georgia, 'Times New Roman', serif; font-size: 11pt; color: #111; margin: 0; }
  .head { display: flex; justify-content: space-between; gap: 16pt; margin-bottom: 10pt; }
  .logo { display: block; max-height: 56pt; max-width: 130pt; margin-bottom: 4pt; object-fit: contain; }
  .company-name { font-size: 13pt; font-weight: 700; }
  .company-line { font-size: 8.5pt; color: #333; }
  h1 { font-size: 16pt; margin: 0 0 2pt; letter-spacing: 0.5pt; }
  .subtitle { font-size: 10pt; color: #444; }
  .meta { font-size: 9pt; color: #555; margin: 10pt 0 0; }
  table { width: 100%; border-collapse: collapse; margin-top: 14pt; }
  th, td { text-align: left; padding: 6pt 4pt; border-bottom: 1px solid #ddd; vertical-align: top; }
  th { width: 38%; color: #555; font-weight: normal; font-size: 9.5pt; }
  .mono { font-family: 'Courier New', monospace; font-size: 9.5pt; }
  .strong { font-weight: 700; }
  .amount-box { margin-top: 14pt; border: 1.5px solid #111; padding: 8pt 10pt; display: flex; justify-content: space-between; align-items: center; }
  .amount-label { font-size: 9pt; text-transform: uppercase; letter-spacing: 0.6pt; color: #444; }
  .amount { font-family: 'Courier New', monospace; font-size: 15pt; font-weight: 700; }
  .notes { margin-top: 10pt; font-size: 9pt; color: #333; white-space: pre-wrap; }
  .sign { margin-top: 26pt; display: flex; justify-content: flex-end; }
  .sign span { border-top: 1px solid #111; padding-top: 4pt; min-width: 170pt; text-align: center; font-size: 9pt; color: #333; }
  .foot { margin-top: 20pt; font-size: 8pt; color: #555; }
</style>
</head>
<body>
  <div class="head">
    <div>
      ${company.logoDataUri ? `<img class="logo" src="${esc(company.logoDataUri)}" alt="Logo"/>` : ''}
      <div class="company-name">${esc(company.legalName)}</div>
      ${companyLines.map((line) => `<div class="company-line">${line}</div>`).join('')}
      ${company.fiscalMatricule ? `<div class="company-line">Matricule fiscal : ${esc(company.fiscalMatricule)}</div>` : ''}
      ${company.phone ? `<div class="company-line">Tél : ${esc(company.phone)}</div>` : ''}
      ${company.email ? `<div class="company-line">${esc(company.email)}</div>` : ''}
    </div>
    <div style="text-align:right">
      <h1>${esc(title)}</h1>
      <div class="subtitle">${esc(subtitle)}</div>
      <div class="meta">Édité le ${esc(dateTimeFr(new Date().toISOString()))}</div>
    </div>
  </div>

  <table>
    ${rows
      .map(
        (row) => `<tr>
      <th>${esc(row.label)}</th>
      <td class="${row.mono ? 'mono ' : ''}${row.strong ? 'strong' : ''}">${esc(row.value)}</td>
    </tr>`,
      )
      .join('')}
  </table>

  <div class="amount-box">
    <div class="amount-label">Montant</div>
    <div class="amount">${esc(amount)} ${esc(currency)}</div>
  </div>

  ${notes?.trim() ? `<div class="notes">${esc(notes.trim())}</div>` : ''}

  ${signatureLabel ? `<div class="sign"><span>${esc(signatureLabel)}</span></div>` : ''}

  <div class="foot">${esc(footer)}</div>
</body>
</html>`;
}

@Injectable()
export class CashDocumentService {
  private readonly logger = new Logger(CashDocumentService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
    private readonly audit: AuditService,
    private readonly sealedPdf: SealedPdfService,
    private readonly mail: MailService,
    private readonly inviteSettings: InviteSettingsResolver,
  ) {}

  async generateReceipt(
    companyId: string,
    actorUserId: string,
    collectionId: string,
  ): Promise<CashDocument> {
    const row = await this.prisma.cshCollection.findFirst({
      where: { id: collectionId, companyId },
    });
    if (!row) throw new NotFoundException('Encaissement introuvable.');
    if (row.status !== 'CONFIRMED') {
      throw new BadRequestException(
        "Confirmez l'encaissement avant d'émettre le reçu.",
      );
    }

    const [company, customer, driver, payment] = await Promise.all([
      this.loadCompany(companyId),
      row.customerId
        ? this.prisma.cusCustomer.findFirst({
            where: { id: row.customerId, companyId, deletedAt: null },
            select: {
              code: true,
              party: { select: { legalName: true, taxId: true } },
            },
          })
        : null,
      row.driverId
        ? this.prisma.hrEmployee.findFirst({
            where: { id: row.driverId, companyId, deletedAt: null },
            select: { displayName: true },
          })
        : null,
      row.finPaymentId
        ? this.prisma.finPayment.findFirst({
            where: { id: row.finPaymentId, companyId },
            select: { number: true },
          })
        : null,
    ]);

    const payer =
      row.payerType === 'DRIVER'
        ? `Livreur · ${driver?.displayName ?? '—'}`
        : `Client · ${customer?.party.legalName ?? '—'}`;
    const rows: DocumentRow[] = [
      { label: "N° d'encaissement", value: row.number, mono: true },
      {
        label: "Date d'encaissement",
        value: dateFr(row.collectedAt.toISOString()),
        mono: true,
      },
      {
        label: 'Payeur',
        value: customer
          ? `${payer}${customer.code ? ` (${customer.code})` : ''}`
          : payer,
      },
      {
        label: 'Mode de règlement',
        value: METHOD_LABELS[row.method] ?? row.method,
      },
      ...(row.reference
        ? [{ label: 'Référence', value: row.reference, mono: true }]
        : []),
      ...(row.bank ? [{ label: 'Banque', value: row.bank }] : []),
      ...(row.dueDate
        ? [
            {
              label: 'Échéance',
              value: dateFr(row.dueDate.toISOString()),
              mono: true,
            },
          ]
        : []),
      ...(customer?.party.taxId
        ? [
            {
              label: 'Matricule fiscal client',
              value: customer.party.taxId,
              mono: true,
            },
          ]
        : []),
      ...(payment
        ? [{ label: 'Règlement Finance', value: payment.number, mono: true }]
        : []),
    ];

    const title = receiptTitle(row.method);
    const html = renderDocumentHtml({
      title,
      subtitle: row.number,
      company,
      rows,
      amount: money(row.amount.toString()),
      currency: 'TND',
      notes: row.notes,
      footer:
        "Reçu généré par AUTHORITY à partir de l'encaissement enregistré et confirmé. Document de gestion interne.",
      signatureLabel:
        row.payerType === 'DRIVER'
          ? 'Signature du livreur'
          : 'Signature du client',
    });
    const buffer = await this.htmlToPdf(
      html,
      companyId,
      row.number || `CAISSE-${collectionId}`,
      DOC_SEAL_TYPES.CASH_RECEIPT,
      collectionId,
      actorUserId,
      {
        __docPayload: {
          fields: {
            docTitle: title,
            docNumber: row.number,
            docDate: dateFr(row.collectedAt.toISOString()),
            companyName: company.legalName,
            companyAddress: [
              company.addressLine1,
              company.addressLine2,
              company.city,
            ]
              .filter((v): v is string => Boolean(v?.trim()))
              .join(', '),
            companyPhone: company.phone ?? '',
            companyEmail: company.email ?? '',
            companyTaxId: company.fiscalMatricule ?? '',
            payer,
            amount: money(row.amount.toString()),
            currency: 'TND',
            notes: row.notes ?? '',
            footer:
              "Reçu généré par AUTHORITY à partir de l'encaissement enregistré et confirmé. Document de gestion interne.",
            signatureLabel:
              row.payerType === 'DRIVER'
                ? 'Signature du livreur'
                : 'Signature du client',
          },
          lines: rows.map((r) => ({ label: r.label, value: r.value })),
        },
      },
    );
    const filename = `${receiptFilePrefix(row.method)}-${safeFilePart(row.number)}.pdf`;

    const document = await this.documents.createFromUpload(
      companyId,
      actorUserId,
      { buffer, mimetype: 'application/pdf', originalname: filename },
      {
        title: `${title.charAt(0)}${title.slice(1).toLowerCase()} ${row.number}`,
        visibility: DocVisibility.INTERNAL,
        ...(row.customerId
          ? { linkType: DocLinkType.CUSTOMER, linkId: row.customerId }
          : { linkType: DocLinkType.NONE }),
      },
    );

    return {
      buffer,
      filename,
      documentId: document.id,
      title,
      number: row.number,
      amount: row.amount.toFixed(3),
      currency: 'TND',
    };
  }

  async generateTransferOrder(
    companyId: string,
    actorUserId: string,
    disbursementId: string,
  ): Promise<CashDocument> {
    const row = await this.prisma.cshDisbursement.findFirst({
      where: { id: disbursementId, companyId },
    });
    if (!row) throw new NotFoundException('Décaissement introuvable.');
    if (row.status !== 'CONFIRMED') {
      throw new BadRequestException(
        "Confirmez le décaissement avant d'émettre son document de paiement.",
      );
    }

    const [company, bank, beneficiary, bill, bulletin, payment] =
      await Promise.all([
        this.loadCompany(companyId),
        this.prisma.finBankAccount.findFirst({
          where: { companyId, deletedAt: null, active: true },
          orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }],
          select: {
            code: true,
            label: true,
            bankName: true,
            rib: true,
            iban: true,
          },
        }),
        this.loadBeneficiaryBank(companyId, row),
        row.apBillId
          ? this.prisma.finApBill.findFirst({
              where: { id: row.apBillId, companyId },
              select: { number: true },
            })
          : null,
        row.bulletinId
          ? this.prisma.hrBulletin.findFirst({
              where: { id: row.bulletinId, companyId },
              select: { number: true },
            })
          : null,
        row.finPaymentId
          ? this.prisma.finApPayment.findFirst({
              where: { id: row.finPaymentId, companyId },
              select: { number: true },
            })
          : null,
      ]);

    const spec = disbursementDocSpec(row.method);
    const title = spec.title;
    const isTransfer = row.method === 'BANK_TRANSFER';
    const companyBankLabel = bank
      ? `${bank.label}${bank.bankName ? ` · ${bank.bankName}` : ''} (${bank.code})`
      : 'Compte société non renseigné';

    const rows: DocumentRow[] = [
      { label: 'N° de décaissement', value: row.number, mono: true },
      {
        label: 'Date de paiement',
        value: dateFr(row.paidAt.toISOString()),
        mono: true,
      },
      {
        label: 'Catégorie',
        value: CATEGORY_LABELS[row.category] ?? row.category,
      },
      {
        label: 'Bénéficiaire',
        value: `${row.payeeName} · ${PAYEE_LABELS[row.payeeType] ?? row.payeeType}`,
      },
      {
        label: 'Mode de règlement',
        value: METHOD_LABELS[row.method] ?? row.method,
      },
      ...(row.reference
        ? [{ label: 'Référence', value: row.reference, mono: true }]
        : []),
      ...(row.dueDate
        ? [
            {
              label: 'Échéance',
              value: dateFr(row.dueDate.toISOString()),
              mono: true,
            },
          ]
        : []),
      ...(isTransfer && beneficiary.bankName
        ? [{ label: 'Banque bénéficiaire', value: beneficiary.bankName }]
        : []),
      ...(isTransfer && beneficiary.rib
        ? [{ label: 'RIB bénéficiaire', value: beneficiary.rib, mono: true }]
        : []),
      ...(isTransfer && beneficiary.iban
        ? [{ label: 'IBAN bénéficiaire', value: beneficiary.iban, mono: true }]
        : []),
      ...(isTransfer
        ? [{ label: 'Compte société (débit)', value: companyBankLabel }]
        : []),
      ...(isTransfer && bank?.rib
        ? [{ label: 'RIB société', value: bank.rib, mono: true }]
        : []),
      ...(isTransfer && bank?.iban
        ? [{ label: 'IBAN société', value: bank.iban, mono: true }]
        : []),
      ...(bill
        ? [{ label: 'Facture AP', value: bill.number, mono: true }]
        : []),
      ...(bulletin
        ? [{ label: 'Bulletin de paie', value: bulletin.number, mono: true }]
        : []),
      ...(payment
        ? [{ label: 'Règlement Finance', value: payment.number, mono: true }]
        : []),
    ];

    if (isTransfer && !beneficiary.rib && !beneficiary.iban) {
      rows.push({
        label: 'Coordonnées bancaires',
        value: 'Non renseignées sur la fiche bénéficiaire',
      });
    }

    const html = renderDocumentHtml({
      title,
      subtitle: row.number,
      company,
      rows,
      amount: money(row.amount.toString()),
      currency: 'TND',
      notes: row.notes,
      footer: spec.footer,
      signatureLabel: spec.signatureLabel,
    });
    const buffer = await this.htmlToPdf(
      html,
      companyId,
      row.number || `CAISSE-${disbursementId}`,
      DOC_SEAL_TYPES.CASH_DISBURSEMENT,
      disbursementId,
      actorUserId,
      {
        __docPayload: {
          fields: {
            docTitle: title,
            docNumber: row.number,
            docDate: dateFr(row.paidAt.toISOString()),
            companyName: company.legalName,
            companyAddress: [
              company.addressLine1,
              company.addressLine2,
              company.city,
            ]
              .filter((v): v is string => Boolean(v?.trim()))
              .join(', '),
            companyPhone: company.phone ?? '',
            companyEmail: company.email ?? '',
            companyTaxId: company.fiscalMatricule ?? '',
            beneficiary: `${row.payeeName} · ${PAYEE_LABELS[row.payeeType] ?? row.payeeType}`,
            amount: money(row.amount.toString()),
            currency: 'TND',
            notes: row.notes ?? '',
            footer: spec.footer,
            signatureLabel: spec.signatureLabel,
          },
          lines: rows.map((r) => ({ label: r.label, value: r.value })),
        },
      },
    );
    const filename = `${spec.filePrefix}-${safeFilePart(row.number)}.pdf`;

    const document = await this.documents.createFromUpload(
      companyId,
      actorUserId,
      { buffer, mimetype: 'application/pdf', originalname: filename },
      {
        title: `${title.charAt(0)}${title.slice(1).toLowerCase()} ${row.number}`,
        visibility: DocVisibility.INTERNAL,
        linkType: DocLinkType.NONE,
      },
    );

    return {
      buffer,
      filename,
      documentId: document.id,
      title,
      number: row.number,
      amount: row.amount.toFixed(3),
      currency: 'TND',
    };
  }

  async sendReceipt(
    companyId: string,
    actorUserId: string,
    collectionId: string,
  ): Promise<CashDocumentSent> {
    const doc = await this.generateReceipt(
      companyId,
      actorUserId,
      collectionId,
    );
    const row = await this.prisma.cshCollection.findFirst({
      where: { id: collectionId, companyId },
      select: { customerId: true, number: true },
    });
    const to = row?.customerId
      ? await this.customerEmail(companyId, row.customerId)
      : null;
    return this.sendDocument(companyId, actorUserId, doc, to, {
      action: AUDIT_ACTIONS.cashCollectionDocumentSent,
      entityType: 'cash_collection',
      entityId: collectionId,
    });
  }

  async sendTransferOrder(
    companyId: string,
    actorUserId: string,
    disbursementId: string,
  ): Promise<CashDocumentSent> {
    const doc = await this.generateTransferOrder(
      companyId,
      actorUserId,
      disbursementId,
    );
    const row = await this.prisma.cshDisbursement.findFirst({
      where: { id: disbursementId, companyId },
      select: {
        supplierId: true,
        employeeId: true,
        customerId: true,
        payeeType: true,
        payeeName: true,
      },
    });
    const to = row ? await this.beneficiaryEmail(companyId, row) : null;
    return this.sendDocument(companyId, actorUserId, doc, to, {
      action: AUDIT_ACTIONS.cashDisbursementDocumentSent,
      entityType: 'cash_disbursement',
      entityId: disbursementId,
    });
  }

  private async sendDocument(
    companyId: string,
    actorUserId: string,
    doc: CashDocument,
    to: string | null,
    target: { action: string; entityType: string; entityId: string },
  ): Promise<CashDocumentSent> {
    if (!to) {
      throw new BadRequestException(
        'Aucune adresse email renseignée sur la fiche bénéficiaire.',
      );
    }
    const cfg = await this.inviteSettings.resolve(companyId);
    if (!cfg.smtp.host?.trim()) {
      throw new ConflictException(
        'SMTP non configuré : renseignez les paramètres email dans les Préférences.',
      );
    }
    const company = await this.prisma.orgCompany.findFirst({
      where: { id: companyId },
      select: { legalName: true },
    });
    const subject = `${doc.title} ${doc.number} — ${company?.legalName ?? 'AUTHORITY'}`;
    const text = [
      'Bonjour,',
      '',
      `Veuillez trouver ci-joint le document « ${doc.title} ${doc.number} » d'un montant de ${money(doc.amount)} ${doc.currency}.`,
      '',
      company?.legalName ? `Société : ${company.legalName}` : null,
      '',
      'Ce message a été généré automatiquement par AUTHORITY.',
    ]
      .filter((line): line is string => line !== null)
      .join('\n');

    try {
      await this.mail.send(
        {
          to,
          subject,
          text,
          attachments: [{ filename: doc.filename, content: doc.buffer }],
        },
        cfg.smtp,
      );
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`cash document send failed: ${msg}`);
      throw new ServiceUnavailableException(`Envoi impossible : ${msg}`);
    }

    await this.prisma.$transaction(async (tx) => {
      await this.audit.append(tx, {
        companyId,
        actorUserId,
        action: target.action,
        entityType: target.entityType,
        entityId: target.entityId,
        afterJson: {
          sentTo: to,
          filename: doc.filename,
          documentId: doc.documentId,
          number: doc.number,
        },
      });
    });

    return { sentTo: to, documentId: doc.documentId, filename: doc.filename };
  }

  private async customerEmail(
    companyId: string,
    customerId: string,
  ): Promise<string | null> {
    const contact = await this.prisma.cusContact.findFirst({
      where: {
        companyId,
        customerId,
        deletedAt: null,
        active: true,
        email: { not: null },
      },
      orderBy: [
        { isPrimary: 'desc' },
        { receiveInvoices: 'desc' },
        { createdAt: 'asc' },
      ],
      select: { email: true },
    });
    return contact?.email?.trim() || null;
  }

  private async beneficiaryEmail(
    companyId: string,
    row: {
      supplierId: string | null;
      employeeId: string | null;
      customerId: string | null;
      payeeType: string;
    },
  ): Promise<string | null> {
    if (row.payeeType === 'EMPLOYEE' && row.employeeId) {
      const employee = await this.prisma.hrEmployee.findFirst({
        where: { id: row.employeeId, companyId, deletedAt: null },
        select: { email: true },
      });
      return employee?.email?.trim() || null;
    }
    if (row.payeeType === 'SUPPLIER' && row.supplierId) {
      const contact = await this.prisma.supContact.findFirst({
        where: {
          companyId,
          supplierId: row.supplierId,
          deletedAt: null,
          active: true,
          email: { not: null },
        },
        orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
        select: { email: true },
      });
      return contact?.email?.trim() || null;
    }
    if (row.customerId) {
      return this.customerEmail(companyId, row.customerId);
    }
    return null;
  }

  private async loadBeneficiaryBank(
    companyId: string,
    row: {
      payeeType: string;
      supplierId: string | null;
      employeeId: string | null;
      customerId: string | null;
    },
  ): Promise<BeneficiaryBank> {
    if (row.payeeType === 'SUPPLIER' && row.supplierId) {
      const supplier = await this.prisma.supSupplier.findFirst({
        where: { id: row.supplierId, companyId, deletedAt: null },
        select: { bankName: true, rib: true, iban: true },
      });
      return {
        bankName: supplier?.bankName ?? null,
        rib: supplier?.rib ?? supplier?.iban ?? null,
        iban: supplier?.iban ?? null,
      };
    }
    if (row.payeeType === 'EMPLOYEE' && row.employeeId) {
      const employee = await this.prisma.hrEmployee.findFirst({
        where: { id: row.employeeId, companyId, deletedAt: null },
        select: { bankName: true, bankAccount: true },
      });
      return {
        bankName: employee?.bankName ?? null,
        rib: employee?.bankAccount ?? null,
        iban: null,
      };
    }
    if (row.customerId) {
      const customer = await this.prisma.cusCustomer.findFirst({
        where: { id: row.customerId, companyId, deletedAt: null },
        select: { bankName: true, rib: true, iban: true },
      });
      return {
        bankName: customer?.bankName ?? null,
        rib: customer?.rib ?? customer?.iban ?? null,
        iban: customer?.iban ?? null,
      };
    }
    return { bankName: null, rib: null, iban: null };
  }

  private async htmlToPdf(
    html: string,
    companyId: string,
    docNumber: string,
    docType: string,
    moduleRef: string,
    issuedByUserId: string,
    templateModel?: unknown,
  ): Promise<Buffer> {
    try {
      return await this.sealedPdf.renderSealed({
        html,
        companyId,
        docNumber,
        docType,
        moduleRef,
        issuedByUserId,
        templateModel,
        margin: {
          top: '14mm',
          bottom: '14mm',
          left: '14mm',
          right: '14mm',
        },
      });
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.error(`cash document pdf render failed: ${msg}`);
      throw new ServiceUnavailableException(
        'Génération PDF indisponible pour le moment.',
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
