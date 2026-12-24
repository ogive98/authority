import { tunisDateIso } from '../common/tunis-date';
import { HttpStatus, Injectable } from '@nestjs/common';
import { Prisma, type PrintJobStatus } from '@prisma/client';
import { PdfRendererService } from '../common/pdf-renderer.service';
import { InventoryService } from '../inventory/inventory.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  PRINT_AGENT_STALE_MS,
  PRINT_ERROR_CODES,
  PRINT_JOB_CLAIM_TIMEOUT_MS,
  PRINT_MAX_ATTEMPTS,
  parseAgentRoutes,
  printRetryDelayMs,
  printShouldRetry,
  resolveAgentPrinter,
} from './print.constants';
import {
  AckJobDto,
  CreatePrintJobDto,
  HeartbeatAgentDto,
  ListJobsQueryDto,
  OrderJobsDto,
  RegisterAgentDto,
  ReprintJobDto,
  UpdatePrintAgentDto,
} from './print.dto';
import {
  addDays,
  applyCalibration,
  buildLabelValues,
  normalizeCalibration,
  renderHtmlTemplate,
  resolveLabelDates,
  todayUtc,
  withCertificateDates,
  type LabelCertificateDates,
  type LabelValues,
  type NormalizedCalibration,
} from './print-label';
import {
  emptyLayout,
  layoutHasContent,
  normalizeLayout,
  renderLayoutHtml,
} from './print-layout';
import {
  findPrintPreset,
  presetLayoutForCode,
  PRINT_PRESETS,
} from './print-presets';
import { PrintException } from './print.exception';
import { createZip, type ZipEntry } from './zip-store';

type JsonRecord = Record<string, unknown>;

type CalibratableTemplate = {
  id?: string;
  code: string;
  html: string | null;
  layoutJson?: unknown;
  widthMm: number;
  heightMm: number;
  rotationDeg: number;
  offsetXmm: number;
  offsetYmm: number;
  scalePercent: number;
};

type JobHtml = {
  html: string;
  widthMm: number;
  heightMm: number;
  calibration: NormalizedCalibration;
};

const COUNT_UOMS = new Set([
  'pcs',
  'piece',
  'pieces',
  'unit',
  'units',
  'box',
  'pack',
]);
/** One label per whole kg / litre (operator decision for weighed goods). */
const WEIGHT_VOLUME_UOMS = new Set([
  'kg',
  'kgs',
  'kilogram',
  'kilograms',
  'l',
  'lt',
  'ltr',
  'litre',
  'litres',
  'liter',
  'liters',
]);
const EXTRA_DATA_KEYS = new Set([
  'lotCode',
  'productName',
  'productSku',
  'customerName',
]);

function isUniqueViolation(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: string }).code === 'P2002'
  );
}

function jsonRecord(value: unknown): JsonRecord {
  return typeof value === 'object' && value !== null
    ? (value as JsonRecord)
    : {};
}

function isoDate(date: Date): string {
  return tunisDateIso(date);
}

