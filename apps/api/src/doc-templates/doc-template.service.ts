import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PdfRendererService } from '../common/pdf-renderer.service';
import { PrismaService } from '../prisma/prisma.service';
import { DOC_SEAL_TYPES } from '../doc-seal/doc-seal.constants';
import {
  DOC_DOMAINS,
  DOC_TYPE_METADATA,
  buildDefaultLayout,
  docTypeMeta,
  sampleDocPayload,
} from './doc-template.metadata';
import {
  normalizeDocLayout,
  renderDocLayoutHtml,
  type DocLayout,
  type DocPayload,
  type DocTypeMeta,
} from './doc-template.types';

type Obj = Record<string, unknown>;

function asObj(v: unknown): Obj {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Obj) : {};
}

function text(v: unknown): string {
  if (v === null || v === undefined) return '';
  if (typeof v === 'string') return v;
  if (
    typeof v === 'number' ||
    typeof v === 'boolean' ||
    typeof v === 'bigint'
  ) {
    return String(v);
  }
  return '';
}

function moneyFr(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return text(v);
  return n.toLocaleString('fr-FR', {
    minimumFractionDigits: 3,
    maximumFractionDigits: 3,
  });
}

function qtyFr(v: unknown): string {
  if (v === null || v === undefined || v === '') return '';
  const n = Number(v);
  if (!Number.isFinite(n)) return text(v);
  return n.toLocaleString('fr-FR', { maximumFractionDigits: 3 });
}

/** ISO date/day → DD/MM/YYYY (already-formatted values are returned untouched). */
function dateFr(v: unknown): string {
  const s = text(v).trim();
  if (!s) return '';
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (iso) return `${iso[3]}/${iso[2]}/${iso[1]}`;
  return s;
}

function joinParts(parts: Array<unknown>, sep = ', '): string {
  return parts
    .map((p) => text(p).trim())
    .filter(Boolean)
    .join(sep);
}

function companyFields(companyRaw: unknown): Record<string, string> {
  const company = asObj(companyRaw);
  const addressLines = Array.isArray(company.addressLines)
    ? company.addressLines.map((l) => text(l))
    : [company.addressLine1, company.addressLine2, company.city];
  return {
    companyName: text(company.legalName ?? company.name),
    companyAddress: joinParts(addressLines),
    companyPhone: text(company.phone),
    companyEmail: text(company.email),
    companyTaxId: text(
      company.fiscalMatricule ?? company.taxId ?? company.vatNumber,
    ),
  };
}

function normalizePayload(raw: unknown): DocPayload {
  const root = asObj(raw);
  const fieldsRaw = asObj(root.fields);
  const fields: Record<string, string> = {};
  for (const [k, v] of Object.entries(fieldsRaw)) fields[k] = text(v);
  const linesRaw = Array.isArray(root.lines) ? root.lines : [];
  const lines = linesRaw.map((entry) => {
    const out: Record<string, string> = {};
    for (const [k, v] of Object.entries(asObj(entry))) out[k] = text(v);
    return out;
  });
  return { fields, lines };
}

export type DocTemplateRowView = {
  name: string;
  layoutJson: DocLayout;
  active: boolean;
  version: number;
  updatedAt: Date | null;
  isDefault: boolean;
};

export type DocTemplateListItem = {
  meta: DocTypeMeta;
  template: DocTemplateRowView;
};

export type DocTemplateListResult = {
  domains: string[];
  items: DocTemplateListItem[];
};

@Injectable()
export class DocTemplateService {
  private readonly logger = new Logger(DocTemplateService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly pdfRenderer: PdfRendererService,
  ) {}

  private requireMeta(docType: string): DocTypeMeta {
    const meta = docTypeMeta(
      String(docType ?? '')
        .trim()
        .toUpperCase(),
    );
    if (!meta) {
      throw new BadRequestException(`Type de document inconnu : ${docType}`);
    }
    return meta;
  }

  private viewOf(
    meta: DocTypeMeta,
    row: {
      name: string;
      layoutJson: unknown;
      active: boolean;
      version: number;
      updatedAt: Date;
    },
  ): DocTemplateRowView {
    return {
      name: row.name,
      layoutJson: normalizeDocLayout(row.layoutJson, meta.accent),
      active: row.active,
      version: row.version,
      updatedAt: row.updatedAt,
      isDefault: false,
    };
  }

