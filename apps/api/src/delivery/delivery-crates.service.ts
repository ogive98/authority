import { tunisDateIso } from "../common/tunis-date";
import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import {
  DlvCrateSheet,
  DlvCrateSheetSource,
  DlvCrateSheetStatus,
  DlvRoundStatus,
  DlvShipmentStatus,
  Prisma,
} from '@prisma/client';
import { OutboxService } from '../audit/outbox.service';
import {
  FleetService,
  type FleetVehicleBriefDto,
} from '../fleet/fleet.service';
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

export const CRATE_PRICE_SETTING_KEYS = {
  SMALL: 'delivery.crates.small_price',
  LARGE: 'delivery.crates.large_price',
} as const;

export type CratePrices = {
  small: number;
  large: number;
  currency: 'TND';
};

export type CrateSheetDto = {
  id: string;
  date: string;
  employeeId: string;
  employeeName: string;
  employeeMatricule: string;
  roundId: string | null;
  roundLabel: string | null;
  status: DlvCrateSheetStatus;
  source: DlvCrateSheetSource;
  smallDeposited: number;
  smallLoaded: number;
  largeDeposited: number;
  largeLoaded: number;
  kmDriven: number | null;
  fuelLiters: number | null;
  fuelAmount: number | null;
  vehicleId: string | null;
  vehiclePlate: string | null;
  fuelLogId: string | null;
  portalSubmittedAt: string | null;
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
  missing: {
    small: number;
    large: number;
    value: number;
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
  defaultVehicleId: string | null;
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
  prices: CratePrices;
  drivers: CrateBoardDriverDto[];
  employees: Array<{ id: string; matricule: string; displayName: string }>;
  vehicles: FleetVehicleBriefDto[];
  summary: {
    driversExpected: number;
    driversCovered: number;
    driversPending: number;
    sheetsDraft: number;
    sheetsValidated: number;
    portalDrafts: number;
    smallDeposited: number;
    largeDeposited: number;
    smallLoaded: number;
    largeLoaded: number;
    varianceSheets: number;
    missingValue: number;
    kmDriven: number;
    fuelLiters: number;
    fuelAmount: number;
  };
};

export type CratePeriodRowDto = {
  key: string;
  from: string;
  to: string;
  sheets: number;
  smallDeposited: number;
  largeDeposited: number;
  smallLoaded: number;
  largeLoaded: number;
  varianceSheets: number;
  missingSmall: number;
  missingLarge: number;
  missingValue: number;
  kmDriven: number;
  fuelLiters: number;
  fuelAmount: number;
};

export type CrateFuelAggregateDto = {
  sheets: number;
  liters: number;
  amount: number;
  kmDriven: number;
  l100: number;
  costPerKm: number;
  pricePerLiter: number;
};

export type CrateFuelBreakdownDto = CrateFuelAggregateDto & {
  byVehicle: Array<
    CrateFuelAggregateDto & {
      vehicleId: string | null;
      plate: string;
    }
  >;
  byDriver: Array<
    CrateFuelAggregateDto & {
      employeeId: string;
      employeeName: string;
      employeeMatricule: string;
    }
  >;
  byClient: Array<{
    customerId: string;
    customerCode: string | null;
    customerName: string;
    orders: number;
    kmDriven: number;
    liters: number;
    amount: number;
  }>;
  daily: Array<{
    date: string;
    liters: number;
    amount: number;
    kmDriven: number;
  }>;
};

export type CrateMetricsDto = {
  generatedAt: string;
  days: number;
  prices: CratePrices;
  today: {
    date: string;
    sheets: number;
    validated: number;
    driversExpected: number;
    driversCovered: number;
    driversPending: number;
    portalDrafts: number;
    smallDeposited: number;
    largeDeposited: number;
    smallLoaded: number;
    largeLoaded: number;
    varianceSheets: number;
    missingValue: number;
    kmDriven: number;
    fuelLiters: number;
    fuelAmount: number;
  };
  totals: {
    sheets: number;
    smallDeposited: number;
    largeDeposited: number;
    smallLoaded: number;
    largeLoaded: number;
    varianceSheets: number;
    missingSmall: number;
    missingLarge: number;
    missingValue: number;
    kmDriven: number;
    fuelLiters: number;
    fuelAmount: number;
  };
  conformity: {
    conform: number;
    missing: number;
    excess: number;
    noReference: number;
  };
  formatSplit: {
    smallLoaded: number;
    largeLoaded: number;
    smallDeposited: number;
    largeDeposited: number;
  };
  series: CratePeriodRowDto[];
  periods: {
    days: CratePeriodRowDto[];
    weeks: CratePeriodRowDto[];
    months: CratePeriodRowDto[];
  };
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
    missingValue: number;
    kmDriven: number;
    fuelLiters: number;
  }>;
  fuel: CrateFuelBreakdownDto;
  anomalies: Array<{
    id: string;
    date: string;
    employeeId: string;
    employeeName: string;
    smallVariance: number;
    largeVariance: number;
    missingValue: number;
  }>;
};

