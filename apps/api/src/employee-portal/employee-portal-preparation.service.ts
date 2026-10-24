import { HttpStatus, Injectable } from '@nestjs/common';
import { ProdWorksheetStatus, SalOrderStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProductionWorksheetService } from '../production/production.worksheet.service';
import type { SalesPreparationSheet } from '../sales/sales.service';
import { SalesService } from '../sales/sales.service';
import { EMPLOYEE_PORTAL_ERROR_CODES } from './employee-portal.constants';
import type {
  PortalConfirmPreparationDto,
  PortalConfirmPreparationLineDto,
} from './employee-portal.dto';
import { EmployeePortalException } from './employee-portal.exception';

const SKIPPED_STATUSES: ProdWorksheetStatus[] = [
  ProdWorksheetStatus.PREPARED,
  ProdWorksheetStatus.WEIGHED,
  ProdWorksheetStatus.CONTROLLED,
  ProdWorksheetStatus.REJECTED,
];

export type PortalPreparationConfirmReport = {
  date: string | null;
  prepared: Array<{
    orderId: string;
    number: string;
    worksheetId: string;
    worksheetNumber: string;
  }>;
  skipped: Array<{ orderId: string; number: string; reason: string }>;
};

type MatchedLine = {
  productId: string;
  qty: number;
  observation?: string;
};

/**
 * D339 — préparateur : sa propre feuille du jour + confirmation des quantités.
 * La confirmation crée/prépare une feuille de production (D292) par commande :
 * preparedQty alimente ensuite pesée/contrôle, stock, facture, KPI.
 */