  private defaultView(meta: DocTypeMeta): DocTemplateRowView {
    return {
      name: meta.label,
      layoutJson: buildDefaultLayout(meta),
      active: true,
      version: 0,
      updatedAt: null,
      isDefault: true,
    };
  }

  async list(companyId: string): Promise<DocTemplateListResult> {
    const rows = await this.prisma.docTemplate.findMany({
      where: { companyId },
      orderBy: { updatedAt: 'desc' },
    });
    const byType = new Map(rows.map((r) => [r.docType, r]));
    const items: DocTemplateListItem[] = Object.values(DOC_TYPE_METADATA).map(
      (meta) => {
        const row = byType.get(meta.docType);
        return {
          meta,
          template: row ? this.viewOf(meta, row) : this.defaultView(meta),
        };
      },
    );
    items.sort((a, b) => {
      const da = DOC_DOMAINS.indexOf(a.meta.domain);
      const db = DOC_DOMAINS.indexOf(b.meta.domain);
      return (da < 0 ? 99 : da) - (db < 0 ? 99 : db);
    });
    return { domains: [...DOC_DOMAINS], items };
  }

  async getOne(
    companyId: string,
    docTypeRaw: string,
  ): Promise<DocTemplateListItem> {
    const meta = this.requireMeta(docTypeRaw);
    const row = await this.prisma.docTemplate.findUnique({
      where: { companyId_docType: { companyId, docType: meta.docType } },
    });
    return {
      meta,
      template: row ? this.viewOf(meta, row) : this.defaultView(meta),
    };
  }

  async save(
    companyId: string,
    docTypeRaw: string,
    dto: { layoutJson: unknown; name?: string; active?: boolean },
  ): Promise<DocTemplateListItem> {
    const meta = this.requireMeta(docTypeRaw);
    const layout = normalizeDocLayout(dto.layoutJson, meta.accent);
    if (layout.blocks.length === 0) {
      throw new BadRequestException(
        'Le modèle doit contenir au moins un bloc.',
      );
    }
    if (layout.blocks.length > 120) {
      throw new BadRequestException(
        'Le modèle dépasse la limite de 120 blocs.',
      );
    }
    const name = (dto.name ?? meta.label).trim().slice(0, 120) || meta.label;
    const json = layout as unknown as Prisma.InputJsonValue;
    const row = await this.prisma.docTemplate.upsert({
      where: { companyId_docType: { companyId, docType: meta.docType } },
      create: {
        companyId,
        docType: meta.docType,
        name,
        layoutJson: json,
        active: dto.active !== false,
        version: 1,
      },
      update: {
        name,
        layoutJson: json,
        ...(dto.active === undefined ? {} : { active: dto.active }),
        version: { increment: 1 },
      },
    });
    return { meta, template: this.viewOf(meta, row) };
  }

  async reset(
    companyId: string,
    docTypeRaw: string,
  ): Promise<DocTemplateListItem> {
    const meta = this.requireMeta(docTypeRaw);
    await this.prisma.docTemplate.deleteMany({
      where: { companyId, docType: meta.docType },
    });
    return { meta, template: this.defaultView(meta) };
  }

  previewPayload(docTypeRaw: string): DocPayload {
    const meta = this.requireMeta(docTypeRaw);
    return normalizePayload(sampleDocPayload(meta));
  }

  preview(
    docTypeRaw: string,
    layoutJson?: unknown,
  ): { html: string; meta: DocTypeMeta } {
    const meta = this.requireMeta(docTypeRaw);
    const layout = layoutJson
      ? normalizeDocLayout(layoutJson, meta.accent)
      : buildDefaultLayout(meta);
    const html = renderDocLayoutHtml(layout, this.previewPayload(meta.docType));
    return { html, meta };
  }

  async previewPdf(docTypeRaw: string, layoutJson?: unknown): Promise<Buffer> {
    const { html } = this.preview(docTypeRaw, layoutJson);
    return this.pdfRenderer.render(html);
  }

