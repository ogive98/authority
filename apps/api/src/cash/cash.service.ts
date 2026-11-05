import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { AUDIT_ACTIONS } from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';
import type {
  CreateCloseDto,
  CreateCollectionDto,
  ListClosesQueryDto,
  ListCollectionsQueryDto,
} from './cash.dto';

/** Any variance needs approval until a company threshold is configured. */
const VARIANCE_TOLERANCE = new Prisma.Decimal(0);

const DEFAULT_TAKE = 50;

export type CashCollectionView = {
  id: string;
  number: string;
  driverId: string;
  driverName: string | null;
  amount: string;
  collectedAt: string;
  status: string;
};

export type CashCloseView = {
  id: string;
  number: string;
  cashierId: string;
  cashierName: string | null;
  expectedAmt: string;
  actualAmt: string;
  variance: string;
  closedAt: string;
  status: string;
};

export type CashPage<T> = { items: T[]; nextCursor: string | null };

function range(from?: string, to?: string): Prisma.DateTimeFilter | undefined {
  if (!from && !to) return undefined;
  return {
    ...(from ? { gte: new Date(from) } : {}),
    ...(to ? { lte: new Date(to) } : {}),
  };
}

@Injectable()
export class CashService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async listCollections(
    companyId: string,
    query: ListCollectionsQueryDto,
  ): Promise<CashPage<CashCollectionView>> {
    const take = query.take ?? DEFAULT_TAKE;
    const rows = await this.prisma.cshCollection.findMany({
      where: {
        companyId,
        ...(query.status ? { status: query.status } : {}),
        ...(query.driverId ? { driverId: query.driverId } : {}),
        ...(range(query.from, query.to)
          ? { collectedAt: range(query.from, query.to) }
          : {}),
      },
      orderBy: [{ collectedAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    const drivers = await this.driverNames(
      companyId,
      page.map((row) => row.driverId),
    );
    return {
      items: page.map((row) => ({
        id: row.id,
        number: row.number,
        driverId: row.driverId,
        driverName: drivers.get(row.driverId) ?? null,
        amount: row.amount.toString(),
        collectedAt: row.collectedAt.toISOString(),
        status: row.status,
      })),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async createCollection(
    companyId: string,
    userId: string,
    dto: CreateCollectionDto,
  ): Promise<CashCollectionView> {
    const driver = await this.prisma.hrEmployee.findFirst({
      where: { id: dto.driverId, companyId, deletedAt: null },
      select: { id: true, displayName: true },
    });
    if (!driver)
      throw new BadRequestException('Livreur introuvable dans cette société.');

    const row = await this.prisma.$transaction(
      async (tx) => {
        const created = await this.createNumberedCollection(tx, companyId, dto);
        await this.audit.append(tx, {
          companyId,
          actorUserId: userId,
          action: AUDIT_ACTIONS.cashCollectionCreate,
          entityType: 'cash_collection',
          entityId: created.id,
          afterJson: {
            number: created.number,
            driverId: created.driverId,
            amount: created.amount.toString(),
            collectedAt: created.collectedAt.toISOString(),
          },
        });
        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    return {
      id: row.id,
      number: row.number,
      driverId: row.driverId,
      driverName: driver.displayName,
      amount: row.amount.toString(),
      collectedAt: row.collectedAt.toISOString(),
      status: row.status,
    };
  }

  async confirmCollection(
    companyId: string,
    userId: string,
    id: string,
  ): Promise<CashCollectionView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.cshCollection.findFirst({
        where: { id, companyId },
      });
      if (!current) throw new NotFoundException('Encaissement introuvable.');
      if (current.status === 'CONFIRMED') return current;
      const updated = await tx.cshCollection.update({
        where: { id: current.id },
        data: { status: 'CONFIRMED' },
      });
      await this.audit.append(tx, {
        companyId,
        actorUserId: userId,
        action: AUDIT_ACTIONS.cashCollectionConfirm,
        entityType: 'cash_collection',
        entityId: updated.id,
        beforeJson: { status: current.status },
        afterJson: { status: updated.status },
      });
      return updated;
    });
    const drivers = await this.driverNames(companyId, [row.driverId]);
    return {
      id: row.id,
      number: row.number,
      driverId: row.driverId,
      driverName: drivers.get(row.driverId) ?? null,
      amount: row.amount.toString(),
      collectedAt: row.collectedAt.toISOString(),
      status: row.status,
    };
  }

  async listCloses(
    companyId: string,
    query: ListClosesQueryDto,
  ): Promise<CashPage<CashCloseView>> {
    const take = query.take ?? DEFAULT_TAKE;
    const rows = await this.prisma.cshClose.findMany({
      where: {
        companyId,
        ...(query.status ? { status: query.status } : {}),
        ...(range(query.from, query.to)
          ? { closedAt: range(query.from, query.to) }
          : {}),
      },
      orderBy: [{ closedAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    return {
      items: await this.toCloseViews(companyId, page),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async listVariances(
    companyId: string,
    query: ListClosesQueryDto,
  ): Promise<CashPage<CashCloseView>> {
    const take = query.take ?? DEFAULT_TAKE;
    const rows = await this.prisma.cshClose.findMany({
      where: {
        companyId,
        variance: { not: VARIANCE_TOLERANCE },
        ...(range(query.from, query.to)
          ? { closedAt: range(query.from, query.to) }
          : {}),
      },
      orderBy: [{ closedAt: 'desc' }, { id: 'desc' }],
      take: take + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > take;
    const page = hasMore ? rows.slice(0, take) : rows;
    return {
      items: await this.toCloseViews(companyId, page),
      nextCursor: hasMore ? (page[page.length - 1]?.id ?? null) : null,
    };
  }

  async createClose(
    companyId: string,
    userId: string,
    dto: CreateCloseDto,
  ): Promise<CashCloseView> {
    const expected = new Prisma.Decimal(dto.expectedAmt.toString());
    const actual = new Prisma.Decimal(dto.actualAmt.toString());
    const variance = actual.minus(expected);
    const status = variance.abs().lte(VARIANCE_TOLERANCE)
      ? 'CLOSED'
      : 'PENDING_APPROVAL';

    const row = await this.prisma.$transaction(
      async (tx) => {
        const created = await this.createNumberedClose(
          tx,
          companyId,
          userId,
          dto,
          expected,
          actual,
          variance,
          status,
        );
        await this.audit.append(tx, {
          companyId,
          actorUserId: userId,
          action: AUDIT_ACTIONS.cashCloseCreate,
          entityType: 'cash_close',
          entityId: created.id,
          afterJson: {
            number: created.number,
            expectedAmt: expected.toString(),
            actualAmt: actual.toString(),
            variance: variance.toString(),
            status,
          },
        });
        return created;
      },
      { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
    );
    const [view] = await this.toCloseViews(companyId, [row]);
    return view;
  }

  async approveClose(
    companyId: string,
    userId: string,
    id: string,
  ): Promise<CashCloseView> {
    const row = await this.prisma.$transaction(async (tx) => {
      const current = await tx.cshClose.findFirst({
        where: { id, companyId },
      });
      if (!current) throw new NotFoundException('Clôture introuvable.');
      if (current.status === 'APPROVED') return current;
      if (current.status !== 'PENDING_APPROVAL')
        throw new ConflictException(
          'Seul un écart en attente d’approbation peut être approuvé.',
        );
      const updated = await tx.cshClose.update({
        where: { id: current.id },
        data: { status: 'APPROVED' },
      });
      await this.audit.append(tx, {
        companyId,
        actorUserId: userId,
        action: AUDIT_ACTIONS.cashCloseApprove,
        entityType: 'cash_close',
        entityId: updated.id,
        beforeJson: { status: current.status },
        afterJson: {
          status: updated.status,
          variance: updated.variance.toString(),
        },
      });
      return updated;
    });
    const [view] = await this.toCloseViews(companyId, [row]);
    return view;
  }

  private async createNumberedCollection(
    tx: Prisma.TransactionClient,
    companyId: string,
    dto: CreateCollectionDto,
  ) {
    const year = (
      dto.collectedAt ? new Date(dto.collectedAt) : new Date()
    ).getFullYear();
    const count = await tx.cshCollection.count({
      where: {
        companyId,
        collectedAt: {
          gte: new Date(Date.UTC(year, 0, 1)),
          lt: new Date(Date.UTC(year + 1, 0, 1)),
        },
      },
    });
    return tx.cshCollection.create({
      data: {
        companyId,
        number: `ENC-${year}-${(count + 1).toString().padStart(4, '0')}`,
        driverId: dto.driverId,
        amount: new Prisma.Decimal(dto.amount.toString()),
        collectedAt: dto.collectedAt ? new Date(dto.collectedAt) : new Date(),
      },
    });
  }

  private async createNumberedClose(
    tx: Prisma.TransactionClient,
    companyId: string,
    userId: string,
    dto: CreateCloseDto,
    expected: Prisma.Decimal,
    actual: Prisma.Decimal,
    variance: Prisma.Decimal,
    status: string,
  ) {
    const closedAt = dto.closedAt ? new Date(dto.closedAt) : new Date();
    const year = closedAt.getFullYear();
    const count = await tx.cshClose.count({
      where: {
        companyId,
        closedAt: {
          gte: new Date(Date.UTC(year, 0, 1)),
          lt: new Date(Date.UTC(year + 1, 0, 1)),
        },
      },
    });
    return tx.cshClose.create({
      data: {
        companyId,
        number: `CLO-${year}-${(count + 1).toString().padStart(4, '0')}`,
        cashierId: userId,
        expectedAmt: expected,
        actualAmt: actual,
        variance,
        closedAt,
        status,
      },
    });
  }

  private async driverNames(
    companyId: string,
    ids: string[],
  ): Promise<Map<string, string>> {
    const unique = [...new Set(ids)];
    if (unique.length === 0) return new Map();
    const rows = await this.prisma.hrEmployee.findMany({
      where: { companyId, id: { in: unique } },
      select: { id: true, displayName: true },
    });
    return new Map(rows.map((row) => [row.id, row.displayName]));
  }

  private async toCloseViews(
    companyId: string,
    rows: Array<{
      id: string;
      number: string;
      cashierId: string;
      expectedAmt: Prisma.Decimal;
      actualAmt: Prisma.Decimal;
      variance: Prisma.Decimal;
      closedAt: Date;
      status: string;
    }>,
  ): Promise<CashCloseView[]> {
    const cashierIds = [...new Set(rows.map((row) => row.cashierId))];
    const cashiers = cashierIds.length
      ? await this.prisma.iamUser.findMany({
          where: {
            id: { in: cashierIds },
            assignments: { some: { companyId, deletedAt: null } },
          },
          select: { id: true, displayName: true },
        })
      : [];
    const names = new Map(cashiers.map((row) => [row.id, row.displayName]));
    return rows.map((row) => ({
      id: row.id,
      number: row.number,
      cashierId: row.cashierId,
      cashierName: names.get(row.cashierId) ?? null,
      expectedAmt: row.expectedAmt.toString(),
      actualAmt: row.actualAmt.toString(),
      variance: row.variance.toString(),
      closedAt: row.closedAt.toISOString(),
      status: row.status,
    }));
  }
}