@Injectable()
export class EmployeePortalPreparationService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sales: SalesService,
    private readonly worksheets: ProductionWorksheetService,
  ) {}

  async mySheet(
    companyId: string,
    employeeId: string,
    date?: string,
  ): Promise<SalesPreparationSheet> {
    return this.sales.preparationSheet(companyId, {
      date: date ?? undefined,
      driverId: employeeId,
    });
  }

  async confirm(
    companyId: string,
    employeeId: string,
    dto: PortalConfirmPreparationDto,
  ): Promise<PortalPreparationConfirmReport> {
    const byOrder = new Map<string, PortalConfirmPreparationLineDto[]>();
    for (const line of dto.lines) {
      const list = byOrder.get(line.orderId) ?? [];
      list.push(line);
      byOrder.set(line.orderId, list);
    }

    const report: PortalPreparationConfirmReport = {
      date: dto.date?.trim() || null,
      prepared: [],
      skipped: [],
    };

    for (const [orderId, lines] of byOrder) {
      await this.confirmOrder(companyId, employeeId, orderId, lines, report);
    }

    return report;
  }

  private async confirmOrder(
    companyId: string,
    employeeId: string,
    orderId: string,
    lines: PortalConfirmPreparationLineDto[],
    report: PortalPreparationConfirmReport,
  ): Promise<void> {
    const order = await this.prisma.salOrder.findFirst({
      where: { id: orderId, companyId, deletedAt: null },
      include: { lines: { orderBy: { lineNo: 'asc' } } },
    });
    if (!order) {
      throw new EmployeePortalException(
        EMPLOYEE_PORTAL_ERROR_CODES.NOT_FOUND,
        `Order ${orderId} not found.`,
        HttpStatus.NOT_FOUND,
      );
    }
    if (order.preferredDriverId !== employeeId) {
      throw new EmployeePortalException(
        EMPLOYEE_PORTAL_ERROR_CODES.FORBIDDEN,
        `Order ${order.number} is not assigned to you.`,
        HttpStatus.FORBIDDEN,
      );
    }
    if (order.status !== SalOrderStatus.CONFIRMED) {
      report.skipped.push({
        orderId: order.id,
        number: order.number,
        reason: `Order status is ${order.status}.`,
      });
      return;
    }

    const worksheet = await this.prisma.prodWorksheet.findFirst({
      where: { orderId: order.id, companyId, deletedAt: null },
      orderBy: { createdAt: 'desc' },
      include: { lines: { orderBy: { lineNo: 'asc' } } },
    });

    if (worksheet && SKIPPED_STATUSES.includes(worksheet.status)) {
      report.skipped.push({
        orderId: order.id,
        number: order.number,
        reason: `Worksheet ${worksheet.number} already ${worksheet.status}.`,
      });
      return;
    }

    if (!worksheet || worksheet.status === ProdWorksheetStatus.CANCELLED) {
      await this.createAndPrepare(companyId, order, lines, report);
      return;
    }

    // DRAFT — match payload lines to existing worksheet lines (id-stable).
    const matched = worksheet.lines.map((wl) => ({
      worksheetLineId: wl.id,
      ...this.takeLine(lines, wl.productId, order.number),
    }));
    this.assertExhausted(lines, order.number);

    const notes = observationsNotes(
      order.number,
      matched.map((m) => m.observation),
    );
    if (notes) {
      await this.prisma.prodWorksheet.update({
        where: { id: worksheet.id },
        data: { notes },
      });
    }
    await this.worksheets.prepare(companyId, worksheet.id, {
      lines: matched.map((m) => ({ id: m.worksheetLineId, qty: m.qty })),
    });
    report.prepared.push({
      orderId: order.id,
      number: order.number,
      worksheetId: worksheet.id,
      worksheetNumber: worksheet.number,
    });
  }

  private async createAndPrepare(
    companyId: string,
    order: {
      id: string;
      number: string;
      lines: Array<{ productId: string; qty: { toString(): string } }>;
    },
    lines: PortalConfirmPreparationLineDto[],
    report: PortalPreparationConfirmReport,
  ): Promise<void> {
    const productIds = [...new Set(order.lines.map((l) => l.productId))];
    const products = await this.prisma.prdProduct.findMany({
      where: { companyId, id: { in: productIds } },
      select: { id: true, uom: true },
    });
    const uomById = new Map(products.map((p) => [p.id, p.uom]));

    const inputs = order.lines.map((l) => ({
      requestedQty: Number(l.qty.toString()),
      unit: uomById.get(l.productId) ?? undefined,
      ...this.takeLine(lines, l.productId, order.number),
    }));
    this.assertExhausted(lines, order.number);

    const created = await this.worksheets.create(companyId, {
      orderId: order.id,
      notes: observationsNotes(
        order.number,
        inputs.map((i) => i.observation),
      ),
      lines: inputs.map((i) => ({
        productId: i.productId,
        requestedQty: i.requestedQty,
        unit: i.unit,
        notes: i.observation?.trim() || undefined,
      })),
    });

    await this.worksheets.prepare(companyId, created.id, {
      lines: created.lines.map((wl, idx) => ({
        id: wl.id,
        qty: inputs[idx].qty,
      })),
    });
    report.prepared.push({
      orderId: order.id,
      number: order.number,
      worksheetId: created.id,
      worksheetNumber: created.number,
    });
  }

  private takeLine(
    lines: PortalConfirmPreparationLineDto[],
    productId: string,
    orderNumber: string,
  ): MatchedLine {
    const idx = lines.findIndex((l) => l.productId === productId);
    if (idx < 0) {
      throw new EmployeePortalException(
        EMPLOYEE_PORTAL_ERROR_CODES.VALIDATION,
        `Missing line for product ${productId} on order ${orderNumber}.`,
        HttpStatus.BAD_REQUEST,
      );
    }
    const [entry] = lines.splice(idx, 1);
    return {
      productId,
      qty: entry.qty,
      observation: entry.observation,
    };
  }

  private assertExhausted(
    lines: PortalConfirmPreparationLineDto[],
    orderNumber: string,
  ): void {
    if (lines.length > 0) {
      throw new EmployeePortalException(
        EMPLOYEE_PORTAL_ERROR_CODES.VALIDATION,
        `Unknown product line(s) for order ${orderNumber}.`,
        HttpStatus.BAD_REQUEST,
      );
    }
  }
}

function observationsNotes(
  orderNumber: string,
  observations: Array<string | undefined>,
): string | undefined {
  const parts = observations
    .map((o) => o?.trim())
    .filter((o): o is string => Boolean(o));
  if (!parts.length) return undefined;
  return `${orderNumber} — préparateur : ${parts.join(' · ')}`.slice(0, 480);
}
