import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  HrPpeCategory,
  HrPpeIssueStatus,
  Prisma,
  type HrPpeIssue,
  type HrPpeItem,
} from '@prisma/client';
import { AccountingException } from '../accounting/accounting.exception';
import {
  ACCOUNTING_ERROR_CODES,
  DEFAULT_GL_CODES,
} from '../accounting/accounting.constants';
import { AccountingGlMappingResolver } from '../accounting/accounting-gl-mapping.resolver';
import { AccountingService } from '../accounting/accounting.service';
import { OutboxService } from '../audit/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreatePpeIssueDto,
  CreatePpeItemDto,
  LosePpeIssueDto,
  PatchPpeItemDto,
  ReceivePpeStockDto,
  ReturnPpeIssueDto,
} from './hr.dto';
import { HR_ERROR_CODES, HR_EVENT_TYPES } from './hr.constants';
import { HrException } from './hr.exception';
import { HrPpeDischargePdfService } from './hr-ppe-discharge-pdf.service';

export type HrPpeItemDto = {
  id: string;
  code: string;
  name: string;
  category: string;
  size: string | null;
  unit: string;
  onHand: string;
  minQty: string;
  unitCost: string | null;
  lowStock: boolean;
  active: boolean;
  createdAt: string;
};

export type HrPpeIssueDto = {
  id: string;
  employeeId: string;
  employeeName: string;
  employeeMatricule: string;
  itemId: string;
  itemCode: string;
  itemName: string;
  itemSize: string | null;
  unit: string;
  quantity: string;
  issuedAt: string;
  condition: string;
  status: string;
  returnedAt: string | null;
  returnCondition: string | null;
  acknowledgedAt: string | null;
  acknowledgedByName: string | null;
  dischargeDocumentId: string | null;
  unitCost: string | null;
  amount: string | null;
  glEntryId: string | null;
  glEntryNumber: string | null;
  glSkipReason: string | null;
  notes: string | null;
  createdAt: string;
};

type IssueWithRelations = Prisma.HrPpeIssueGetPayload<{
  include: {
    employee: { select: { displayName: true; matricule: true } };
    item: { select: { code: true; name: true; size: true; unit: true } };
  };
}>;

@Injectable()
export class HrPpeService {
  private readonly logger = new Logger(HrPpeService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly accounting: AccountingService,
    private readonly glMapping: AccountingGlMappingResolver,
    private readonly dischargePdf: HrPpeDischargePdfService,
  ) {}

  async listItems(
    companyId: string,
    opts: { q?: string; activeOnly?: boolean; lowStock?: boolean } = {},
  ): Promise<{ items: HrPpeItemDto[] }> {
    const q = opts.q?.trim();
    const rows = await this.prisma.hrPpeItem.findMany({
      where: {
        companyId,
        deletedAt: null,
        ...(opts.activeOnly ? { active: true } : {}),
        ...(q
          ? {
              OR: [
                { code: { contains: q, mode: 'insensitive' } },
                { name: { contains: q, mode: 'insensitive' } },
              ],
            }
          : {}),
      },
      orderBy: [{ name: 'asc' }, { code: 'asc' }],
    });
    const items = rows.map(serializeItem);
    return {
      items: opts.lowStock ? items.filter((item) => item.lowStock) : items,
    };
  }

