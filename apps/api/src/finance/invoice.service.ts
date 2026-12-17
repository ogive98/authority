import { tunisDateIso } from "../common/tunis-date";
import {
  BadRequestException,
  HttpStatus,
  Injectable,
  Logger,
} from '@nestjs/common';
import {
  AccEntryStatus,
  FinInvoice,
  FinInvoiceStatus,
  FinOpenItemSide,
  FinOpenItemStatus,
  FinPromiseStatus,
  Prisma,
  SalOrderStatus,
} from '@prisma/client';
import { TaxDecisionSource, TaxKind } from '@prisma/client';
import { FinanceGlPostingService } from '../accounting/finance-gl-posting.service';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../audit/outbox.service';
import {
  assertInvoiceWeighed,
  invoiceLineNeedsWeight,
  readInvoiceWeighing,
} from '../common/invoice-weighing';
import { PrismaService } from '../prisma/prisma.service';
import { ExpertiseResolverService } from '../settings/expertise-resolver.service';
import { RasEngineService } from '../tax/ras-engine.service';
import { TaxSupplementService } from '../tax/tax-supplement.service';
import { TaxService, round3, taxFromHt } from '../tax/tax.service';
import { FINANCE_ERROR_CODES, FINANCE_EVENT_TYPES } from './finance.constants';
import type {
  CreateInvoiceDto,
  CreateInvoiceLineDto,
  UpdateInvoiceDto,
  WeighInvoiceDto,
} from './finance.dto';
import { FinanceException } from './finance.exception';

export type InvoiceLineDto = {
  id: string;
  lineNo: number;
  lineType: 'PRODUCT' | 'TAX';
  description: string;
  qty: string;
  weighAtInvoicing: boolean;
  weighedQty: string | null;
  weighedAt: string | null;
  weighedByUserId: string | null;
  unitPriceHt: string;
  taxCodeId: string;
  taxCode: string | null;
  productId: string | null;
  uom: string | null;
  lot: string | null;
  discountPct: string | null;
  amountHt: string;
  amountTax: string;
  amountTtc: string;
};

/** D338 — computed line (discount applied, FATTURA columns carried). */
export type ComputedInvoiceLine = {
  lineNo: number;
  description: string;
  qty: number;
  unitPriceHt: number;
  taxCodeId: string;
  productId?: string | null;
  uom?: string | null;
  lot?: string | null;
  discountPct?: number | null;
  amountHt: number;
  amountTax: number;
  amountTtc: number;
};

export type InvoiceGlStatus = 'POSTED' | 'REVERSED' | 'NONE';