@Injectable()
export class PrintService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly pdf: PdfRendererService,
    private readonly inventory: InventoryService,
  ) {}

  /**
   * Salubrité certificate lines keyed by product — label dates and lot codes
   * must match the certificate shipped with the goods. Read-only and
   * best-effort: print paths fall back to product shelf-life rules.
   */
  private async loadCertificateDates(
    companyId: string,
    packDate?: string,
  ): Promise<{
    packDate: string;
    byProduct: Map<string, LabelCertificateDates>;
  } | null> {
    try {
      const certificate = await this.inventory.listSalubritaCertificate(
        companyId,
        { packDate, persist: false },
      );
      return {
        packDate: certificate.packDate,
        byProduct: new Map(
          certificate.items.map((item) => [
            item.productId,
            {
              packDate: item.packDate,
              productionDate: item.productionDate,
              dlc: item.dlc,
              lotCode: item.lotCode,
            },
          ]),
        ),
      };
    } catch {
      return null;
    }
  }

  // ─── Presets & templates ────────────────────────────────────────────────

  async listPresets(companyId: string) {
    const templates = await this.prisma.lblTemplate.findMany({
      where: { companyId, kind: 'HTML' },
      select: { id: true, code: true, productId: true, active: true },
    });
    const byCode = new Map(templates.map((row) => [row.code, row]));
    return PRINT_PRESETS.map((preset) => {
      const installed = byCode.get(preset.code);
      return {
        code: preset.code,
        name: preset.name,
        widthMm: preset.widthMm,
        heightMm: preset.heightMm,
        productHint: preset.productHint,
        installedTemplateId: installed?.id ?? null,
        productId: installed?.productId ?? null,
        active: installed?.active ?? false,
      };
    });
  }

  async installPreset(companyId: string, code: string, force = false) {
    const preset = findPrintPreset(code);
    const existing = await this.prisma.lblTemplate.findUnique({
      where: { companyId_code: { companyId, code: preset.code } },
    });
    if (existing && !force) return existing;

    const data = {
      name: preset.name,
      kind: 'HTML',
      zpl: '',
      html: preset.html,
      layoutJson: preset.layout as unknown as Prisma.InputJsonValue,
      widthMm: preset.widthMm,
      heightMm: preset.heightMm,
      active: true,
    };
    if (existing) {
      return this.prisma.lblTemplate.update({
        where: { id: existing.id },
        data,
      });
    }
    return this.prisma.lblTemplate.create({
      data: { companyId, code: preset.code, ...data },
    });
  }

  async listTemplates(companyId: string) {
    const rows = await this.prisma.lblTemplate.findMany({
      where: { companyId, kind: 'HTML' },
      orderBy: { code: 'asc' },
      select: {
        id: true,
        code: true,
        name: true,
        html: true,
        layoutJson: true,
        backgroundMime: true,
        productId: true,
        customerId: true,
        widthMm: true,
        heightMm: true,
        rotationDeg: true,
        offsetXmm: true,
        offsetYmm: true,
        scalePercent: true,
        active: true,
        updatedAt: true,
      },
    });
    const customerIds = [
      ...new Set(
        rows
          .map((row) => row.customerId)
          .filter((id): id is string => Boolean(id)),
      ),
    ];
    const customers = customerIds.length
      ? await this.prisma.cusCustomer.findMany({
          where: { companyId, id: { in: customerIds }, deletedAt: null },
          select: { id: true, party: { select: { legalName: true } } },
        })
      : [];
    const customerNameById = new Map(
      customers.map((row) => [row.id, row.party.legalName]),
    );
    return rows.map(({ backgroundMime, layoutJson, customerId, ...row }) => ({
      ...row,
      customerId,
      customerName: customerId
        ? (customerNameById.get(customerId) ?? null)
        : null,
      /** Presets installed before the visual editor seed their measured layout. */
      layoutJson: layoutJson ?? presetLayoutForCode(row.code) ?? emptyLayout(),
      hasBackground: Boolean(backgroundMime),
    }));
  }

  async createTemplate(
    companyId: string,
    dto: { code: string; name: string; widthMm: number; heightMm: number },
  ) {
    const existing = await this.prisma.lblTemplate.findUnique({
      where: { companyId_code: { companyId, code: dto.code } },
      select: { id: true },
    });
    if (existing) {
      throw new PrintException(
        PRINT_ERROR_CODES.TEMPLATE_DUPLICATE,
        'A template already uses this code.',
        HttpStatus.CONFLICT,
        { code: dto.code },
      );
    }
    return this.prisma.lblTemplate.create({
      data: {
        companyId,
        code: dto.code,
        name: dto.name,
        kind: 'HTML',
        zpl: '',
        html: null,
        layoutJson: emptyLayout(),
        widthMm: dto.widthMm,
        heightMm: dto.heightMm,
        active: true,
      },
    });
  }

  /**
   * Saves a client variant: same artwork, bound to one customer, so order
   * printing prefers it when that customer's line is queued.
   */
  async createTemplateVariant(
    companyId: string,
    templateId: string,
    customerId: string,
  ) {
    const template = await this.getTemplateOrThrow(companyId, templateId);
    const customer = await this.prisma.cusCustomer.findFirst({
      where: { id: customerId, companyId, deletedAt: null },
      select: {
        id: true,
        code: true,
        party: { select: { legalName: true } },
      },
    });
    if (!customer) {
      throw new PrintException(
        PRINT_ERROR_CODES.MISSING_DATA,
        'Customer not found.',
        HttpStatus.NOT_FOUND,
        { customerId },
      );
    }
    if (template.customerId === customerId) {
      return {
        ...template,
        customerName: customer.party.legalName,
      };
    }
    const baseCode = `${template.code}-${customer.code}`
      .toUpperCase()
      .replace(/[^A-Z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 40);
    let code = baseCode;
    for (let attempt = 2; attempt < 50; attempt += 1) {
      const clash = await this.prisma.lblTemplate.findUnique({
        where: { companyId_code: { companyId, code } },
        select: { id: true },
      });
      if (!clash) break;
      code = `${baseCode.slice(0, 36)}-${attempt}`;
    }
    const clone = await this.prisma.lblTemplate.create({
      data: {
        companyId,
        code,
        name: `${template.name} — ${customer.party.legalName}`,
        kind: template.kind,
        zpl: template.zpl,
        html: template.html,
        layoutJson: template.layoutJson ?? emptyLayout(),
        productId: template.productId,
        customerId,
        widthMm: template.widthMm,
        heightMm: template.heightMm,
        rotationDeg: template.rotationDeg,
        offsetXmm: template.offsetXmm,
        offsetYmm: template.offsetYmm,
        scalePercent: template.scalePercent,
        backgroundImage: template.backgroundImage,
        backgroundMime: template.backgroundMime,
        active: true,
      },
    });
    return { ...clone, customerName: customer.party.legalName };
  }

  /** Stores the preprinted artwork as an editor guide (never rendered on paper). */
  async setTemplateBackground(
    companyId: string,
    templateId: string,
    file: { buffer: Buffer; mimetype: string },
  ) {
    const allowed = new Set(['image/png', 'image/jpeg', 'image/webp']);
    if (!allowed.has(file.mimetype)) {
      throw new PrintException(
        PRINT_ERROR_CODES.MISSING_DATA,
        'Background must be a PNG, JPEG or WebP image.',
        HttpStatus.BAD_REQUEST,
        { mime: file.mimetype },
      );
    }
    if (file.buffer.length > 8 * 1024 * 1024) {
      throw new PrintException(
        PRINT_ERROR_CODES.MISSING_DATA,
        'Background image exceeds 8 MB.',
        HttpStatus.BAD_REQUEST,
      );
    }
    await this.getTemplateOrThrow(companyId, templateId);
    await this.prisma.lblTemplate.update({
      where: { id: templateId },
      data: {
        backgroundImage: new Uint8Array(file.buffer),
        backgroundMime: file.mimetype,
      },
    });
    return { ok: true, mime: file.mimetype, size: file.buffer.length };
  }

  async clearTemplateBackground(companyId: string, templateId: string) {
    await this.getTemplateOrThrow(companyId, templateId);
    await this.prisma.lblTemplate.update({
      where: { id: templateId },
      data: { backgroundImage: null, backgroundMime: null },
    });
    return { ok: true };
  }

  async getTemplateBackground(
    companyId: string,
    templateId: string,
  ): Promise<{ buffer: Buffer; mime: string }> {
    const template = await this.prisma.lblTemplate.findFirst({
      where: { id: templateId, companyId },
      select: { backgroundImage: true, backgroundMime: true },
    });
    if (!template?.backgroundImage) {
      throw new PrintException(
        PRINT_ERROR_CODES.TEMPLATE_NOT_FOUND,
        'No background image for this template.',
        HttpStatus.NOT_FOUND,
      );
    }
    return {
      buffer: Buffer.from(template.backgroundImage),
      mime: template.backgroundMime ?? 'image/png',
    };
  }

  /** Embedded artwork referenced by image elements of the visual layout. */
  async addTemplateAsset(
    companyId: string,
    templateId: string,
    file: { buffer: Buffer; mimetype: string },
  ) {
    const allowed = new Set(['image/png', 'image/jpeg', 'image/webp']);
    if (!allowed.has(file.mimetype)) {
      throw new PrintException(
        PRINT_ERROR_CODES.MISSING_DATA,
        'Asset must be a PNG, JPEG or WebP image.',
        HttpStatus.BAD_REQUEST,
        { mime: file.mimetype },
      );
    }
    if (file.buffer.length > 4 * 1024 * 1024) {
      throw new PrintException(
        PRINT_ERROR_CODES.MISSING_DATA,
        'Asset image exceeds 4 MB.',
        HttpStatus.BAD_REQUEST,
      );
    }
    await this.getTemplateOrThrow(companyId, templateId);
    const asset = await this.prisma.lblTemplateAsset.create({
      data: {
        companyId,
        templateId,
        mime: file.mimetype,
        sizeBytes: file.buffer.length,
        data: new Uint8Array(file.buffer),
      },
      select: { id: true, mime: true, sizeBytes: true },
    });
    return asset;
  }

  async getTemplateAsset(
    companyId: string,
    templateId: string,
    assetId: string,
  ): Promise<{ buffer: Buffer; mime: string }> {
    const asset = await this.prisma.lblTemplateAsset.findFirst({
      where: { id: assetId, templateId, companyId },
      select: { data: true, mime: true },
    });
    if (!asset) {
      throw new PrintException(
        PRINT_ERROR_CODES.TEMPLATE_NOT_FOUND,
        'Asset not found for this template.',
        HttpStatus.NOT_FOUND,
      );
    }
    return { buffer: Buffer.from(asset.data), mime: asset.mime };
  }

  async deleteTemplateAsset(
    companyId: string,
    templateId: string,
    assetId: string,
  ) {
    await this.getTemplateOrThrow(companyId, templateId);
    const deleted = await this.prisma.lblTemplateAsset.deleteMany({
      where: { id: assetId, templateId, companyId },
    });
    if (deleted.count === 0) {
      throw new PrintException(
        PRINT_ERROR_CODES.TEMPLATE_NOT_FOUND,
        'Asset not found for this template.',
        HttpStatus.NOT_FOUND,
      );
    }
    return { ok: true };
  }

  /**
   * Binds a template to a product. A template already serving another product
   * is cloned so that product keeps its own model and settings.
   */
  async bindProductTemplate(
    companyId: string,
    productId: string,
    templateId: string,
  ) {
    const product = await this.prisma.prdProduct.findFirst({
      where: { id: productId, companyId, deletedAt: null },
      select: { id: true, sku: true, name: true },
    });
    if (!product) {
      throw new PrintException(
        PRINT_ERROR_CODES.MISSING_DATA,
        'Product not found.',
        HttpStatus.NOT_FOUND,
        { productId },
      );
    }
    const template = await this.getTemplateOrThrow(companyId, templateId);
    if (template.productId === productId) {
      return { templateId: template.id, cloned: false };
    }
    if (!template.productId) {
      await this.prisma.$transaction([
        this.prisma.lblTemplate.updateMany({
          where: { companyId, productId, NOT: { id: template.id } },
          data: { productId: null },
        }),
        this.prisma.lblTemplate.update({
          where: { id: template.id },
          data: { productId },
        }),
      ]);
      return { templateId: template.id, cloned: false };
    }

    const baseCode = `${template.code}-${product.sku}`
      .toUpperCase()
      .replace(/[^A-Z0-9-]+/g, '-')
      .replace(/-+/g, '-')
      .slice(0, 40);
    let code = baseCode;
    for (let attempt = 2; attempt < 50; attempt += 1) {
      const clash = await this.prisma.lblTemplate.findUnique({
        where: { companyId_code: { companyId, code } },
        select: { id: true },
      });
      if (!clash) break;
      code = `${baseCode}-${attempt}`;
    }
    const clone = await this.prisma.$transaction(async (tx) => {
      await tx.lblTemplate.updateMany({
        where: { companyId, productId, NOT: { id: template.id } },
        data: { productId: null },
      });
      return tx.lblTemplate.create({
        data: {
          companyId,
          productId,
          code,
          name: `${template.name} — ${product.sku}`,
          kind: template.kind,
          zpl: template.zpl,
          html: template.html,
          layoutJson: template.layoutJson ?? emptyLayout(),
          widthMm: template.widthMm,
          heightMm: template.heightMm,
          rotationDeg: template.rotationDeg,
          offsetXmm: template.offsetXmm,
          offsetYmm: template.offsetYmm,
          scalePercent: template.scalePercent,
          backgroundImage: template.backgroundImage,
          backgroundMime: template.backgroundMime,
          active: true,
        },
      });
    });
    return { templateId: clone.id, code: clone.code, cloned: true };
  }

  async updateTemplate(
    companyId: string,
    templateId: string,
    dto: {
      productId?: string | null;
      customerId?: string | null;
      active?: boolean;
      rotationDeg?: number;
      offsetXmm?: number;
      offsetYmm?: number;
      scalePercent?: number;
      layoutJson?: unknown;
    },
  ) {
    const template = await this.prisma.lblTemplate.findFirst({
      where: { id: templateId, companyId },
    });
    if (!template) {
      throw new PrintException(
        PRINT_ERROR_CODES.TEMPLATE_NOT_FOUND,
        'Template not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (dto.productId) {
      const product = await this.prisma.prdProduct.findFirst({
        where: { id: dto.productId, companyId, deletedAt: null },
        select: { id: true },
      });
      if (!product) {
        throw new PrintException(
          PRINT_ERROR_CODES.MISSING_DATA,
          'Product not found.',
          HttpStatus.NOT_FOUND,
          { productId: dto.productId },
        );
      }
    }
    if (dto.customerId) {
      const customer = await this.prisma.cusCustomer.findFirst({
        where: { id: dto.customerId, companyId, deletedAt: null },
        select: { id: true },
      });
      if (!customer) {
        throw new PrintException(
          PRINT_ERROR_CODES.MISSING_DATA,
          'Customer not found.',
          HttpStatus.NOT_FOUND,
          { customerId: dto.customerId },
        );
      }
    }
    return this.prisma.lblTemplate.update({
      where: { id: template.id },
      data: {
        ...(dto.productId !== undefined ? { productId: dto.productId } : {}),
        ...(dto.customerId !== undefined ? { customerId: dto.customerId } : {}),
        ...(dto.active !== undefined ? { active: dto.active } : {}),
        ...(dto.rotationDeg !== undefined
          ? { rotationDeg: dto.rotationDeg }
          : {}),
        ...(dto.offsetXmm !== undefined ? { offsetXmm: dto.offsetXmm } : {}),
        ...(dto.offsetYmm !== undefined ? { offsetYmm: dto.offsetYmm } : {}),
        ...(dto.scalePercent !== undefined
          ? { scalePercent: dto.scalePercent }
          : {}),
        ...(dto.layoutJson !== undefined
          ? {
              layoutJson: normalizeLayout(dto.layoutJson),
            }
          : {}),
      },
    });
  }

  private async getTemplateOrThrow(companyId: string, templateId: string) {
    const template = await this.prisma.lblTemplate.findFirst({
      where: { id: templateId, companyId },
    });
    if (!template) {
      throw new PrintException(
        PRINT_ERROR_CODES.TEMPLATE_NOT_FOUND,
        'Template not found.',
        HttpStatus.NOT_FOUND,
        { templateId },
      );
    }
    return template;
  }

  // ─── Jobs (web) ────────────────────────────────────────────────────────

  async createJob(
    companyId: string,
    dto: CreatePrintJobDto,
    idempotencyKey: string | undefined,
  ) {
    if (!idempotencyKey?.trim()) {
      throw new PrintException(
        PRINT_ERROR_CODES.IDEMPOTENCY_KEY_REQUIRED,
        'Idempotency-Key header is required.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const key = idempotencyKey.trim();

    const replay = await this.prisma.printJob.findUnique({
      where: { companyId_idempotencyKey: { companyId, idempotencyKey: key } },
    });
    if (replay) return { job: replay, replayed: true };

    const template = await this.prisma.lblTemplate.findFirst({
      where: { id: dto.templateId, companyId, active: true },
    });
    if (!template) {
      throw new PrintException(
        PRINT_ERROR_CODES.TEMPLATE_NOT_FOUND,
        'Template not found.',
        HttpStatus.NOT_FOUND,
        { templateId: dto.templateId },
      );
    }
    if (template.kind !== 'HTML' || (!template.html && !template.layoutJson)) {
      throw new PrintException(
        PRINT_ERROR_CODES.TEMPLATE_KIND,
        'Only HTML templates can be queued by the Print Engine.',
        HttpStatus.BAD_REQUEST,
        { kind: template.kind },
      );
    }

    const extra = dto.data ?? {};
    const unknownExtra = Object.keys(extra).filter(
      (name) => !EXTRA_DATA_KEYS.has(name),
    );
    if (unknownExtra.length > 0) {
      throw new PrintException(
        PRINT_ERROR_CODES.TEMPLATE_PLACEHOLDER,
        `Unknown label value(s): ${unknownExtra.join(', ')}`,
        HttpStatus.BAD_REQUEST,
        { unknown: unknownExtra },
      );
    }

    const product = await this.loadProduct(
      companyId,
      dto.productId ?? template.productId ?? undefined,
    );
    const certificate = await this.loadCertificateDates(
      companyId,
      dto.packDate,
    );
    const certLine = product
      ? (certificate?.byProduct.get(product.id) ?? null)
      : null;
    const dates = resolveLabelDates(
      withCertificateDates(
        {
          productionDate: dto.productionDate,
          packDate: dto.packDate,
          dlc: dto.dlc,
        },
        certLine,
      ),
      product,
    );
    const lotCode = dto.lotCode ?? extra.lotCode ?? certLine?.lotCode ?? null;
    const variantCustomer = template.customerId
      ? await this.prisma.cusCustomer.findFirst({
          where: {
            id: template.customerId,
            companyId,
            deletedAt: null,
          },
          select: { party: { select: { legalName: true } } },
        })
      : null;
    const customerName =
      typeof extra.customerName === 'string'
        ? extra.customerName
        : (variantCustomer?.party.legalName ?? null);
    const values = buildLabelValues({
      dates,
      lotCode,
      productName: extra.productName ?? product?.name,
      productSku: extra.productSku ?? product?.sku,
      netWeightG: product?.netWeightG,
      customerName,
    });
    const rendered = await this.buildJobHtml(template, values);

    try {
      const job = await this.prisma.printJob.create({
        data: {
          companyId,
          templateId: template.id,
          lotId: dto.lotId ?? null,
          status: 'QUEUED',
          copies: dto.copies ?? 1,
          printerName: dto.printerName ?? null,
          agentId: dto.agentId ?? null,
          idempotencyKey: key,
          html: rendered.html,
          payloadJson: {
            source: 'MANUAL',
            templateCode: template.code,
            productId: product?.id ?? dto.productId ?? null,
            lotCode,
            values,
            calibration: rendered.calibration,
            productionDate: isoDate(dates.productionDate),
            packDate: isoDate(dates.packDate),
            dlc: isoDate(dates.dlc),
            dlcFromShelfLife: dates.dlcFromShelfLife,
            datesFromCertificate: Boolean(certLine),
          },
          widthMm: rendered.widthMm,
          heightMm: rendered.heightMm,
        },
      });
      return { job, replayed: false };
    } catch (error) {
      if (isUniqueViolation(error)) {
        const existing = await this.prisma.printJob.findUnique({
          where: {
            companyId_idempotencyKey: { companyId, idempotencyKey: key },
          },
        });
        if (existing) return { job: existing, replayed: true };
      }
      throw error;
    }
  }

  async listJobs(companyId: string, query: ListJobsQueryDto) {
    const limit = Math.min(query.limit ?? 50, 200);
    return this.prisma.printJob.findMany({
      where: {
        companyId,
        ...(query.status ? { status: query.status as PrintJobStatus } : {}),
        ...(query.agentId ? { agentId: query.agentId } : {}),
      },
      orderBy: { createdAt: 'desc' },
      take: limit,
    });
  }

  async getJob(companyId: string, jobId: string) {
    const job = await this.prisma.printJob.findFirst({
      where: { id: jobId, companyId },
    });
    if (!job) {
      throw new PrintException(
        PRINT_ERROR_CODES.JOB_NOT_FOUND,
        'Print job not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return job;
  }

  async jobPdf(
    companyId: string,
    jobId: string,
  ): Promise<{ job: unknown; pdf: Buffer }> {
    const job = await this.getJob(companyId, jobId);
    const pdf = await this.pdf.render(job.html, undefined, {
      widthMm: job.widthMm,
      heightMm: job.heightMm,
    });
    return { job, pdf };
  }

  /** Removes a job that has not been claimed yet — frees its order line. */
  async cancelJob(companyId: string, jobId: string) {
    const job = await this.getJob(companyId, jobId);
    if (job.status !== 'QUEUED') {
      throw new PrintException(
        PRINT_ERROR_CODES.JOB_STATE,
        'Only queued jobs can be cancelled.',
        HttpStatus.CONFLICT,
        { status: job.status },
      );
    }
    await this.prisma.printJob.delete({ where: { id: job.id } });
    return { ok: true };
  }

  async reprint(
    companyId: string,
    jobId: string,
    dto: ReprintJobDto,
    idempotencyKey: string | undefined,
  ) {
    if (!idempotencyKey?.trim()) {
      throw new PrintException(
        PRINT_ERROR_CODES.IDEMPOTENCY_KEY_REQUIRED,
        'Idempotency-Key header is required.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const key = idempotencyKey.trim();
    const replay = await this.prisma.printJob.findUnique({
      where: { companyId_idempotencyKey: { companyId, idempotencyKey: key } },
    });
    if (replay) return { job: replay, replayed: true };

    const source = await this.getJob(companyId, jobId);
    const payload = jsonRecord(source.payloadJson);
    const job = await this.prisma.printJob.create({
      data: {
        companyId,
        templateId: source.templateId,
        lotId: source.lotId,
        status: 'QUEUED',
        copies: dto.copies ?? source.copies,
        printerName: dto.printerName ?? source.printerName,
        agentId: dto.agentId ?? source.agentId,
        idempotencyKey: key,
        reprintOfId: source.id,
        html: source.html,
        payloadJson: {
          ...payload,
          source: 'REPRINT',
          reprintOfId: source.id,
        },
        widthMm: source.widthMm,
        heightMm: source.heightMm,
      },
    });
    return { job, replayed: false };
  }

  /**
   * Red badge = labels still to print:
   * - order-driven demand (confirmed orders, lines without a PRINTED job)
   * - queued manual jobs (no orderLineId — order jobs are already in demand)
   * Orders entirely queued for the agent no longer need a confirmation.
   */
  async pendingCount(companyId: string) {
    const [queued, demand] = await Promise.all([
      this.prisma.printJob.findMany({
        where: { companyId, status: { in: ['QUEUED', 'CLAIMED'] } },
        select: { copies: true, payloadJson: true },
      }),
      this.orderDemand(companyId),
    ]);
    const manualCopies = queued.reduce((sum, job) => {
      const payload = jsonRecord(job.payloadJson);
      return typeof payload.orderLineId === 'string' ? sum : sum + job.copies;
    }, 0);
    const readyOrders = demand.orders.filter((order) =>
      order.lines.some((line) => !line.printed && line.queued === 0),
    ).length;
    return {
      labels: demand.totals.pendingLabels + manualCopies,
      jobs: queued.length,
      orders: readyOrders,
    };
  }

  /**
   * Confirmed orders × product template mapping — the red badge source.
   * A line stops counting once a PRINTED job references it.
   */
  async orderDemand(companyId: string) {
    const [orders, products, templates, jobs] = await Promise.all([
      this.prisma.salOrder.findMany({
        where: {
          companyId,
          status: 'CONFIRMED',
          deletedAt: null,
          cancelledAt: null,
        },
        orderBy: { confirmedAt: 'desc' },
        take: 200,
        select: {
          id: true,
          number: true,
          customerId: true,
          confirmedAt: true,
          lines: {
            select: {
              id: true,
              lineNo: true,
              productId: true,
              qty: true,
            },
            orderBy: { lineNo: 'asc' },
          },
        },
      }),
      this.prisma.prdProduct.findMany({
        where: { companyId, deletedAt: null },
        select: {
          id: true,
          sku: true,
          name: true,
          typeKey: true,
          uom: true,
          shelfLifeDays: true,
          productionOffsetDays: true,
          netWeightG: true,
          labelRule: true,
          weighAtInvoicing: true,
        },
      }),
      this.prisma.lblTemplate.findMany({
        where: { companyId, kind: 'HTML', active: true },
        select: {
          id: true,
          code: true,
          name: true,
          productId: true,
          customerId: true,
          widthMm: true,
          heightMm: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
      this.prisma.printJob.findMany({
        where: {
          companyId,
          status: { in: ['QUEUED', 'CLAIMED', 'PRINTED'] },
        },
        select: { status: true, copies: true, payloadJson: true },
      }),
    ]);

    const customerIds = [...new Set(orders.map((order) => order.customerId))];
    const customers = customerIds.length
      ? await this.prisma.cusCustomer.findMany({
          where: { companyId, id: { in: customerIds }, deletedAt: null },
          select: {
            id: true,
            code: true,
            party: { select: { legalName: true } },
          },
        })
      : [];
    const customerById = new Map(customers.map((row) => [row.id, row]));

    const templateCustomerIds = [
      ...new Set(
        templates
          .map((template) => template.customerId)
          .filter((id): id is string => Boolean(id)),
      ),
    ].filter((id) => !customerById.has(id));
    const templateCustomers = templateCustomerIds.length
      ? await this.prisma.cusCustomer.findMany({
          where: {
            companyId,
            id: { in: templateCustomerIds },
            deletedAt: null,
          },
          select: {
            id: true,
            code: true,
            party: { select: { legalName: true } },
          },
        })
      : [];
    const customerNameById = new Map([
      ...customers.map((row) => [row.id, row.party.legalName] as const),
      ...templateCustomers.map((row) => [row.id, row.party.legalName] as const),
    ]);

    const productById = new Map(products.map((row) => [row.id, row]));
    const templateByProduct = new Map<string, (typeof templates)[number]>();
    const variantByProductCustomer = new Map<
      string,
      (typeof templates)[number]
    >();
    for (const template of templates) {
      if (!template.productId) continue;
      if (template.customerId) {
        variantByProductCustomer.set(
          `${template.productId}:${template.customerId}`,
          template,
        );
      } else if (!templateByProduct.has(template.productId)) {
        templateByProduct.set(template.productId, template);
      }
    }
    /** Client variant wins over the product default for that customer. */
    const templateFor = (productId: string, customerId: string) =>
      variantByProductCustomer.get(`${productId}:${customerId}`) ??
      templateByProduct.get(productId) ??
      null;

    const today = todayUtc();
    const todayIso = isoDate(today);
    const printedLines = new Set<string>();
    const queuedLines = new Map<string, number>();
    for (const job of jobs) {
      const payload = jsonRecord(job.payloadJson);
      const lineId =
        typeof payload.orderLineId === 'string' ? payload.orderLineId : null;
      if (!lineId) continue;
      if (job.status === 'PRINTED') {
        printedLines.add(lineId);
        continue;
      }
      // A job still queued for an earlier pack day carries stale dates: the
      // line is proposed again with today's dates and superseded on re-queue.
      const packDate =
        typeof payload.packDate === 'string' ? payload.packDate : null;
      if (packDate && packDate !== todayIso) continue;
      queuedLines.set(lineId, (queuedLines.get(lineId) ?? 0) + job.copies);
    }

    let pendingLabels = 0;
    let pendingLines = 0;
    let unmappedLines = 0;
    const certificate = await this.loadCertificateDates(companyId, todayIso);

    const enrichedOrders = orders.map((order) => {
      const lines = order.lines.map((line) => {
        const product = productById.get(line.productId) ?? null;
        const template = templateFor(line.productId, order.customerId);
        const certLine = product
          ? (certificate?.byProduct.get(product.id) ?? null)
          : null;
        const copies = copiesForLine(line.qty.toString(), product);
        const printed = printedLines.has(line.id);
        if (!printed) {
          pendingLines += 1;
          if (template) pendingLabels += copies;
          else unmappedLines += 1;
        }
        const shelfLifeDays = product?.shelfLifeDays ?? null;
        const productionOffsetDays = product?.productionOffsetDays ?? 0;
        return {
          id: line.id,
          lineNo: line.lineNo,
          productId: line.productId,
          sku: product?.sku ?? null,
          name: product?.name ?? null,
          family: product?.typeKey ?? null,
          uom: product?.uom ?? null,
          qty: line.qty.toString(),
          netWeightG: product?.netWeightG ?? null,
          labelRule: product?.labelRule ?? 'AUTO',
          copies,
          queued: queuedLines.get(line.id) ?? 0,
          printed,
          templateId: template?.id ?? null,
          templateCode: template?.code ?? null,
          suggestedProductionDate:
            certLine?.productionDate ??
            isoDate(addDays(today, -productionOffsetDays)),
          suggestedDlc:
            certLine?.dlc ??
            (shelfLifeDays != null && shelfLifeDays > 0
              ? isoDate(addDays(today, shelfLifeDays))
              : null),
          suggestedLotCode: certLine?.lotCode ?? null,
          datesFromCertificate: Boolean(certLine),
        };
      });
      const customer = customerById.get(order.customerId) ?? null;
      return {
        id: order.id,
        number: order.number,
        customerId: order.customerId,
        customerCode: customer?.code ?? null,
        customerName: customer?.party.legalName ?? null,
        confirmedAt: order.confirmedAt,
        lines,
        pendingLabels: lines
          .filter((line) => !line.printed && line.templateId)
          .reduce((sum, line) => sum + line.copies, 0),
      };
    });

    return {
      totals: {
        pendingLabels,
        pendingLines,
        unmappedLines,
        orders: enrichedOrders.filter((order) =>
          order.lines.some((line) => !line.printed),
        ).length,
      },
      orders: enrichedOrders,
      customers: customers
        .map((customer) => ({
          id: customer.id,
          code: customer.code,
          name: customer.party.legalName,
        }))
        .sort((a, b) => a.name.localeCompare(b.name)),
      families: [...new Set(products.map((row) => row.typeKey))].sort(),
      lots: [
        ...new Set(
          enrichedOrders
            .flatMap((order) =>
              order.lines.map((line) => line.suggestedLotCode),
            )
            .filter((code): code is string => Boolean(code)),
        ),
      ].sort(),
      templates: templates.map((template) => ({
        ...template,
        customerName: template.customerId
          ? (customerNameById.get(template.customerId) ?? null)
          : null,
      })),
    };
  }

  /** Creates one job per matching confirmed order line (idempotent per line + pack date). */
  async createOrderJobs(companyId: string, dto: OrderJobsDto) {
    if (!dto.orderIds?.length && !dto.typeKeys?.length) {
      throw new PrintException(
        PRINT_ERROR_CODES.MISSING_DATA,
        'Provide orderIds or typeKeys.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const orders = await this.prisma.salOrder.findMany({
      where: {
        companyId,
        status: 'CONFIRMED',
        deletedAt: null,
        cancelledAt: null,
        ...(dto.orderIds?.length ? { id: { in: dto.orderIds } } : {}),
      },
      select: {
        id: true,
        number: true,
        customerId: true,
        lines: {
          select: { id: true, productId: true, qty: true },
          orderBy: { lineNo: 'asc' },
        },
      },
    });

    const productIds = [
      ...new Set(orders.flatMap((o) => o.lines.map((l) => l.productId))),
    ];
    const [products, templates] = await Promise.all([
      this.prisma.prdProduct.findMany({
        where: { id: { in: productIds }, companyId, deletedAt: null },
        select: {
          id: true,
          sku: true,
          name: true,
          typeKey: true,
          uom: true,
          shelfLifeDays: true,
          productionOffsetDays: true,
          netWeightG: true,
          labelRule: true,
        },
      }),
      this.prisma.lblTemplate.findMany({
        where: { companyId, kind: 'HTML', active: true },
        select: {
          id: true,
          code: true,
          html: true,
          layoutJson: true,
          productId: true,
          customerId: true,
          widthMm: true,
          heightMm: true,
          rotationDeg: true,
          offsetXmm: true,
          offsetYmm: true,
          scalePercent: true,
        },
        orderBy: { createdAt: 'asc' },
      }),
    ]);

    const productById = new Map(products.map((row) => [row.id, row]));
    const templateByProduct = new Map<string, (typeof templates)[number]>();
    const variantByProductCustomer = new Map<
      string,
      (typeof templates)[number]
    >();
    for (const template of templates) {
      if (!template.productId) continue;
      if (template.customerId) {
        variantByProductCustomer.set(
          `${template.productId}:${template.customerId}`,
          template,
        );
      } else if (!templateByProduct.has(template.productId)) {
        templateByProduct.set(template.productId, template);
      }
    }
    const customerIds = [...new Set(orders.map((order) => order.customerId))];
    const customers = customerIds.length
      ? await this.prisma.cusCustomer.findMany({
          where: { companyId, id: { in: customerIds }, deletedAt: null },
          select: {
            id: true,
            party: { select: { legalName: true } },
          },
        })
      : [];
    const customerNameById = new Map(
      customers.map((row) => [row.id, row.party.legalName]),
    );
    const override = dto.templateId
      ? (templates.find((row) => row.id === dto.templateId) ?? null)
      : null;
    if (dto.templateId && !override) {
      throw new PrintException(
        PRINT_ERROR_CODES.TEMPLATE_NOT_FOUND,
        'Template not found.',
        HttpStatus.NOT_FOUND,
        { templateId: dto.templateId },
      );
    }
    const templatesById = new Map(templates.map((row) => [row.id, row]));
    const lineOverrides = new Map(
      (dto.lines ?? []).map((line) => [line.orderLineId, line]),
    );
    for (const lineOverride of dto.lines ?? []) {
      if (
        lineOverride.templateId &&
        !templatesById.has(lineOverride.templateId)
      ) {
        throw new PrintException(
          PRINT_ERROR_CODES.TEMPLATE_NOT_FOUND,
          'Template not found.',
          HttpStatus.NOT_FOUND,
          {
            templateId: lineOverride.templateId,
            orderLineId: lineOverride.orderLineId,
          },
        );
      }
    }

    const packDate = dto.packDate;
    const certificate = await this.loadCertificateDates(companyId, packDate);
    const created: string[] = [];
    let labels = 0;
    const skipped: Array<{ orderId: string; lineId: string; reason: string }> =
      [];

    for (const order of orders) {
      for (const line of order.lines) {
        const product = productById.get(line.productId) ?? null;
        if (dto.typeKeys?.length) {
          if (!product || !dto.typeKeys.includes(product.typeKey)) continue;
        }
        const lineOverride = lineOverrides.get(line.id);
        const template =
          (lineOverride?.templateId
            ? templatesById.get(lineOverride.templateId)
            : null) ??
          override ??
          (product
            ? (variantByProductCustomer.get(
                `${product.id}:${order.customerId}`,
              ) ??
              templateByProduct.get(product.id) ??
              null)
            : null);
        if (!template) {
          skipped.push({
            orderId: order.id,
            lineId: line.id,
            reason: 'NO_TEMPLATE',
          });
          continue;
        }

        let rendered: JobHtml | null = null;
        let copies = 0;
        let idempotencyKey = '';
        let payloadJson: JsonRecord = {};

        try {
          const certLine = product
            ? (certificate?.byProduct.get(product.id) ?? null)
            : null;
          const dates = resolveLabelDates(
            withCertificateDates(
              {
                packDate,
                productionDate: lineOverride?.productionDate,
                dlc: lineOverride?.dlc,
              },
              certLine,
            ),
            product,
          );
          const customerName = customerNameById.get(order.customerId) ?? null;
          const values = buildLabelValues({
            dates,
            lotCode: certLine?.lotCode ?? null,
            productName: product?.name,
            productSku: product?.sku,
            netWeightG: product?.netWeightG,
            customerName,
          });
          rendered = await this.buildJobHtml(template, values);
          copies =
            lineOverride?.copies ?? copiesForLine(line.qty.toString(), product);
          idempotencyKey = `order-line:${order.id}:${line.id}:${isoDate(dates.packDate)}`;
          payloadJson = {
            source: 'ORDER',
            orderId: order.id,
            orderNumber: order.number,
            orderLineId: line.id,
            templateCode: template.code,
            productId: product?.id ?? line.productId,
            family: product?.typeKey ?? null,
            customerId: order.customerId,
            customerName,
            lotCode: certLine?.lotCode ?? null,
            values,
            netWeightG: product?.netWeightG ?? null,
            labelRule: product?.labelRule ?? 'AUTO',
            calibration: rendered.calibration,
            productionDate: isoDate(dates.productionDate),
            packDate: isoDate(dates.packDate),
            dlc: isoDate(dates.dlc),
            dlcFromShelfLife: dates.dlcFromShelfLife,
            datesFromCertificate: Boolean(certLine),
            edited: Boolean(lineOverride),
          };

          const job = await this.prisma.printJob.create({
            data: {
              companyId,
              templateId: template.id,
              status: 'QUEUED',
              copies,
              printerName: dto.printerName ?? null,
              agentId: dto.agentId ?? null,
              idempotencyKey,
              html: rendered.html,
              payloadJson: payloadJson as Prisma.InputJsonObject,
              widthMm: rendered.widthMm,
              heightMm: rendered.heightMm,
            },
          });
          await this.prisma.printJob.deleteMany({
            where: {
              companyId,
              status: 'QUEUED',
              idempotencyKey: {
                startsWith: `order-line:${order.id}:${line.id}:`,
                not: idempotencyKey,
              },
            },
          });
          created.push(job.id);
          labels += copies;
        } catch (error) {
          if (isUniqueViolation(error) && rendered) {
            const existing = await this.prisma.printJob.findUnique({
              where: {
                companyId_idempotencyKey: { companyId, idempotencyKey },
              },
            });
            // A failed attempt for the same line/date can be relaunched.
            if (existing?.status === 'FAILED') {
              const requeued = await this.prisma.printJob.update({
                where: { id: existing.id },
                data: {
                  status: 'QUEUED',
                  copies,
                  printerName: dto.printerName ?? null,
                  agentId: dto.agentId ?? null,
                  html: rendered.html,
                  payloadJson: payloadJson as Prisma.InputJsonObject,
                  widthMm: rendered.widthMm,
                  heightMm: rendered.heightMm,
                  error: null,
                  claimedAt: null,
                  printedAt: null,
                  attempts: 0,
                  nextAttemptAt: null,
                },
              });
              created.push(requeued.id);
              labels += copies;
              continue;
            }
            skipped.push({
              orderId: order.id,
              lineId: line.id,
              reason: 'ALREADY_QUEUED',
            });
            continue;
          }
          if (error instanceof PrintException) {
            const response = error.getResponse();
            const code =
              typeof response === 'object' &&
              response !== null &&
              'code' in response
                ? String(response.code)
                : 'PRI.ERROR';
            skipped.push({
              orderId: order.id,
              lineId: line.id,
              reason: code,
            });
            continue;
          }
          throw error;
        }
      }
    }

    return { created: created.length, labels, jobIds: created, skipped };
  }

  async exportJobsZip(
    companyId: string,
    query: ListJobsQueryDto & { orderIds?: string; typeKeys?: string },
  ): Promise<{ buffer: Buffer; filename: string }> {
    const jobs = await this.prisma.printJob.findMany({
      where: {
        companyId,
        ...(query.status ? { status: query.status as PrintJobStatus } : {}),
        ...(query.agentId ? { agentId: query.agentId } : {}),
      },
      orderBy: { createdAt: 'asc' },
      take: 200,
    });
    if (jobs.length === 0) {
      throw new PrintException(
        PRINT_ERROR_CODES.JOB_NOT_FOUND,
        'No print job to export.',
        HttpStatus.NOT_FOUND,
      );
    }

    const wantedOrders = new Set(
      (query.orderIds ?? '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    );
    const wantedFamilies = new Set(
      (query.typeKeys ?? '')
        .split(',')
        .map((id) => id.trim())
        .filter(Boolean),
    );

    const matching = jobs.filter((job) => {
      const payload = jsonRecord(job.payloadJson);
      const orderId =
        typeof payload.orderId === 'string' ? payload.orderId : null;
      const family = typeof payload.family === 'string' ? payload.family : null;
      if (wantedOrders.size > 0 && (!orderId || !wantedOrders.has(orderId)))
        return false;
      if (wantedFamilies.size > 0 && (!family || !wantedFamilies.has(family)))
        return false;
      return true;
    });
    if (matching.length === 0) {
      throw new PrintException(
        PRINT_ERROR_CODES.JOB_NOT_FOUND,
        'No print job matches this selection.',
        HttpStatus.NOT_FOUND,
      );
    }

    // Render up to 3 labels at a time (PdfRendererService caps pages globally).
    const rendered = new Map<string, Buffer>();
    for (let i = 0; i < matching.length; i += 3) {
      const chunk = matching.slice(i, i + 3);
      const pdfs = await Promise.all(
        chunk.map((job) =>
          this.pdf.render(job.html, undefined, {
            widthMm: job.widthMm,
            heightMm: job.heightMm,
          }),
        ),
      );
      chunk.forEach((job, index) => rendered.set(job.id, pdfs[index]));
    }

    const entries: ZipEntry[] = [];
    const usedNames = new Set<string>();
    for (const job of matching) {
      const payload = jsonRecord(job.payloadJson);
      const pdf = rendered.get(job.id)!;
      const folder =
        typeof payload.orderNumber === 'string'
          ? sanitize(payload.orderNumber)
          : 'manuel';
      const templateCode =
        typeof payload.templateCode === 'string'
          ? payload.templateCode
          : 'etiquette';
      const productRef =
        typeof payload.productId === 'string'
          ? payload.productId
          : job.id.slice(0, 8);
      const base = [templateCode, productRef].map(sanitize).join('-');
      let name = `${folder}/${base}.pdf`;
      let suffix = 1;
      while (usedNames.has(name)) {
        name = `${folder}/${base}-${suffix}.pdf`;
        suffix += 1;
      }
      usedNames.add(name);
      entries.push({ name, data: pdf });
    }

    const zip = createZip(entries);
    return {
      buffer: zip,
      filename: `etiquettes-${tunisDateIso()}.zip`,
    };
  }

  // ─── Agents ────────────────────────────────────────────────────────────

  async listAgents(companyId: string) {
    const agents = await this.prisma.printAgent.findMany({
      where: { companyId },
      orderBy: { lastSeenAt: 'desc' },
    });
    const ids = agents.map((agent) => agent.id);
    const since = new Date(Date.now() - 24 * 60 * 60 * 1000);
    const [byStatus, recent] = ids.length
      ? await Promise.all([
          this.prisma.printJob.groupBy({
            by: ['agentId', 'status'],
            where: { companyId, agentId: { in: ids } },
            _count: { _all: true },
          }),
          this.prisma.printJob.groupBy({
            by: ['agentId', 'status'],
            where: {
              companyId,
              agentId: { in: ids },
              status: { in: ['PRINTED', 'FAILED'] },
              updatedAt: { gte: since },
            },
            _count: { _all: true },
            _max: { printedAt: true },
          }),
        ])
      : [[], []];

    const counters = new Map<
      string,
      {
        queued: number;
        claimed: number;
        printed: number;
        failed: number;
        printed24h: number;
        failed24h: number;
        lastPrintedAt: Date | null;
      }
    >();
    const bucket = (id: string) => {
      const current = counters.get(id);
      if (current) return current;
      const fresh = {
        queued: 0,
        claimed: 0,
        printed: 0,
        failed: 0,
        printed24h: 0,
        failed24h: 0,
        lastPrintedAt: null as Date | null,
      };
      counters.set(id, fresh);
      return fresh;
    };
    for (const row of byStatus) {
      if (!row.agentId) continue;
      const entry = bucket(row.agentId);
      if (row.status === 'QUEUED') entry.queued += row._count._all;
      if (row.status === 'CLAIMED') entry.claimed += row._count._all;
      if (row.status === 'PRINTED') entry.printed += row._count._all;
      if (row.status === 'FAILED') entry.failed += row._count._all;
    }
    for (const row of recent) {
      if (!row.agentId) continue;
      const entry = bucket(row.agentId);
      if (row.status === 'PRINTED') entry.printed24h += row._count._all;
      if (row.status === 'FAILED') entry.failed24h += row._count._all;
      const printedAt = row._max.printedAt;
      if (
        printedAt &&
        (!entry.lastPrintedAt || printedAt > entry.lastPrintedAt)
      ) {
        entry.lastPrintedAt = printedAt;
      }
    }

    const now = Date.now();
    return agents.map((agent) => ({
      ...agent,
      routes: parseAgentRoutes(agent.routesJson),
      online: now - agent.lastSeenAt.getTime() <= PRINT_AGENT_STALE_MS,
      counters: counters.get(agent.id) ?? {
        queued: 0,
        claimed: 0,
        printed: 0,
        failed: 0,
        printed24h: 0,
        failed24h: 0,
        lastPrintedAt: null,
      },
    }));
  }

  /** Station label, default printer and per-template routes (multi-printer sites). */
  async updateAgent(
    companyId: string,
    agentId: string,
    dto: UpdatePrintAgentDto,
  ) {
    const agent = await this.prisma.printAgent.findFirst({
      where: { id: agentId, companyId },
    });
    if (!agent) {
      throw new PrintException(
        PRINT_ERROR_CODES.AGENT_REQUIRED,
        'Print agent not found.',
        HttpStatus.NOT_FOUND,
        { agentId },
      );
    }

    let routes: ReturnType<typeof parseAgentRoutes> | undefined;
    if (dto.routes) {
      routes = dto.routes.map((row) => ({
        templateId: row.templateId,
        printerName: row.printerName.trim(),
      }));
      const templateIds = [...new Set(routes.map((row) => row.templateId))];
      if (templateIds.length > 0) {
        const found = await this.prisma.lblTemplate.findMany({
          where: { companyId, id: { in: templateIds } },
          select: { id: true },
        });
        const known = new Set(found.map((tpl) => tpl.id));
        const missing = templateIds.filter((id) => !known.has(id));
        if (missing.length > 0) {
          throw new PrintException(
            PRINT_ERROR_CODES.TEMPLATE_NOT_FOUND,
            'Template not found.',
            HttpStatus.BAD_REQUEST,
            { templateIds: missing },
          );
        }
      }
    }

    const updated = await this.prisma.printAgent.update({
      where: { id: agent.id },
      data: {
        ...(dto.name !== undefined ? { name: dto.name?.trim() || null } : {}),
        ...(dto.defaultPrinter !== undefined
          ? { defaultPrinter: dto.defaultPrinter?.trim() || null }
          : {}),
        ...(routes !== undefined ? { routesJson: routes } : {}),
      },
    });
    return {
      ...updated,
      routes: parseAgentRoutes(updated.routesJson),
      online: Date.now() - updated.lastSeenAt.getTime() <= PRINT_AGENT_STALE_MS,
    };
  }

  /**
   * Manual requeue of a permanently failed job. Attempts reset so the job
   * gets a full retry budget; the HTML snapshot is unchanged.
   */
  async retryJob(companyId: string, jobId: string) {
    const job = await this.getJob(companyId, jobId);
    if (job.status !== 'FAILED') {
      throw new PrintException(
        PRINT_ERROR_CODES.JOB_STATE,
        'Only failed jobs can be retried.',
        HttpStatus.CONFLICT,
        { status: job.status },
      );
    }
    const updated = await this.prisma.printJob.update({
      where: { id: job.id },
      data: {
        status: 'QUEUED',
        attempts: 0,
        nextAttemptAt: null,
        error: null,
        agentId: null,
        claimedAt: null,
      },
    });
    return { job: updated };
  }

  async registerAgent(
    companyId: string,
    deviceId: string,
    dto: RegisterAgentDto,
  ) {
    return this.prisma.printAgent.upsert({
      where: { companyId_deviceId: { companyId, deviceId } },
      create: {
        companyId,
        deviceId,
        hostname: dto.hostname,
        printersJson: dto.printers ?? [],
        appVersion: dto.appVersion ?? null,
        status: 'ONLINE',
        lastSeenAt: new Date(),
      },
      update: {
        hostname: dto.hostname,
        printersJson: dto.printers ?? [],
        appVersion: dto.appVersion ?? undefined,
        status: 'ONLINE',
        lastSeenAt: new Date(),
      },
    });
  }

  async heartbeatAgent(
    companyId: string,
    deviceId: string,
    dto: HeartbeatAgentDto,
  ) {
    const updated = await this.prisma.printAgent.updateMany({
      where: { companyId, deviceId },
      data: {
        status: dto.status ?? 'ONLINE',
        ...(dto.printers ? { printersJson: dto.printers } : {}),
        appVersion: dto.appVersion ?? undefined,
        lastSeenAt: new Date(),
      },
    });
    if (updated.count === 0) {
      throw new PrintException(
        PRINT_ERROR_CODES.AGENT_REQUIRED,
        'Print agent is not registered for this device.',
        HttpStatus.NOT_FOUND,
      );
    }
    return { ok: true };
  }

  async claimJobs(companyId: string, deviceId: string, limit = 10) {
    const agent = await this.prisma.printAgent.findUnique({
      where: { companyId_deviceId: { companyId, deviceId } },
    });
    if (!agent) {
      throw new PrintException(
        PRINT_ERROR_CODES.AGENT_REQUIRED,
        'Print agent is not registered for this device.',
        HttpStatus.NOT_FOUND,
      );
    }

    const now = new Date();
    // Order labels queued for an earlier production day are obsolete: drop
    // them so they never print with stale dates. The line is re-proposed by
    // orderDemand with today's dates and re-queued by the operator.
    const todayIso = isoDate(todayUtc(now));
    const queuedOrderJobs = await this.prisma.printJob.findMany({
      where: { companyId, status: 'QUEUED' },
      select: { id: true, payloadJson: true },
    });
    const staleJobIds = queuedOrderJobs
      .filter((job) => {
        const payload = jsonRecord(job.payloadJson);
        return (
          payload.source === 'ORDER' &&
          typeof payload.orderLineId === 'string' &&
          typeof payload.packDate === 'string' &&
          payload.packDate < todayIso
        );
      })
      .map((job) => job.id);
    if (staleJobIds.length > 0) {
      await this.prisma.printJob.deleteMany({
        where: { companyId, status: 'QUEUED', id: { in: staleJobIds } },
      });
    }

    const staleBefore = new Date(now.getTime() - PRINT_JOB_CLAIM_TIMEOUT_MS);
    // A job whose agent died on every attempt stops cycling and surfaces FAILED.
    await this.prisma.printJob.updateMany({
      where: {
        companyId,
        status: 'CLAIMED',
        claimedAt: { lt: staleBefore },
        attempts: { gte: PRINT_MAX_ATTEMPTS },
      },
      data: {
        status: 'FAILED',
        agentId: null,
        claimedAt: null,
        nextAttemptAt: null,
        error: `Agent timeout after ${PRINT_MAX_ATTEMPTS} attempts.`,
      },
    });
    await this.prisma.printJob.updateMany({
      where: {
        companyId,
        status: 'CLAIMED',
        claimedAt: { lt: staleBefore },
        attempts: { lt: PRINT_MAX_ATTEMPTS },
      },
      data: { status: 'QUEUED', agentId: null, claimedAt: null },
    });

    const candidates = await this.prisma.printJob.findMany({
      where: {
        companyId,
        status: 'QUEUED',
        AND: [
          { OR: [{ agentId: null }, { agentId: agent.id }] },
          { OR: [{ nextAttemptAt: null }, { nextAttemptAt: { lte: now } }] },
        ],
      },
      orderBy: { createdAt: 'asc' },
      take: Math.min(Math.max(limit, 1), 50),
    });

    const routes = parseAgentRoutes(agent.routesJson);
    const claimed = [];
    for (const job of candidates) {
      const claimedAt = new Date();
      const resolvedPrinter = resolveAgentPrinter({
        jobPrinterName: job.printerName,
        templateId: job.templateId,
        routes,
        defaultPrinter: agent.defaultPrinter,
      });
      const updated = await this.prisma.printJob.updateMany({
        where: { id: job.id, companyId, status: 'QUEUED' },
        data: {
          status: 'CLAIMED',
          agentId: agent.id,
          claimedAt,
          error: null,
          attempts: { increment: 1 },
          ...(!job.printerName && resolvedPrinter
            ? { printerName: resolvedPrinter }
            : {}),
        },
      });
      if (updated.count === 1) {
        claimed.push({
          ...job,
          status: 'CLAIMED',
          agentId: agent.id,
          claimedAt,
          attempts: job.attempts + 1,
          nextAttemptAt: null,
          printerName: job.printerName ?? resolvedPrinter,
        });
      }
    }
    await this.prisma.printAgent.update({
      where: { id: agent.id },
      data: { status: 'ONLINE', lastSeenAt: new Date() },
    });
    return { jobs: claimed };
  }

  async ackJob(
    companyId: string,
    deviceId: string,
    jobId: string,
    dto: AckJobDto,
  ) {
    const agent = await this.prisma.printAgent.findUnique({
      where: { companyId_deviceId: { companyId, deviceId } },
    });
    if (!agent) {
      throw new PrintException(
        PRINT_ERROR_CODES.AGENT_REQUIRED,
        'Print agent is not registered for this device.',
        HttpStatus.NOT_FOUND,
      );
    }

    const job = await this.prisma.printJob.findFirst({
      where: { id: jobId, companyId },
    });
    if (!job) {
      throw new PrintException(
        PRINT_ERROR_CODES.JOB_NOT_FOUND,
        'Print job not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (job.status === 'PRINTED' && dto.status === 'PRINTED') {
      return { job, replayed: true };
    }
    if (job.status !== 'CLAIMED' || job.agentId !== agent.id) {
      throw new PrintException(
        PRINT_ERROR_CODES.JOB_STATE,
        `Job ${job.status} cannot be acknowledged.`,
        HttpStatus.CONFLICT,
        { status: job.status },
      );
    }

    const failure = dto.error ?? 'Print failed on agent.';
    const retryAt = printShouldRetry(job.attempts)
      ? new Date(Date.now() + printRetryDelayMs(job.attempts))
      : null;
    const updated = await this.prisma.printJob.update({
      where: { id: job.id },
      data:
        dto.status === 'PRINTED'
          ? {
              status: 'PRINTED',
              printedAt: new Date(),
              nextAttemptAt: null,
              error: null,
            }
          : retryAt
            ? {
                status: 'QUEUED',
                agentId: null,
                claimedAt: null,
                nextAttemptAt: retryAt,
                error: failure,
              }
            : {
                status: 'FAILED',
                nextAttemptAt: null,
                error: failure,
              },
    });
    return { job: updated, replayed: false, retryAt };
  }

  /** Renders the template and bakes the TSC calibration into the stored HTML. */
  private async buildJobHtml(
    template: CalibratableTemplate,
    values: Partial<LabelValues>,
  ): Promise<JobHtml> {
    const calibration = normalizeCalibration(template);
    const storedLayout = normalizeLayout(template.layoutJson);
    // Templates installed before the visual editor keep only legacy HTML:
    // honour the preset layout so the millimetre layout still wins.
    const layout = layoutHasContent(storedLayout)
      ? storedLayout
      : (presetLayoutForCode(template.code) ?? storedLayout);
    const body = layoutHasContent(layout)
      ? renderLayoutHtml(
          layout,
          values,
          template.widthMm,
          template.heightMm,
          await this.loadLayoutAssets(template.id, layout),
        )
      : renderHtmlTemplate(template.html ?? '', values);
    const html = applyCalibration(
      body,
      calibration,
      template.widthMm,
      template.heightMm,
    );
    const rotated =
      calibration.rotationDeg === 90 || calibration.rotationDeg === 270;
    return {
      html,
      widthMm: rotated ? template.heightMm : template.widthMm,
      heightMm: rotated ? template.widthMm : template.heightMm,
      calibration,
    };
  }

  /** Inlines the binary images referenced by image elements as data URLs. */
  private async loadLayoutAssets(
    templateId: string | undefined,
    layout: ReturnType<typeof normalizeLayout>,
  ): Promise<Record<string, string>> {
    if (!templateId) return {};
    const ids = [
      ...new Set(
        layout.elements
          .filter((element) => element.kind === 'image' && element.assetId)
          .map((element) => element.assetId as string),
      ),
    ];
    if (ids.length === 0) return {};
    const rows = await this.prisma.lblTemplateAsset.findMany({
      where: { templateId, id: { in: ids } },
      select: { id: true, mime: true, data: true },
    });
    return Object.fromEntries(
      rows.map((row) => [
        row.id,
        `data:${row.mime};base64,${Buffer.from(row.data).toString('base64')}`,
      ]),
    );
  }

  private async loadProduct(companyId: string, productId?: string) {
    if (!productId) return null;
    return this.prisma.prdProduct.findFirst({
      where: { id: productId, companyId, deletedAt: null },
      select: {
        id: true,
        sku: true,
        name: true,
        typeKey: true,
        uom: true,
        shelfLifeDays: true,
        productionOffsetDays: true,
        netWeightG: true,
        labelRule: true,
        weighAtInvoicing: true,
      },
    });
  }
}

export type LabelRule = 'AUTO' | 'PER_KG' | 'PER_PACKAGE' | 'PER_UNIT';

type LabelCountProduct = {
  uom?: string | null;
  weighAtInvoicing?: boolean | null;
  labelRule?: string | null;
  netWeightG?: number | null;
};

/**
 * Label count taken from the order line. AUTO = one label per countable unit
 * and one per whole kg / litre. PER_PACKAGE divides a weighed quantity by the
 * net package weight (15 kg of 200 g burrata → 75 labels).
 */
export function copiesForLine(
  qty: string,
  product: LabelCountProduct | null,
): number {
  const quantity = Number(qty);
  if (!Number.isFinite(quantity) || quantity <= 0) return 0;
  if (!product) return 1;

  const uom = String(product.uom ?? '').toLowerCase();
  const countable = COUNT_UOMS.has(uom);
  const weighed = WEIGHT_VOLUME_UOMS.has(uom);
  const rule = (product.labelRule ?? 'AUTO') as LabelRule;

  if (rule === 'PER_PACKAGE') {
    const netWeightG = product.netWeightG ?? 0;
    if (weighed && netWeightG > 0) {
      return Math.max(1, Math.ceil((quantity * 1000) / netWeightG));
    }
    if (countable) return Math.max(1, Math.ceil(quantity));
    return 1;
  }
  if (rule === 'PER_UNIT') {
    return countable || weighed ? Math.max(1, Math.ceil(quantity)) : 1;
  }
  if (rule === 'PER_KG') {
    return weighed || countable ? Math.max(1, Math.ceil(quantity)) : 1;
  }
  if (!countable && !weighed) return 1;
  return Math.max(1, Math.ceil(quantity));
}

function sanitize(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]+/g, '_').slice(0, 60) || 'etiquette';
}