  /**
   * Rendu d'un document métier : utilise la feuille personnalisée de la société
   * si elle existe et est active, sinon retombe sur le HTML historique.
   */
  async resolveHtml(
    companyId: string,
    docType: string,
    fallbackHtml: string,
    rawModel: unknown,
  ): Promise<string> {
    try {
      const meta = docTypeMeta(docType);
      if (!meta) return fallbackHtml;
      const row = await this.prisma.docTemplate.findUnique({
        where: { companyId_docType: { companyId, docType: meta.docType } },
      });
      if (!row || !row.active) return fallbackHtml;
      const layout = normalizeDocLayout(row.layoutJson, meta.accent);
      if (!layout.blocks.length) return fallbackHtml;
      const payload = this.buildDocPayload(meta.docType, rawModel);
      return renderDocLayoutHtml(layout, payload);
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      this.logger.warn(`doc template fallback (${docType}): ${msg}`);
      return fallbackHtml;
    }
  }

  buildDocPayload(docTypeRaw: string, rawModel: unknown): DocPayload {
    const docType = String(docTypeRaw ?? '')
      .trim()
      .toUpperCase();
    const raw = asObj(rawModel);
    if (raw.__docPayload) return normalizePayload(raw.__docPayload);

    switch (docType) {
      case DOC_SEAL_TYPES.INVOICE:
        return this.invoicePayload(raw);
      case DOC_SEAL_TYPES.CREDIT_NOTE:
        return this.creditNotePayload(raw);
      case DOC_SEAL_TYPES.STATEMENT:
        return this.statementPayload(raw);
      case DOC_SEAL_TYPES.QUOTE:
        return this.quotePayload(raw);
      case DOC_SEAL_TYPES.PREPARATION_SHEET:
        return this.preparationSheetPayload(raw);
      case DOC_SEAL_TYPES.TRANSFER_ORDER:
        return this.transferOrderPayload(raw);
      case DOC_SEAL_TYPES.BULLETIN:
        return this.bulletinPayload(raw);
      case DOC_SEAL_TYPES.CONTRACT:
        return this.hrLetterPayload('Contrat de travail', raw, true);
      case DOC_SEAL_TYPES.ATTESTATION:
        return this.hrLetterPayload('Attestation de travail', raw, false);
      case DOC_SEAL_TYPES.PPE_DISCHARGE:
        return this.ppePayload(raw);
      case DOC_SEAL_TYPES.SALUBRITY_CERT:
        return this.salubrityPayload(raw);
      case DOC_SEAL_TYPES.CASH_RECEIPT:
      case DOC_SEAL_TYPES.CASH_DISBURSEMENT:
        return this.cashPayload(raw);
      default:
        return normalizePayload({
          fields: { ...raw, ...(asObj(raw.fields) as Record<string, string>) },
          lines: Array.isArray(raw.lines) ? raw.lines : [],
        });
    }
  }

  private invoicePayload(m: Obj): DocPayload {
    const company = asObj(m.company);
    const ship = asObj(m.shipment);
    const address = asObj(m.shippingAddress);
    const fields: Record<string, string> = {
      docTitle: 'Facture',
      docNumber: text(m.number),
      docDate: dateFr(m.issuedAt),
      dueDate: dateFr(m.dueDate),
      currency: text(m.currency),
      ...companyFields(company),
      customerName: text(m.customerName),
      customerCode: text(m.customerCode),
      customerTaxId: text(m.customerTaxId),
      customerPaymentTerms: text(m.customerPaymentTerms),
      customerAddress: m.shippingAddress
        ? joinParts([address.line1, address.line2, address.city])
        : '',
      orderNumber: text(m.orderNumber),
      shipmentNumber: text(ship.number),
      status: text(m.status),
      notes: text(m.notes),
      amountHt: moneyFr(m.amountHt),
      amountTax: moneyFr(m.amountTax),
      amountFodec: moneyFr(m.amountFodec),
      amountTimbre: moneyFr(m.amountTimbre),
      amountTotal: moneyFr(m.amountTotal),
      amountPaid: moneyFr(m.amountPaid),
      netToPay: moneyFr(
        m.amountTotal != null
          ? Number(m.amountTotal) - Number(m.amountPaid ?? 0)
          : '',
      ),
    };
    return {
      fields,
      lines: Array.isArray(m.lines)
        ? m.lines.map((l) => {
            const line = asObj(l);
            return {
              lineNo: text(line.lineNo),
              sku: text(line.sku),
              description: text(line.description),
              uom: text(line.uom),
              qty: qtyFr(line.qty),
              lot: text(line.lot),
              unitPriceHt: moneyFr(line.unitPriceHt),
              discountPct: text(line.discountPct),
              unitNet: moneyFr(line.unitNet),
              amountHt: moneyFr(line.amountHt),
              taxCode: text(line.taxCode),
              amountTax: moneyFr(line.amountTax),
            };
          })
        : [],
    };
  }