export type CrateDriverDetailDto = {
  driver: {
    id: string;
    displayName: string;
    matricule: string;
    status: string;
  };
  days: number;
  prices: CratePrices;
  today: CrateSheetDto | null;
  vehicles: FleetVehicleBriefDto[];
  defaultVehicleId: string | null;
  kpis: {
    sheets: number;
    validated: number;
    smallLoaded: number;
    largeLoaded: number;
    smallDeposited: number;
    largeDeposited: number;
    varianceSheets: number;
    missingSmall: number;
    missingLarge: number;
    missingValue: number;
    recoveryDue: number;
    kmDriven: number;
    fuelLiters: number;
    fuelAmount: number;
    avgKmPerSheet: number;
    l100: number;
    costPerKm: number;
    pricePerLiter: number;
  };
  history: CrateSheetDto[];
  fuelByVehicle: Array<
    CrateFuelAggregateDto & { vehicleId: string | null; plate: string }
  >;
  clients: Array<{
    customerId: string;
    customerCode: string | null;
    customerName: string;
    orders: number;
    kmDriven: number;
    liters: number;
    amount: number;
  }>;
  consignes: Array<{
    id: string;
    date: string;
    customerId: string;
    customerName: string;
    customerCode: string | null;
    smallDelivered: number;
    smallReturned: number;
    largeDelivered: number;
    largeReturned: number;
    notes: string | null;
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
  employeeId: string | null;
  employeeName: string | null;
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
  return tunisDateIso(value);
}

function dayDate(iso: string): Date {
  return new Date(`${iso.slice(0, 10)}T00:00:00.000Z`);
}

function addDays(day: Date, delta: number): Date {
  return new Date(day.getTime() + delta * MS_PER_DAY);
}

function todayIso(): string {
  return tunisDateIso();
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function money3(value: number): number {
  return Math.round((value + Number.EPSILON) * 1000) / 1000;
}

function toNumberOrNull(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : null;
}

function missingOf(row: DlvCrateSheet): { small: number; large: number } {
  if (!row.referenceDate) return { small: 0, large: 0 };
  return {
    small: Math.max(0, row.smallRefDeposited - row.smallDeposited),
    large: Math.max(0, row.largeRefDeposited - row.largeDeposited),
  };
}

function missingValueOf(row: DlvCrateSheet, prices: CratePrices): number {
  const missing = missingOf(row);
  return money3(missing.small * prices.small + missing.large * prices.large);
}

function sheetDto(
  row: DlvCrateSheet,
  prices: CratePrices = { small: 0, large: 0, currency: 'TND' },
): CrateSheetDto {
  const missing = missingOf(row);
  return {
    id: row.id,
    date: isoDay(row.date),
    employeeId: row.employeeId,
    employeeName: row.employeeName,
    employeeMatricule: row.employeeMatricule,
    roundId: row.roundId,
    roundLabel: row.roundLabel,
    status: row.status,
    source: row.source,
    smallDeposited: row.smallDeposited,
    smallLoaded: row.smallLoaded,
    largeDeposited: row.largeDeposited,
    largeLoaded: row.largeLoaded,
    kmDriven: row.kmDriven,
    fuelLiters: toNumberOrNull(row.fuelLiters),
    fuelAmount: toNumberOrNull(row.fuelAmount),
    vehicleId: row.vehicleId,
    vehiclePlate: row.vehiclePlate,
    fuelLogId: row.fuelLogId,
    portalSubmittedAt: row.portalSubmittedAt
      ? row.portalSubmittedAt.toISOString()
      : null,
    referenceDate: row.referenceDate ? isoDay(row.referenceDate) : null,
    smallRefDeposited: row.smallRefDeposited,
    largeRefDeposited: row.largeRefDeposited,
    smallRefLoaded: row.smallRefLoaded,
    largeRefLoaded: row.largeRefLoaded,
    // Sans feuille de référence J-1, il n'y a pas d'écart à mesurer.
    variance: row.referenceDate
      ? {
          smallDeposited: row.smallDeposited - row.smallRefDeposited,
          largeDeposited: row.largeDeposited - row.largeRefDeposited,
          smallLoaded: row.smallLoaded - row.smallRefLoaded,
          largeLoaded: row.largeLoaded - row.largeRefLoaded,
        }
      : {
          smallDeposited: 0,
          largeDeposited: 0,
          smallLoaded: 0,
          largeLoaded: 0,
        },
    missing: {
      ...missing,
      value: money3(
        missing.small * prices.small + missing.large * prices.large,
      ),
    },
    notes: row.notes,
    validatedAt: row.validatedAt ? row.validatedAt.toISOString() : null,
    validatedByUserId: row.validatedByUserId,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function hasVariance(row: DlvCrateSheet): boolean {
  return (
    row.referenceDate !== null &&
    (row.smallDeposited !== row.smallRefDeposited ||
      row.largeDeposited !== row.largeRefDeposited ||
      row.smallLoaded !== row.smallRefLoaded ||
      row.largeLoaded !== row.largeRefLoaded)
  );
}

type CrateBucket = {
  sheets: number;
  smallDeposited: number;
  largeDeposited: number;
  smallLoaded: number;
  largeLoaded: number;
  varianceSheets: number;
  missingSmall: number;
  missingLarge: number;
  missingValue: number;
  kmDriven: number;
  fuelLiters: number;
  fuelAmount: number;
};

function emptyBucket(): CrateBucket {
  return {
    sheets: 0,
    smallDeposited: 0,
    largeDeposited: 0,
    smallLoaded: 0,
    largeLoaded: 0,
    varianceSheets: 0,
    missingSmall: 0,
    missingLarge: 0,
    missingValue: 0,
    kmDriven: 0,
    fuelLiters: 0,
    fuelAmount: 0,
  };
}

function addToBucket(
  bucket: CrateBucket,
  row: DlvCrateSheet,
  prices: CratePrices,
): void {
  const missing = missingOf(row);
  bucket.sheets += 1;
  bucket.smallDeposited += row.smallDeposited;
  bucket.largeDeposited += row.largeDeposited;
  bucket.smallLoaded += row.smallLoaded;
  bucket.largeLoaded += row.largeLoaded;
  bucket.missingSmall += missing.small;
  bucket.missingLarge += missing.large;
  bucket.missingValue +=
    missing.small * prices.small + missing.large * prices.large;
  bucket.kmDriven += row.kmDriven ?? 0;
  bucket.fuelLiters += toNumberOrNull(row.fuelLiters) ?? 0;
  bucket.fuelAmount += toNumberOrNull(row.fuelAmount) ?? 0;
  if (hasVariance(row)) bucket.varianceSheets += 1;
}

function normalizeBucket(bucket: CrateBucket): CrateBucket {
  return {
    ...bucket,
    missingValue: money3(bucket.missingValue),
    fuelLiters: Math.round(bucket.fuelLiters * 1000) / 1000,
    fuelAmount: money3(bucket.fuelAmount),
  };
}

type FuelAcc = {
  sheets: number;
  liters: number;
  amount: number;
  kmDriven: number;
};

function isFuelRow(row: DlvCrateSheet): boolean {
  return (
    (toNumberOrNull(row.fuelLiters) ?? 0) > 0 ||
    (toNumberOrNull(row.fuelAmount) ?? 0) > 0
  );
}

function emptyFuelAcc(): FuelAcc {
  return { sheets: 0, liters: 0, amount: 0, kmDriven: 0 };
}

function addFuelAcc(acc: FuelAcc, row: DlvCrateSheet): void {
  acc.sheets += 1;
  acc.liters += toNumberOrNull(row.fuelLiters) ?? 0;
  acc.amount += toNumberOrNull(row.fuelAmount) ?? 0;
  acc.kmDriven += row.kmDriven ?? 0;
}

function fuelAggregate(acc: FuelAcc): CrateFuelAggregateDto {
  const liters = Math.round(acc.liters * 1000) / 1000;
  const amount = money3(acc.amount);
  return {
    sheets: acc.sheets,
    liters,
    amount,
    kmDriven: acc.kmDriven,
    l100:
      acc.kmDriven > 0
        ? Math.round(((liters / acc.kmDriven) * 100 + Number.EPSILON) * 10) / 10
        : 0,
    costPerKm:
      acc.kmDriven > 0
        ? Math.round((amount / acc.kmDriven + Number.EPSILON) * 1000) / 1000
        : 0,
    pricePerLiter:
      liters > 0
        ? Math.round((amount / liters + Number.EPSILON) * 1000) / 1000
        : 0,
  };
}

function weekStartIso(day: Date): string {
  const date = dayDate(isoDay(day));
  const offset = (date.getUTCDay() + 6) % 7;
  return isoDay(addDays(date, -offset));
}

function monthBounds(key: string, today: string): { from: string; to: string } {
  const [year, month] = key.split('-').map(Number);
  const from = `${key}-01`;
  const last = new Date(Date.UTC(year, month, 0));
  const toIso = isoDay(last) > today ? today : isoDay(last);
  return { from, to: toIso };
}

@Injectable()
export class DeliveryCratesService {
  private readonly logger = new Logger(DeliveryCratesService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly fleet: FleetService,
  ) {}

  async cratePrices(companyId: string): Promise<CratePrices> {
    const rows = await this.prisma.setValue.findMany({
      where: {
        companyId,
        level: 'COMPANY',
        deletedAt: null,
        defKey: {
          in: [CRATE_PRICE_SETTING_KEYS.SMALL, CRATE_PRICE_SETTING_KEYS.LARGE],
        },
      },
      select: { defKey: true, valueJson: true },
    });
    const byKey = new Map(rows.map((row) => [row.defKey, row.valueJson]));
    const priceOf = (key: string) => {
      const value = byKey.get(key);
      const parsed =
        typeof value === 'string'
          ? Number(value)
          : typeof value === 'number'
            ? value
            : 0;
      return Number.isFinite(parsed) && parsed >= 0 ? parsed : 0;
    };
    return {
      small: priceOf(CRATE_PRICE_SETTING_KEYS.SMALL),
      large: priceOf(CRATE_PRICE_SETTING_KEYS.LARGE),
      currency: 'TND',
    };
  }

  async board(companyId: string, opts: { date?: string } = {}) {
    const iso = opts.date?.trim() ? isoDay(opts.date) : todayIso();
    const day = dayDate(iso);

    const [rounds, employees, sheets, prices] = await Promise.all([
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
      this.cratePrices(companyId),
    ]);
    const [vehicles, vehicleDefaults] = await Promise.all([
      this.fleet.listActiveVehiclesBrief(companyId),
      this.fleet.driverVehicleDefaults(
        companyId,
        employees.map((e) => e.id),
      ),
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
        defaultVehicleId: employee
          ? (vehicleDefaults.get(employee.id)?.vehicleId ?? null)
          : null,
        sheet: existingSheet ? sheetDto(existingSheet, prices) : null,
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
        defaultVehicleId:
          vehicleDefaults.get(sheet.employeeId)?.vehicleId ?? null,
        sheet: sheetDto(sheet, prices),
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
      portalDrafts: todaySheets.filter(
        (s) =>
          s.source === DlvCrateSheetSource.PORTAL &&
          s.status === DlvCrateSheetStatus.DRAFT,
      ).length,
      smallDeposited: todaySheets.reduce((n, s) => n + s.smallDeposited, 0),
      largeDeposited: todaySheets.reduce((n, s) => n + s.largeDeposited, 0),
      smallLoaded: todaySheets.reduce((n, s) => n + s.smallLoaded, 0),
      largeLoaded: todaySheets.reduce((n, s) => n + s.largeLoaded, 0),
      varianceSheets: todaySheets.filter(hasVariance).length,
      missingValue: money3(
        todaySheets.reduce((n, s) => n + missingValueOf(s, prices), 0),
      ),
      kmDriven: todaySheets.reduce((n, s) => n + (s.kmDriven ?? 0), 0),
      fuelLiters:
        Math.round(
          todaySheets.reduce(
            (n, s) => n + (toNumberOrNull(s.fuelLiters) ?? 0),
            0,
          ) * 1000,
        ) / 1000,
      fuelAmount: money3(
        todaySheets.reduce(
          (n, s) => n + (toNumberOrNull(s.fuelAmount) ?? 0),
          0,
        ),
      ),
    };
    summary.driversPending = Math.max(
      0,
      summary.driversExpected - summary.driversCovered,
    );

    const board: CrateBoardDto = {
      date: iso,
      prices,
      drivers,
      employees: employees.map((e) => ({
        id: e.id,
        matricule: e.matricule,
        displayName: e.displayName,
      })),
      vehicles,
      summary,
    };
    return board;
  }

  async getSheet(companyId: string, id: string): Promise<CrateSheetDto> {
    const [row, prices] = await Promise.all([
      this.prisma.dlvCrateSheet.findFirst({
        where: { companyId, id, deletedAt: null },
      }),
      this.cratePrices(companyId),
    ]);
    if (!row) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_SHEET_NOT_FOUND,
        'Feuille caisses introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    return sheetDto(row, prices);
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
    const prices = await this.cratePrices(companyId);
    return {
      items: page.map((row) => sheetDto(row, prices)),
      nextCursor: hasMore ? page[page.length - 1].id : null,
    };
  }

  /**
   * Véhicule à figer sur la feuille.
   * `requested === undefined` + fallback : reprend l'affectation ouverte du livreur.
   */
  private async vehicleFieldsFor(
    companyId: string,
    employeeId: string,
    requested: string | null | undefined,
    fallbackToAssignment: boolean,
  ): Promise<{ vehicleId: string | null; vehiclePlate: string | null } | null> {
    if (requested === undefined) {
      if (!fallbackToAssignment) return null;
      const defaults = await this.fleet.driverVehicleDefaults(companyId, [
        employeeId,
      ]);
      const assigned = defaults.get(employeeId);
      return assigned
        ? { vehicleId: assigned.vehicleId, vehiclePlate: assigned.plate }
        : null;
    }
    if (!requested) {
      return { vehicleId: null, vehiclePlate: null };
    }
    const vehicle = await this.prisma.fltVehicle.findFirst({
      where: {
        companyId,
        id: requested,
        deletedAt: null,
        status: 'ACTIVE',
      },
      select: { id: true, plate: true },
    });
    if (!vehicle) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_VEHICLE_NOT_FOUND,
        'Véhicule actif introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    return { vehicleId: vehicle.id, vehiclePlate: vehicle.plate };
  }

  async upsertSheet(
    companyId: string,
    userId: string,
    dto: UpsertCrateSheetDto,
    opts: { source?: DlvCrateSheetSource } = {},
  ): Promise<CrateSheetDto> {
    const source = opts.source ?? DlvCrateSheetSource.OPERATOR;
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
    if (
      existing &&
      source === DlvCrateSheetSource.PORTAL &&
      existing.source === DlvCrateSheetSource.OPERATOR
    ) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_SHEET_LOCKED,
        'Feuille déjà saisie par le quai — saisie portail bloquée.',
        HttpStatus.CONFLICT,
      );
    }

    const vehicleFields = await this.vehicleFieldsFor(
      companyId,
      employee.id,
      dto.vehicleId,
      !existing,
    );

    const counts = {
      smallDeposited: dto.smallDeposited,
      smallLoaded: dto.smallLoaded,
      largeDeposited: dto.largeDeposited,
      largeLoaded: dto.largeLoaded,
      ...(vehicleFields ?? {}),
      ...(dto.kmDriven !== undefined ? { kmDriven: dto.kmDriven } : {}),
      ...(dto.fuelLiters !== undefined
        ? { fuelLiters: new Prisma.Decimal(dto.fuelLiters) }
        : {}),
      ...(dto.fuelAmount !== undefined
        ? { fuelAmount: new Prisma.Decimal(dto.fuelAmount) }
        : {}),
      notes: dto.notes?.trim() || null,
      roundId: dto.roundId ?? null,
      roundLabel,
    };
    const portalFields =
      source === DlvCrateSheetSource.PORTAL
        ? {
            source: DlvCrateSheetSource.PORTAL,
            portalSubmittedAt: new Date(),
          }
        : {};

    if (existing) {
      const row = await this.prisma.dlvCrateSheet.update({
        where: { id: existing.id },
        data: {
          ...counts,
          ...portalFields,
          deletedAt: null,
          createdByUserId: existing.createdByUserId,
          version: { increment: 1 },
        },
      });
      return sheetDto(row, await this.cratePrices(companyId));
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
        ...portalFields,
        referenceDate: previous ? previous.date : null,
        smallRefDeposited: previous?.smallLoaded ?? 0,
        largeRefDeposited: previous?.largeLoaded ?? 0,
        smallRefLoaded: previous?.smallLoaded ?? 0,
        largeRefLoaded: previous?.largeLoaded ?? 0,
        ...(portalFields.source
          ? {}
          : { source: DlvCrateSheetSource.OPERATOR }),
        createdByUserId: userId,
      },
    });
    return sheetDto(row, await this.cratePrices(companyId));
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

    const vehicleFields = await this.vehicleFieldsFor(
      companyId,
      existing.employeeId,
      dto.vehicleId,
      false,
    );

    const row = await this.prisma.dlvCrateSheet.update({
      where: { id },
      data: {
        ...(vehicleFields ?? {}),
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
        ...(dto.kmDriven !== undefined ? { kmDriven: dto.kmDriven } : {}),
        ...(dto.fuelLiters !== undefined
          ? { fuelLiters: new Prisma.Decimal(dto.fuelLiters) }
          : {}),
        ...(dto.fuelAmount !== undefined
          ? { fuelAmount: new Prisma.Decimal(dto.fuelAmount) }
          : {}),
        ...(dto.roundId !== undefined
          ? { roundId: dto.roundId ?? null, roundLabel }
          : {}),
        version: { increment: 1 },
      },
    });
    return sheetDto(row, await this.cratePrices(companyId));
  }

  /**
   * Plein Flotte associé à la feuille (une seule fois) : le carburant saisi
   * au quai devient un FltVehicleLog FUEL + facture AP, sans double saisie.
   */
  private async attachFuelLog(
    companyId: string,
    userId: string,
    sheet: DlvCrateSheet,
  ): Promise<DlvCrateSheet> {
    if (!sheet.vehicleId || sheet.fuelLogId || !isFuelRow(sheet)) {
      return sheet;
    }
    const log = await this.fleet.recordCrateSheetFuel(companyId, {
      vehicleId: sheet.vehicleId,
      occurredAt: sheet.date,
      liters: toNumberOrNull(sheet.fuelLiters) ?? 0,
      amountTnd: toNumberOrNull(sheet.fuelAmount) ?? 0,
      employeeLabel: sheet.employeeName,
      notes: `Feuille de quai ${isoDay(sheet.date)} — ${sheet.employeeName}`,
      actorUserId: userId,
    });
    this.logger.debug(`Feuille ${sheet.id} → plein Flotte ${log.id}`);
    return this.prisma.dlvCrateSheet.update({
      where: { id: sheet.id },
      data: { fuelLogId: log.id, vehiclePlate: log.plate },
    });
  }

  async validateSheet(
    companyId: string,
    userId: string,
    id: string,
  ): Promise<CrateSheetDto> {
    const prices = await this.cratePrices(companyId);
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
      // Reprise idempotente : feuille validée mais plein Flotte non rattaché.
      if (existing.fuelLogId || !isFuelRow(existing)) {
        throw new DeliveryException(
          DELIVERY_ERROR_CODES.CRATE_SHEET_VALIDATED,
          'Feuille déjà validée.',
          HttpStatus.CONFLICT,
        );
      }
      const linked = await this.attachFuelLog(companyId, userId, existing);
      return sheetDto(linked, prices);
    }
    if (isFuelRow(existing) && !existing.vehicleId) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_VEHICLE_REQUIRED,
        'Carburant saisi : choisissez le véhicule avant validation.',
        HttpStatus.UNPROCESSABLE_ENTITY,
      );
    }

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
          source: fresh.source,
          smallDeposited: fresh.smallDeposited,
          smallLoaded: fresh.smallLoaded,
          largeDeposited: fresh.largeDeposited,
          largeLoaded: fresh.largeLoaded,
          smallVariance: fresh.smallDeposited - fresh.smallRefDeposited,
          largeVariance: fresh.largeDeposited - fresh.largeRefDeposited,
          missingSmall: missingOf(fresh).small,
          missingLarge: missingOf(fresh).large,
          missingValue: missingValueOf(fresh, prices),
          kmDriven: fresh.kmDriven,
          fuelLiters: toNumberOrNull(fresh.fuelLiters),
          fuelAmount: toNumberOrNull(fresh.fuelAmount),
          vehicleId: fresh.vehicleId,
          vehiclePlate: fresh.vehiclePlate,
          prices,
        },
      });
      return fresh;
    });
    const linked = await this.attachFuelLog(companyId, userId, row);
    return sheetDto(linked, prices);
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

  /** Km/litres/montant répartis au prorata des commandes livrées de chaque tournée. */
  private async clientShare(
    companyId: string,
    fuelRows: DlvCrateSheet[],
  ): Promise<CrateFuelBreakdownDto['byClient']> {
    const roundIds = [
      ...new Set(
        fuelRows
          .map((row) => row.roundId)
          .filter((value): value is string => Boolean(value)),
      ),
    ];
    if (roundIds.length === 0) return [];

    const groups = await this.prisma.dlvShipment.groupBy({
      by: ['roundId', 'customerId'],
      where: {
        companyId,
        roundId: { in: roundIds },
        deletedAt: null,
        status: DlvShipmentStatus.DELIVERED,
      },
      _count: { _all: true },
    });
    const ordersByRound = new Map<string, Map<string, number>>();
    const totalByRound = new Map<string, number>();
    for (const group of groups) {
      if (!group.roundId) continue;
      const perRound =
        ordersByRound.get(group.roundId) ?? new Map<string, number>();
      perRound.set(group.customerId, group._count._all);
      ordersByRound.set(group.roundId, perRound);
      totalByRound.set(
        group.roundId,
        (totalByRound.get(group.roundId) ?? 0) + group._count._all,
      );
    }

    type Share = {
      orders: number;
      kmDriven: number;
      liters: number;
      amount: number;
    };
    const acc = new Map<string, Share>();
    const push = (
      customerId: string,
      orders: number,
      kmDriven: number,
      liters: number,
      amount: number,
    ) => {
      const entry = acc.get(customerId) ?? {
        orders: 0,
        kmDriven: 0,
        liters: 0,
        amount: 0,
      };
      entry.orders += orders;
      entry.kmDriven += kmDriven;
      entry.liters += liters;
      entry.amount += amount;
      acc.set(customerId, entry);
    };

    for (const row of fuelRows) {
      const km = row.kmDriven ?? 0;
      const liters = toNumberOrNull(row.fuelLiters) ?? 0;
      const amount = toNumberOrNull(row.fuelAmount) ?? 0;
      const perRound = row.roundId ? ordersByRound.get(row.roundId) : undefined;
      const total = row.roundId ? (totalByRound.get(row.roundId) ?? 0) : 0;
      if (!perRound || total === 0) {
        push('', 0, km, liters, amount);
        continue;
      }
      for (const [customerId, count] of perRound) {
        const ratio = count / total;
        push(customerId, count, km * ratio, liters * ratio, amount * ratio);
      }
    }

    const customerIds = [...acc.keys()].filter((id) => id !== '');
    const customers =
      customerIds.length > 0
        ? await this.prisma.cusCustomer.findMany({
            where: { companyId, id: { in: customerIds }, deletedAt: null },
            select: {
              id: true,
              code: true,
              nickname: true,
              party: { select: { legalName: true } },
            },
          })
        : [];
    const customerById = new Map(customers.map((c) => [c.id, c]));

    return [...acc.entries()]
      .map(([customerId, share]) => {
        const customer = customerById.get(customerId);
        return {
          customerId,
          customerCode: customer?.code ?? null,
          customerName: customer
            ? (customer.party?.legalName ?? customer.nickname ?? customer.code)
            : 'Non alloué (aucune commande livrée)',
          orders: share.orders,
          kmDriven: Math.round(share.kmDriven * 10) / 10,
          liters: Math.round(share.liters * 1000) / 1000,
          amount: money3(share.amount),
        };
      })
      .sort((a, b) => b.amount - a.amount || b.orders - a.orders);
  }

  private async fuelBreakdown(
    companyId: string,
    rows: DlvCrateSheet[],
  ): Promise<CrateFuelBreakdownDto> {
    const fuelRows = rows.filter(isFuelRow);
    const total = fuelRows.reduce((bucket, row) => {
      addFuelAcc(bucket, row);
      return bucket;
    }, emptyFuelAcc());

    const vehicles = new Map<string, { acc: FuelAcc; plate: string }>();
    const drivers = new Map<
      string,
      { acc: FuelAcc; employeeName: string; employeeMatricule: string }
    >();
    const daily = new Map<string, FuelAcc>();
    for (const row of fuelRows) {
      const vehicleKey = row.vehicleId ?? 'none';
      const vehicle = vehicles.get(vehicleKey) ?? {
        acc: emptyFuelAcc(),
        plate: row.vehiclePlate ?? 'Non affecté',
      };
      addFuelAcc(vehicle.acc, row);
      if (row.vehiclePlate) vehicle.plate = row.vehiclePlate;
      vehicles.set(vehicleKey, vehicle);

      const driver = drivers.get(row.employeeId) ?? {
        acc: emptyFuelAcc(),
        employeeName: row.employeeName,
        employeeMatricule: row.employeeMatricule,
      };
      addFuelAcc(driver.acc, row);
      drivers.set(row.employeeId, driver);

      const dayKey = isoDay(row.date);
      const dayAcc = daily.get(dayKey) ?? emptyFuelAcc();
      addFuelAcc(dayAcc, row);
      daily.set(dayKey, dayAcc);
    }

    return {
      ...fuelAggregate(total),
      byVehicle: [...vehicles.entries()]
        .map(([key, vehicle]) => ({
          vehicleId: key === 'none' ? null : key,
          plate: vehicle.plate,
          ...fuelAggregate(vehicle.acc),
        }))
        .sort((a, b) => b.liters - a.liters),
      byDriver: [...drivers.entries()]
        .map(([employeeId, driver]) => ({
          employeeId,
          employeeName: driver.employeeName,
          employeeMatricule: driver.employeeMatricule,
          ...fuelAggregate(driver.acc),
        }))
        .sort((a, b) => b.liters - a.liters),
      byClient: await this.clientShare(companyId, fuelRows),
      daily: [...daily.entries()]
        .map(([date, acc]) => ({
          date,
          liters: Math.round(acc.liters * 1000) / 1000,
          amount: money3(acc.amount),
          kmDriven: acc.kmDriven,
        }))
        .sort((a, b) => a.date.localeCompare(b.date)),
    };
  }

  async metrics(
    companyId: string,
    opts: { days?: number } = {},
  ): Promise<CrateMetricsDto> {
    const days = clamp(Math.trunc(opts.days ?? 30), 7, 120);
    const iso = todayIso();
    const day = dayDate(iso);
    const start = addDays(day, -(days - 1));
    const prices = await this.cratePrices(companyId);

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

    const accumulate = (rows: DlvCrateSheet[]): CrateBucket =>
      normalizeBucket(
        rows.reduce((bucket, row) => {
          addToBucket(bucket, row, prices);
          return bucket;
        }, emptyBucket()),
      );

    const totals = accumulate(periodRows);

    const dayBuckets = new Map<string, CrateBucket>();
    for (let i = 0; i < days; i += 1) {
      dayBuckets.set(isoDay(addDays(start, i)), emptyBucket());
    }
    const weekBuckets = new Map<string, CrateBucket>();
    const lastWeek = weekStartIso(day);
    for (
      let cursor = dayDate(weekStartIso(start));
      ;
      cursor = addDays(cursor, 7)
    ) {
      const key = isoDay(cursor);
      weekBuckets.set(key, emptyBucket());
      if (key >= lastWeek) break;
    }
    const monthBuckets = new Map<string, CrateBucket>();
    const lastMonth = iso.slice(0, 7);
    for (
      let cursor = dayDate(`${isoDay(start).slice(0, 7)}-01`);
      ;
      cursor = new Date(
        Date.UTC(cursor.getUTCFullYear(), cursor.getUTCMonth() + 1, 1),
      )
    ) {
      const key = isoDay(cursor).slice(0, 7);
      monthBuckets.set(key, emptyBucket());
      if (key >= lastMonth) break;
    }

    for (const row of periodRows) {
      const key = isoDay(row.date);
      const dayBucket = dayBuckets.get(key);
      if (dayBucket) addToBucket(dayBucket, row, prices);
      const weekBucket = weekBuckets.get(weekStartIso(row.date));
      if (weekBucket) addToBucket(weekBucket, row, prices);
      const monthBucket = monthBuckets.get(key.slice(0, 7));
      if (monthBucket) addToBucket(monthBucket, row, prices);
    }

    const toPeriodRow = (
      key: string,
      bucket: CrateBucket,
      bounds: { from: string; to: string },
    ): CratePeriodRowDto => ({
      key,
      ...bounds,
      ...normalizeBucket(bucket),
    });

    const dayRows = [...dayBuckets.entries()].map(([key, bucket]) =>
      toPeriodRow(key, bucket, { from: key, to: key }),
    );
    const weekRows = [...weekBuckets.entries()].map(([key, bucket]) => {
      const end = isoDay(addDays(dayDate(key), 6));
      return toPeriodRow(key, bucket, { from: key, to: end > iso ? iso : end });
    });
    const monthRows = [...monthBuckets.entries()].map(([key, bucket]) =>
      toPeriodRow(key, bucket, monthBounds(key, iso)),
    );

    const conformity = { conform: 0, missing: 0, excess: 0, noReference: 0 };
    for (const row of periodRows) {
      if (!row.referenceDate) {
        conformity.noReference += 1;
        continue;
      }
      const missing = missingOf(row);
      if (missing.small + missing.large > 0) {
        conformity.missing += 1;
      } else if (hasVariance(row)) {
        conformity.excess += 1;
      } else {
        conformity.conform += 1;
      }
    }

    const byEmployee = new Map<
      string,
      {
        employeeName: string;
        employeeMatricule: string;
        bucket: CrateBucket;
      }
    >();
    for (const row of periodRows) {
      const entry = byEmployee.get(row.employeeId) ?? {
        employeeName: row.employeeName,
        employeeMatricule: row.employeeMatricule,
        bucket: emptyBucket(),
      };
      addToBucket(entry.bucket, row, prices);
      entry.employeeName = row.employeeName;
      entry.employeeMatricule = row.employeeMatricule;
      byEmployee.set(row.employeeId, entry);
    }
    const topDrivers = [...byEmployee.entries()]
      .map(([employeeId, entry]) => {
        const bucket = normalizeBucket(entry.bucket);
        return {
          employeeId,
          employeeName: entry.employeeName,
          employeeMatricule: entry.employeeMatricule,
          sheets: bucket.sheets,
          smallLoaded: bucket.smallLoaded,
          largeLoaded: bucket.largeLoaded,
          smallDeposited: bucket.smallDeposited,
          largeDeposited: bucket.largeDeposited,
          varianceSheets: bucket.varianceSheets,
          missingValue: bucket.missingValue,
          kmDriven: bucket.kmDriven,
          fuelLiters: bucket.fuelLiters,
        };
      })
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
          hasVariance(row),
      )
      .map((row) => ({
        id: row.id,
        date: isoDay(row.date),
        employeeId: row.employeeId,
        employeeName: row.employeeName,
        smallVariance: row.smallDeposited - row.smallRefDeposited,
        largeVariance: row.largeDeposited - row.largeRefDeposited,
        missingValue: missingValueOf(row, prices),
      }))
      .sort((a, b) => b.missingValue - a.missingValue)
      .slice(0, 10);

    const covered = new Set(todaySheets.map((s) => s.employeeId)).size;
    const driversExpected = roundsToday.length;
    const today = accumulate(todaySheets);

    return {
      generatedAt: new Date().toISOString(),
      days,
      prices,
      today: {
        date: iso,
        sheets: todaySheets.length,
        validated: todaySheets.filter(
          (s) => s.status === DlvCrateSheetStatus.VALIDATED,
        ).length,
        driversExpected,
        driversCovered: covered,
        driversPending: Math.max(0, driversExpected - covered),
        portalDrafts: todaySheets.filter(
          (s) =>
            s.source === DlvCrateSheetSource.PORTAL &&
            s.status === DlvCrateSheetStatus.DRAFT,
        ).length,
        smallDeposited: today.smallDeposited,
        largeDeposited: today.largeDeposited,
        smallLoaded: today.smallLoaded,
        largeLoaded: today.largeLoaded,
        varianceSheets: today.varianceSheets,
        missingValue: today.missingValue,
        kmDriven: today.kmDriven,
        fuelLiters: today.fuelLiters,
        fuelAmount: today.fuelAmount,
      },
      totals,
      conformity,
      formatSplit: {
        smallLoaded: totals.smallLoaded,
        largeLoaded: totals.largeLoaded,
        smallDeposited: totals.smallDeposited,
        largeDeposited: totals.largeDeposited,
      },
      series: dayRows,
      periods: {
        days: dayRows,
        weeks: weekRows,
        months: monthRows,
      },
      topDrivers,
      fuel: await this.fuelBreakdown(companyId, periodRows),
      anomalies,
    };
  }

  async driverDetail(
    companyId: string,
    employeeId: string,
    opts: { days?: number } = {},
  ): Promise<CrateDriverDetailDto> {
    const days = clamp(Math.trunc(opts.days ?? 30), 7, 120);
    const iso = todayIso();
    const day = dayDate(iso);
    const start = addDays(day, -(days - 1));

    const employee = await this.prisma.hrEmployee.findFirst({
      where: { companyId, id: employeeId, deletedAt: null },
      select: {
        id: true,
        displayName: true,
        matricule: true,
        status: true,
      },
    });
    if (!employee) {
      throw new DeliveryException(
        DELIVERY_ERROR_CODES.CRATE_EMPLOYEE_NOT_FOUND,
        'Livreur (salarié) introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }

    const [prices, historyRows, todayRow, consignedRows, vehicles, defaults] =
      await Promise.all([
        this.cratePrices(companyId),
        this.prisma.dlvCrateSheet.findMany({
          where: {
            companyId,
            employeeId,
            deletedAt: null,
            date: { gte: start, lte: day },
          },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          take: 500,
        }),
        this.prisma.dlvCrateSheet.findFirst({
          where: { companyId, employeeId, deletedAt: null, date: day },
        }),
        this.prisma.dlvCrateClientEntry.findMany({
          where: { companyId, employeeId, deletedAt: null },
          orderBy: [{ date: 'desc' }, { createdAt: 'desc' }],
          take: 200,
          include: {
            customer: {
              select: {
                code: true,
                nickname: true,
                party: { select: { legalName: true } },
              },
            },
          },
        }),
        this.fleet.listActiveVehiclesBrief(companyId),
        this.fleet.driverVehicleDefaults(companyId, [employeeId]),
      ]);

    const bucket = normalizeBucket(
      historyRows.reduce((acc, row) => {
        addToBucket(acc, row, prices);
        return acc;
      }, emptyBucket()),
    );
    const recoveryDue = money3(
      historyRows
        .filter((row) => row.status === DlvCrateSheetStatus.VALIDATED)
        .reduce((n, row) => n + missingValueOf(row, prices), 0),
    );
    const kmSheets = historyRows.filter((row) => row.kmDriven !== null).length;
    const validatedRows = historyRows.filter(
      (row) => row.status === DlvCrateSheetStatus.VALIDATED,
    );
    const fuel = await this.fuelBreakdown(companyId, validatedRows);
    const clients = await this.clientShare(companyId, validatedRows);

    return {
      driver: {
        id: employee.id,
        displayName: employee.displayName,
        matricule: employee.matricule,
        status: employee.status,
      },
      days,
      prices,
      today: todayRow ? sheetDto(todayRow, prices) : null,
      vehicles,
      defaultVehicleId: defaults.get(employeeId)?.vehicleId ?? null,
      kpis: {
        sheets: bucket.sheets,
        validated: validatedRows.length,
        smallLoaded: bucket.smallLoaded,
        largeLoaded: bucket.largeLoaded,
        smallDeposited: bucket.smallDeposited,
        largeDeposited: bucket.largeDeposited,
        varianceSheets: bucket.varianceSheets,
        missingSmall: bucket.missingSmall,
        missingLarge: bucket.missingLarge,
        missingValue: bucket.missingValue,
        recoveryDue,
        kmDriven: bucket.kmDriven,
        fuelLiters: bucket.fuelLiters,
        fuelAmount: bucket.fuelAmount,
        avgKmPerSheet:
          kmSheets > 0 ? Math.round((bucket.kmDriven / kmSheets) * 10) / 10 : 0,
        l100: fuel.l100,
        costPerKm: fuel.costPerKm,
        pricePerLiter: fuel.pricePerLiter,
      },
      history: historyRows.map((row) => sheetDto(row, prices)),
      fuelByVehicle: fuel.byVehicle,
      clients,
      consignes: consignedRows.map((row) => ({
        id: row.id,
        date: isoDay(row.date),
        customerId: row.customerId,
        customerName:
          row.customer.party?.legalName ??
          row.customer.nickname ??
          row.customer.code,
        customerCode: row.customer.code,
        smallDelivered: row.smallDelivered,
        smallReturned: row.smallReturned,
        largeDelivered: row.largeDelivered,
        largeReturned: row.largeReturned,
        notes: row.notes,
      })),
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
        include: { employee: { select: { displayName: true } } },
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
        employeeId: row.employeeId,
        employeeName: row.employee?.displayName ?? null,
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
    let employeeName: string | null = null;
    if (dto.employeeId) {
      const employee = await this.prisma.hrEmployee.findFirst({
        where: { companyId, id: dto.employeeId, deletedAt: null },
        select: { displayName: true },
      });
      if (!employee) {
        throw new DeliveryException(
          DELIVERY_ERROR_CODES.CRATE_EMPLOYEE_NOT_FOUND,
          'Livreur (salarié) introuvable.',
          HttpStatus.NOT_FOUND,
        );
      }
      employeeName = employee.displayName;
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
        employeeId: dto.employeeId ?? null,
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
        employeeId: row.employeeId,
        employeeName,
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
