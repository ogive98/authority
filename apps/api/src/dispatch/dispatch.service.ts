import { tunisDateIso } from '../common/tunis-date';
import {
  ConflictException,
  HttpException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import {
  DocLinkType,
  DocVisibility,
  FinCreditNoteStatus,
  FinInvoiceStatus,
} from '@prisma/client';
import { assertInvoiceWeighed } from '../common/invoice-weighing';
import { DocumentsService } from '../documents/documents.service';
import { SealedPdfService } from '../doc-seal/sealed-pdf.service';
import { DOC_SEAL_TYPES } from '../doc-seal/doc-seal.constants';
import { CreditNotePdfService } from '../finance/credit-note-pdf.service';
import { CustomerStatementPdfService } from '../finance/customer-statement-pdf.service';
import { InvoicePdfService } from '../finance/invoice-pdf.service';
import { InviteSettingsResolver } from '../identity/invite-settings.resolver';
import { InventoryService } from '../inventory/inventory.service';
import { MailService } from '../mail/mail.service';
import { MessagingService } from '../messaging/messaging.service';
import { PrismaService } from '../prisma/prisma.service';
import type { DispatchChannel } from './dispatch.dto';
import { dateFr, renderSalubritaCertificateHtml } from './salubrita-pdf';

export type DispatchChannelResult = {
  channel: DispatchChannel;
  ok: boolean;
  message: string;
  code?: string;
  detail?: Record<string, unknown>;
};

export type DispatchResult = {
  documentId: string | null;
  filename: string | null;
  results: DispatchChannelResult[];
  whatsappUrls: string[];
};

type CustomerTarget = {
  id: string;
  code: string;
  name: string;
  email: string | null;
  whatsapp: string | null;
};

type CompanyIdentity = {
  legalName: string;
  addressLines: string[];
};

type DeliverParams = {
  companyId: string;
  actorUserId: string;
  actorName: string;
  customer: CustomerTarget;
  channels: readonly DispatchChannel[];
  customMessage?: string;
  /** e.g. "Facture FA-2026-0042" — email subject and result labels. */
  title: string;
  /** Sentence after "Bonjour …," in the message/email/WhatsApp text. */
  intro: string;
  filename: string;
  buffer: Buffer;
  attachmentDocumentId: string;
  company: CompanyIdentity;
};

function errorMessage(error: unknown): string {
  if (error instanceof HttpException) {
    const response = error.getResponse();
    if (typeof response === 'string') return response;
    if (response && typeof response === 'object') {
      const message = (response as { message?: unknown }).message;
      if (Array.isArray(message)) return message.join(', ');
      if (typeof message === 'string') return message;
    }
    return error.message;
  }
  return error instanceof Error ? error.message : 'Erreur inconnue.';
}

/** Tunisia-friendly digits for wa.me (no +, no leading 0, 216 default). */
export function normalizeWhatsAppPhone(raw: string | null): string | null {
  if (!raw?.trim()) return null;
  let digits = raw.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('00')) digits = digits.slice(2);
  if (digits.startsWith('0')) digits = digits.replace(/^0+/, '');
  if (digits.length === 8) digits = `216${digits}`;
  return digits;
}

function filenameFor(title: string, mime: string): string {
  const base =
    title
      .replace(/[^\w.-]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 80) || 'document';
  if (/\.\w{1,8}$/.test(base)) return base;
  const ext =
    mime === 'application/pdf'
      ? '.pdf'
      : mime.includes('spreadsheet')
        ? '.xlsx'
        : mime.includes('word')
          ? '.docx'
          : mime === 'text/csv'
            ? '.csv'
            : mime.startsWith('image/')
              ? `.${mime.split('/')[1]?.replace('jpeg', 'jpg') || 'img'}`
              : '';
  return `${base}${ext}`;
}

/**
 * D341 — envoi direct d'un document (facture, GED, certificat de salubrité)
 * vers la conversation portail, l'e-mail serveur et WhatsApp (lien).
 */