  private creditNotePayload(m: Obj): DocPayload {
    const company = asObj(m.company);
    const customer = asObj(m.customer);
    const invoice = asObj(m.invoice);
    const fields: Record<string, string> = {
      docTitle: 'Avoir',
      docNumber: text(m.number),
      docDate: dateFr(m.issuedAt ?? m.createdAt),
      invoiceNumber: text(invoice.number),
      invoiceDate: dateFr(invoice.issuedAt),
      currency: text(m.currency),
      ...companyFields(company),
      customerName: text(customer.name),
      customerCode: text(customer.code),
      customerTaxId: text(customer.taxId),
      customerAddress: Array.isArray(customer.addressLines)
        ? joinParts(customer.addressLines)
        : '',
      reason: text(m.reason),
      notes: text(m.notes),
      amountHt: moneyFr(m.amountHt),
      amountTax: moneyFr(m.amountTax),
      amountFodec: moneyFr(m.amountFodec),
      amountTimbre: moneyFr(m.amountTimbre),
      amountTotal: moneyFr(m.amountTotal),
      amountAppliedToAr: moneyFr(m.amountAppliedToAr),
      amountUnapplied: moneyFr(m.amountUnapplied),
    };
    return {
      fields,
      lines: Array.isArray(m.lines)
        ? m.lines.map((l) => {
            const line = asObj(l);
            return {
              lineNo: text(line.lineNo),
              description: text(line.description),
              qty: qtyFr(line.qty),
              unitPriceHt: moneyFr(line.unitPriceHt),
              taxCode: text(line.taxCode),
              amountHt: moneyFr(line.amountHt),
              amountTax: moneyFr(line.amountTax),
              amountTtc: moneyFr(line.amountTtc),
            };
          })
        : [],
    };
  }

  private statementPayload(m: Obj): DocPayload {
    const statement = asObj(m.statement);
    const company = asObj(m.company);
    const customer = asObj(statement.customer);
    const section = text(m.section);
    const title =
      section === 'INVOICES'
        ? 'Situation des factures'
        : section === 'MOUVEMENTS'
          ? 'Mouvements du relevé'
          : 'Relevé de compte';
    const fields: Record<string, string> = {
      docTitle: title,
      docNumber: text(m.docNumber ?? `RELEVE-${text(customer.code)}`),
      docDate: dateFr(statement.generatedAt),
      ...companyFields(company),
      customerName: text(customer.name),
      customerCode: text(customer.code),
      customerTaxId: text(customer.taxId),
      periodFrom: dateFr(statement.from),
      periodTo: dateFr(statement.to),
      currency: text(statement.currency),
      openingBalance: moneyFr(statement.openingBalance),
      totalDebit: moneyFr(statement.totalDebit),
      totalCredit: moneyFr(statement.totalCredit),
      closingBalance: moneyFr(statement.closingBalance),
      section: section || 'Relevé complet',
    };
    const movementLines = (
      Array.isArray(statement.rows) ? statement.rows : []
    ).map((r) => {
      const row = asObj(r);
      return {
        date: dateFr(row.date),
        kind: text(row.kind),
        number: text(row.number),
        label: text(row.label),
        debit: moneyFr(row.debit),
        credit: moneyFr(row.credit),
        balance: moneyFr(row.balance),
      };
    });
    const invoiceLines = (
      Array.isArray(statement.invoices) ? statement.invoices : []
    ).map((r) => {
      const inv = asObj(r);
      return {
        date: dateFr(inv.date),
        kind: 'Facture',
        number: text(inv.number),
        label: `Échéance ${dateFr(inv.dueDate) || '—'} · TTC ${moneyFr(inv.amountTotal)} · Encaissé ${moneyFr(inv.amountPaid)} · Avoirs ${moneyFr(inv.amountCredited)}`,
        debit: moneyFr(inv.remaining),
        credit: moneyFr(inv.amountPaid),
        balance: moneyFr(inv.remaining),
      };
    });
    const lines =
      section === 'INVOICES'
        ? invoiceLines
        : section === 'MOUVEMENTS'
          ? movementLines
          : [...movementLines, ...invoiceLines];
    return { fields, lines };
  }

