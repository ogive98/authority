import { HttpStatus, Injectable } from '@nestjs/common';
import {
  DlvCrateSheet,
  DlvCrateSheetStatus,
  DlvRoundStatus,
  Prisma,
} from '@prisma/client';
import { OutboxService } from '../audit/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  DELIVERY_ERROR_CODES,
  DELIVERY_EVENT_TYPES,
} from './delivery.constants';
import { DeliveryException } from './delivery.exception';
import type {
  CreateCrateClientEntryDto,
  PatchCrateSheetDto,
  UpsertCrateSheetDto,
} from './delivery-crates.dto';

export type CrateSheetDto = {
  id: string;
  date: string;
  employeeId: string;
  employeeName: string;
  employeeMatricule: string;
  roundId: string | null;
  roundLabel: string | null;
  status: DlvCrateSheetStatus;
  smallDeposited: number;
  smallLoaded: number;
  largeDeposited: number;
  largeLoaded: number;
  referenceDate: string | null;
  smallRefDeposited: number;
  largeRefDeposited: number;
  smallRefLoaded: number;
  largeRefLoaded: number;
  variance: {
    smallDeposited: number;
    largeDeposited: number;
    smallLoaded: number;
    largeLoaded: number;
  };
  notes: string | null;
  validatedAt: string | null;
  validatedByUserId: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type CrateBoardDriverDto = {
  employeeId: string | null;
  employeeName: string;
  employeeMatricule: string | null;
  roundId: string | null;
  roundLabel: string;
  roundStatus: DlvRoundStatus | null;
  sheet: CrateSheetDto | null;
  previous: {
    date: string;
    smallLoaded: number;
    largeLoaded: number;
    smallDeposited: number;
    largeDeposited: number;
  } | null;
};

export type CrateBoardDto = {
  date: string;
  drivers: CrateBoardDriverDto[];
  employees: Array<{ id: string; matricule: string; displayName: string }>;
  summary: {
    driversExpected: number;
    driversCovered: number;
    driversPending: number;
    sheetsDraft: number;
    sheetsValidated: number;
    smallDeposited: number;
    largeDeposited: number;
    smallLoaded: number;
    largeLoaded: number;
    varianceSheets: number;
  };
};

export type CrateMetricsDto = {
  generatedAt: string;
  days: number;
  today: {
    date: string;
    sheets: number;
    validated: number;
    driversExpected: number;
    driversCovered: number;
    driversPending: number;
    smallDeposited: number;
    largeDeposited: number;
    smallLoaded: number;
    largeLoaded: number;
    varianceSheets: number;
  };
  totals: {
    sheets: number;
    smallDeposited: number;
    largeDeposited: number;
    smallLoaded: number;
    largeLoaded: number;
    varianceSheets: number;
  };
  series: Array<{
    date: string;
    sheets: number;
    smallDeposited: number;
    largeDeposited: number;
    smallLoaded: number;
    largeLoaded: number;
    varianceSheets: number;
  }>;
  topDrivers: Array<{
    employeeId: string;
    employeeName: string;
    employeeMatricule: string;
    sheets: number;
    smallLoaded: number;
    largeLoaded: number;
    smallDeposited: number;
    largeDeposited: number;
    varianceSheets: number;
  }>;
  anomalies: Array<{
    id: string;
    date: string;
    employeeName: string;
    smallVariance: number;
    largeVariance: number;
  }>;
};

export type CrateClientBalanceDto = {
  customerId: string;
  customerCode: string | null;
  customerName: string;
  smallBalance: number;
  largeBalance: number;
  lastEntryDate: string | null;
};

export type CrateClientEntryDto = {
  id: string;
  date: string;
  customerId: string;
  smallDelivered: number;
  smallReturned: number;
  largeDelivered: number;
  largeReturned: number;
  notes: string | null;
  createdAt: string;
};

const MS_PER_DAY = 86_400_000;

function isoDay(value: Date | string): string {
  if (typeof value === 'string') return value.slice(0, 10);
  return value.toISOString().slice(0, 10);
}

function dayDate(iso: string): Date {
  return new Date(`${iso.slice(0, 10)}T00:00:00.000Z`);
}

function addDays(day: Date, delta: number): Date {
  return new Date(day.getTime() + delta * MS_PER_DAY);
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function sheetDto(row: DlvCrateSheet): CrateSheetDto {
  return {
    id: row.id,
    date: isoDay(row.date),
    employeeId: row.employeeId,
    employeeName: row.employeeName,
    employeeMatricule: row.employeeMatricule,
    roundId: row.roundId,
    roundLabel: row.roundLabel,
    status: row.status,
    smallDeposited: row.smallDeposited,
    smallLoaded: row.smallLoaded,
    largeDeposited: row.largeDeposited,
    largeLoaded: row.largeLoaded,
    referenceDate: row.referenceDate ? isoDay(row.referenceDate) : null,
    smallRefDeposited: row.smallRefDeposited,
    largeRefDeposited: row.largeRefDeposited,
    smallRefLoaded: row.smallRefLoaded,
    largeRefLoaded: row.largeRefLoaded,
    variance: {
      smallDeposited: row.smallDeposited - row.smallRefDeposited,
      largeDeposited: row.largeDeposited - row.largeRefDeposited,
      smallLoaded: row.smallLoaded - row.smallRefLoaded,
      largeLoaded: row.largeLoaded - row.largeRefLoaded,
    },
    notes: row.notes,
    validatedAt: row.validatedAt ? row.validatedAt.toISOString() : null,
    validatedByUserId: row.validatedByUserId,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

@Injectable()
export class DeliveryCratesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
  ) {}

  async board(companyId: string, opts: { date?: string } = {}) {
    const iso = opts.date?.trim() ? isoDay(opts.date) : todayIso();
    const day = dayDate(iso);

    const [rounds, employees, sheets] = await Promise.all([
      this.prisma.dlvRound.findMany({
        where: { companyId, deletedAt: null, date: day },
        orderBy: [{ driverLabel: 'asc' }],
      }),
      this.prisma.hrEmployee.findMany({
        where: { companyId, deletedAt: null, status: 'ACTIVE' },
        orderBy: [{ displayName: 'asc' }],
        take: 500,
        select: {
          id: true,
          matricule: true,
          displayName: true,
        },
      }),
      this.prisma.dlvCrateSheet.findMany({
        where: { companyId, deletedAt: null, date: day },
      }),
    ]);

    const sheetByEmployee = new Map(sheets.map((s) => [s.employeeId, s]));
    const employeeByLabel = new Map(
      employees.map((e) => [e.displayName.trim().toLowerCase(), e]),
    );
    const usedEmployees = new Set<string>();
    const drivers: CrateBoardDriverDto[] = [];

    for (const round of rounds) {
      const employee =
        employeeByLabel.get(round.driverLabel.trim().toLowerCase()) ?? null;
      if (employee) usedEmployees.add(employee.id);
      const existingSheet = employee
        ? sheetByEmployee.get(employee.id)
        : undefined;
      drivers.push({
        employeeId: employee?.id ?? null,
        employeeName: employee?.displayName ?? round.driverLabel,
        employeeMatricule: employee?.matricule ?? null,
        roundId: round.id,
        roundLabel: `${isoDay(round.date)} · ${round.driverLabel}`,
        roundStatus: round.status,
        sheet: existingSheet ? sheetDto(existingSheet) : null,
        previous: null,
      });
    }

    for (const sheet of sheets) {
      if (usedEmployees.has(sheet.employeeId)) continue;
      drivers.push({
        employeeId: sheet.employeeId,
        employeeName: sheet.employeeName,
        employeeMatricule: sheet.employeeMatricule,
        roundId: sheet.roundId,
        roundLabel: sheet.roundLabel ?? 'Hors tournée',
        roundStatus: null,
        sheet: sheetDto(sheet),
        previous: null,
      });
      usedEmployees.add(sheet.employeeId);
    }

    const pendingIds = drivers
      .filter((d) => d.employeeId && !d.sheet)
      .map((d) => d.employeeId as string);
    if (pendingIds.length > 0) {
      const previousSheets = await this.prisma.dlvCrateSheet.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: DlvCrateSheetStatus.VALIDATED,
          employeeId: { in: pendingIds },
          date: { lt: day },
        },
        orderBy: [{ date: 'desc' }],
        take: 2000,
      });
      const previousByEmployee = new Map<string, DlvCrateSheet>();
      for (const row of previousSheets) {
        if (!previousByEmployee.has(row.employeeId)) {
          previousByEmployee.set(row.employeeId, row);
        }
      }
      for (const driver of drivers) {
        if (!driver.employeeId || driver.sheet) continue;
        const previous = previousByEmployee.get(driver.employeeId);
        if (!previous) continue;
        driver.previous = {
          date: isoDay(previous.date),
          smallLoaded: previous.smallLoaded,
          largeLoaded: previous.largeLoaded,
          smallDeposited: previous.smallDeposited,
          largeDeposited: previous.largeDeposited,
        };
      }
    }

    const todaySheets = sheets;
    const summary = {
      driversExpected: drivers.filter((d) => d.roundId !== null).length,
      driversCovered: new Set(todaySheets.map((s) => s.employeeId)).size,
      driversPending: 0,
      sheetsDraft: todaySheets.filter(
        (s) => s.status === DlvCrateSheetStatus.DRAFT,
      ).length,
      sheetsValidated: todaySheets.filter(
        (s) => s.status === DlvCrateSheetStatus.VALIDATED,
      ).length,
      smallDeposited: todaySheets.reduce((n, s) => n + s.smallDeposited, 0),
      largeDeposited: todaySheets.reduce((n, s) => n + s.largeDeposited, 0),
      smallLoaded: todaySheets.reduce((n, s) => n + s.smallLoaded, 0),
      largeLoaded: todaySheets.reduce((n, s) => n + s.largeLoaded, 0),
      varianceSheets: todaySheets.filter(
        (s) =>
          s.smallDeposited !== s.smallRefDeposited ||
          s.largeDeposited !== s.largeRefDeposited ||
          s.smallLoaded !== s.smallRefLoaded ||
          s.largeLoaded !== s.largeRefLoaded,
      ).length,
    };
    summary.driversPending = Math.max(
      0,
      summary.driversExpected - summary.driversCovered,
    );

    const board: CrateBoardDto = {
      date: iso,
      drivers,
      employees: employees.map((e) => ({
        id: e.id,
        matricule: e.matricule,
        displayName: e.displayName,
      })),
      summary,
    };
    return board;
  }

  async getSheet(companyId: string, id: string): Promise<CrateSheetDto> {
    const row = await this.prisma.dlvCrateSheet.findFirst({
      where: { companyId, id, deletedAt: null },
    });
    if (!row) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_SHEET_NOT_FOUND,
        'Feuille caisses introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    return sheetDto(row);
  }

  async history(
    companyId: string,
    opts: {
      from?: string;
      to?: string;
      employeeId?: string;
      status?: string;
      q?: string;
      limit?: number;
      cursor?: string;
    } = {},
  ) {
    const limit = clamp(opts.limit ?? 50, 1, 200);
    const where: Prisma.DlvCrateSheetWhereInput = {
      companyId,
      deletedAt: null,
    };
    if (opts.from || opts.to) {
      where.date = {};
      if (opts.from) where.date.gte = dayDate(opts.from);
      if (opts.to) where.date.lte = dayDate(opts.to);
    }
    if (opts.employeeId) where.employeeId = opts.employeeId;
    if (
      opts.status === DlvCrateSheetStatus.DRAFT ||
      opts.status === DlvCrateSheetStatus.VALIDATED
    ) {
      where.status = opts.status;
    }
    const q = opts.q?.trim();
    if (q) {
      where.OR = [
        { employeeName: { contains: q, mode: 'insensitive' } },
        { employeeMatricule: { contains: q, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.dlvCrateSheet.findMany({
      where,
      orderBy: [{ date: 'desc' }, { createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(opts.cursor ? { cursor: { id: opts.cursor }, skip: 1 } : {}),
    });
    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    return {
      items: page.map(sheetDto),
      nextCursor: hasMore ? page[page.length - 1].id : null,
    };
  }

  async upsertSheet(
    companyId: string,
    userId: string,
    dto: UpsertCrateSheetDto,
  ): Promise<CrateSheetDto> {
    const day = dayDate(dto.date);
    const employee = await this.prisma.hrEmployee.findFirst({
      where: { companyId, id: dto.employeeId, deletedAt: null },
      select: { id: true, displayName: true, matricule: true },
    });
    if (!employee) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_EMPLOYEE_NOT_FOUND,
        'Livreur (salarié) introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }

    let roundLabel: string | null = null;
    if (dto.roundId) {
      const round = await this.prisma.dlvRound.findFirst({
        where: { companyId, id: dto.roundId, deletedAt: null },
      });
      if (!round) {
        throw new DeliveryException(
          DELIVERY_ERROR_CODES.ROUND_NOT_FOUND,
          'Tournée introuvable.',
          HttpStatus.NOT_FOUND,
        );
      }
      roundLabel = `${isoDay(round.date)} · ${round.driverLabel}`;
    }

    const existing = await this.prisma.dlvCrateSheet.findUnique({
      where: {
        companyId_date_employeeId: {
          companyId,
          date: day,
          employeeId: employee.id,
        },
      },
    });
    if (existing && existing.status === DlvCrateSheetStatus.VALIDATED) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_SHEET_VALIDATED,
        'Feuille déjà validée pour ce livreur — plus modifiable.',
        HttpStatus.CONFLICT,
      );
    }

    const counts = {
      smallDeposited: dto.smallDeposited,
      smallLoaded: dto.smallLoaded,
      largeDeposited: dto.largeDeposited,
      largeLoaded: dto.largeLoaded,
      notes: dto.notes?.trim() || null,
      roundId: dto.roundId ?? null,
      roundLabel,
    };

    if (existing) {
      const row = await this.prisma.dlvCrateSheet.update({
        where: { id: existing.id },
        data: {
          ...counts,
          deletedAt: null,
          createdByUserId: existing.createdByUserId,
          version: { increment: 1 },
        },
      });
      return sheetDto(row);
    }

    const previous = await this.prisma.dlvCrateSheet.findFirst({
      where: {
        companyId,
        employeeId: employee.id,
        deletedAt: null,
        status: DlvCrateSheetStatus.VALIDATED,
        date: { lt: day },
      },
      orderBy: [{ date: 'desc' }],
    });

    const row = await this.prisma.dlvCrateSheet.create({
      data: {
        companyId,
        date: day,
        employeeId: employee.id,
        employeeName: employee.displayName,
        employeeMatricule: employee.matricule,
        ...counts,
        referenceDate: previous ? previous.date : null,
        smallRefDeposited: previous?.smallLoaded ?? 0,
        largeRefDeposited: previous?.largeLoaded ?? 0,
        smallRefLoaded: previous?.smallLoaded ?? 0,
        largeRefLoaded: previous?.largeLoaded ?? 0,
        createdByUserId: userId,
      },
    });
    return sheetDto(row);
  }

  async patchSheet(
    companyId: string,
    id: string,
    dto: PatchCrateSheetDto,
  ): Promise<CrateSheetDto> {
    const existing = await this.prisma.dlvCrateSheet.findFirst({
      where: { companyId, id, deletedAt: null },
    });
    if (!existing) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_SHEET_NOT_FOUND,
        'Feuille caisses introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (existing.status === DlvCrateSheetStatus.VALIDATED) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_SHEET_VALIDATED,
        'Feuille déjà validée — plus modifiable.',
        HttpStatus.CONFLICT,
      );
    }

    let roundLabel = existing.roundLabel;
    if (dto.roundId !== undefined) {
      if (dto.roundId) {
        const round = await this.prisma.dlvRound.findFirst({
          where: { companyId, id: dto.roundId, deletedAt: null },
        });
        if (!round) {
          throw new DeliveryException(
            DELIVERY_ERROR_CODES.ROUND_NOT_FOUND,
            'Tournée introuvable.',
            HttpStatus.NOT_FOUND,
          );
        }
        roundLabel = `${isoDay(round.date)} · ${round.driverLabel}`;
      } else {
        roundLabel = null;
      }
    }

    const row = await this.prisma.dlvCrateSheet.update({
      where: { id },
      data: {
        ...(dto.smallDeposited !== undefined
          ? { smallDeposited: dto.smallDeposited }
          : {}),
        ...(dto.smallLoaded !== undefined
          ? { smallLoaded: dto.smallLoaded }
          : {}),
        ...(dto.largeDeposited !== undefined
          ? { largeDeposited: dto.largeDeposited }
          : {}),
        ...(dto.largeLoaded !== undefined
          ? { largeLoaded: dto.largeLoaded }
          : {}),
        ...(dto.notes !== undefined
          ? { notes: dto.notes?.trim() || null }
          : {}),
        ...(dto.roundId !== undefined
          ? { roundId: dto.roundId ?? null, roundLabel }
          : {}),
        version: { increment: 1 },
      },
    });
    return sheetDto(row);
  }

  async validateSheet(
    companyId: string,
    userId: string,
    id: string,
  ): Promise<CrateSheetDto> {
    const row = await this.prisma.$transaction(async (tx) => {
      const sheet = await tx.dlvCrateSheet.findFirst({
        where: { companyId, id, deletedAt: null },
      });
      if (!sheet) {
        throw new DeliveryException(
          DELIVERY_ERROR_CODES.CRATE_SHEET_NOT_FOUND,
          'Feuille caisses introuvable.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (sheet.status === DlvCrateSheetStatus.VALIDATED) {
        throw new DeliveryException(
          DELIVERY_ERROR_CODES.CRATE_SHEET_VALIDATED,
          'Feuille déjà validée.',
          HttpStatus.CONFLICT,
        );
      }
      const updated = await tx.dlvCrateSheet.updateMany({
        where: {
          id,
          companyId,
          status: DlvCrateSheetStatus.DRAFT,
          version: sheet.version,
        },
        data: {
          status: DlvCrateSheetStatus.VALIDATED,
          validatedAt: new Date(),
          validatedByUserId: userId,
          version: { increment: 1 },
        },
      });
      if (updated.count !== 1) {
        throw new DeliveryException(
          DELIVERY_ERROR_CODES.CRATE_SHEET_VALIDATED,
          'Feuille modifiée entre-temps — rechargez.',
          HttpStatus.CONFLICT,
        );
      }
      const fresh = await tx.dlvCrateSheet.findFirstOrThrow({
        where: { id, companyId },
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'dlv_crate_sheet',
        aggregateId: fresh.id,
        eventType: DELIVERY_EVENT_TYPES.CRATES_VALIDATED,
        payloadJson: {
          sheetId: fresh.id,
          date: isoDay(fresh.date),
          employeeId: fresh.employeeId,
          employeeName: fresh.employeeName,
          roundId: fresh.roundId,
          smallDeposited: fresh.smallDeposited,
          smallLoaded: fresh.smallLoaded,
          largeDeposited: fresh.largeDeposited,
          largeLoaded: fresh.largeLoaded,
          smallVariance: fresh.smallDeposited - fresh.smallRefDeposited,
          largeVariance: fresh.largeDeposited - fresh.largeRefDeposited,
        },
      });
      return fresh;
    });
    return sheetDto(row);
  }

  async deleteSheet(companyId: string, id: string): Promise<{ ok: true }> {
    const existing = await this.prisma.dlvCrateSheet.findFirst({
      where: { companyId, id, deletedAt: null },
    });
    if (!existing) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_SHEET_NOT_FOUND,
        'Feuille caisses introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (existing.status === DlvCrateSheetStatus.VALIDATED) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_SHEET_VALIDATED,
        'Feuille validée — suppression impossible.',
        HttpStatus.CONFLICT,
      );
    }
    await this.prisma.dlvCrateSheet.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    return { ok: true };
  }

  async metrics(
    companyId: string,
    opts: { days?: number } = {},
  ): Promise<CrateMetricsDto> {
    const days = clamp(Math.trunc(opts.days ?? 30), 7, 90);
    const iso = todayIso();
    const day = dayDate(iso);
    const start = addDays(day, -(days - 1));

    const [todaySheets, roundsToday, periodRows] = await Promise.all([
      this.prisma.dlvCrateSheet.findMany({
        where: { companyId, deletedAt: null, date: day },
      }),
      this.prisma.dlvRound.findMany({
        where: { companyId, deletedAt: null, date: day },
        select: { id: true },
      }),
      this.prisma.dlvCrateSheet.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: DlvCrateSheetStatus.VALIDATED,
          date: { gte: start, lte: day },
        },
        orderBy: [{ date: 'desc' }],
        take: 5000,
      }),
    ]);

    const varianceOf = (s: DlvCrateSheet) =>
      s.smallDeposited !== s.smallRefDeposited ||
      s.largeDeposited !== s.largeRefDeposited ||
      s.smallLoaded !== s.smallRefLoaded ||
      s.largeLoaded !== s.largeRefLoaded;

    const totals = {
      sheets: periodRows.length,
      smallDeposited: periodRows.reduce((n, s) => n + s.smallDeposited, 0),
      largeDeposited: periodRows.reduce((n, s) => n + s.largeDeposited, 0),
      smallLoaded: periodRows.reduce((n, s) => n + s.smallLoaded, 0),
      largeLoaded: periodRows.reduce((n, s) => n + s.largeLoaded, 0),
      varianceSheets: periodRows.filter(varianceOf).length,
    };

    const byDay = new Map<
      string,
      {
        sheets: number;
        smallDeposited: number;
        largeDeposited: number;
        smallLoaded: number;
        largeLoaded: number;
        varianceSheets: number;
      }
    >();
    for (let i = 0; i < days; i += 1) {
      const key = isoDay(addDays(start, i));
      byDay.set(key, {
        sheets: 0,
        smallDeposited: 0,
        largeDeposited: 0,
        smallLoaded: 0,
        largeLoaded: 0,
        varianceSheets: 0,
      });
    }
    for (const row of periodRows) {
      const key = isoDay(row.date);
      const entry = byDay.get(key);
      if (!entry) continue;
      entry.sheets += 1;
      entry.smallDeposited += row.smallDeposited;
      entry.largeDeposited += row.largeDeposited;
      entry.smallLoaded += row.smallLoaded;
      entry.largeLoaded += row.largeLoaded;
      if (varianceOf(row)) entry.varianceSheets += 1;
    }
    const series = [...byDay.entries()].map(([date, entry]) => ({
      date,
      ...entry,
    }));

    const byEmployee = new Map<
      string,
      {
        employeeName: string;
        employeeMatricule: string;
        sheets: number;
        smallLoaded: number;
        largeLoaded: number;
        smallDeposited: number;
        largeDeposited: number;
        varianceSheets: number;
      }
    >();
    for (const row of periodRows) {
      const entry = byEmployee.get(row.employeeId) ?? {
        employeeName: row.employeeName,
        employeeMatricule: row.employeeMatricule,
        sheets: 0,
        smallLoaded: 0,
        largeLoaded: 0,
        smallDeposited: 0,
        largeDeposited: 0,
        varianceSheets: 0,
      };
      entry.sheets += 1;
      entry.smallLoaded += row.smallLoaded;
      entry.largeLoaded += row.largeLoaded;
      entry.smallDeposited += row.smallDeposited;
      entry.largeDeposited += row.largeDeposited;
      if (varianceOf(row)) entry.varianceSheets += 1;
      entry.employeeName = row.employeeName;
      entry.employeeMatricule = row.employeeMatricule;
      byEmployee.set(row.employeeId, entry);
    }
    const topDrivers = [...byEmployee.entries()]
      .map(([employeeId, entry]) => ({ employeeId, ...entry }))
      .sort(
        (a, b) =>
          b.smallLoaded + b.largeLoaded - (a.smallLoaded + a.largeLoaded),
      )
      .slice(0, 6);

    const sevenDaysAgo = addDays(day, -7);
    const anomalies = periodRows
      .filter(
        (row) =>
          row.referenceDate !== null &&
          row.date >= sevenDaysAgo &&
          varianceOf(row),
      )
      .slice(0, 10)
      .map((row) => ({
        id: row.id,
        date: isoDay(row.date),
        employeeName: row.employeeName,
        smallVariance: row.smallDeposited - row.smallRefDeposited,
        largeVariance: row.largeDeposited - row.largeRefDeposited,
      }));

    const covered = new Set(todaySheets.map((s) => s.employeeId)).size;
    const driversExpected = roundsToday.length;

    return {
      generatedAt: new Date().toISOString(),
      days,
      today: {
        date: iso,
        sheets: todaySheets.length,
        validated: todaySheets.filter(
          (s) => s.status === DlvCrateSheetStatus.VALIDATED,
        ).length,
        driversExpected,
        driversCovered: covered,
        driversPending: Math.max(0, driversExpected - covered),
        smallDeposited: todaySheets.reduce((n, s) => n + s.smallDeposited, 0),
        largeDeposited: todaySheets.reduce((n, s) => n + s.largeDeposited, 0),
        smallLoaded: todaySheets.reduce((n, s) => n + s.smallLoaded, 0),
        largeLoaded: todaySheets.reduce((n, s) => n + s.largeLoaded, 0),
        varianceSheets: todaySheets.filter(varianceOf).length,
      },
      totals,
      series,
      topDrivers,
      anomalies,
    };
  }

  async listClients(
    companyId: string,
    opts: { q?: string; limit?: number } = {},
  ): Promise<{
    items: CrateClientBalanceDto[];
    totals: { small: number; large: number };
  }> {
    const limit = clamp(opts.limit ?? 200, 1, 500);
    const grouped = await this.prisma.dlvCrateClientEntry.groupBy({
      by: ['customerId'],
      where: { companyId, deletedAt: null },
      _sum: {
        smallDelivered: true,
        smallReturned: true,
        largeDelivered: true,
        largeReturned: true,
      },
      _max: { date: true },
    });
    if (grouped.length === 0) {
      return { items: [], totals: { small: 0, large: 0 } };
    }
    const ids = grouped.map((g) => g.customerId);
    const customers = await this.prisma.cusCustomer.findMany({
      where: { companyId, id: { in: ids }, deletedAt: null },
      select: {
        id: true,
        code: true,
        nickname: true,
        party: { select: { legalName: true } },
      },
    });
    const customerById = new Map(customers.map((c) => [c.id, c]));

    const q = opts.q?.trim().toLowerCase() ?? '';
    const rows: CrateClientBalanceDto[] = [];
    for (const group of grouped) {
      const customer = customerById.get(group.customerId);
      if (!customer) continue;
      const name =
        customer.party?.legalName ?? customer.nickname ?? customer.code;
      if (q) {
        const haystack =
          `${customer.code} ${customer.nickname ?? ''} ${name}`.toLowerCase();
        if (!haystack.includes(q)) continue;
      }
      rows.push({
        customerId: group.customerId,
        customerCode: customer.code,
        customerName: name,
        smallBalance:
          (group._sum.smallDelivered ?? 0) - (group._sum.smallReturned ?? 0),
        largeBalance:
          (group._sum.largeDelivered ?? 0) - (group._sum.largeReturned ?? 0),
        lastEntryDate: group._max.date ? isoDay(group._max.date) : null,
      });
    }

    const totals = rows.reduce(
      (acc, row) => ({
        small: acc.small + row.smallBalance,
        large: acc.large + row.largeBalance,
      }),
      { small: 0, large: 0 },
    );
    rows.sort(
      (a, b) =>
        Math.abs(b.smallBalance) +
        Math.abs(b.largeBalance) -
        (Math.abs(a.smallBalance) + Math.abs(a.largeBalance)),
    );
    return { items: rows.slice(0, limit), totals };
  }

  async clientDetail(
    companyId: string,
    customerId: string,
    opts: { limit?: number } = {},
  ) {
    const limit = clamp(opts.limit ?? 100, 1, 300);
    const customer = await this.prisma.cusCustomer.findFirst({
      where: { companyId, id: customerId, deletedAt: null },
      select: {
        id: true,
        code: true,
        nickname: true,
        party: { select: { legalName: true } },
      },
    });
    if (!customer) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_CLIENT_NOT_FOUND,
        'Client introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    const [entries, aggregate] = await Promise.all([
      this.prisma.dlvCrateClientEntry.findMany({
        where: { companyId, customerId, deletedAt: null },
        orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
        take: limit,
      }),
      this.prisma.dlvCrateClientEntry.aggregate({
        where: { companyId, customerId, deletedAt: null },
        _sum: {
          smallDelivered: true,
          smallReturned: true,
          largeDelivered: true,
          largeReturned: true,
        },
      }),
    ]);
    return {
      customer: {
        id: customer.id,
        code: customer.code,
        name: customer.party?.legalName ?? customer.nickname ?? customer.code,
      },
      balance: {
        small:
          (aggregate._sum.smallDelivered ?? 0) -
          (aggregate._sum.smallReturned ?? 0),
        large:
          (aggregate._sum.largeDelivered ?? 0) -
          (aggregate._sum.largeReturned ?? 0),
      },
      items: entries.map((row) => ({
        id: row.id,
        date: isoDay(row.date),
        customerId: row.customerId,
        smallDelivered: row.smallDelivered,
        smallReturned: row.smallReturned,
        largeDelivered: row.largeDelivered,
        largeReturned: row.largeReturned,
        notes: row.notes,
        createdAt: row.createdAt.toISOString(),
      })),
    };
  }

  async createClientEntry(
    companyId: string,
    userId: string,
    dto: CreateCrateClientEntryDto,
  ) {
    const customer = await this.prisma.cusCustomer.findFirst({
      where: { companyId, id: dto.customerId, deletedAt: null },
      select: { id: true },
    });
    if (!customer) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_CLIENT_NOT_FOUND,
        'Client introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    const aggregate = await this.prisma.dlvCrateClientEntry.aggregate({
      where: { companyId, customerId: dto.customerId, deletedAt: null },
      _sum: {
        smallDelivered: true,
        smallReturned: true,
        largeDelivered: true,
        largeReturned: true,
      },
    });
    const smallBalance =
      (aggregate._sum.smallDelivered ?? 0) -
      (aggregate._sum.smallReturned ?? 0) +
      dto.smallDelivered -
      dto.smallReturned;
    const largeBalance =
      (aggregate._sum.largeDelivered ?? 0) -
      (aggregate._sum.largeReturned ?? 0) +
      dto.largeDelivered -
      dto.largeReturned;
    if (smallBalance < 0) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_BALANCE_INSUFFICIENT,
        `Retour petit format supérieur au solde client (${smallBalance}).`,
        HttpStatus.CONFLICT,
        { format: 'small', balance: smallBalance },
      );
    }
    if (largeBalance < 0) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_BALANCE_INSUFFICIENT,
        `Retour grand format supérieur au solde client (${largeBalance}).`,
        HttpStatus.CONFLICT,
        { format: 'large', balance: largeBalance },
      );
    }

    const row = await this.prisma.dlvCrateClientEntry.create({
      data: {
        companyId,
        date: dayDate(dto.date),
        customerId: dto.customerId,
        smallDelivered: dto.smallDelivered,
        smallReturned: dto.smallReturned,
        largeDelivered: dto.largeDelivered,
        largeReturned: dto.largeReturned,
        notes: dto.notes?.trim() || null,
        createdByUserId: userId,
      },
    });
    return {
      entry: {
        id: row.id,
        date: isoDay(row.date),
        customerId: row.customerId,
        smallDelivered: row.smallDelivered,
        smallReturned: row.smallReturned,
        largeDelivered: row.largeDelivered,
        largeReturned: row.largeReturned,
        notes: row.notes,
        createdAt: row.createdAt.toISOString(),
      } satisfies CrateClientEntryDto,
      balance: { small: smallBalance, large: largeBalance },
    };
  }

  async deleteClientEntry(
    companyId: string,
    id: string,
  ): Promise<{ ok: true }> {
    const existing = await this.prisma.dlvCrateClientEntry.findFirst({
      where: { companyId, id, deletedAt: null },
    });
    if (!existing) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_ENTRY_NOT_FOUND,
        'Mouvement caisses client introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    await this.prisma.dlvCrateClientEntry.update({
      where: { id },
      data: { deletedAt: new Date(), version: { increment: 1 } },
    });
    return { ok: true };
  }
}