@Injectable()
export class DispatchService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly documents: DocumentsService,
    private readonly invoicePdf: InvoicePdfService,
    private readonly creditNotePdf: CreditNotePdfService,
    private readonly statementPdf: CustomerStatementPdfService,
    private readonly messaging: MessagingService,
    private readonly mail: MailService,
    private readonly inviteSettings: InviteSettingsResolver,
    private readonly inventory: InventoryService,
    private readonly sealedPdf: SealedPdfService,
  ) {}

  async dispatchInvoice(
    companyId: string,
    actor: { id: string; displayName: string },
    invoiceId: string,
    input: { channels: DispatchChannel[]; message?: string },
  ): Promise<DispatchResult> {
    const invoice = await this.prisma.finInvoice.findFirst({
      where: { id: invoiceId, companyId, deletedAt: null },
      select: {
        id: true,
        number: true,
        status: true,
        currency: true,
        amountTotal: true,
        dueDate: true,
        customerId: true,
        pdfDocumentId: true,
      },
    });
    if (!invoice) {
      throw new NotFoundException('Facture introuvable.');
    }
    if (invoice.status !== FinInvoiceStatus.ISSUED) {
      throw new ConflictException('Seule une facture émise peut être envoyée.');
    }
    await assertInvoiceWeighed(this.prisma, companyId, invoiceId);

    let pdfDocumentId = invoice.pdfDocumentId;
    let buffer: Buffer | null = null;
    if (pdfDocumentId) {
      try {
        buffer = (await this.documents.getContent(companyId, pdfDocumentId))
          .buffer;
      } catch {
        buffer = null;
      }
    }
    if (!buffer) {
      const generated = await this.invoicePdf.generateAndPersist(
        companyId,
        actor.id,
        invoiceId,
      );
      pdfDocumentId = generated.documentId;
      buffer = generated.buffer;
    }

    const customer = await this.loadCustomer(companyId, invoice.customerId);
    const company = await this.loadCompany(companyId);
    const amount = Number(invoice.amountTotal.toString()).toFixed(3);
    const due = invoice.dueDate
      ? `, échéance ${dateFr(tunisDateIso(invoice.dueDate))}`
      : '';
    const attachmentDocumentId = pdfDocumentId;
    if (!attachmentDocumentId) {
      throw new ConflictException('PDF de facture indisponible.');
    }
    const delivered = await this.deliver({
      companyId,
      actorUserId: actor.id,
      actorName: actor.displayName,
      customer,
      channels: input.channels,
      customMessage: input.message,
      title: `Facture ${invoice.number}`,
      intro: `Veuillez trouver ci-joint la facture ${invoice.number} d'un montant de ${amount} ${invoice.currency}${due}.`,
      filename: `facture-${invoice.number}.pdf`,
      buffer,
      attachmentDocumentId,
      company,
    });
    return {
      documentId: attachmentDocumentId,
      filename: `facture-${invoice.number}.pdf`,
      ...delivered,
    };
  }

  /** D354 — envoi d'un avoir émis (PDF archivé GED, rattaché à la facture). */
  async dispatchCreditNote(
    companyId: string,
    actor: { id: string; displayName: string },
    creditNoteId: string,
    input: { channels: DispatchChannel[]; message?: string },
  ): Promise<DispatchResult> {
    const creditNote = await this.prisma.finCreditNote.findFirst({
      where: { id: creditNoteId, companyId, deletedAt: null },
      select: {
        id: true,
        number: true,
        status: true,
        customerId: true,
        currency: true,
        amountTotal: true,
      },
    });
    if (!creditNote) {
      throw new NotFoundException('Avoir introuvable.');
    }
    if (creditNote.status !== FinCreditNoteStatus.ISSUED) {
      throw new ConflictException('Seul un avoir émis peut être envoyé.');
    }

    let documentId: string | null = null;
    let buffer: Buffer | null = null;
    const archived = await this.prisma.docDocument.findFirst({
      where: {
        companyId,
        deletedAt: null,
        mime: 'application/pdf',
        title: `Avoir ${creditNote.number}`,
      },
      orderBy: { createdAt: 'desc' },
      select: { id: true },
    });
    if (archived) {
      documentId = archived.id;
      try {
        buffer = (await this.documents.getContent(companyId, archived.id))
          .buffer;
      } catch {
        buffer = null;
      }
    }
    if (!buffer) {
      const generated = await this.creditNotePdf.generateAndPersist(
        companyId,
        actor.id,
        creditNoteId,
      );
      documentId = generated.documentId;
      buffer = generated.buffer;
    }
    if (!documentId) {
      throw new ConflictException("PDF de l'avoir indisponible.");
    }

    const customer = await this.loadCustomer(companyId, creditNote.customerId);
    const company = await this.loadCompany(companyId);
    const amount = Number(creditNote.amountTotal.toString()).toFixed(3);
    const filename = `avoir-${creditNote.number}.pdf`;
    const delivered = await this.deliver({
      companyId,
      actorUserId: actor.id,
      actorName: actor.displayName,
      customer,
      channels: input.channels,
      customMessage: input.message,
      title: `Avoir ${creditNote.number}`,
      intro: `Veuillez trouver ci-joint l'avoir ${creditNote.number} d'un montant de ${amount} ${creditNote.currency}.`,
      filename,
      buffer,
      attachmentDocumentId: documentId,
      company,
    });
    return { documentId, filename, ...delivered };
  }

  /** D349 — envoi du relevé de compte (PDF archivé GED lié au client). */
  async dispatchStatement(
    companyId: string,
    actor: { id: string; displayName: string },
    customerId: string,
    input: {
      channels: DispatchChannel[];
      message?: string;
      from?: string;
      to?: string;
      section?: 'MOUVEMENTS' | 'INVOICES';
    },
  ): Promise<DispatchResult> {
    const customer = await this.loadCustomer(companyId, customerId);
    const company = await this.loadCompany(companyId);
    const generated = await this.statementPdf.generateAndPersist(
      companyId,
      actor.id,
      customerId,
      { from: input.from ?? null, to: input.to ?? null },
      input.section ?? null,
    );
    const statement = generated.statement;
    const periodLabel =
      statement.from || statement.to
        ? ` pour la période du ${
            statement.from ? dateFr(statement.from) : '…'
          } au ${statement.to ? dateFr(statement.to) : '…'}`
        : '';
    const docLabel =
      input.section === 'MOUVEMENTS'
        ? 'les mouvements de votre compte'
        : input.section === 'INVOICES'
          ? 'la situation de vos factures'
          : 'votre relevé de compte';
    const delivered = await this.deliver({
      companyId,
      actorUserId: actor.id,
      actorName: actor.displayName,
      customer,
      channels: input.channels,
      customMessage: input.message,
      title:
        input.section === 'MOUVEMENTS'
          ? `Mouvements du relevé ${customer.code}`
          : input.section === 'INVOICES'
            ? `Situation des factures — relevé ${customer.code}`
            : `Relevé de compte ${customer.code}`,
      intro: `Veuillez trouver ci-joint ${docLabel}${periodLabel} — solde dû ${Number(
        statement.closingBalance,
      ).toFixed(3)} ${statement.currency}.`,
      filename: generated.filename,
      buffer: generated.buffer,
      attachmentDocumentId: generated.documentId,
      company,
    });
    return {
      documentId: generated.documentId,
      filename: generated.filename,
      ...delivered,
    };
  }

  async dispatchDocument(
    companyId: string,
    actor: { id: string; displayName: string },
    documentId: string,
    input: { channels: DispatchChannel[]; message?: string },
  ): Promise<DispatchResult> {
    const doc = await this.prisma.docDocument.findFirst({
      where: { id: documentId, companyId, deletedAt: null },
      select: {
        id: true,
        number: true,
        title: true,
        mime: true,
        customerId: true,
        linkType: true,
        linkId: true,
      },
    });
    if (!doc) {
      throw new NotFoundException('Document introuvable.');
    }
    const invoiceIds = new Set<string>();
    if (doc.linkType === DocLinkType.FIN_INVOICE) {
      if (!doc.linkId) {
        throw new ConflictException(
          'La facture liée au document est introuvable.',
        );
      }
      invoiceIds.add(doc.linkId);
    }
    const linkedInvoices = await this.prisma.finInvoice.findMany({
      where: { companyId, pdfDocumentId: doc.id },
      select: { id: true },
    });
    for (const invoice of linkedInvoices) invoiceIds.add(invoice.id);
    for (const invoiceId of invoiceIds) {
      await assertInvoiceWeighed(this.prisma, companyId, invoiceId);
    }
    if (!doc.customerId) {
      throw new ConflictException(
        'Ce document n’est lié à aucun client — liez-le (CUSTOMER/CLAIM/ORDER/SHIPMENT/FIN_INVOICE) avant l’envoi.',
      );
    }

    const customer = await this.loadCustomer(companyId, doc.customerId);
    const company = await this.loadCompany(companyId);
    const content = await this.documents.getContent(companyId, doc.id);
    const filename = filenameFor(doc.title, doc.mime);
    const delivered = await this.deliver({
      companyId,
      actorUserId: actor.id,
      actorName: actor.displayName,
      customer,
      channels: input.channels,
      customMessage: input.message,
      title: `${doc.title} (${doc.number})`,
      intro: `Veuillez trouver ci-joint le document « ${doc.title} » (${doc.number}).`,
      filename,
      buffer: content.buffer,
      attachmentDocumentId: doc.id,
      company,
    });
    return { documentId: doc.id, filename, ...delivered };
  }

  async dispatchSalubrita(
    companyId: string,
    actor: { id: string; displayName: string },
    input: {
      packDate: string;
      customerIds: string[];
      channels: DispatchChannel[];
      message?: string;
    },
  ): Promise<DispatchResult> {
    const certificate = await this.inventory.listSalubritaCertificate(
      companyId,
      { packDate: input.packDate, persist: false },
    );
    if (certificate.items.length === 0) {
      throw new ConflictException('Aucun produit à certifier pour cette date.');
    }

    const company = await this.loadCompany(companyId);
    const html = renderSalubritaCertificateHtml({
      packDate: certificate.packDate,
      company,
      items: certificate.items,
    });
    const buffer = await this.sealedPdf.renderSealed({
      html,
      companyId,
      docNumber: `SALUB-${certificate.packDate}`,
      docType: DOC_SEAL_TYPES.SALUBRITY_CERT,
      moduleRef: `salubrita-${certificate.packDate}`,
      issuedByUserId: actor.id,
      templateModel: {
        packDate: certificate.packDate,
        company,
        items: certificate.items,
      },
    });
    const filename = `certificat-salubrite-${certificate.packDate}.pdf`;
    const title = `Certificat de salubrité — ${dateFr(certificate.packDate)}`;

    const ids = [...new Set(input.customerIds)];
    const customers: CustomerTarget[] = [];
    for (const id of ids) {
      customers.push(await this.loadCustomer(companyId, id));
    }

    const results: DispatchChannelResult[] = [];
    const whatsappUrls: string[] = [];
    const custom = input.message?.trim() || null;

    for (const channel of input.channels) {
      if (channel === 'MESSAGING') {
        let sent = 0;
        const failures: Array<{
          customerId: string;
          name: string;
          message: string;
        }> = [];
        for (const customer of customers) {
          try {
            const doc = await this.documents.createFromUpload(
              companyId,
              actor.id,
              {
                buffer,
                mimetype: 'application/pdf',
                originalname: filename,
              },
              {
                title: title.slice(0, 200),
                visibility: DocVisibility.CUSTOMER_PORTAL,
                linkType: DocLinkType.CUSTOMER,
                linkId: customer.id,
              },
            );
            await this.messaging.sendStaffMessageToCustomer(
              companyId,
              customer.id,
              {
                senderUserId: actor.id,
                senderName: actor.displayName,
                body: this.messageBody(
                  customer,
                  this.certificateIntro(certificate.packDate),
                  custom,
                ),
                attachmentDocumentId: doc.id,
              },
            );
            sent += 1;
          } catch (error) {
            failures.push({
              customerId: customer.id,
              name: customer.name,
              message: errorMessage(error),
            });
          }
        }
        results.push({
          channel,
          ok: failures.length === 0,
          code: failures.length === 0 ? undefined : 'PARTIAL',
          message:
            failures.length === 0
              ? `Certificat déposé dans la GED portail et la conversation — ${sent}/${customers.length} client(s).`
              : `${sent}/${customers.length} client(s) servi(s) — ${failures.length} échec(s).`,
          detail: { sent, failed: failures.length, failures },
        });
      }

      if (channel === 'EMAIL') {
        const cfg = await this.inviteSettings.resolve(companyId);
        const smtpOk = this.mail.isConfigured(cfg.smtp);
        let sent = 0;
        const failures: Array<{
          customerId: string;
          name: string;
          message: string;
        }> = [];
        for (const customer of customers) {
          if (!customer.email) {
            failures.push({
              customerId: customer.id,
              name: customer.name,
              message: 'Aucun e-mail sur les contacts du client.',
            });
            continue;
          }
          if (!smtpOk) {
            failures.push({
              customerId: customer.id,
              name: customer.name,
              message: 'SMTP non configuré (Préférences → Envois).',
            });
            continue;
          }
          try {
            await this.mail.send(
              {
                to: customer.email,
                subject: `${title} — ${company.legalName}`,
                text: this.emailText(
                  customer,
                  this.certificateIntro(certificate.packDate),
                  custom,
                  company.legalName,
                ),
                attachments: [{ filename, content: buffer }],
              },
              cfg.smtp,
            );
            sent += 1;
          } catch (error) {
            failures.push({
              customerId: customer.id,
              name: customer.name,
              message: errorMessage(error),
            });
          }
        }
        results.push({
          channel,
          ok: failures.length === 0,
          code: !smtpOk
            ? 'SMTP_MISSING'
            : failures.length === 0
              ? undefined
              : 'PARTIAL',
          message: !smtpOk
            ? 'SMTP non configuré (Préférences → Envois).'
            : failures.length === 0
              ? `E-mail envoyé avec le PDF — ${sent}/${customers.length} client(s).`
              : `${sent}/${customers.length} e-mail(s) envoyé(s) — ${failures.length} échec(s).`,
          detail: { sent, failed: failures.length, failures },
        });
      }

      if (channel === 'WHATSAPP') {
        const failures: Array<{
          customerId: string;
          name: string;
          message: string;
        }> = [];
        for (const customer of customers) {
          if (!customer.whatsapp) {
            failures.push({
              customerId: customer.id,
              name: customer.name,
              message: 'Aucun WhatsApp/téléphone sur les contacts du client.',
            });
            continue;
          }
          whatsappUrls.push(
            this.whatsappUrl(
              customer,
              this.messageBody(
                customer,
                this.certificateIntro(certificate.packDate),
                custom,
              ),
            ),
          );
        }
        results.push({
          channel,
          ok: whatsappUrls.length > 0,
          code: whatsappUrls.length > 0 ? undefined : 'NO_RECIPIENT',
          message:
            whatsappUrls.length > 0
              ? `${whatsappUrls.length} lien(s) WhatsApp prêt(s) — le PDF reste dans la GED/conversation.`
              : 'Aucun WhatsApp/téléphone sur les contacts des clients.',
          detail: {
            links: whatsappUrls.length,
            failed: failures.length,
            failures,
          },
        });
      }
    }

    return {
      documentId: null,
      filename,
      results,
      whatsappUrls,
    };
  }

  private async deliver(params: DeliverParams): Promise<{
    results: DispatchChannelResult[];
    whatsappUrls: string[];
  }> {
    const results: DispatchChannelResult[] = [];
    const whatsappUrls: string[] = [];
    const custom = params.customMessage?.trim() || null;

    for (const channel of params.channels) {
      if (channel === 'MESSAGING') {
        try {
          const message = await this.messaging.sendStaffMessageToCustomer(
            params.companyId,
            params.customer.id,
            {
              senderUserId: params.actorUserId,
              senderName: params.actorName,
              body: this.messageBody(params.customer, params.intro, custom),
              attachmentDocumentId: params.attachmentDocumentId,
            },
          );
          results.push({
            channel,
            ok: true,
            message:
              'Message et pièce jointe envoyés dans la conversation portail.',
            detail: { messageId: message.id },
          });
        } catch (error) {
          results.push({
            channel,
            ok: false,
            code: 'MESSAGING_FAILED',
            message: errorMessage(error),
          });
        }
      }

      if (channel === 'EMAIL') {
        if (!params.customer.email) {
          results.push({
            channel,
            ok: false,
            code: 'NO_RECIPIENT',
            message: 'Aucun e-mail sur les contacts du client.',
          });
        } else {
          const cfg = await this.inviteSettings.resolve(params.companyId);
          if (!this.mail.isConfigured(cfg.smtp)) {
            results.push({
              channel,
              ok: false,
              code: 'SMTP_MISSING',
              message: 'SMTP non configuré (Préférences → Envois).',
            });
          } else {
            try {
              await this.mail.send(
                {
                  to: params.customer.email,
                  subject: `${params.title} — ${params.company.legalName}`,
                  text: this.emailText(
                    params.customer,
                    params.intro,
                    custom,
                    params.company.legalName,
                  ),
                  attachments: [
                    { filename: params.filename, content: params.buffer },
                  ],
                },
                cfg.smtp,
              );
              results.push({
                channel,
                ok: true,
                message: `E-mail avec PDF envoyé à ${params.customer.email}.`,
                detail: { to: params.customer.email },
              });
            } catch (error) {
              results.push({
                channel,
                ok: false,
                code: 'EMAIL_FAILED',
                message: errorMessage(error),
              });
            }
          }
        }
      }

      if (channel === 'WHATSAPP') {
        if (!params.customer.whatsapp) {
          results.push({
            channel,
            ok: false,
            code: 'NO_RECIPIENT',
            message: 'Aucun WhatsApp/téléphone sur les contacts du client.',
          });
        } else {
          const url = this.whatsappUrl(
            params.customer,
            this.messageBody(params.customer, params.intro, custom),
          );
          whatsappUrls.push(url);
          results.push({
            channel,
            ok: true,
            message:
              'Lien WhatsApp prêt — le PDF est dans la conversation/GED, WhatsApp ne joint pas de fichier.',
            detail: { url, phone: params.customer.whatsapp },
          });
        }
      }
    }

    return { results, whatsappUrls };
  }

  private messageBody(
    customer: CustomerTarget,
    intro: string,
    custom: string | null,
  ): string {
    return [
      `Bonjour ${customer.name},`,
      '',
      intro,
      ...(custom ? ['', custom] : []),
    ].join('\n');
  }

  private emailText(
    customer: CustomerTarget,
    intro: string,
    custom: string | null,
    legalName: string,
  ): string {
    return [
      this.messageBody(customer, intro, custom),
      '',
      'Cordialement,',
      legalName,
    ].join('\n');
  }

  private whatsappUrl(customer: CustomerTarget, body: string): string {
    const text = [
      body,
      '',
      'Le PDF est disponible dans votre conversation et votre espace client AUTHORITY.',
    ]
      .join('\n')
      .slice(0, 3500);
    return `https://wa.me/${customer.whatsapp}?text=${encodeURIComponent(text)}`;
  }

  private certificateIntro(packDate: string): string {
    return `Veuillez trouver ci-joint le certificat de salubrité du ${dateFr(packDate)}.`;
  }

  private async loadCustomer(
    companyId: string,
    customerId: string,
  ): Promise<CustomerTarget> {
    const row = await this.prisma.cusCustomer.findFirst({
      where: { id: customerId, companyId, deletedAt: null },
      select: {
        id: true,
        code: true,
        party: { select: { legalName: true } },
        contacts: {
          where: { deletedAt: null, active: true },
          orderBy: [{ isPrimary: 'desc' }, { createdAt: 'asc' }],
          select: { email: true, whatsapp: true, phone: true },
        },
      },
    });
    if (!row) {
      throw new NotFoundException('Client introuvable.');
    }
    const email =
      row.contacts.find((c) => c.email?.trim())?.email?.trim() ?? null;
    const phone =
      row.contacts.find((c) => c.whatsapp?.trim())?.whatsapp?.trim() ??
      row.contacts.find((c) => c.phone?.trim())?.phone?.trim() ??
      null;
    return {
      id: row.id,
      code: row.code,
      name: row.party.legalName?.trim() || row.code,
      email,
      whatsapp: normalizeWhatsAppPhone(phone),
    };
  }

  private async loadCompany(companyId: string): Promise<CompanyIdentity> {
    const row = await this.prisma.orgCompany.findFirst({
      where: { id: companyId },
      select: {
        legalName: true,
        addressLine1: true,
        addressLine2: true,
        city: true,
      },
    });
    return {
      legalName: row?.legalName?.trim() || 'AUTHORITY',
      addressLines: [row?.addressLine1, row?.addressLine2, row?.city]
        .filter((v): v is string => Boolean(v?.trim()))
        .map((v) => v.trim()),
    };
  }
}