  private quotePayload(m: Obj): DocPayload {
    const company = asObj(m.company);
    return {
      fields: {
        docTitle: 'Devis',
        docNumber: text(m.number),
        docDate: dateFr(m.issuedAt ?? m.createdAt),
        validUntil: dateFr(m.validUntil),
        currency: text(m.currency),
        ...companyFields(company),
        customerName: text(m.customerName),
        customerCode: text(m.customerCode),
        status: text(m.status),
        notes: text(m.notes),
        amountTotal: moneyFr(m.amountTotal),
      },
      lines: Array.isArray(m.lines)
        ? m.lines.map((l) => {
            const line = asObj(l);
            return {
              lineNo: text(line.lineNo),
              description: text(line.description),
              qty: qtyFr(line.qty),
              unitPrice: moneyFr(line.unitPrice),
              discountPct: text(line.discountPct),
              lineTotal: moneyFr(line.lineTotal),
            };
          })
        : [],
    };
  }

  private preparationSheetPayload(m: Obj): DocPayload {
    const sheet = asObj(m.sheet);
    const mode =
      text(m.mode) === 'driver'
        ? 'Feuille livreur'
        : text(m.mode) === 'general'
          ? 'Feuille générale'
          : 'Feuille complète';
    const driverFilter = text(m.driverId);
    const drivers = (Array.isArray(sheet.drivers) ? sheet.drivers : []).filter(
      (d) => {
        if (!driverFilter) return true;
        return text(asObj(d).driverId) === driverFilter;
      },
    );
    const lines: Array<Record<string, string>> = [];
    let ordersCount = 0;
    for (const dRaw of drivers) {
      const driver = asObj(dRaw);
      const orders = Array.isArray(driver.orders) ? driver.orders : [];
      ordersCount += orders.length;
      for (const oRaw of orders) {
        const order = asObj(oRaw);
        const orderLines = Array.isArray(order.lines) ? order.lines : [];
        if (!orderLines.length) {
          lines.push({
            driver: text(driver.driverLabel),
            orderNumber: text(order.number),
            customer: text(order.customerName ?? order.customerCode),
            sku: '',
            product: '—',
            qty: '',
            uom: '',
            availableQty: '',
            requestedDate: dateFr(order.requestedDate),
          });
          continue;
        }
        for (const lRaw of orderLines) {
          const line = asObj(lRaw);
          lines.push({
            driver: text(driver.driverLabel),
            orderNumber: text(order.number),
            customer: text(order.customerName ?? order.customerCode),
            sku: text(line.sku),
            product: text(line.name),
            qty: qtyFr(line.qty),
            uom: text(line.uom),
            availableQty: qtyFr(line.availableQty),
            requestedDate: dateFr(order.requestedDate),
          });
        }
      }
    }
    const totals = asObj(sheet.totals);
    const fields: Record<string, string> = {
      docTitle: 'Fiche de préparation',
      docNumber: text(m.docNumber ?? `PREPA-${text(sheet.date)}`),
      docDate: dateFr(sheet.date),
      date: dateFr(sheet.date),
      mode,
      driversCount: text(drivers.length),
      ordersCount: text(totals.orderCount ?? ordersCount),
      notes: text(m.notes),
    };
    return { fields, lines };
  }

  private transferOrderPayload(m: Obj): DocPayload {
    return {
      fields: {
        docTitle: 'Ordre de virement',
        docNumber: text(m.number),
        docDate: dateFr(m.confirmedAt),
        status: text(m.status),
        amount: moneyFr(m.amount),
        currency: text(m.currency),
        periodYm: text(m.periodYm),
        bulletinNumber: text(m.bulletinNumber),
        beneficiaryName: text(m.beneficiaryName),
        matricule: text(m.matricule),
        bankName: text(m.beneficiaryBankName),
        bankAgency: text(m.beneficiaryBankAgency),
        bankAccount: text(m.beneficiaryBankAccount),
        companyBankCode: text(m.companyBankCode),
        companyBankLabel: text(m.companyBankLabel),
        companyBankRib: text(m.companyBankRib),
        apPaymentNumber: text(m.apPaymentNumber),
        confirmedAt: dateFr(m.confirmedAt),
        companyName: text(m.companyName),
      },
      lines: [],
    };
  }