export type InvoiceDto = {
  id: string;
  companyId: string;
  number: string;
  customerId: string;
  customerCode: string | null;
  customerName: string | null;
  status: FinInvoiceStatus;
  /** D342 — état comptable GL (Dr Clients / Cr Ventes). */
  glStatus: InvoiceGlStatus;
  salesOrderId: string | null;
  shipmentId: string | null;
  fulfillmentDoc: 'DELIVERY_NOTE' | 'INVOICE';
  currency: string;
  amountHt: string;
  amountTax: string;
  amountFodec: string;
  amountTimbre: string;
  amountTotal: string;
  dueDate: string | null;
  issuedAt: string | null;
  label: string | null;
  notes: string | null;
  openItemId: string | null;
  pdfDocumentId: string | null;
  lines: InvoiceLineDto[];
  /** True when FODEC/timbre came from VALIDATED expertise (not invented). */
  expertiseApplied: {
    fodec: boolean;
    timbre: boolean;
  };
  /** D286 — TaxWithholding when client RAS flag + Prefs VALIDATED on ISSUED. */
  taxWithholdingId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type InvoiceSnapshot = Record<string, string | null>;

export type InvoiceHistoryDto = {
  items: Array<{
    id: string;
    occurredAt: string;
    actorUserId: string | null;
    actorName: string | null;
    before: InvoiceSnapshot;
    after: InvoiceSnapshot;
  }>;
  nextCursor: string | null;
};

const INVOICE_UPDATED_ACTION = 'finance.invoice.updated';

type InvoiceWithExtras = FinInvoice & {
  openItems: { id: string }[];
  lines: Array<{
    id: string;
    lineNo: number;
    lineType?: 'PRODUCT' | 'TAX';
    description: string;
    qty: Prisma.Decimal;
    weighedQty?: Prisma.Decimal | null;
    weighedAt?: Date | null;
    weighedByUserId?: string | null;
    product?: { companyId: string; weighAtInvoicing: boolean } | null;
    unitPriceHt: Prisma.Decimal;
    taxCodeId: string;
    productId?: string | null;
    uom?: string | null;
    lot?: string | null;
    discountPct?: Prisma.Decimal | null;
    amountHt: Prisma.Decimal;
    amountTax: Prisma.Decimal;
    amountTtc: Prisma.Decimal;
    taxCode?: { code: string } | null;
  }>;
};

@Injectable()
export class InvoiceService {
  private readonly logger = new Logger(InvoiceService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly tax: TaxService,
    private readonly taxSupplement: TaxSupplementService,
    private readonly expertise: ExpertiseResolverService,
    private readonly ras: RasEngineService,
    private readonly financeGl: FinanceGlPostingService,
    private readonly audit: AuditService,
  ) {}

  async list(
    companyId: string,
    opts?: {
      q?: string;
      status?: string;
      customerId?: string;
      /** D333 — filtre sur le livreur assigné à la commande d'origine. */
      driverId?: string;
      limit?: number;
      cursor?: string;
      /** When true and no explicit status, hide DRAFT (portal customer read). */
      excludeDraft?: boolean;
    },
  ): Promise<{ items: InvoiceDto[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(opts?.limit ?? 50, 1), 100);
    const q = opts?.q?.trim();
    const driverId = opts?.driverId?.trim() || null;
    const status = opts?.status?.trim().toUpperCase();
    const statusFilter =
      status &&
      Object.values(FinInvoiceStatus).includes(status as FinInvoiceStatus)
        ? (status as FinInvoiceStatus)
        : null;

    let driverOrderIds: string[] | null = null;
    if (driverId) {
      const orders = await this.prisma.salOrder.findMany({
        where: { companyId, preferredDriverId: driverId, deletedAt: null },
        select: { id: true },
      });
      driverOrderIds = orders.map((o) => o.id);
    }

    const where: Prisma.FinInvoiceWhereInput = {
      companyId,
      deletedAt: null,
      ...(driverOrderIds ? { salesOrderId: { in: driverOrderIds } } : {}),
      ...(opts?.customerId ? { customerId: opts.customerId } : {}),
      ...(statusFilter
        ? { status: statusFilter }
        : opts?.excludeDraft
          ? { status: { not: FinInvoiceStatus.DRAFT } }
          : {}),
      ...(q
        ? {
            OR: [
              { number: { contains: q, mode: 'insensitive' } },
              { label: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
      ...(opts?.cursor ? { id: { lt: opts.cursor } } : {}),
    };

    const rows = await this.prisma.finInvoice.findMany({
      where,
      include: {
        openItems: {
          where: { deletedAt: null },
          select: { id: true },
          take: 1,
        },
        lines: {
          orderBy: { lineNo: 'asc' },
          include: {
            taxCode: { select: { code: true } },
            product: { select: { companyId: true, weighAtInvoicing: true } },
          },
        },
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
    });

    const page = rows.slice(0, limit);
    const nextCursor =
      rows.length > limit ? (page[page.length - 1]?.id ?? null) : null;
    return { items: await this.enrichMany(companyId, page), nextCursor };
  }

  async get(companyId: string, id: string): Promise<InvoiceDto> {
    const row = await this.findActive(companyId, id);
    return this.enrichOne(companyId, row);
  }

  async listHistory(
    companyId: string,
    id: string,
    cursor?: string,
  ): Promise<InvoiceHistoryDto> {
    const invoice = await this.prisma.finInvoice.findFirst({
      where: { id, companyId, deletedAt: null },
      select: { id: true },
    });
    if (!invoice) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVOICE_NOT_FOUND,
        'Invoice not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    const where: Prisma.AudEventWhereInput = {
      companyId,
      entityType: 'fin_invoice',
      entityId: id,
      action: INVOICE_UPDATED_ACTION,
    };
    if (cursor) {
      const anchor = await this.prisma.audEvent.findFirst({
        where: { ...where, id: cursor },
        select: { id: true },
      });
      if (!anchor) {
        throw new BadRequestException('Invalid invoice history cursor.');
      }
    }

    const rows = await this.prisma.audEvent.findMany({
      where,
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      // Prisma keyset keeps the database timestamp precision (timestamptz(6)).
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      take: 21,
      select: {
        id: true,
        occurredAt: true,
        actorUserId: true,
        beforeJson: true,
        afterJson: true,
      },
    });
    const page = rows.slice(0, 20);
    const actorIds = [
      ...new Set(
        page.flatMap((event) => (event.actorUserId ? [event.actorUserId] : [])),
      ),
    ];
    const users = actorIds.length
      ? await this.prisma.iamUser.findMany({
          where: { id: { in: actorIds } },
          select: { id: true, displayName: true },
        })
      : [];
    const names = new Map(users.map((user) => [user.id, user.displayName]));
    return {
      items: page.map((event) => ({
        id: event.id,
        occurredAt: event.occurredAt.toISOString(),
        actorUserId: event.actorUserId,
        actorName: event.actorUserId
          ? (names.get(event.actorUserId) ?? null)
          : null,
        before: readInvoiceSnapshot(event.beforeJson),
        after: readInvoiceSnapshot(event.afterJson),
      })),
      nextCursor: rows.length > 20 ? page[page.length - 1].id : null,
    };
  }

  async create(companyId: string, dto: CreateInvoiceDto): Promise<InvoiceDto> {
    const customer = await this.assertCustomer(companyId, dto.customerId);
    if (dto.salesOrderId) {
      await this.assertSalesOrder(companyId, dto.customerId, dto.salesOrderId);
    }
    if (dto.shipmentId) {
      await this.assertShipment(
        companyId,
        dto.customerId,
        dto.shipmentId,
        dto.salesOrderId,
      );
    }
    if (dto.salesOrderId && !dto.shipmentId) {
      await this.assertOrderNotBilledByShipment(companyId, dto.salesOrderId);
    }

    const linesWithLots = dto.lines?.length
      ? await this.fillLotsFromWorksheet(companyId, dto.salesOrderId, dto.lines)
      : dto.lines;
    const computed = await this.computeLines(companyId, {
      ...dto,
      lines: linesWithLots,
    });
    const withExpertise = await this.applyExpertiseSurcharges(
      companyId,
      computed,
    );
    const number = await this.nextNumber(companyId);
    const currency = (dto.currency?.trim() || 'TND').toUpperCase();
    const issue = dto.issue === true;
    const fulfillmentDoc =
      dto.fulfillmentDoc ?? customer.fulfillmentDoc ?? 'DELIVERY_NOTE';

    const row = await this.prisma.$transaction(async (tx) => {
      const invoice = await tx.finInvoice.create({
        data: {
          companyId,
          number,
          customerId: dto.customerId,
          status: issue ? FinInvoiceStatus.ISSUED : FinInvoiceStatus.DRAFT,
          salesOrderId: dto.salesOrderId ?? null,
          shipmentId: dto.shipmentId ?? null,
          fulfillmentDoc,
          currency,
          amountHt: withExpertise.amountHt,
          amountTax: withExpertise.amountTax,
          amountFodec: withExpertise.amountFodec,
          amountTimbre: withExpertise.amountTimbre,
          amountTotal: withExpertise.amountTtc,
          dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
          issuedAt: issue ? new Date() : null,
          label: dto.label?.trim() || null,
          notes: dto.notes?.trim() || null,
          lines: {
            create: withExpertise.lines.map((l) => ({
              companyId,
              lineNo: l.lineNo,
              description: l.description,
              qty: l.qty,
              unitPriceHt: l.unitPriceHt,
              taxCodeId: l.taxCodeId,
              productId: l.productId,
              uom: l.uom ?? null,
              lot: l.lot ?? null,
              discountPct: l.discountPct ?? null,
              amountHt: l.amountHt,
              amountTax: l.amountTax,
              amountTtc: l.amountTtc,
            })),
          },
        },
      });

      if (issue) {
        const createdLines = await tx.finInvoiceLine.findMany({
          where: { invoiceId: invoice.id, companyId },
          orderBy: { lineNo: 'asc' },
        });
        await this.tax.freezeDocumentLines(tx, companyId, {
          sourceType: 'fin_invoice',
          sourceId: invoice.id,
          customerId: dto.customerId,
          currency,
          lines: createdLines,
        });
        await this.createOrLinkOpenItem(tx, companyId, invoice);
        const withholdingAr = await this.maybeCreateArWithholding(
          tx,
          companyId,
          invoice,
        );
        await this.outbox.enqueue(tx, {
          companyId,
          aggregateType: 'fin_invoice',
          aggregateId: invoice.id,
          eventType: FINANCE_EVENT_TYPES.INVOICE_ISSUED,
          payloadJson: {
            invoiceId: invoice.id,
            number: invoice.number,
            customerId: invoice.customerId,
            amountHt: invoice.amountHt.toString(),
            amountTax: invoice.amountTax.toString(),
            amountFodec: invoice.amountFodec.toString(),
            amountTimbre: invoice.amountTimbre.toString(),
            amountTotal: invoice.amountTotal.toString(),
            withholdingAr,
          },
        });
      }

      return tx.finInvoice.findFirstOrThrow({
        where: { id: invoice.id },
        include: invoiceInclude,
      });
    });

    if (issue) await this.postIssuedGl(companyId, row);
    return this.enrichOne(companyId, row);
  }

  /**
   * D333 — édition d'une facture brouillon : remplacement des lignes (pesées
   * réelles) avec recalcul HT/TVA/TTC/FODEC, libellés, échéance, devise.
   * Seules les factures DRAFT sont modifiables ; optimistic version.
   */
  async update(
    companyId: string,
    id: string,
    dto: UpdateInvoiceDto,
    actorUserId: string,
  ): Promise<InvoiceDto> {
    const existing = await this.prisma.finInvoice.findFirst({
      where: { id, companyId, deletedAt: null },
      include: { lines: { orderBy: { lineNo: 'asc' } } },
    });
    if (!existing) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVOICE_NOT_FOUND,
        'Invoice not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (existing.status !== FinInvoiceStatus.DRAFT) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_STATUS,
        'Only draft invoices can be updated.',
        HttpStatus.CONFLICT,
      );
    }
    if (existing.version !== dto.version) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.VERSION_CONFLICT,
        'Invoice changed concurrently — reload.',
        HttpStatus.CONFLICT,
      );
    }

    const dtoLines = dto.lines?.length
      ? await this.fillLotsFromWorksheet(
          companyId,
          existing.salesOrderId,
          dto.lines,
        )
      : undefined;
    const computed = dtoLines
      ? await this.computeLines(companyId, {
          customerId: existing.customerId,
          lines: dtoLines,
        })
      : {
          amountHt: Number(existing.amountHt.toString()),
          amountTax: Number(existing.amountTax.toString()),
          amountTtc: Number(existing.amountTotal.toString()),
          lines: existing.lines.map((l, idx) => ({
            lineNo: idx + 1,
            description: l.description,
            qty: Number(l.qty.toString()),
            unitPriceHt: Number(l.unitPriceHt.toString()),
            taxCodeId: l.taxCodeId,
            productId: l.productId ?? null,
            uom: l.uom ?? null,
            lot: l.lot ?? null,
            discountPct: l.discountPct != null ? Number(l.discountPct) : null,
            amountHt: Number(l.amountHt.toString()),
            amountTax: Number(l.amountTax.toString()),
            amountTtc: Number(l.amountTtc.toString()),
          })),
        };
    const withExpertise = await this.applyExpertiseSurcharges(
      companyId,
      computed,
    );

    const row = await this.prisma.$transaction(async (tx) => {
      const beforeJson = snapshotInvoice(existing);
      const updated = await tx.finInvoice.updateMany({
        where: {
          id,
          companyId,
          version: dto.version,
          status: FinInvoiceStatus.DRAFT,
          deletedAt: null,
        },
        data: {
          amountHt: withExpertise.amountHt,
          amountTax: withExpertise.amountTax,
          amountFodec: withExpertise.amountFodec,
          amountTimbre: withExpertise.amountTimbre,
          amountTotal: withExpertise.amountTtc,
          currency:
            dto.currency !== undefined
              ? dto.currency.trim().toUpperCase() || existing.currency
              : undefined,
          dueDate:
            dto.dueDate === undefined
              ? undefined
              : dto.dueDate
                ? new Date(dto.dueDate)
                : null,
          label:
            dto.label === undefined ? undefined : dto.label?.trim() || null,
          notes:
            dto.notes === undefined ? undefined : dto.notes?.trim() || null,
          fulfillmentDoc: dto.fulfillmentDoc,
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) {
        throw new FinanceException(
          FINANCE_ERROR_CODES.VERSION_CONFLICT,
          'Invoice changed concurrently — reload.',
          HttpStatus.CONFLICT,
        );
      }

      if (dtoLines) {
        await tx.finInvoiceLine.deleteMany({
          where: { invoiceId: id, companyId },
        });
        await tx.finInvoiceLine.createMany({
          data: withExpertise.lines.map((l) => ({
            companyId,
            invoiceId: id,
            lineNo: l.lineNo,
            description: l.description,
            qty: l.qty,
            unitPriceHt: l.unitPriceHt,
            taxCodeId: l.taxCodeId,
            productId: l.productId,
            uom: l.uom ?? null,
            lot: l.lot ?? null,
            discountPct: l.discountPct ?? null,
            amountHt: l.amountHt,
            amountTax: l.amountTax,
            amountTtc: l.amountTtc,
          })),
        });
      }

      const persisted = await tx.finInvoice.findFirstOrThrow({
        where: { id, companyId, deletedAt: null },
        include: invoiceInclude,
      });
      await this.audit.append(tx, {
        companyId,
        actorUserId,
        action: INVOICE_UPDATED_ACTION,
        entityType: 'fin_invoice',
        entityId: id,
        beforeJson,
        afterJson: snapshotInvoice(persisted),
      });
      return persisted;
    });

    return this.enrichOne(companyId, row);
  }

  async weigh(
    companyId: string,
    id: string,
    dto: WeighInvoiceDto,
    actorUserId: string,
  ): Promise<InvoiceDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const existing = await readInvoiceWeighing(tx, companyId, id, true);
      if (existing.status === FinInvoiceStatus.CANCELLED) {
        throw new FinanceException(
          FINANCE_ERROR_CODES.INVALID_STATUS,
          'Une facture annulée ne peut pas recevoir de pesée.',
          HttpStatus.CONFLICT,
        );
      }
      if (existing.version !== dto.version) {
        throw new FinanceException(
          FINANCE_ERROR_CODES.VERSION_CONFLICT,
          'La facture a changé. Rechargez-la avant de saisir la pesée.',
          HttpStatus.CONFLICT,
        );
      }
      const required = existing.lines.filter((line) =>
        invoiceLineNeedsWeight(line, companyId),
      );
      const ids = new Set(dto.lines.map((line) => line.id));
      if (
        !required.length ||
        dto.lines.length !== required.length ||
        ids.size !== required.length ||
        required.some((line) => !ids.has(line.id)) ||
        dto.lines.some(
          (line) =>
            typeof line.weighedQty !== 'number' ||
            !Number.isFinite(line.weighedQty) ||
            line.weighedQty <= 0 ||
            line.weighedQty > 999999999999.999 ||
            new Prisma.Decimal(line.weighedQty).decimalPlaces() > 3,
        )
      ) {
        throw new BadRequestException(
          'Saisissez un poids positif (3 décimales maximum) pour chaque ligne à pesée, une seule fois.',
        );
      }
      const beforeJson = snapshotInvoice(existing);
      const updated = await tx.finInvoice.updateMany({
        where: {
          id,
          companyId,
          deletedAt: null,
          version: dto.version,
          status: existing.status,
        },
        data: { version: { increment: 1 } },
      });
      if (updated.count !== 1) {
        throw new FinanceException(
          FINANCE_ERROR_CODES.VERSION_CONFLICT,
          'La facture a changé. Rechargez-la avant de saisir la pesée.',
          HttpStatus.CONFLICT,
        );
      }
      const weighedAt = new Date();
      for (const line of dto.lines) {
        await tx.finInvoiceLine.update({
          where: { id: line.id, invoiceId: id, companyId },
          data: {
            weighedQty: line.weighedQty,
            weighedAt,
            weighedByUserId: actorUserId,
          },
        });
      }
      const persisted = await tx.finInvoice.findFirstOrThrow({
        where: { id, companyId, deletedAt: null },
        include: invoiceInclude,
      });
      await this.audit.append(tx, {
        companyId,
        actorUserId,
        action: INVOICE_UPDATED_ACTION,
        entityType: 'fin_invoice',
        entityId: id,
        beforeJson,
        afterJson: snapshotInvoice(persisted),
      });
      return persisted;
    });
    return this.enrichOne(companyId, row);
  }

  async issue(companyId: string, id: string): Promise<InvoiceDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.finInvoice.findFirst({
        where: { id, companyId, deletedAt: null },
      });
      if (!existing) {
        throw new FinanceException(
          FINANCE_ERROR_CODES.INVOICE_NOT_FOUND,
          'Invoice not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (existing.status === FinInvoiceStatus.CANCELLED) {
        throw new FinanceException(
          FINANCE_ERROR_CODES.INVALID_STATUS,
          'Cancelled invoice cannot be issued.',
          HttpStatus.CONFLICT,
        );
      }
      if (existing.status === FinInvoiceStatus.ISSUED) {
        if (existing.salesOrderId) {
          await tx.salOrder.updateMany({
            where: { id: existing.salesOrderId, companyId },
            data: { invoicedAt: existing.issuedAt ?? new Date() },
          });
        }
        return tx.finInvoice.findFirstOrThrow({
          where: { id },
          include: invoiceInclude,
        });
      }

      const draftLines = await tx.finInvoiceLine.findMany({
        where: { invoiceId: id, companyId },
        orderBy: { lineNo: 'asc' },
      });
      await this.tax.freezeDocumentLines(tx, companyId, {
        sourceType: 'fin_invoice',
        sourceId: id,
        customerId: existing.customerId,
        currency: existing.currency,
        lines: draftLines,
      });

      const updated = await tx.finInvoice.updateMany({
        where: {
          id,
          companyId,
          version: existing.version,
          status: FinInvoiceStatus.DRAFT,
          deletedAt: null,
        },
        data: {
          status: FinInvoiceStatus.ISSUED,
          issuedAt: new Date(),
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) {
        throw new FinanceException(
          FINANCE_ERROR_CODES.VERSION_CONFLICT,
          'Invoice changed concurrently — reload.',
          HttpStatus.CONFLICT,
        );
      }

      const issued = await tx.finInvoice.findFirstOrThrow({ where: { id } });
      await this.createOrLinkOpenItem(tx, companyId, issued);
      if (issued.salesOrderId) {
        await tx.salOrder.updateMany({
          where: { id: issued.salesOrderId, companyId },
          data: { invoicedAt: issued.issuedAt ?? new Date() },
        });
      }

      const withholdingAr = await this.maybeCreateArWithholding(
        tx,
        companyId,
        issued,
      );

      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'fin_invoice',
        aggregateId: id,
        eventType: FINANCE_EVENT_TYPES.INVOICE_ISSUED,
        payloadJson: {
          invoiceId: id,
          number: issued.number,
          customerId: issued.customerId,
          amountHt: issued.amountHt.toString(),
          amountTax: issued.amountTax.toString(),
          amountFodec: issued.amountFodec.toString(),
          amountTimbre: issued.amountTimbre.toString(),
          amountTotal: issued.amountTotal.toString(),
          withholdingAr,
        },
      });

      return tx.finInvoice.findFirstOrThrow({
        where: { id },
        include: invoiceInclude,
      });
    });

    await this.postIssuedGl(companyId, row);
    return this.enrichOne(companyId, row);
  }

  /**
   * Cancel invoice (D183). DRAFT/ISSUED → CANCELLED.
   * ISSUED with fully-open AR closes the open item and emits cancelled → Thunder deaccounts.
   * Allocated / PARTIAL AR blocks cancel.
   */
  async cancel(companyId: string, id: string): Promise<InvoiceDto> {
    const { row, wasIssued } = await this.prisma.$transaction(async (tx) => {
      const existing = await tx.finInvoice.findFirst({
        where: { id, companyId, deletedAt: null },
      });
      if (!existing) {
        throw new FinanceException(
          FINANCE_ERROR_CODES.INVOICE_NOT_FOUND,
          'Invoice not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (existing.status === FinInvoiceStatus.CANCELLED) {
        const cancelled = await tx.finInvoice.findFirstOrThrow({
          where: { id },
          include: invoiceInclude,
        });
        return { row: cancelled, wasIssued: false };
      }

      if (
        existing.status !== FinInvoiceStatus.DRAFT &&
        existing.status !== FinInvoiceStatus.ISSUED
      ) {
        throw new FinanceException(
          FINANCE_ERROR_CODES.INVALID_STATUS,
          'Invoice cannot be cancelled in this status.',
          HttpStatus.CONFLICT,
        );
      }

      const wasIssued = existing.status === FinInvoiceStatus.ISSUED;

      if (wasIssued) {
        const openItem = await tx.finOpenItem.findFirst({
          where: { companyId, invoiceId: id, deletedAt: null },
        });
        if (openItem) {
          const openAmt = Number(openItem.amountOpen);
          const totalAmt = Number(openItem.amountTotal);
          if (
            openItem.status === FinOpenItemStatus.PARTIAL ||
            openItem.status === FinOpenItemStatus.CLOSED ||
            openAmt + 1e-9 < totalAmt
          ) {
            throw new FinanceException(
              FINANCE_ERROR_CODES.INVALID_STATUS,
              'Cannot cancel invoice with allocations or closed AR — reverse payments first.',
              HttpStatus.CONFLICT,
            );
          }
          if (openItem.status === FinOpenItemStatus.OPEN) {
            await tx.finOpenItem.update({
              where: { id: openItem.id },
              data: {
                status: FinOpenItemStatus.CLOSED,
                amountOpen: 0,
                version: { increment: 1 },
              },
            });
            await tx.finPromiseToPay.updateMany({
              where: {
                companyId,
                openItemId: openItem.id,
                status: FinPromiseStatus.OPEN,
                deletedAt: null,
              },
              data: { status: FinPromiseStatus.CANCELLED },
            });
          }
        }
      }

      await tx.finInvoice.update({
        where: { id },
        data: {
          status: FinInvoiceStatus.CANCELLED,
          version: { increment: 1 },
        },
      });

      if (wasIssued) {
        if (existing.salesOrderId) {
          await tx.salOrder.updateMany({
            where: { id: existing.salesOrderId, companyId },
            data: { invoicedAt: null, accountedAt: null },
          });
        }
        await this.outbox.enqueue(tx, {
          companyId,
          aggregateType: 'fin_invoice',
          aggregateId: id,
          eventType: FINANCE_EVENT_TYPES.INVOICE_CANCELLED,
          payloadJson: {
            invoiceId: id,
            number: existing.number,
            customerId: existing.customerId,
            amountHt: existing.amountHt.toString(),
            amountTax: existing.amountTax.toString(),
            amountTotal: existing.amountTotal.toString(),
          },
        });
      }

      const cancelled = await tx.finInvoice.findFirstOrThrow({
        where: { id },
        include: invoiceInclude,
      });
      return { row: cancelled, wasIssued };
    });

    if (wasIssued) {
      const result = await this.financeGl.reverseInvoiceIssued(companyId, {
        invoiceId: id,
        reverseSourceId: id,
      });
      if (result.outcome === 'skipped') {
        this.logger.warn(`GL invoice ${id} reverse skipped: ${result.reason}`);
      }
    }
    return this.enrichOne(companyId, row);
  }

  /**
   * D342 — comptabilisation manuelle d'une facture émise (reprise après
   * décomptabilisation, ou post GL initial sauté faute de compte/période).
   * Idempotent : une facture déjà POSTÉE n'est jamais postée deux fois.
   */
  async account(companyId: string, id: string): Promise<InvoiceDto> {
    const row = await this.findActive(companyId, id);
    if (row.status !== FinInvoiceStatus.ISSUED) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_STATUS,
        'Only an issued invoice can be posted to accounting.',
        HttpStatus.CONFLICT,
      );
    }
    await assertInvoiceWeighed(this.prisma, companyId, id);

    const posted = await this.prisma.accJournalEntry.findFirst({
      where: {
        companyId,
        deletedAt: null,
        status: AccEntryStatus.POSTED,
        sourceType: 'fin_invoice',
        description: { startsWith: `invoice:${id}` },
      },
      select: { id: true, postedAt: true, createdAt: true },
    });
    if (posted) {
      if (row.salesOrderId) {
        await this.prisma.salOrder.updateMany({
          where: { id: row.salesOrderId, companyId },
          data: { accountedAt: posted.postedAt ?? posted.createdAt },
        });
      }
      return this.enrichOne(companyId, row);
    }

    const result = await this.financeGl.postInvoiceIssued(companyId, {
      sourceId: id,
      invoiceId: id,
      amount: Number(row.amountTotal),
      amountHt: Number(row.amountHt),
      amountTax: Number(row.amountTax),
      amountFodec: Number(row.amountFodec),
      amountTimbre: Number(row.amountTimbre),
      entryDate: (row.issuedAt ? new Date(row.issuedAt) : new Date())
        .toISOString()
        .slice(0, 10),
      description: `invoice:${id}`,
    });
    if (result.outcome === 'skipped') {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_STATUS,
        `Accounting posting refused: ${result.reason}`,
        HttpStatus.CONFLICT,
      );
    }

    return this.enrichOne(companyId, row);
  }

  /**
   * D342 — suppression douce d'une facture. Une facture émise doit d'abord
   * être annulée (AR / GL restent traçables).
   */
  async remove(
    companyId: string,
    id: string,
  ): Promise<{ ok: true; id: string }> {
    const existing = await this.prisma.finInvoice.findFirst({
      where: { id, companyId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!existing) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVOICE_NOT_FOUND,
        'Invoice not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (existing.status === FinInvoiceStatus.ISSUED) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_STATUS,
        'Issued invoice must be cancelled before deletion.',
        HttpStatus.CONFLICT,
      );
    }

    await this.prisma.finInvoice.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    return { ok: true, id };
  }

  /**
   * Ensures an ISSUED invoice + AR open item for a delivered sales order.
   * With `shipmentId`: idempotent per shipment (multi-BL / D176).
   * Without: idempotent per salesOrderId (legacy).
   * With `lines`: product lines + tax engine (D315); else EXO lump (back-compat).
   */
  async ensureIssuedForSalesOrder(
    companyId: string,
    input: {
      customerId: string;
      salesOrderId: string;
      amountTotal: number;
      orderNumber?: string | null;
      currency?: string | null;
      shipmentId?: string | null;
      shipmentNumber?: string | null;
      lines?: CreateInvoiceLineDto[];
    },
  ): Promise<{ outcome: 'created' | 'existing'; invoice: InvoiceDto }> {
    if (input.shipmentId) {
      const byShipment = await this.prisma.finInvoice.findFirst({
        where: {
          companyId,
          shipmentId: input.shipmentId,
          deletedAt: null,
          status: { not: FinInvoiceStatus.CANCELLED },
        },
        orderBy: { createdAt: 'desc' },
      });
      if (byShipment) {
        if (byShipment.status === FinInvoiceStatus.DRAFT) {
          return {
            outcome: 'existing',
            invoice: await this.issue(companyId, byShipment.id),
          };
        }
        return {
          outcome: 'existing',
          invoice: await this.get(companyId, byShipment.id),
        };
      }

      // Order-level invoice already bills this order whole: never add a
      // shipment invoice on top (double AR).
      const orderLevel = await this.prisma.finInvoice.findFirst({
        where: {
          companyId,
          salesOrderId: input.salesOrderId,
          shipmentId: null,
          deletedAt: null,
          status: { not: FinInvoiceStatus.CANCELLED },
        },
        orderBy: { createdAt: 'asc' },
      });
      if (orderLevel) {
        return {
          outcome: 'existing',
          invoice:
            orderLevel.status === FinInvoiceStatus.DRAFT
              ? await this.issue(companyId, orderLevel.id)
              : await this.get(companyId, orderLevel.id),
        };
      }

      const label =
        input.orderNumber && input.shipmentNumber
          ? `Facture ${input.orderNumber} · ${input.shipmentNumber}`
          : input.orderNumber
            ? `Facture ${input.orderNumber}`
            : 'Facture livraison';
      const hasLines = Boolean(input.lines && input.lines.length > 0);
      const invoice = await this.create(companyId, {
        customerId: input.customerId,
        salesOrderId: input.salesOrderId,
        shipmentId: input.shipmentId,
        ...(hasLines
          ? { lines: input.lines }
          : { amountTotal: input.amountTotal }),
        currency: input.currency ?? 'TND',
        label,
        notes: hasLines
          ? 'Auto-issued on delivery complete (product lines from shipment).'
          : 'Auto-issued on delivery complete (amount as recorded).',
        issue: true,
      });
      return { outcome: 'created', invoice };
    }

    const existingOpen = await this.prisma.finOpenItem.findFirst({
      where: {
        companyId,
        salesOrderId: input.salesOrderId,
        deletedAt: null,
        side: FinOpenItemSide.AR,
      },
    });
    if (existingOpen?.invoiceId) {
      // A cancelled invoice leaves a closed AR on the order: it must not
      // short-circuit the replacement invoice (which needs its own open item).
      const linked = await this.prisma.finInvoice.findFirst({
        where: { id: existingOpen.invoiceId, companyId, deletedAt: null },
        select: { status: true },
      });
      if (linked && linked.status !== FinInvoiceStatus.CANCELLED) {
        return {
          outcome: 'existing',
          invoice: await this.get(companyId, existingOpen.invoiceId),
        };
      }
    }

    const existingInv = await this.prisma.finInvoice.findFirst({
      where: {
        companyId,
        salesOrderId: input.salesOrderId,
        deletedAt: null,
        status: { not: FinInvoiceStatus.CANCELLED },
      },
      orderBy: { createdAt: 'desc' },
    });
    if (existingInv) {
      if (existingInv.status === FinInvoiceStatus.DRAFT) {
        return {
          outcome: 'existing',
          invoice: await this.issue(companyId, existingInv.id),
        };
      }
      if (existingOpen && !existingOpen.invoiceId) {
        await this.prisma.finOpenItem.update({
          where: { id: existingOpen.id },
          data: { invoiceId: existingInv.id, version: { increment: 1 } },
        });
      }
      return {
        outcome: 'existing',
        invoice: await this.get(companyId, existingInv.id),
      };
    }

    const hasLines = Boolean(input.lines && input.lines.length > 0);
    const invoice = await this.create(companyId, {
      customerId: input.customerId,
      salesOrderId: input.salesOrderId,
      shipmentId: input.shipmentId ?? undefined,
      ...(hasLines
        ? { lines: input.lines }
        : { amountTotal: input.amountTotal }),
      currency: input.currency ?? 'TND',
      label: input.orderNumber
        ? `Facture ${input.orderNumber}`
        : 'Facture livraison',
      notes: hasLines
        ? 'Auto-issued on delivery complete (product lines from shipment).'
        : 'Auto-issued on delivery complete (amount as recorded).',
      issue: true,
    });
    return { outcome: 'created', invoice };
  }

  private async createOrLinkOpenItem(
    tx: Prisma.TransactionClient,
    companyId: string,
    invoice: FinInvoice,
  ): Promise<void> {
    // Shipment-scoped invoices (D176) each get their own AR — do not reuse by salesOrderId.
    if (invoice.salesOrderId && !invoice.shipmentId) {
      const existing = await tx.finOpenItem.findFirst({
        where: {
          companyId,
          salesOrderId: invoice.salesOrderId,
          deletedAt: null,
          side: FinOpenItemSide.AR,
        },
      });
      if (existing) {
        if (!existing.invoiceId) {
          await tx.finOpenItem.update({
            where: { id: existing.id },
            data: {
              invoiceId: invoice.id,
              version: { increment: 1 },
            },
          });
          return;
        }
        // Reusing the AR of a cancelled invoice would leave the replacement
        // invoice without any receivable: a fresh AR is required instead.
        const holder = await tx.finInvoice.findFirst({
          where: { id: existing.invoiceId, companyId, deletedAt: null },
          select: { status: true },
        });
        if (holder && holder.status !== FinInvoiceStatus.CANCELLED) {
          return;
        }
      }
    }

    const linked = await tx.finOpenItem.findFirst({
      where: {
        companyId,
        invoiceId: invoice.id,
        deletedAt: null,
      },
    });
    if (linked) return;

    const year = new Date().getFullYear();
    const prefix = `FIN-${year}-`;
    const count = await tx.finOpenItem.count({
      where: { companyId, number: { startsWith: prefix } },
    });
    const number = `${prefix}${String(count + 1).padStart(4, '0')}`;
    const amount = Number(invoice.amountTotal);

    const item = await tx.finOpenItem.create({
      data: {
        companyId,
        number,
        customerId: invoice.customerId,
        side: FinOpenItemSide.AR,
        status: FinOpenItemStatus.OPEN,
        salesOrderId: invoice.salesOrderId,
        invoiceId: invoice.id,
        currency: invoice.currency,
        amountTotal: amount,
        amountOpen: amount,
        dueDate: invoice.dueDate,
        label: invoice.label ?? `Facture ${invoice.number}`,
        notes: invoice.notes,
      },
    });

    await this.outbox.enqueue(tx, {
      companyId,
      aggregateType: 'fin_open_item',
      aggregateId: item.id,
      eventType: FINANCE_EVENT_TYPES.OPEN_ITEM_CREATED,
      payloadJson: {
        openItemId: item.id,
        number: item.number,
        customerId: item.customerId,
        invoiceId: invoice.id,
        amountTotal: item.amountTotal.toString(),
      },
    });
  }

  /** D338 — best-effort lot snapshot from the order's latest preparation worksheet. */
  private async fillLotsFromWorksheet(
    companyId: string,
    salesOrderId: string | null | undefined,
    lines: CreateInvoiceLineDto[],
  ): Promise<CreateInvoiceLineDto[]> {
    if (!salesOrderId || !lines.some((l) => l.productId && !l.lot?.trim())) {
      return lines;
    }
    const worksheet = await this.prisma.prodWorksheet.findFirst({
      where: { companyId, orderId: salesOrderId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: { lines: { select: { productId: true, lot: true } } },
    });
    if (!worksheet) return lines;
    const lotByProduct = new Map(
      worksheet.lines
        .filter((l) => l.lot)
        .map((l) => [l.productId, l.lot as string]),
    );
    return lines.map((l) =>
      l.productId && !l.lot?.trim() && lotByProduct.has(l.productId)
        ? { ...l, lot: lotByProduct.get(l.productId) }
        : l,
    );
  }

  private async computeLines(
    companyId: string,
    dto: CreateInvoiceDto,
  ): Promise<{
    amountHt: number;
    amountTax: number;
    amountTtc: number;
    lines: ComputedInvoiceLine[];
  }> {
    if (dto.lines && dto.lines.length > 0) {
      const lines = [];
      let amountHt = 0;
      let amountTax = 0;
      let lineNo = 1;
      for (const line of dto.lines) {
        const computed = await this.computeOneLine(
          companyId,
          line,
          lineNo,
          dto.customerId,
        );
        lines.push(computed);
        amountHt = round3(amountHt + computed.amountHt);
        amountTax = round3(amountTax + computed.amountTax);
        lineNo += 1;
      }

      const supplements = await this.computeSupplements(
        companyId,
        dto.customerId,
        dto.lines,
        lineNo,
      );
      lines.push(...supplements.lines);
      amountTax = round3(amountTax + supplements.amountTax);

      return {
        amountHt,
        amountTax,
        amountTtc: round3(amountHt + amountTax),
        lines,
      };
    }

    const ttc = round3(dto.amountTotal ?? 0);
    if (ttc <= 0) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_AMOUNT,
        'Provide lines or a positive amountTotal.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const exo = await this.tax.findCodeByCode(companyId, 'EXO');
    if (!exo) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_AMOUNT,
        'Tax catalog missing EXO code — seed Tunisia VAT catalog.',
        HttpStatus.CONFLICT,
      );
    }
    return {
      amountHt: ttc,
      amountTax: 0,
      amountTtc: ttc,
      lines: [
        {
          lineNo: 1,
          description:
            dto.label?.trim() || 'Montant enregistré (hors ventilation TVA)',
          qty: 1,
          unitPriceHt: ttc,
          taxCodeId: exo.id,
          productId: null,
          amountHt: ttc,
          amountTax: 0,
          amountTtc: ttc,
        },
      ],
    };
  }

  private async computeSupplements(
    companyId: string,
    customerId: string,
    invoiceLines: CreateInvoiceLineDto[],
    startLineNo: number,
  ): Promise<{ lines: ComputedInvoiceLine[]; amountTax: number }> {
    const asOf = new Date();
    const supplementLines: ComputedInvoiceLine[] = [];
    let totalSupplementTax = 0;
    let lineNo = startLineNo;

    const productSupplementMap = new Map<
      string,
      { productId: string; qty: number; unitPrice: number }[]
    >();

    for (const line of invoiceLines) {
      if (!line.productId) continue;
      const key = line.productId;
      if (!productSupplementMap.has(key)) {
        productSupplementMap.set(key, []);
      }
      productSupplementMap.get(key)!.push({
        productId: line.productId,
        qty: round3(line.qty),
        unitPrice: round3(line.unitPriceHt),
      });
    }

    const supplementCode = await this.prisma.taxCode.findFirst({
      where: {
        companyId,
        code: 'PRODUCT_SUPPLEMENT',
        deletedAt: null,
        active: true,
      },
    });
    if (!supplementCode) {
      return { lines: [], amountTax: 0 };
    }

    for (const [productId, lineItems] of productSupplementMap.entries()) {
      const supplements = await this.taxSupplement.resolveForInvoice(
        companyId,
        customerId,
        productId,
        asOf,
      );

      for (const supplement of supplements) {
        const totalQty = lineItems.reduce((sum, item) => sum + item.qty, 0);
        let supplementAmount = 0;

        if (supplement.calcMethod === 'FIXED') {
          supplementAmount = round3(supplement.value / 1000);
        } else if (supplement.calcMethod === 'QTY') {
          supplementAmount = round3((totalQty * supplement.value) / 1000);
        } else if (supplement.calcMethod === 'RATE') {
          const totalBase = lineItems.reduce(
            (sum, item) => sum + item.qty * item.unitPrice,
            0,
          );
          supplementAmount = round3((totalBase * supplement.value) / 10000);
        }

        if (supplementAmount > 0) {
          supplementLines.push({
            lineNo,
            description: supplement.label,
            qty: totalQty,
            unitPriceHt: 0,
            taxCodeId: supplementCode.id,
            productId: null,
            amountHt: 0,
            amountTax: supplementAmount,
            amountTtc: supplementAmount,
          });
          totalSupplementTax = round3(totalSupplementTax + supplementAmount);
          lineNo += 1;
        }
      }
    }

    return { lines: supplementLines, amountTax: totalSupplementTax };
  }

  /**
   * Apply FODEC / timbre only when Préférences expertise is VALIDATED
   * with structured rateBps / amountMilli — never invent rates.
   * Base FODEC = HT (hors TVA). Timbre = millimes / 1000 → TND.
   */
  private async applyExpertiseSurcharges(
    companyId: string,
    base: {
      amountHt: number;
      amountTax: number;
      amountTtc: number;
      lines: ComputedInvoiceLine[];
    },
  ): Promise<{
    amountHt: number;
    amountTax: number;
    amountFodec: number;
    amountTimbre: number;
    amountTtc: number;
    lines: ComputedInvoiceLine[];
  }> {
    const [fodec, timbre] = await Promise.all([
      this.expertise.getFodec(companyId),
      this.expertise.getTimbre(companyId),
    ]);

    let amountFodec = 0;
    if (fodec?.rateBps != null && fodec.rateBps > 0 && base.amountHt > 0) {
      amountFodec = taxFromHt(base.amountHt, fodec.rateBps);
    }

    let amountTimbre = 0;
    if (timbre?.amountMilli != null && timbre.amountMilli > 0) {
      amountTimbre = round3(timbre.amountMilli / 1000);
    } else if (
      timbre?.rateBps != null &&
      timbre.rateBps > 0 &&
      base.amountHt > 0
    ) {
      amountTimbre = taxFromHt(base.amountHt, timbre.rateBps);
    }

    return {
      amountHt: base.amountHt,
      amountTax: base.amountTax,
      amountFodec,
      amountTimbre,
      amountTtc: round3(
        base.amountHt + base.amountTax + amountFodec + amountTimbre,
      ),
      lines: base.lines,
    };
  }

  private async computeOneLine(
    companyId: string,
    line: CreateInvoiceLineDto,
    lineNo: number,
    customerId: string,
  ): Promise<ComputedInvoiceLine> {
    let productUom: string | null = null;
    if (line.productId) {
      const product = await this.prisma.prdProduct.findFirst({
        where: { id: line.productId, companyId, deletedAt: null },
        select: { id: true, uom: true },
      });
      if (!product) {
        throw new FinanceException(
          FINANCE_ERROR_CODES.INVALID_AMOUNT,
          'Product not found for this line.',
          HttpStatus.BAD_REQUEST,
        );
      }
      productUom = product.uom;
    }
    const qty = round3(line.qty);
    const unitPriceHt = round3(line.unitPriceHt);
    const discountPct = round3(
      Math.min(Math.max(line.discountPct ?? 0, 0), 100),
    );
    // D338 — FATTURA: gross "Prix", net = gross × (1 − remise %/100), HT = qty × net.
    const unitNet = round3(unitPriceHt * (1 - discountPct / 100));
    const amountHt = round3(qty * unitNet);

    let taxCodeId = line.taxCodeId?.trim() || undefined;
    if (!taxCodeId && line.productId) {
      // Tax engine resolves product default (+ D271 stub TVA19)
      taxCodeId = undefined;
    } else if (!taxCodeId) {
      taxCodeId = (await this.tax.resolveStubVat19(companyId)) ?? undefined;
    }
    if (!taxCodeId && !line.productId) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_AMOUNT,
        'VAT code required (or pick a product with default / stub TVA19).',
        HttpStatus.BAD_REQUEST,
      );
    }

    const { decisions } = await this.tax.calculate(companyId, {
      currency: 'TND',
      operationType: 'AR_INVOICE',
      customerId,
      lines: [
        {
          lineNo,
          taxCodeId,
          productId: line.productId,
          qty,
          unitPriceHt: unitNet,
          amountHt,
          description: line.description,
        },
      ],
    });
    const vat = decisions.find((d) => d.kind === TaxKind.VAT);
    if (!vat) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_AMOUNT,
        'VAT tax code is not applicable for this line.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (!vat.applicable && vat.source !== TaxDecisionSource.EXEMPTION) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_AMOUNT,
        'VAT tax code is not applicable for this line.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const amountTax = vat.applicable ? vat.calculatedAmount : 0;
    const amountTtc = round3(amountHt + amountTax);
    const resolvedTaxCodeId = vat.ruleId ?? taxCodeId;
    if (!resolvedTaxCodeId) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_AMOUNT,
        'Could not resolve VAT tax code for this line.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return {
      lineNo,
      description: line.description.trim(),
      qty,
      unitPriceHt,
      taxCodeId: resolvedTaxCodeId,
      productId: line.productId ?? null,
      uom: line.uom?.trim() || productUom,
      lot: line.lot?.trim() || null,
      discountPct: discountPct > 0 ? discountPct : null,
      amountHt,
      amountTax,
      amountTtc,
    };
  }

  private async findActive(
    companyId: string,
    id: string,
  ): Promise<InvoiceWithExtras> {
    const row = await this.prisma.finInvoice.findFirst({
      where: { id, companyId, deletedAt: null },
      include: invoiceInclude,
    });
    if (!row) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVOICE_NOT_FOUND,
        'Invoice not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return row;
  }

  private async assertCustomer(
    companyId: string,
    customerId: string,
  ): Promise<{ fulfillmentDoc: 'DELIVERY_NOTE' | 'INVOICE' }> {
    const customer = await this.prisma.cusCustomer.findFirst({
      where: { id: customerId, companyId, deletedAt: null },
    });
    if (!customer) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.CUSTOMER_NOT_FOUND,
        'Customer not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return customer;
  }

  private async assertSalesOrder(
    companyId: string,
    customerId: string,
    salesOrderId: string,
  ) {
    const order = await this.prisma.salOrder.findFirst({
      where: {
        id: salesOrderId,
        companyId,
        customerId,
        deletedAt: null,
        status: {
          in: [SalOrderStatus.CONFIRMED, SalOrderStatus.DRAFT],
        },
      },
    });
    if (!order) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.ORDER_NOT_FOUND,
        'Sales order not found for customer.',
        HttpStatus.NOT_FOUND,
      );
    }
  }

  /** A manual invoice may reference a shipment; it must be ours and its customer's. */
  private async assertShipment(
    companyId: string,
    customerId: string,
    shipmentId: string,
    salesOrderId?: string | null,
  ) {
    const shipment = await this.prisma.dlvShipment.findFirst({
      where: { id: shipmentId, companyId, deletedAt: null },
      select: { customerId: true, orderId: true },
    });
    if (!shipment || shipment.customerId !== customerId) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.SHIPMENT_NOT_FOUND,
        'Shipment not found for customer.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (salesOrderId && shipment.orderId !== salesOrderId) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_STATUS,
        'Shipment does not belong to the given sales order.',
        HttpStatus.BAD_REQUEST,
      );
    }
  }

  /** A whole-order invoice must not stack on delivery-note invoices (double AR). */
  private async assertOrderNotBilledByShipment(
    companyId: string,
    salesOrderId: string,
  ) {
    const byShipment = await this.prisma.finInvoice.findFirst({
      where: {
        companyId,
        salesOrderId,
        shipmentId: { not: null },
        deletedAt: null,
        status: { not: FinInvoiceStatus.CANCELLED },
      },
      orderBy: { createdAt: 'asc' },
      select: { number: true },
    });
    if (byShipment) {
      throw new FinanceException(
        FINANCE_ERROR_CODES.INVALID_STATUS,
        `Order already invoiced by delivery note ${byShipment.number}.`,
        HttpStatus.CONFLICT,
      );
    }
  }

  private async nextNumber(companyId: string): Promise<string> {
    const year = new Date().getFullYear();
    const prefix = `INV-${year}-`;
    const count = await this.prisma.finInvoice.count({
      where: { companyId, number: { startsWith: prefix } },
    });
    return `${prefix}${String(count + 1).padStart(4, '0')}`;
  }

  /**
   * D286 — if client fiscal RAS AR flag ON + Prefs tax.ras apply → TaxWithholding AR.
   * Invoice totals unchanged. Returns whether a RAS attempt ran (flag ON).
   */
  private async maybeCreateArWithholding(
    tx: Prisma.TransactionClient,
    companyId: string,
    invoice: FinInvoice,
  ): Promise<boolean> {
    const fiscal = await tx.cusFiscalProfile.findFirst({
      where: { companyId, customerId: invoice.customerId },
      select: { withholdingArEnabled: true },
    });
    if (fiscal?.withholdingArEnabled !== true) return false;
    const customer = await tx.cusCustomer.findFirst({
      where: { id: invoice.customerId, companyId, deletedAt: null },
      include: { party: { select: { legalName: true } } },
    });
    await this.ras.createFromArInvoice(
      companyId,
      {
        arInvoiceId: invoice.id,
        invoiceNumber: invoice.number,
        customerId: invoice.customerId,
        customerName:
          customer?.party.legalName?.trim() || customer?.code || 'Client',
        baseAmount: Number(invoice.amountHt),
        currency: invoice.currency,
        issuedAt: invoice.issuedAt ?? new Date(),
      },
      tx,
    );
    return true;
  }

  /**
   * Écriture de vente immédiate après émission. Un refus (période fermée,
   * compte manquant) n'annule pas la facture : glStatus reste NONE et le
   * bouton « Comptabiliser » permet de rejouer.
   */
  private async postIssuedGl(
    companyId: string,
    invoice: InvoiceWithExtras,
  ): Promise<void> {
    try {
      const result = await this.financeGl.postInvoiceIssued(companyId, {
        sourceId: invoice.id,
        invoiceId: invoice.id,
        amount: Number(invoice.amountTotal),
        amountHt: Number(invoice.amountHt),
        amountTax: Number(invoice.amountTax),
        amountFodec: Number(invoice.amountFodec),
        amountTimbre: Number(invoice.amountTimbre),
        entryDate: tunisDateIso(invoice.issuedAt ?? new Date()),
        description: `invoice:${invoice.id}`,
      });
      if (result.outcome === 'skipped') {
        this.logger.warn(
          `GL facture ${invoice.number} non comptabilisée: ${result.reason}`,
        );
      }
    } catch (error) {
      this.logger.warn(
        `GL facture ${invoice.number} en échec: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }

  private async enrichMany(
    companyId: string,
    rows: InvoiceWithExtras[],
  ): Promise<InvoiceDto[]> {
    if (rows.length === 0) return [];
    const customerIds = [...new Set(rows.map((r) => r.customerId))];
    const [customers, glEntries] = await Promise.all([
      this.prisma.cusCustomer.findMany({
        where: { companyId, id: { in: customerIds }, deletedAt: null },
        include: { party: true },
      }),
      this.prisma.accJournalEntry.findMany({
        where: {
          companyId,
          deletedAt: null,
          sourceType: 'fin_invoice',
          status: { in: [AccEntryStatus.POSTED, AccEntryStatus.REVERSED] },
          OR: rows.map((r) => ({
            description: { startsWith: `invoice:${r.id}` },
          })),
        },
        select: { description: true, status: true },
      }),
    ]);
    const map = new Map(customers.map((c) => [c.id, c]));
    const glMap = new Map<string, InvoiceGlStatus>();
    for (const entry of glEntries) {
      const invoiceId = entry.description?.slice('invoice:'.length).trim();
      if (!invoiceId) continue;
      if (entry.status === AccEntryStatus.POSTED) {
        glMap.set(invoiceId, 'POSTED');
      } else if (!glMap.has(invoiceId)) {
        glMap.set(invoiceId, 'REVERSED');
      }
    }
    return rows.map((row) => {
      const c = map.get(row.customerId);
      return serializeInvoice(
        row,
        c?.code ?? null,
        c?.party.legalName ?? null,
        glMap.get(row.id) ?? 'NONE',
      );
    });
  }

  private async enrichOne(
    companyId: string,
    row: InvoiceWithExtras,
  ): Promise<InvoiceDto> {
    const [dto] = await this.enrichMany(companyId, [row]);
    const wh = await this.prisma.taxWithholding.findFirst({
      where: {
        companyId,
        arInvoiceId: row.id,
        deletedAt: null,
      },
      select: { id: true },
    });
    return { ...dto, taxWithholdingId: wh?.id ?? null };
  }
}

const invoiceInclude = {
  openItems: {
    where: { deletedAt: null },
    select: { id: true },
    take: 1,
  },
  lines: {
    orderBy: { lineNo: 'asc' as const },
    include: {
      taxCode: { select: { code: true } },
      product: { select: { companyId: true, weighAtInvoicing: true } },
    },
  },
};

const invoiceSnapshotFields = [
  'number',
  'status',
  'currency',
  'fulfillmentDoc',
  'label',
  'notes',
  'amountHt',
  'amountTax',
  'amountFodec',
  'amountTimbre',
  'amountTotal',
  'version',
] as const;
const invoiceLineSnapshotFields = [
  'description',
  'qty',
  'weighedQty',
  'weighedAt',
  'weighedByUserId',
  'unitPriceHt',
  'taxCodeId',
  'productId',
  'uom',
  'lot',
  'discountPct',
  'amountHt',
  'amountTax',
  'amountTtc',
  'lineType',
] as const;

function snapshotInvoice(
  row: FinInvoice & Pick<InvoiceWithExtras, 'lines'>,
): InvoiceSnapshot {
  const snapshot: InvoiceSnapshot = {};
  for (const field of invoiceSnapshotFields) {
    snapshot[field] = row[field]?.toString() ?? null;
  }
  snapshot.dueDate = row.dueDate?.toISOString() ?? null;
  for (const line of row.lines) {
    for (const field of invoiceLineSnapshotFields) {
      const value = line[field];
      snapshot[`lines.${line.lineNo}.${field}`] =
        value instanceof Date
          ? value.toISOString()
          : (value?.toString() ?? null);
    }
  }
  return snapshot;
}

function readInvoiceSnapshot(json: Prisma.JsonValue): InvoiceSnapshot {
  if (!json || typeof json !== 'object' || Array.isArray(json)) return {};
  const fields = new Set<string>([...invoiceSnapshotFields, 'dueDate']);
  const lineFields = new Set<string>(invoiceLineSnapshotFields);
  const snapshot: InvoiceSnapshot = {};
  for (const [key, value] of Object.entries(json)) {
    if (value !== null && typeof value !== 'string') continue;
    const lineKey = /^lines\.([1-9]\d*)\.([a-zA-Z]+)$/.exec(key);
    if (fields.has(key) || (lineKey && lineFields.has(lineKey[2]))) {
      snapshot[key] = value;
    }
  }
  return snapshot;
}

function serializeInvoice(
  row: InvoiceWithExtras,
  customerCode: string | null,
  customerName: string | null,
  glStatus: InvoiceGlStatus,
): InvoiceDto {
  const amountFodec = Number(row.amountFodec ?? 0);
  const amountTimbre = Number(row.amountTimbre ?? 0);
  return {
    id: row.id,
    companyId: row.companyId,
    number: row.number,
    customerId: row.customerId,
    customerCode,
    customerName,
    status: row.status,
    glStatus,
    salesOrderId: row.salesOrderId,
    shipmentId: row.shipmentId,
    fulfillmentDoc: row.fulfillmentDoc,
    currency: row.currency,
    amountHt: Number(row.amountHt).toFixed(3),
    amountTax: Number(row.amountTax).toFixed(3),
    amountFodec: amountFodec.toFixed(3),
    amountTimbre: amountTimbre.toFixed(3),
    amountTotal: Number(row.amountTotal).toFixed(3),
    dueDate: row.dueDate ? tunisDateIso(row.dueDate) : null,
    issuedAt: row.issuedAt?.toISOString() ?? null,
    label: row.label,
    notes: row.notes,
    openItemId: row.openItems[0]?.id ?? null,
    pdfDocumentId: row.pdfDocumentId ?? null,
    lines: (row.lines ?? []).map((l) => ({
      id: l.id,
      lineNo: l.lineNo,
      lineType: l.lineType ?? 'PRODUCT',
      description: l.description,
      qty: Number(l.qty).toFixed(3),
      weighAtInvoicing: invoiceLineNeedsWeight(l, row.companyId),
      weighedQty: l.weighedQty == null ? null : Number(l.weighedQty).toFixed(3),
      weighedAt: l.weighedAt?.toISOString() ?? null,
      weighedByUserId: l.weighedByUserId ?? null,
      unitPriceHt: Number(l.unitPriceHt).toFixed(3),
      taxCodeId: l.taxCodeId,
      taxCode: l.taxCode?.code ?? null,
      productId: l.productId ?? null,
      uom: l.uom ?? null,
      lot: l.lot ?? null,
      discountPct:
        l.discountPct != null ? Number(l.discountPct).toFixed(2) : null,
      amountHt: Number(l.amountHt).toFixed(3),
      amountTax: Number(l.amountTax).toFixed(3),
      amountTtc: Number(l.amountTtc).toFixed(3),
    })),
    expertiseApplied: {
      fodec: amountFodec > 0,
      timbre: amountTimbre > 0,
    },
    taxWithholdingId: null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}