  async createItem(
    companyId: string,
    actorUserId: string,
    dto: CreatePpeItemDto,
  ): Promise<HrPpeItemDto> {
    const code = normalizeCode(dto.code);
    const name = dto.name.trim();
    if (!code || !name) {
      throw new HrException(
        HR_ERROR_CODES.PPE_ITEM_NOT_FOUND,
        'PPE item code and name are required.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const duplicate = await this.prisma.hrPpeItem.findFirst({
      where: { companyId, code, deletedAt: null },
    });
    if (duplicate) {
      throw new HrException(
        HR_ERROR_CODES.PPE_ITEM_CODE_EXISTS,
        'PPE item code already exists for this company.',
        HttpStatus.CONFLICT,
      );
    }

    const onHand = decimal(dto.onHand ?? 0);
    const minQty = decimal(dto.minQty ?? 0);
    const unitCost = dto.unitCost === undefined ? null : decimal(dto.unitCost);

    const created = await this.prisma.$transaction(async (tx) => {
      const row = await tx.hrPpeItem.create({
        data: {
          companyId,
          code,
          name,
          category: dto.category ?? HrPpeCategory.OTHER,
          size: dto.size?.trim() || null,
          unit: dto.unit?.trim() || 'UNITE',
          onHand,
          minQty,
          unitCost,
        },
      });
      if (onHand.gt(0)) {
        await tx.hrPpeReceipt.create({
          data: {
            companyId,
            itemId: row.id,
            quantity: onHand,
            receivedAt: new Date(),
            reference: 'Stock initial',
            createdByUserId: actorUserId,
          },
        });
      }
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_ppe_item',
        aggregateId: row.id,
        eventType: HR_EVENT_TYPES.PPE_ITEM_CREATED,
        payloadJson: {
          itemId: row.id,
          code: row.code,
          name: row.name,
          onHand: row.onHand.toFixed(3),
        },
      });
      return row;
    });
    return serializeItem(created);
  }

  async patchItem(
    companyId: string,
    id: string,
    dto: PatchPpeItemDto,
  ): Promise<HrPpeItemDto> {
    await this.findItem(companyId, id);
    const data: Prisma.HrPpeItemUpdateInput = { version: { increment: 1 } };
    if (dto.name !== undefined) data.name = dto.name.trim();
    if (dto.category !== undefined) data.category = dto.category;
    if (dto.size !== undefined) data.size = dto.size.trim() || null;
    if (dto.unit !== undefined) data.unit = dto.unit.trim() || 'UNITE';
    if (dto.minQty !== undefined) data.minQty = decimal(dto.minQty);
    if (dto.unitCost !== undefined) data.unitCost = decimal(dto.unitCost);
    if (dto.active !== undefined) data.active = dto.active;

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.hrPpeItem.update({ where: { id }, data });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_ppe_item',
        aggregateId: row.id,
        eventType: HR_EVENT_TYPES.PPE_ITEM_UPDATED,
        payloadJson: { itemId: row.id, code: row.code, active: row.active },
      });
      return row;
    });
    return serializeItem(updated);
  }

  async receiveStock(
    companyId: string,
    actorUserId: string,
    itemId: string,
    dto: ReceivePpeStockDto,
  ): Promise<HrPpeItemDto> {
    const item = await this.findItem(companyId, itemId);
    const qty = decimal(dto.quantity);
    if (qty.lte(0)) {
      throw new HrException(
        HR_ERROR_CODES.PPE_INVALID_QTY,
        'Quantity must be positive.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const receipt = await tx.hrPpeReceipt.create({
        data: {
          companyId,
          itemId: item.id,
          quantity: qty,
          receivedAt: new Date(dto.receivedAt),
          reference: dto.reference?.trim() || null,
          notes: dto.notes?.trim() || null,
          createdByUserId: actorUserId,
        },
      });
      const row = await tx.hrPpeItem.update({
        where: { id: item.id },
        data: { onHand: { increment: qty }, version: { increment: 1 } },
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_ppe_item',
        aggregateId: row.id,
        eventType: HR_EVENT_TYPES.PPE_RECEIPT_CREATED,
        payloadJson: {
          itemId: row.id,
          receiptId: receipt.id,
          quantity: qty.toFixed(3),
          onHand: row.onHand.toFixed(3),
        },
      });
      return row;
    });
    return serializeItem(updated);
  }

  async listIssues(
    companyId: string,
    opts: {
      employeeId?: string;
      itemId?: string;
      status?: HrPpeIssueStatus;
      q?: string;
      limit?: number;
    } = {},
  ): Promise<{ items: HrPpeIssueDto[] }> {
    const q = opts.q?.trim();
    const limit = Math.min(Math.max(opts.limit ?? 100, 1), 200);
    const rows = await this.prisma.hrPpeIssue.findMany({
      where: {
        companyId,
        deletedAt: null,
        ...(opts.employeeId ? { employeeId: opts.employeeId } : {}),
        ...(opts.itemId ? { itemId: opts.itemId } : {}),
        ...(opts.status ? { status: opts.status } : {}),
        ...(q
          ? {
              OR: [
                { item: { code: { contains: q, mode: 'insensitive' } } },
                { item: { name: { contains: q, mode: 'insensitive' } } },
                {
                  employee: { displayName: { contains: q, mode: 'insensitive' } },
                },
                {
                  employee: { matricule: { contains: q, mode: 'insensitive' } },
                },
              ],
            }
          : {}),
      },
      include: {
        employee: { select: { displayName: true, matricule: true } },
        item: { select: { code: true, name: true, size: true, unit: true } },
      },
      orderBy: [{ issuedAt: 'desc' }, { createdAt: 'desc' }],
      take: limit,
    });
    return { items: rows.map(serializeIssue) };
  }

  async createIssue(
    companyId: string,
    actorUserId: string,
    dto: CreatePpeIssueDto,
  ): Promise<HrPpeIssueDto> {
    const qty = decimal(dto.quantity);
    if (qty.lte(0)) {
      throw new HrException(
        HR_ERROR_CODES.PPE_INVALID_QTY,
        'Quantity must be positive.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const issuedAt = new Date(dto.issuedAt);
    if (Number.isNaN(issuedAt.getTime())) {
      throw new HrException(
        HR_ERROR_CODES.INVALID_DATES,
        'Invalid issue date.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const employee = await this.prisma.hrEmployee.findFirst({
      where: { id: dto.employeeId, companyId, deletedAt: null },
      select: {
        id: true,
        matricule: true,
        displayName: true,
        status: true,
      },
    });
    if (!employee) {
      throw new HrException(
        HR_ERROR_CODES.EMPLOYEE_NOT_FOUND,
        'Employee not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (employee.status !== 'ACTIVE') {
      throw new HrException(
        HR_ERROR_CODES.PPE_EMPLOYEE_INACTIVE,
        'Only ACTIVE employees can receive equipment.',
        HttpStatus.CONFLICT,
      );
    }

    const item = await this.findItem(companyId, dto.itemId);
    if (!item.active) {
      throw new HrException(
        HR_ERROR_CODES.PPE_ITEM_NOT_FOUND,
        'PPE item is inactive.',
        HttpStatus.CONFLICT,
      );
    }

    const unitCost = item.unitCost;
    const amount =
      unitCost && unitCost.gt(0) ? round3(qty.mul(unitCost).toNumber()) : null;
    const entryDate = issuedAt.toISOString().slice(0, 10);

    const created = await this.prisma.$transaction(async (tx) => {
      const stock = await tx.hrPpeItem.updateMany({
        where: {
          id: item.id,
          companyId,
          deletedAt: null,
          active: true,
          onHand: { gte: qty },
        },
        data: { onHand: { decrement: qty }, version: { increment: 1 } },
      });
      if (stock.count === 0) {
        throw new HrException(
          HR_ERROR_CODES.PPE_STOCK_INSUFFICIENT,
          'Not enough PPE stock for this issue.',
          HttpStatus.CONFLICT,
        );
      }

      const row = await tx.hrPpeIssue.create({
        data: {
          companyId,
          employeeId: employee.id,
          itemId: item.id,
          quantity: qty,
          issuedAt,
          condition: dto.condition ?? 'NEW',
          status: HrPpeIssueStatus.ISSUED,
          unitCost,
          glSkipReason:
            !unitCost || unitCost.lte(0)
              ? 'Coût unitaire non renseigné — sortie non valorisée.'
              : null,
          notes: dto.notes?.trim() || null,
          createdByUserId: actorUserId,
        },
      });

      let glEntryId: string | null = null;
      let glEntryNumber: string | null = null;
      if (amount && unitCost) {
        const posted = await this.postGl(
          tx,
          companyId,
          {
            sourceId: row.id,
            entryDate,
            amount,
            description: truncate(
              `EPI ${item.code} — ${employee.matricule} ${employee.displayName}`,
              500,
            ),
            debitCodeKey: 'expense',
            creditCodeKey: 'stock',
          },
        );
        glEntryId = posted.entryId;
        glEntryNumber = posted.number;
      }

      const updated = await tx.hrPpeIssue.update({
        where: { id: row.id },
        data: {
          glEntryId,
          glEntryNumber,
          glSkipReason: glEntryId
            ? null
            : (!unitCost || unitCost.lte(0)
                ? 'Coût unitaire non renseigné — sortie non valorisée.'
                : null),
          version: { increment: 1 },
        },
        include: {
          employee: { select: { displayName: true, matricule: true } },
          item: { select: { code: true, name: true, size: true, unit: true } },
        },
      });

      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_ppe_issue',
        aggregateId: row.id,
        eventType: HR_EVENT_TYPES.PPE_ISSUED,
        payloadJson: {
          issueId: row.id,
          employeeId: employee.id,
          itemId: item.id,
          quantity: qty.toFixed(3),
          amount: amount?.toFixed(3) ?? null,
          glEntryId,
          glEntryNumber,
        },
      });
      return updated;
    });

    return serializeIssue(created);
  }

  async returnIssue(
    companyId: string,
    actorUserId: string,
    id: string,
    dto: ReturnPpeIssueDto,
  ): Promise<HrPpeIssueDto> {
    const issue = await this.findIssue(companyId, id);
    if (issue.status !== HrPpeIssueStatus.ISSUED) {
      throw new HrException(
        HR_ERROR_CODES.PPE_ISSUE_INVALID_STATUS,
        'Only ISSUED equipment can be returned.',
        HttpStatus.CONFLICT,
      );
    }
    const returnedAt = new Date(dto.returnedAt);
    if (Number.isNaN(returnedAt.getTime())) {
      throw new HrException(
        HR_ERROR_CODES.INVALID_DATES,
        'Invalid return date.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const entryDate = returnedAt.toISOString().slice(0, 10);

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.hrPpeItem.update({
        where: { id: issue.itemId },
        data: {
          onHand: { increment: issue.quantity },
          version: { increment: 1 },
        },
      });

      if (issue.glEntryId && issue.unitCost && issue.unitCost.gt(0)) {
        const amount = round3(
          issue.quantity.mul(issue.unitCost).toNumber(),
        );
        if (amount > 0) {
          await this.postGl(tx, companyId, {
            sourceId: issue.id,
            sourceType: 'hr_ppe_return',
            entryDate,
            amount,
            description: truncate(
              `Retour EPI ${issue.item.code} — ${issue.employee.matricule}`,
              500,
            ),
            debitCodeKey: 'stock',
            creditCodeKey: 'expense',
          });
        }
      }

      const row = await tx.hrPpeIssue.update({
        where: { id: issue.id },
        data: {
          status: HrPpeIssueStatus.RETURNED,
          returnedAt,
          returnCondition: dto.condition ?? 'GOOD',
          notes: dto.notes?.trim() || issue.notes,
          version: { increment: 1 },
        },
        include: {
          employee: { select: { displayName: true, matricule: true } },
          item: { select: { code: true, name: true, size: true, unit: true } },
        },
      });

      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_ppe_issue',
        aggregateId: row.id,
        eventType: HR_EVENT_TYPES.PPE_RETURNED,
        payloadJson: {
          issueId: row.id,
          employeeId: row.employeeId,
          itemId: row.itemId,
          returnedAt: entryDate,
          createdByUserId: actorUserId,
        },
      });
      return row;
    });

    return serializeIssue(updated);
  }

  async markLost(
    companyId: string,
    actorUserId: string,
    id: string,
    dto: LosePpeIssueDto,
  ): Promise<HrPpeIssueDto> {
    const issue = await this.findIssue(companyId, id);
    if (issue.status !== HrPpeIssueStatus.ISSUED) {
      throw new HrException(
        HR_ERROR_CODES.PPE_ISSUE_INVALID_STATUS,
        'Only ISSUED equipment can be marked as lost.',
        HttpStatus.CONFLICT,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const row = await tx.hrPpeIssue.update({
        where: { id: issue.id },
        data: {
          status: HrPpeIssueStatus.LOST,
          notes: dto.notes?.trim() || issue.notes,
          version: { increment: 1 },
        },
        include: {
          employee: { select: { displayName: true, matricule: true } },
          item: { select: { code: true, name: true, size: true, unit: true } },
        },
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'hr_ppe_issue',
        aggregateId: row.id,
        eventType: HR_EVENT_TYPES.PPE_LOST,
        payloadJson: {
          issueId: row.id,
          employeeId: row.employeeId,
          itemId: row.itemId,
          createdByUserId: actorUserId,
        },
      });
      return row;
    });

    return serializeIssue(updated);
  }

  /**
   * Portal acknowledgement — own issue only. Archives the discharge PDF in the
   * employee dossier; PDF failure never blocks the acknowledgement.
   */
  async acknowledgeForEmployee(
    companyId: string,
    employeeId: string,
    issueId: string,
    actorUserId: string,
    acknowledgedByName?: string,
  ): Promise<HrPpeIssueDto> {
    const issue = await this.prisma.hrPpeIssue.findFirst({
      where: { id: issueId, companyId, employeeId, deletedAt: null },
      include: {
        employee: { select: { displayName: true, matricule: true } },
        item: { select: { code: true, name: true, size: true, unit: true } },
      },
    });
    if (!issue) {
      throw new HrException(
        HR_ERROR_CODES.PPE_ISSUE_NOT_FOUND,
        'PPE issue not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (issue.status === HrPpeIssueStatus.LOST) {
      throw new HrException(
        HR_ERROR_CODES.PPE_ISSUE_INVALID_STATUS,
        'Lost equipment cannot be acknowledged.',
        HttpStatus.CONFLICT,
      );
    }

    let row = issue;
    if (!issue.acknowledgedAt) {
      row = await this.prisma.$transaction(async (tx) => {
        const updated = await tx.hrPpeIssue.update({
          where: { id: issue.id },
          data: {
            acknowledgedAt: new Date(),
            acknowledgedByName:
              acknowledgedByName?.trim() || issue.employee.displayName,
            version: { increment: 1 },
          },
          include: {
            employee: { select: { displayName: true, matricule: true } },
            item: {
              select: { code: true, name: true, size: true, unit: true },
            },
          },
        });
        await this.outbox.enqueue(tx, {
          companyId,
          aggregateType: 'hr_ppe_issue',
          aggregateId: updated.id,
          eventType: HR_EVENT_TYPES.PPE_ACKNOWLEDGED,
          payloadJson: {
            issueId: updated.id,
            employeeId: updated.employeeId,
            acknowledgedByName: updated.acknowledgedByName,
          },
        });
        return updated;
      });
    }

    if (!row.dischargeDocumentId) {
      try {
        const pdf = await this.dischargePdf.generateAndPersist(
          companyId,
          actorUserId,
          row.id,
        );
        row = { ...row, dischargeDocumentId: pdf.documentId };
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        this.logger.warn(`ppe discharge pdf failed for ${row.id}: ${msg}`);
      }
    }

    return serializeIssue(row);
  }

  /** HR regenerate/download — propagates PDF errors. */
  async ensureDischarge(
    companyId: string,
    actorUserId: string,
    issueId: string,
  ): Promise<{ buffer: Buffer; documentId: string; filename: string }> {
    const issue = await this.findIssue(companyId, issueId);
    return this.dischargePdf.generateAndPersist(
      companyId,
      actorUserId,
      issue.id,
    );
  }

  /** Portal download — ownership enforced before rendering. */
  async ensureDischargeForEmployee(
    companyId: string,
    employeeId: string,
    issueId: string,
    actorUserId: string,
  ): Promise<{ buffer: Buffer; documentId: string; filename: string }> {
    const issue = await this.prisma.hrPpeIssue.findFirst({
      where: { id: issueId, companyId, employeeId, deletedAt: null },
      select: { id: true },
    });
    if (!issue) {
      throw new HrException(
        HR_ERROR_CODES.PPE_ISSUE_NOT_FOUND,
        'PPE issue not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return this.dischargePdf.generateAndPersist(
      companyId,
      actorUserId,
      issue.id,
    );
  }

  async getIssue(companyId: string, id: string): Promise<HrPpeIssueDto> {
    const issue = await this.prisma.hrPpeIssue.findFirst({
      where: { id, companyId, deletedAt: null },
      include: {
        employee: { select: { displayName: true, matricule: true } },
        item: { select: { code: true, name: true, size: true, unit: true } },
      },
    });
    if (!issue) {
      throw new HrException(
        HR_ERROR_CODES.PPE_ISSUE_NOT_FOUND,
        'PPE issue not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return serializeIssue(issue);
  }

  /**
   * One balanced OD entry per issue (or return). Amounts frozen; no invented cost.
   */
  private async postGl(
    tx: Prisma.TransactionClient,
    companyId: string,
    input: {
      sourceId: string;
      sourceType?: string;
      entryDate: string;
      amount: number;
      description: string;
      debitCodeKey: 'expense' | 'stock';
      creditCodeKey: 'expense' | 'stock';
    },
  ): Promise<{ entryId: string; number: string }> {
    const map = await this.glMapping.resolve(companyId);
    const debitCode =
      input.debitCodeKey === 'stock' ? map.ppeStock : map.ppeExpense;
    const creditCode =
      input.creditCodeKey === 'stock' ? map.ppeStock : map.ppeExpense;

    const [debit, credit] = await Promise.all([
      tx.accAccount.findFirst({
        where: { companyId, code: debitCode, deletedAt: null, active: true },
      }),
      tx.accAccount.findFirst({
        where: { companyId, code: creditCode, deletedAt: null, active: true },
      }),
    ]);
    if (!debit || !credit) {
      throw new AccountingException(
        ACCOUNTING_ERROR_CODES.ACCOUNT_NOT_FOUND,
        `Compte EPI introuvable (${!debit ? debitCode : creditCode}). Vérifiez le plan comptable.`,
        HttpStatus.CONFLICT,
      );
    }

    const journal = await tx.accJournal.findFirst({
      where: {
        companyId,
        code: DEFAULT_GL_CODES.miscJournal,
        active: true,
        deletedAt: null,
      },
    });
    if (!journal) {
      throw new AccountingException(
        ACCOUNTING_ERROR_CODES.JOURNAL_NOT_FOUND,
        'Journal des opérations diverses (OD) introuvable.',
        HttpStatus.CONFLICT,
      );
    }

    const date = new Date(input.entryDate);
    const period = await tx.accFiscalPeriod.findFirst({
      where: {
        companyId,
        deletedAt: null,
        startDate: { lte: date },
        endDate: { gte: date },
      },
      orderBy: { startDate: 'desc' },
    });
    if (!period) {
      throw new AccountingException(
        ACCOUNTING_ERROR_CODES.PERIOD_NOT_FOUND,
        'Aucune période comptable ouverte pour la date de remise.',
        HttpStatus.CONFLICT,
      );
    }

    const entry = await this.accounting.createEntry(
      companyId,
      {
        journalId: journal.id,
        periodId: period.id,
        entryDate: input.entryDate,
        description: input.description,
        sourceType: input.sourceType ?? 'hr_ppe_issue',
        sourceId: input.sourceId,
        lines: [
          {
            accountId: debit.id,
            debit: input.amount,
            credit: 0,
            lineNo: 1,
            memo: input.description,
          },
          {
            accountId: credit.id,
            debit: 0,
            credit: input.amount,
            lineNo: 2,
            memo: input.description,
          },
        ],
      },
      tx,
    );
    const posted = await this.accounting.postEntry(companyId, entry.id, tx);
    return { entryId: posted.id, number: posted.number };
  }

  private async findItem(companyId: string, id: string): Promise<HrPpeItem> {
    const item = await this.prisma.hrPpeItem.findFirst({
      where: { id, companyId, deletedAt: null },
    });
    if (!item) {
      throw new HrException(
        HR_ERROR_CODES.PPE_ITEM_NOT_FOUND,
        'PPE item not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return item;
  }

  private async findIssue(
    companyId: string,
    id: string,
  ): Promise<
    HrPpeIssue & {
      item: { code: string };
      employee: { matricule: string };
    }
  > {
    const issue = await this.prisma.hrPpeIssue.findFirst({
      where: { id, companyId, deletedAt: null },
      include: {
        item: { select: { code: true } },
        employee: { select: { matricule: true } },
      },
    });
    if (!issue) {
      throw new HrException(
        HR_ERROR_CODES.PPE_ISSUE_NOT_FOUND,
        'PPE issue not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return issue;
  }
}

function decimal(value: number | string | Prisma.Decimal): Prisma.Decimal {
  if (value instanceof Prisma.Decimal) return value;
  return new Prisma.Decimal(
    typeof value === 'number' ? value.toFixed(3) : String(value),
  );
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function normalizeCode(raw: string): string {
  return raw.trim().toUpperCase();
}

function truncate(value: string, max: number): string {
  return value.length > max ? value.slice(0, max - 1) + '…' : value;
}

function serializeItem(row: HrPpeItem): HrPpeItemDto {
  return {
    id: row.id,
    code: row.code,
    name: row.name,
    category: row.category,
    size: row.size,
    unit: row.unit,
    onHand: row.onHand.toFixed(3),
    minQty: row.minQty.toFixed(3),
    unitCost: row.unitCost ? row.unitCost.toFixed(3) : null,
    lowStock: row.onHand.lte(row.minQty),
    active: row.active,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeIssue(row: IssueWithRelations): HrPpeIssueDto {
  return {
    id: row.id,
    employeeId: row.employeeId,
    employeeName: row.employee.displayName,
    employeeMatricule: row.employee.matricule,
    itemId: row.itemId,
    itemCode: row.item.code,
    itemName: row.item.name,
    itemSize: row.item.size,
    unit: row.item.unit,
    quantity: row.quantity.toFixed(3),
    issuedAt: row.issuedAt.toISOString().slice(0, 10),
    condition: row.condition,
    status: row.status,
    returnedAt: row.returnedAt?.toISOString().slice(0, 10) ?? null,
    returnCondition: row.returnCondition,
    acknowledgedAt: row.acknowledgedAt?.toISOString() ?? null,
    acknowledgedByName: row.acknowledgedByName,
    dischargeDocumentId: row.dischargeDocumentId,
    unitCost: row.unitCost ? row.unitCost.toFixed(3) : null,
    amount:
      row.unitCost && row.unitCost.gt(0)
        ? round3(row.quantity.mul(row.unitCost).toNumber()).toFixed(3)
        : null,
    glEntryId: row.glEntryId,
    glEntryNumber: row.glEntryNumber,
    glSkipReason: row.glSkipReason,
    notes: row.notes,
    createdAt: row.createdAt.toISOString(),
  };
}