  private bulletinPayload(m: Obj): DocPayload {
    return {
      fields: {
        docTitle: 'Bulletin de paie',
        docNumber: text(m.number),
        docDate: dateFr(m.issuedAt ?? m.createdAt),
        periodYm: text(m.periodYm),
        employeeName: text(m.employeeName),
        matricule: text(m.matricule),
        contractNumber: text(m.contractNumber),
        currency: text(m.currency),
        wageBase: moneyFr(m.wageBase),
        cnssEmployeeAmount: moneyFr(m.cnssEmployeeAmount),
        cnssEmployerAmount: moneyFr(m.cnssEmployerAmount),
        irppMonthly: moneyFr(m.irppMonthly),
        advanceDeduction: moneyFr(m.advanceDeduction),
        netPay: moneyFr(m.netPay),
        netPaid: moneyFr(m.netPaid),
        annualTaxableBeforeAbat: moneyFr(m.annualTaxableBeforeAbat),
        abatChefAnnual: moneyFr(m.abatChefAnnual),
        abatEnfantAnnual: moneyFr(m.abatEnfantAnnual),
        abatTotalAnnual: moneyFr(m.abatTotalAnnual),
        companyName: text(m.companyName),
      },
      lines: [],
    };
  }

  private hrLetterPayload(
    docTitle: string,
    m: Obj,
    isContract: boolean,
  ): DocPayload {
    const fields: Record<string, string> = {
      docTitle,
      docNumber: isContract
        ? text(m.contractNumber)
        : text(m.docNumber ?? `ATTEST-${text(m.matricule)}`),
      docDate: dateFr(m.hiredAt ?? m.startDate),
      companyName: text(m.companyName),
      vatNumber: text(m.vatNumber),
      companyAddress: text(m.companyAddress),
      employeeName: text(m.employeeName),
      matricule: text(m.matricule),
      cinNo: text(m.cinNo),
      cnssNo: text(m.cnssNo),
      jobTitle: text(m.jobTitle),
      department: text(m.department),
      contractNumber: text(m.contractNumber),
      contractType: text(m.contractType),
      startDate: dateFr(m.startDate),
      endDate: dateFr(m.endDate),
      wageRef: text(m.wageRef),
      wageBase: moneyFr(m.wageBase),
      address: text(m.address),
      bankName: text(m.bankName),
      bankAgency: text(m.bankAgency),
      bankAccount: text(m.bankAccount),
      hiredAt: dateFr(m.hiredAt),
      notes: text(m.notes),
    };
    return { fields, lines: [] };
  }

  private ppePayload(m: Obj): DocPayload {
    const fields: Record<string, string> = {
      docTitle: 'Décharge EPI',
      docNumber: text(m.docNumber),
      docDate: dateFr(m.docDate),
      companyName: text(m.companyName),
      employeeName: text(m.employeeName),
      matricule: text(m.matricule),
      subtitle: text(m.subtitle),
      itemLabel: text(m.itemLabel),
      quantity: text(m.quantity),
      issuedOn: dateFr(m.issuedOn),
      condition: text(m.condition),
      notes: text(m.notes),
    };
    return { fields, lines: [] };
  }

  private salubrityPayload(m: Obj): DocPayload {
    const company = asObj(m.company);
    const items = Array.isArray(m.items) ? m.items : [];
    const packDate = text(m.packDate);
    const fields: Record<string, string> = {
      docTitle: 'Certificat de salubrité',
      docNumber: `SALUB-${packDate}`,
      docDate: dateFr(packDate),
      companyName: text(company.legalName),
      companyAddress: Array.isArray(company.addressLines)
        ? joinParts(company.addressLines)
        : '',
      packDate: dateFr(packDate),
      itemsCount: text(items.length),
      intro:
        'Je certifie que les produits ci-dessous, conditionnés à la date indiquée, sont aptes à la consommation.',
    };
    return {
      fields,
      lines: items.map((itRaw) => {
        const it = asObj(itRaw);
        return {
          productSku: text(it.productSku),
          productName: text(it.productName),
          productionDate: dateFr(it.productionDate),
          packDate: dateFr(it.packDate),
          dlc: dateFr(it.dlc),
          daysAfterPack: text(it.daysAfterPack),
          lotCode: text(it.lotCode),
        };
      }),
    };
  }

  private cashPayload(m: Obj): DocPayload {
    const fields: Record<string, string> = {};
    for (const [k, v] of Object.entries(asObj(m.fields))) fields[k] = text(v);
    const lines = (Array.isArray(m.rows) ? m.rows : []).map((rRaw) => {
      const r = asObj(rRaw);
      return { label: text(r.label), value: text(r.value) };
    });
    return { fields, lines };
  }
}
