import { HttpStatus, Injectable, Logger, Optional } from '@nestjs/common';
import {
  DlvRoundStatus,
  FltAssignment,
  FltFuelCard,
  FltFuelCardAssignment,
  FltFuelCardStatus,
  FltFuelFillType,
  FltFuelReviewStatus,
  FltFuelType,
  FltLogKind,
  FltVehicle,
  FltVehicleLog,
  FltVehicleReading,
  FltVehicleStatus,
  Prisma,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../audit/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  FLEET_ERROR_CODES,
  FLEET_EVENT_TYPES,
  FLEET_LOG_KINDS,
  FLEET_VEHICLE_STATUSES,
} from './fleet.constants';
import {
  computeFuelStats,
  normalizeCalibration,
  type FuelCalibrationPoint,
  type FuelLogInput,
  type FuelReadingInput,
  type FuelStats,
  type FuelVehicleParams,
} from './fleet-fuel';
import {
  AssignFuelCardDto,
  CreateAssignmentDto,
  CreateFuelCardDto,
  CreateVehicleDto,
  CreateVehicleLogDto,
  FleetDriverAssignmentsQueryDto,
  FleetDriverLookupQueryDto,
  FleetDriverVehicleQueryDto,
  FleetFuelCardQueryDto,
  FleetFuelRangeQueryDto,
  FleetGaugeCalibrationPointDto,
  SaveFleetReadingsDto,
  UpdateFuelCardDto,
  UpdateVehicleDriverDto,
  UpdateVehicleDto,
} from './fleet.dto';
import { FleetException } from './fleet.exception';
import { FleetFuelAccountingService } from './fleet-fuel-accounting.service';

const DRIVER_EMPLOYEE_SELECT = {
  id: true,
  displayName: true,
  matricule: true,
  status: true,
} as const;

const DRIVER_VEHICLE_SELECT = {
  id: true,
  code: true,
  plate: true,
  status: true,
  version: true,
} as const;

const DRIVER_ASSIGNMENT_INCLUDE = {
  employee: { select: DRIVER_EMPLOYEE_SELECT },
  vehicle: { select: DRIVER_VEHICLE_SELECT },
} as const;

type DriverAssignmentRow = Prisma.FltVehicleDriverAssignmentGetPayload<{
  include: typeof DRIVER_ASSIGNMENT_INCLUDE;
}>;

export type FleetVehicleDto = {
  id: string;
  companyId: string;
  code: string;
  plate: string;
  capacityKg: string | null;
  cold: boolean;
  odometerKm: string | null;
  tankCapacityL: string | null;
  consumptionRefL100: string | null;
  fuelType: FltFuelType | null;
  gaugeCalibration: FuelCalibrationPoint[] | null;
  reeferConsumptionLh: string | null;
  reeferHoursPerDay: string | null;
  fuelAlertThresholdPct: number | null;
  usualDriverLabel: string | null;
  nextServiceKm: string | null;
  nextServiceAt: string | null;
  serviceDue: boolean;
  status: FltVehicleStatus;
  notes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type FleetReadingDto = {
  id: string;
  companyId: string;
  vehicleId: string;
  readOn: string;
  odometerKm: string;
  gaugePercent: number;
  litersInTank: string | null;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type FleetDailyReadingItemDto = {
  vehicle: FleetVehicleDto;
  reading: FleetReadingDto | null;
};

/** Véhicule proposé à la saisie caisses (liste minimale). */
export type FleetVehicleBriefDto = {
  id: string;
  code: string;
  plate: string;
  usualDriverLabel: string | null;
};

/** Carburant d'une feuille de quai validée, converti en plein Flotte. */
export type CrateSheetFuelInput = {
  vehicleId: string;
  occurredAt: Date;
  liters: number;
  amountTnd: number;
  employeeLabel?: string | null;
  notes?: string | null;
  actorUserId: string;
};

export type FleetVehicleLogDto = {
  id: string;
  companyId: string;
  vehicleId: string;
  fuelCardId: string | null;
  kind: FltLogKind;
  fuelFillType: FltFuelFillType | null;
  fuelReviewStatus: FltFuelReviewStatus | null;
  fuelStation: string | null;
  vatRatePct: string | null;
  apBillId: string | null;
  createdByUserId: string | null;
  occurredAt: string;
  odometerKm: string | null;
  liters: string | null;
  amountTnd: string | null;
  notes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
};

export type FleetAssignmentDto = {
  id: string;
  companyId: string;
  roundId: string;
  vehicleId: string;
  driverLabel: string;
  payloadKg: string | null;
  notes: string | null;
  assignedAt: string;
  cancelledAt: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  vehicle?: Pick<
    FleetVehicleDto,
    'id' | 'code' | 'plate' | 'cold' | 'capacityKg' | 'status'
  >;
  round?: {
    id: string;
    date: string;
    driverLabel: string;
    status: DlvRoundStatus;
  };
};

export type FleetAssignHintsDto = {
  roundId: string;
  requiresCold: boolean;
  perishableProductCount: number;
};

export type FleetFuelCardHolderDto = {
  employeeId: string;
  employeeName: string;
  employeeMatricule: string;
  assignedAt: string;
};

export type FleetFuelCardDto = {
  id: string;
  companyId: string;
  label: string;
  provider: string | null;
  last4: string;
  status: FltFuelCardStatus;
  notes: string | null;
  version: number;
  createdAt: string;
  updatedAt: string;
  holder: FleetFuelCardHolderDto | null;
};

export type FleetFuelCardAssignmentDto = {
  id: string;
  companyId: string;
  cardId: string;
  employeeId: string;
  employeeName: string;
  employeeMatricule: string;
  assignedAt: string;
  releasedAt: string | null;
  assignedByUserId: string;
  releasedByUserId: string | null;
};

export type FleetFuelCardUsageDto = {
  cardId: string;
  fills: number;
  liters: number;
  amountTnd: number;
};

export type FleetFuelCardsOverviewDto = {
  from: string;
  to: string;
  totals: { fills: number; liters: number; amountTnd: number };
  cards: Array<
    FleetFuelCardDto & {
      usage: FleetFuelCardUsageDto;
    }
  >;
  byDriver: Array<{
    employeeId: string | null;
    employeeName: string;
    employeeMatricule: string | null;
    fills: number;
    liters: number;
    amountTnd: number;
  }>;
};

const FUEL_CARD_INCLUDE = {
  assignments: {
    where: { releasedAt: null },
    orderBy: [{ assignedAt: 'desc' as const }, { id: 'desc' as const }],
    take: 1,
  },
};

type FuelCardRow = Prisma.FltFuelCardGetPayload<{
  include: typeof FUEL_CARD_INCLUDE;
}>;

@Injectable()
export class FleetService {
  private readonly logger = new Logger(FleetService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly outbox: OutboxService,
    private readonly audit: AuditService,
    @Optional()
    private readonly fuelAccounting?: FleetFuelAccountingService,
  ) {}

  async listDrivers(companyId: string, query: FleetDriverLookupQueryDto) {
    const limit = query.limit ?? 50;
    const q = query.q?.trim();
    const where: Prisma.HrEmployeeWhereInput = {
      companyId,
      deletedAt: null,
      status: 'ACTIVE',
      ...(q
        ? {
            OR: [
              { displayName: { contains: q, mode: 'insensitive' } },
              { matricule: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    if (
      query.cursor &&
      !(await this.prisma.hrEmployee.findFirst({
        where: { ...where, id: query.cursor },
        select: { id: true },
      }))
    ) {
      throwInvalidDriverCursor();
    }
    const rows = await this.prisma.hrEmployee.findMany({
      where,
      select: DRIVER_EMPLOYEE_SELECT,
      orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const items = rows.slice(0, limit);
    return {
      items,
      nextCursor: rows.length > limit ? items[items.length - 1].id : null,
    };
  }

  async listDriverVehicles(
    companyId: string,
    query: FleetDriverVehicleQueryDto,
  ) {
    const limit = query.limit ?? 50;
    const q = query.q?.trim();
    const where: Prisma.FltVehicleWhereInput = {
      companyId,
      deletedAt: null,
      ...(query.id ? { id: query.id } : {}),
      ...(q
        ? {
            OR: [
              { code: { contains: q, mode: 'insensitive' } },
              { plate: { contains: q, mode: 'insensitive' } },
            ],
          }
        : {}),
    };
    if (
      query.cursor &&
      ((query.id && query.id !== query.cursor) ||
        !(await this.prisma.fltVehicle.findFirst({
          where: { ...where, id: query.cursor },
          select: { id: true },
        })))
    ) {
      throwInvalidDriverCursor();
    }
    const rows = await this.prisma.fltVehicle.findMany({
      where,
      select: {
        ...DRIVER_VEHICLE_SELECT,
        driverAssignments: {
          where: { companyId, releasedAt: null },
          include: { employee: { select: DRIVER_EMPLOYEE_SELECT } },
          take: 1,
        },
      },
      orderBy: [{ code: 'asc' }, { id: 'asc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const items = rows
      .slice(0, limit)
      .map((row) =>
        serializeDriverVehicle(row, row.driverAssignments[0] ?? null),
      );
    return {
      items,
      nextCursor: rows.length > limit ? items[items.length - 1].id : null,
    };
  }

  async listDriverAssignments(
    companyId: string,
    query: FleetDriverAssignmentsQueryDto,
  ) {
    if (Boolean(query.vehicleId) === Boolean(query.employeeId)) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_FILTER,
        'Choose exactly one vehicleId or employeeId.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (query.vehicleId) {
      await this.findActiveVehicle(companyId, query.vehicleId);
    } else if (
      !(await this.prisma.hrEmployee.findFirst({
        where: { id: query.employeeId, companyId, deletedAt: null },
        select: { id: true },
      }))
    ) {
      throw new FleetException(
        FLEET_ERROR_CODES.NOT_FOUND,
        'Employee not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    const where: Prisma.FltVehicleDriverAssignmentWhereInput = {
      companyId,
      ...(query.vehicleId
        ? { vehicleId: query.vehicleId }
        : { employeeId: query.employeeId }),
      ...(query.currentOnly === '1'
        ? { releasedAt: null, vehicle: { deletedAt: null } }
        : {}),
    };
    if (
      query.cursor &&
      !(await this.prisma.fltVehicleDriverAssignment.findFirst({
        where: { ...where, id: query.cursor },
        select: { id: true },
      }))
    ) {
      throwInvalidDriverCursor();
    }
    const limit = query.limit ?? 20;
    const rows = await this.prisma.fltVehicleDriverAssignment.findMany({
      where,
      include: DRIVER_ASSIGNMENT_INCLUDE,
      orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(query.cursor ? { cursor: { id: query.cursor }, skip: 1 } : {}),
    });
    const items = rows.slice(0, limit).map(serializeDriverAssignment);
    return {
      items,
      nextCursor: rows.length > limit ? items[items.length - 1].id : null,
    };
  }

  async updateVehicleDriver(
    companyId: string,
    vehicleId: string,
    dto: UpdateVehicleDriverDto,
    actorUserId: string,
  ) {
    return this.prisma.$transaction(async (tx) => {
      // Serialize both assignment changes and version checks on the vehicle row.
      await tx.$queryRaw`
        SELECT id FROM flt_vehicle
        WHERE id = ${vehicleId}::uuid AND company_id = ${companyId}::uuid AND deleted_at IS NULL
        FOR UPDATE
      `;
      const vehicle = await tx.fltVehicle.findFirst({
        where: { id: vehicleId, companyId, deletedAt: null },
      });
      if (!vehicle) {
        throw new FleetException(
          FLEET_ERROR_CODES.NOT_FOUND,
          'Vehicle not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (vehicle.version !== dto.version) {
        throw new FleetException(
          FLEET_ERROR_CODES.VERSION_CONFLICT,
          'Vehicle version conflict.',
          HttpStatus.CONFLICT,
        );
      }
      if (
        dto.employeeId !== null &&
        vehicle.status === FltVehicleStatus.ARCHIVED
      ) {
        throw new FleetException(
          FLEET_ERROR_CODES.VEHICLE_NOT_ACTIVE,
          'Cannot assign an archived vehicle.',
          HttpStatus.CONFLICT,
        );
      }
      let employee: Prisma.HrEmployeeGetPayload<{
        select: typeof DRIVER_EMPLOYEE_SELECT;
      }> | null = null;
      if (dto.employeeId !== null) {
        await tx.$queryRaw`
          SELECT id FROM hr_employee
          WHERE id = ${dto.employeeId}::uuid AND company_id = ${companyId}::uuid AND deleted_at IS NULL
          FOR SHARE
        `;
        employee = await tx.hrEmployee.findFirst({
          where: {
            id: dto.employeeId,
            companyId,
            deletedAt: null,
            status: 'ACTIVE',
          },
          select: DRIVER_EMPLOYEE_SELECT,
        });
        if (!employee) {
          throw new FleetException(
            FLEET_ERROR_CODES.INVALID_DRIVER,
            'Choose an active employee from this company.',
            HttpStatus.BAD_REQUEST,
          );
        }
      }
      const current = await tx.fltVehicleDriverAssignment.findFirst({
        where: { companyId, vehicleId, releasedAt: null },
        include: DRIVER_ASSIGNMENT_INCLUDE,
      });
      if ((current?.employeeId ?? null) === dto.employeeId) {
        return {
          vehicle: serializeDriverVehicle(vehicle, current),
          assignment: current ? serializeDriverAssignment(current) : null,
        };
      }
      const changedAt = new Date();
      const result = await tx.fltVehicle.updateMany({
        where: {
          id: vehicleId,
          companyId,
          deletedAt: null,
          version: dto.version,
        },
        data: { version: { increment: 1 } },
      });
      if (result.count !== 1) {
        throw new FleetException(
          FLEET_ERROR_CODES.VERSION_CONFLICT,
          'Vehicle version conflict.',
          HttpStatus.CONFLICT,
        );
      }
      if (current) {
        await tx.fltVehicleDriverAssignment.update({
          where: { id: current.id, companyId, releasedAt: null },
          data: { releasedAt: changedAt, releasedByUserId: actorUserId },
        });
      }
      const assignment = employee
        ? await tx.fltVehicleDriverAssignment.create({
            data: {
              companyId,
              vehicleId,
              employeeId: employee.id,
              employeeName: employee.displayName,
              employeeMatricule: employee.matricule,
              assignedAt: changedAt,
              assignedByUserId: actorUserId,
            },
            include: DRIVER_ASSIGNMENT_INCLUDE,
          })
        : null;
      const updatedVehicle = { ...vehicle, version: vehicle.version + 1 };
      await this.audit.append(tx, {
        companyId,
        actorUserId,
        action: 'fleet.vehicle.driver.changed',
        entityType: 'flt_vehicle',
        entityId: vehicleId,
        beforeJson: {
          version: vehicle.version,
          assignmentId: current?.id ?? null,
          employeeId: current?.employeeId ?? null,
          employeeName: current?.employeeName ?? null,
          employeeMatricule: current?.employeeMatricule ?? null,
        },
        afterJson: {
          version: updatedVehicle.version,
          assignmentId: assignment?.id ?? null,
          employeeId: employee?.id ?? null,
          employeeName: employee?.displayName ?? null,
          employeeMatricule: employee?.matricule ?? null,
          changedAt: changedAt.toISOString(),
        },
      });
      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'flt_vehicle',
        aggregateId: vehicleId,
        eventType: FLEET_EVENT_TYPES.VEHICLE_UPDATED,
        payloadJson: {
          vehicleId,
          code: vehicle.code,
          plate: vehicle.plate,
          cold: vehicle.cold,
          status: vehicle.status,
          version: updatedVehicle.version,
        },
      });
      return {
        vehicle: serializeDriverVehicle(updatedVehicle, assignment),
        assignment: assignment ? serializeDriverAssignment(assignment) : null,
      };
    });
  }

  async listVehicles(
    companyId: string,
    opts: {
      q?: string;
      status?: string;
      limit?: number;
      cursor?: string;
    } = {},
  ): Promise<{ items: FleetVehicleDto[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
    const where: Prisma.FltVehicleWhereInput = {
      companyId,
      deletedAt: null,
    };
    if (opts.status?.trim()) {
      if (!isVehicleStatus(opts.status.trim())) {
        throw new FleetException(
          FLEET_ERROR_CODES.INVALID_STATUS,
          'Invalid vehicle status filter.',
          HttpStatus.BAD_REQUEST,
        );
      }
      where.status = opts.status.trim() as FltVehicleStatus;
    }
    if (opts.q?.trim()) {
      const q = opts.q.trim();
      where.OR = [
        { code: { contains: q, mode: 'insensitive' } },
        { plate: { contains: q, mode: 'insensitive' } },
        { notes: { contains: q, mode: 'insensitive' } },
      ];
    }

    const rows = await this.prisma.fltVehicle.findMany({
      where,
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(opts.cursor
        ? { cursor: { id: opts.cursor }, skip: 1 }
        : {}),
    });

    const page = rows.slice(0, limit);
    const nextCursor = rows.length > limit ? page[page.length - 1].id : null;
    return { items: page.map(serializeVehicle), nextCursor };
  }

  async getVehicle(companyId: string, id: string): Promise<FleetVehicleDto> {
    return serializeVehicle(await this.findActiveVehicle(companyId, id));
  }

  /** Véhicules actifs proposés lors de la saisie caisses / carburant. */
  async listActiveVehiclesBrief(
    companyId: string,
  ): Promise<FleetVehicleBriefDto[]> {
    const rows = await this.prisma.fltVehicle.findMany({
      where: {
        companyId,
        deletedAt: null,
        status: FltVehicleStatus.ACTIVE,
      },
      orderBy: [{ plate: 'asc' }, { code: 'asc' }],
      select: { id: true, code: true, plate: true, usualDriverLabel: true },
    });
    return rows;
  }

  /** Véhicule actuellement affecté à chaque salarié (affectations ouvertes). */
  async driverVehicleDefaults(
    companyId: string,
    employeeIds: string[],
  ): Promise<Map<string, { vehicleId: string; plate: string }>> {
    const map = new Map<string, { vehicleId: string; plate: string }>();
    if (employeeIds.length === 0) return map;
    const rows = await this.prisma.fltVehicleDriverAssignment.findMany({
      where: {
        companyId,
        employeeId: { in: employeeIds },
        releasedAt: null,
        vehicle: {
          deletedAt: null,
          status: FltVehicleStatus.ACTIVE,
        },
      },
      orderBy: [{ assignedAt: 'desc' }],
      select: { employeeId: true, vehicleId: true, vehicle: { select: { plate: true } } },
    });
    for (const row of rows) {
      if (!map.has(row.employeeId)) {
        map.set(row.employeeId, {
          vehicleId: row.vehicleId,
          plate: row.vehicle.plate,
        });
      }
    }
    return map;
  }

  /**
   * Plein de carburant créé depuis une feuille de quai validée.
   * Aucun relevé d'odomètre (la feuille ne porte que la distance du jour) :
   * le plein alimente les totaux litres/montant et la facture AP.
   */
  async recordCrateSheetFuel(
    companyId: string,
    input: CrateSheetFuelInput,
  ): Promise<{ id: string; plate: string; apBillId: string | null }> {
    const vehicle = await this.prisma.fltVehicle.findFirst({
      where: {
        id: input.vehicleId,
        companyId,
        deletedAt: null,
        status: FltVehicleStatus.ACTIVE,
      },
    });
    if (!vehicle) {
      throw new FleetException(
        FLEET_ERROR_CODES.NOT_FOUND,
        'Active vehicle not found for fuel entry.',
        HttpStatus.NOT_FOUND,
      );
    }

    const created = await this.prisma.$transaction(async (tx) => {
      const log = await tx.fltVehicleLog.create({
        data: {
          companyId,
          vehicleId: vehicle.id,
          kind: FltLogKind.FUEL,
          fuelFillType: FltFuelFillType.FULL,
          fuelReviewStatus: FltFuelReviewStatus.PENDING,
          vatRatePct: new Prisma.Decimal(19),
          createdByUserId: input.actorUserId,
          occurredAt: input.occurredAt,
          liters: new Prisma.Decimal(input.liters),
          amountTnd: new Prisma.Decimal(input.amountTnd),
          notes:
            input.notes?.trim() ||
            `Feuille de quai — ${input.employeeLabel ?? 'livreur'}`,
        },
      });

      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'flt_vehicle_log',
        aggregateId: log.id,
        eventType: FLEET_EVENT_TYPES.VEHICLE_LOG_CREATED,
        payloadJson: {
          logId: log.id,
          vehicleId: vehicle.id,
          kind: log.kind,
          odometerKm: null,
        },
      });

      await this.audit.append(tx, {
        companyId,
        actorUserId: input.actorUserId,
        action: 'fleet.vehicle.log.created',
        entityType: 'flt_vehicle_log',
        entityId: log.id,
        afterJson: serializeLog(log),
      });

      return log;
    });

    let apBillId = created.apBillId;
    if (this.fuelAccounting && created.amountTnd) {
      try {
        const billId = await this.fuelAccounting.postFuelBill(
          companyId,
          created,
          vehicle.plate,
        );
        if (billId) {
          const updated = await this.prisma.fltVehicleLog.update({
            where: { id: created.id },
            data: { apBillId: billId },
          });
          apBillId = updated.apBillId;
        }
      } catch (error) {
        this.logger.warn(
          `Fuel AP bill failed for crate sheet log ${created.id}: ${
            error instanceof Error ? error.message : String(error)
          }`,
        );
      }
    }

    return { id: created.id, plate: vehicle.plate, apBillId };
  }

  async listDailyReadings(
    companyId: string,
    readOnRaw?: string,
  ): Promise<{ readOn: string; items: FleetDailyReadingItemDto[] }> {
    const readOn = normalizeReadOn(readOnRaw);
    const readOnDate = dateOnlyToUtc(readOn);
    const [vehicles, readings] = await Promise.all([
      this.prisma.fltVehicle.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: { not: FltVehicleStatus.ARCHIVED },
        },
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.fltVehicleReading.findMany({
        where: { companyId, readOn: readOnDate },
      }),
    ]);
    const byVehicle = new Map(
      readings.map((reading) => [reading.vehicleId, reading]),
    );
    return {
      readOn,
      items: vehicles.map((vehicle) => ({
        vehicle: serializeVehicle(vehicle),
        reading: byVehicle.get(vehicle.id)
          ? serializeReading(byVehicle.get(vehicle.id)!)
          : null,
      })),
    };
  }

  async saveDailyReadings(
    companyId: string,
    dto: SaveFleetReadingsDto,
    actorUserId: string,
  ): Promise<{
    readOn: string;
    items: Array<{
      vehicleId: string;
      reading: FleetReadingDto;
      created: boolean;
    }>;
  }> {
    const readOn = normalizeReadOn(dto.readOn);
    if (readOn > todayIso()) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_READING,
        'A reading cannot be recorded for a future date.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const readOnDate = dateOnlyToUtc(readOn);
    const seen = new Set<string>();
    for (const item of dto.items) {
      if (seen.has(item.vehicleId)) {
        throw new FleetException(
          FLEET_ERROR_CODES.READING_DUPLICATE,
          'A vehicle appears more than once in the reading batch.',
          HttpStatus.BAD_REQUEST,
        );
      }
      seen.add(item.vehicleId);
    }
    const ids = [...seen];
    const vehicles = await this.prisma.fltVehicle.findMany({
      where: { companyId, id: { in: ids }, deletedAt: null },
    });
    const byId = new Map(vehicles.map((vehicle) => [vehicle.id, vehicle]));
    for (const item of dto.items) {
      const vehicle = byId.get(item.vehicleId);
      if (!vehicle) {
        throw new FleetException(
          FLEET_ERROR_CODES.NOT_FOUND,
          'Vehicle not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (vehicle.status === FltVehicleStatus.ARCHIVED) {
        throw new FleetException(
          FLEET_ERROR_CODES.VEHICLE_NOT_ACTIVE,
          'Cannot record a reading for an archived vehicle.',
          HttpStatus.CONFLICT,
        );
      }
      if (
        item.litersInTank !== undefined &&
        vehicle.tankCapacityL !== null &&
        item.litersInTank > Number(vehicle.tankCapacityL.toString()) * 1.05
      ) {
        throw new FleetException(
          FLEET_ERROR_CODES.INVALID_LITERS,
          'litersInTank exceeds the tank capacity.',
          HttpStatus.BAD_REQUEST,
        );
      }
    }

    const [previousRows, existingRows] = await Promise.all([
      this.prisma.fltVehicleReading.findMany({
        where: {
          companyId,
          vehicleId: { in: ids },
          readOn: { lt: readOnDate },
        },
        orderBy: [{ vehicleId: 'asc' }, { readOn: 'desc' }],
      }),
      this.prisma.fltVehicleReading.findMany({
        where: { companyId, vehicleId: { in: ids }, readOn: readOnDate },
      }),
    ]);
    const previous = new Map<string, FltVehicleReading>();
    for (const row of previousRows) {
      if (!previous.has(row.vehicleId)) previous.set(row.vehicleId, row);
    }
    for (const item of dto.items) {
      const before = previous.get(item.vehicleId);
      if (before && item.odometerKm < Number(before.odometerKm.toString())) {
        throw new FleetException(
          FLEET_ERROR_CODES.INVALID_ODOMETER,
          `odometerKm cannot be lower than the ${before.readOn
            .toISOString()
            .slice(0, 10)} reading.`,
          HttpStatus.BAD_REQUEST,
        );
      }
    }
    const existing = new Map(
      existingRows.map((row) => [row.vehicleId, row]),
    );

    const result = await this.prisma.$transaction(async (tx) => {
      const saved: Array<{
        vehicleId: string;
        reading: FleetReadingDto;
        created: boolean;
      }> = [];
      for (const item of dto.items) {
        const vehicle = byId.get(item.vehicleId)!;
        const data = {
          companyId,
          vehicleId: item.vehicleId,
          readOn: readOnDate,
          odometerKm: new Prisma.Decimal(item.odometerKm),
          gaugePercent: item.gaugePercent,
          litersInTank:
            item.litersInTank !== undefined
              ? new Prisma.Decimal(item.litersInTank)
              : null,
          createdByUserId: actorUserId,
        };
        const current = existing.get(item.vehicleId);
        const row = current
          ? await tx.fltVehicleReading.update({
              where: {
                vehicleId_readOn: {
                  vehicleId: item.vehicleId,
                  readOn: readOnDate,
                },
              },
              data,
            })
          : await tx.fltVehicleReading.create({ data });

        const currentOdo = vehicle.odometerKm
          ? Number(vehicle.odometerKm.toString())
          : null;
        if (currentOdo === null || item.odometerKm > currentOdo) {
          await tx.fltVehicle.update({
            where: { id: item.vehicleId },
            data: {
              odometerKm: new Prisma.Decimal(item.odometerKm),
              version: { increment: 1 },
            },
          });
        }

        await this.outbox.enqueue(tx, {
          companyId,
          aggregateType: 'flt_vehicle_reading',
          aggregateId: row.id,
          eventType: FLEET_EVENT_TYPES.VEHICLE_READING_RECORDED,
          payloadJson: {
            readingId: row.id,
            vehicleId: item.vehicleId,
            readOn,
            odometerKm: row.odometerKm.toString(),
            gaugePercent: row.gaugePercent,
            litersInTank: row.litersInTank?.toString() ?? null,
          },
        });

        saved.push({
          vehicleId: item.vehicleId,
          reading: serializeReading(row),
          created: !current,
        });
      }
      return saved;
    });

    return { readOn, items: result };
  }

  async listVehicleReadings(
    companyId: string,
    vehicleId: string,
    opts: { from?: string; to?: string; limit?: number } = {},
  ): Promise<{ from: string; to: string; items: FleetReadingDto[] }> {
    await this.findActiveVehicle(companyId, vehicleId);
    const to = normalizeReadOn(opts.to);
    const from = normalizeReadOn(opts.from ?? shiftIso(to, -60));
    if (from > to) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_READING,
        'from must be before to.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const limit = Math.min(Math.max(opts.limit ?? 60, 1), 200);
    const rows = await this.prisma.fltVehicleReading.findMany({
      where: {
        companyId,
        vehicleId,
        readOn: { gte: dateOnlyToUtc(from), lte: dateOnlyToUtc(to) },
      },
      orderBy: [{ readOn: 'desc' }],
      take: limit,
    });
    return { from, to, items: rows.map(serializeReading) };
  }

  async getFuelStats(
    companyId: string,
    vehicleId: string,
    query: FleetFuelRangeQueryDto,
  ): Promise<{ vehicle: FleetVehicleDto; stats: FuelStats }> {
    const vehicle = await this.findActiveVehicle(companyId, vehicleId);
    const to = normalizeReadOn(query.to);
    const from = normalizeReadOn(query.from ?? shiftIso(to, -29));
    if (from > to) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_READING,
        'from must be before to.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const [readings, fills] = await Promise.all([
      this.prisma.fltVehicleReading.findMany({
        where: {
          companyId,
          vehicleId,
          readOn: { gte: dateOnlyToUtc(from), lte: dateOnlyToUtc(to) },
        },
        orderBy: [{ readOn: 'asc' }],
      }),
      this.prisma.fltVehicleLog.findMany({
        where: {
          companyId,
          vehicleId,
          deletedAt: null,
          kind: FltLogKind.FUEL,
          occurredAt: {
            gte: dateOnlyToUtc(from),
            lt: nextDayUtc(to),
          },
        },
        orderBy: [{ occurredAt: 'asc' }],
        select: {
          occurredAt: true,
          liters: true,
          amountTnd: true,
          odometerKm: true,
          fuelFillType: true,
        },
      }),
    ]);
    const stats = computeFuelStats({
      params: fuelParams(vehicle),
      readings: readings.map(toReadingInput),
      fills: fills.map(toFillInput),
      from,
      to,
      today: todayIso(),
    });
    return { vehicle: serializeVehicle(vehicle), stats };
  }

  async getFuelOverview(companyId: string, readOnRaw?: string) {
    const readOn = normalizeReadOn(readOnRaw);
    const from = shiftIso(readOn, -29);
    const [vehicles, readings, fills] = await Promise.all([
      this.prisma.fltVehicle.findMany({
        where: {
          companyId,
          deletedAt: null,
          status: { not: FltVehicleStatus.ARCHIVED },
        },
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
      }),
      this.prisma.fltVehicleReading.findMany({
        where: {
          companyId,
          readOn: { gte: dateOnlyToUtc(from), lte: dateOnlyToUtc(readOn) },
        },
        orderBy: [{ vehicleId: 'asc' }, { readOn: 'asc' }],
      }),
      this.prisma.fltVehicleLog.findMany({
        where: {
          companyId,
          deletedAt: null,
          kind: FltLogKind.FUEL,
          occurredAt: {
            gte: dateOnlyToUtc(from),
            lt: nextDayUtc(readOn),
          },
        },
        orderBy: [{ occurredAt: 'asc' }],
        select: {
          vehicleId: true,
          occurredAt: true,
          liters: true,
          amountTnd: true,
          odometerKm: true,
          fuelFillType: true,
        },
      }),
    ]);

    const readingsByVehicle = new Map<string, FltVehicleReading[]>();
    for (const reading of readings) {
      const list = readingsByVehicle.get(reading.vehicleId) ?? [];
      list.push(reading);
      readingsByVehicle.set(reading.vehicleId, list);
    }
    const fillsByVehicle = new Map<string, FuelLogInput[]>();
    for (const fill of fills) {
      const list = fillsByVehicle.get(fill.vehicleId) ?? [];
      list.push(toFillInput(fill));
      fillsByVehicle.set(fill.vehicleId, list);
    }

    const readOnDate = dateOnlyToUtc(readOn);
    let distanceKm = 0;
    let litersConsumed = 0;
    let litersPurchased = 0;
    let amountTnd = 0;
    let alertCount = 0;
    let overConsumption = 0;
    let missing = 0;

    const items = vehicles.map((vehicle) => {
      const vehicleReadings = readingsByVehicle.get(vehicle.id) ?? [];
      const stats = computeFuelStats({
        params: fuelParams(vehicle),
        readings: vehicleReadings.map(toReadingInput),
        fills: fillsByVehicle.get(vehicle.id) ?? [],
        from,
        to: readOn,
        today: readOn,
      });
      distanceKm += stats.window?.distanceKm ?? 0;
      litersConsumed += stats.window?.litersConsumed ?? 0;
      litersPurchased += stats.kpis.litersPurchased;
      amountTnd += stats.kpis.amountTnd;
      alertCount += stats.alerts.length;
      if (stats.alerts.some((alert) => alert.code === 'OVER_CONSUMPTION')) {
        overConsumption += 1;
      }
      const todayReading =
        vehicleReadings.find(
          (reading) => reading.readOn.getTime() === readOnDate.getTime(),
        ) ?? null;
      if (vehicle.status === FltVehicleStatus.ACTIVE && !todayReading) {
        missing += 1;
      }
      return {
        vehicle: serializeVehicle(vehicle),
        reading: todayReading ? serializeReading(todayReading) : null,
        stats,
      };
    });

    return {
      readOn,
      kpis: {
        vehicles: items.length,
        distanceKm: roundN(distanceKm, 1),
        litersConsumed: roundN(litersConsumed, 1),
        litersPurchased: roundN(litersPurchased, 1),
        amountTnd: roundN(amountTnd, 1),
        consumptionL100:
          distanceKm > 0 ? roundN((litersConsumed / distanceKm) * 100, 1) : null,
        alerts: alertCount,
        overConsumption,
        missing,
      },
      items,
    };
  }

  async createVehicle(
    companyId: string,
    dto: CreateVehicleDto,
  ): Promise<FleetVehicleDto> {
    const code = dto.code.trim();
    const plate = normalizePlate(dto.plate);
    if (dto.capacityKg !== undefined && dto.capacityKg < 0) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_CAPACITY,
        'capacityKg must be >= 0.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (dto.odometerKm !== undefined && dto.odometerKm < 0) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_ODOMETER,
        'odometerKm must be >= 0.',
        HttpStatus.BAD_REQUEST,
      );
    }
    assertFuelConfig(dto);

    try {
      const created = await this.prisma.$transaction(async (tx) => {
        const vehicle = await tx.fltVehicle.create({
          data: {
            companyId,
            code,
            plate,
            capacityKg:
              dto.capacityKg !== undefined
                ? new Prisma.Decimal(dto.capacityKg)
                : null,
            cold: dto.cold ?? false,
            odometerKm:
              dto.odometerKm !== undefined
                ? new Prisma.Decimal(dto.odometerKm)
                : null,
            tankCapacityL:
              dto.tankCapacityL !== undefined
                ? new Prisma.Decimal(dto.tankCapacityL)
                : null,
            consumptionRefL100:
              dto.consumptionRefL100 !== undefined
                ? new Prisma.Decimal(dto.consumptionRefL100)
                : null,
            fuelType: dto.fuelType ?? null,
            gaugeCalibration: calibrationJson(dto.gaugeCalibration),
            reeferConsumptionLh:
              dto.reeferConsumptionLh !== undefined
                ? new Prisma.Decimal(dto.reeferConsumptionLh)
                : null,
            reeferHoursPerDay:
              dto.reeferHoursPerDay !== undefined
                ? new Prisma.Decimal(dto.reeferHoursPerDay)
                : null,
            fuelAlertThresholdPct: dto.fuelAlertThresholdPct ?? 20,
            usualDriverLabel: dto.usualDriverLabel?.trim() || null,
            nextServiceKm:
              dto.nextServiceKm !== undefined
                ? new Prisma.Decimal(dto.nextServiceKm)
                : null,
            nextServiceAt: parseOptionalDate(dto.nextServiceAt),
            notes: dto.notes?.trim() || null,
            status: FltVehicleStatus.ACTIVE,
          },
        });

        await this.outbox.enqueue(tx, {
          companyId,
          aggregateType: 'flt_vehicle',
          aggregateId: vehicle.id,
          eventType: FLEET_EVENT_TYPES.VEHICLE_CREATED,
          payloadJson: {
            vehicleId: vehicle.id,
            code: vehicle.code,
            plate: vehicle.plate,
            cold: vehicle.cold,
            status: vehicle.status,
          },
        });

        return vehicle;
      });

      return serializeVehicle(created);
    } catch (err) {
      if (err instanceof FleetException) throw err;
      throwUniqueDup(err);
      throw err;
    }
  }

  async updateVehicle(
    companyId: string,
    id: string,
    dto: UpdateVehicleDto,
  ): Promise<FleetVehicleDto> {
    const existing = await this.findActiveVehicle(companyId, id);
    if (existing.version !== dto.version) {
      throw new FleetException(
        FLEET_ERROR_CODES.VERSION_CONFLICT,
        'Vehicle version conflict.',
        HttpStatus.CONFLICT,
      );
    }

    if (dto.status !== undefined && !isVehicleStatus(dto.status)) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_STATUS,
        'Invalid vehicle status.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (dto.capacityKg !== undefined && dto.capacityKg !== null && dto.capacityKg < 0) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_CAPACITY,
        'capacityKg must be >= 0.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (dto.odometerKm !== undefined && dto.odometerKm !== null && dto.odometerKm < 0) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_ODOMETER,
        'odometerKm must be >= 0.',
        HttpStatus.BAD_REQUEST,
      );
    }
    assertFuelConfig(dto);

    try {
      const updated = await this.prisma.$transaction(async (tx) => {
        const vehicle = await tx.fltVehicle.update({
          where: { id },
          data: {
            ...(dto.plate !== undefined
              ? { plate: normalizePlate(dto.plate) }
              : {}),
            ...(dto.capacityKg !== undefined
              ? {
                  capacityKg:
                    dto.capacityKg === null
                      ? null
                      : new Prisma.Decimal(dto.capacityKg),
                }
              : {}),
            ...(dto.cold !== undefined ? { cold: dto.cold } : {}),
            ...(dto.odometerKm !== undefined
              ? {
                  odometerKm:
                    dto.odometerKm === null
                      ? null
                      : new Prisma.Decimal(dto.odometerKm),
                }
              : {}),
            ...(dto.tankCapacityL !== undefined
              ? {
                  tankCapacityL:
                    dto.tankCapacityL === null
                      ? null
                      : new Prisma.Decimal(dto.tankCapacityL),
                }
              : {}),
            ...(dto.consumptionRefL100 !== undefined
              ? {
                  consumptionRefL100:
                    dto.consumptionRefL100 === null
                      ? null
                      : new Prisma.Decimal(dto.consumptionRefL100),
                }
              : {}),
            ...(dto.fuelType !== undefined
              ? { fuelType: dto.fuelType as FltFuelType | null }
              : {}),
            ...(dto.gaugeCalibration !== undefined
              ? { gaugeCalibration: calibrationJson(dto.gaugeCalibration) }
              : {}),
            ...(dto.reeferConsumptionLh !== undefined
              ? {
                  reeferConsumptionLh:
                    dto.reeferConsumptionLh === null
                      ? null
                      : new Prisma.Decimal(dto.reeferConsumptionLh),
                }
              : {}),
            ...(dto.reeferHoursPerDay !== undefined
              ? {
                  reeferHoursPerDay:
                    dto.reeferHoursPerDay === null
                      ? null
                      : new Prisma.Decimal(dto.reeferHoursPerDay),
                }
              : {}),
            ...(dto.fuelAlertThresholdPct !== undefined
              ? { fuelAlertThresholdPct: dto.fuelAlertThresholdPct }
              : {}),
            ...(dto.usualDriverLabel !== undefined
              ? {
                  usualDriverLabel: dto.usualDriverLabel?.trim() || null,
                }
              : {}),
            ...(dto.nextServiceKm !== undefined
              ? {
                  nextServiceKm:
                    dto.nextServiceKm === null
                      ? null
                      : new Prisma.Decimal(dto.nextServiceKm),
                }
              : {}),
            ...(dto.nextServiceAt !== undefined
              ? { nextServiceAt: parseOptionalDate(dto.nextServiceAt) }
              : {}),
            ...(dto.notes !== undefined
              ? { notes: dto.notes?.trim() || null }
              : {}),
            ...(dto.status !== undefined
              ? { status: dto.status as FltVehicleStatus }
              : {}),
            version: { increment: 1 },
          },
        });

        await this.outbox.enqueue(tx, {
          companyId,
          aggregateType: 'flt_vehicle',
          aggregateId: vehicle.id,
          eventType: FLEET_EVENT_TYPES.VEHICLE_UPDATED,
          payloadJson: {
            vehicleId: vehicle.id,
            code: vehicle.code,
            plate: vehicle.plate,
            cold: vehicle.cold,
            status: vehicle.status,
            version: vehicle.version,
          },
        });

        return vehicle;
      });

      return serializeVehicle(updated);
    } catch (err) {
      if (err instanceof FleetException) throw err;
      throwUniqueDup(err);
      throw err;
    }
  }

  async listVehicleLogs(
    companyId: string,
    vehicleId: string,
    opts: { limit?: number; cursor?: string } = {},
  ): Promise<{ items: FleetVehicleLogDto[]; nextCursor: string | null }> {
    await this.findActiveVehicle(companyId, vehicleId);
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
    const rows = await this.prisma.fltVehicleLog.findMany({
      where: { companyId, vehicleId, deletedAt: null },
      orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(opts.cursor
        ? { cursor: { id: opts.cursor }, skip: 1 }
        : {}),
    });
    const page = rows.slice(0, limit);
    const nextCursor = rows.length > limit ? page[page.length - 1].id : null;
    return { items: page.map(serializeLog), nextCursor };
  }

  async createVehicleLog(
    companyId: string,
    vehicleId: string,
    dto: CreateVehicleLogDto,
    actorUserId: string,
  ): Promise<{ log: FleetVehicleLogDto; vehicle: FleetVehicleDto }> {
    if (!isLogKind(dto.kind)) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_LOG_KIND,
        'Invalid log kind.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const occurredAt = new Date(dto.occurredAt);
    if (Number.isNaN(occurredAt.getTime())) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_STATUS,
        'Invalid occurredAt.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (dto.odometerKm !== undefined && dto.odometerKm < 0) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_ODOMETER,
        'odometerKm must be >= 0.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (dto.liters !== undefined && dto.liters < 0) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_LITERS,
        'liters must be >= 0.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (dto.amountTnd !== undefined && dto.amountTnd < 0) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_AMOUNT,
        'amountTnd must be >= 0.',
        HttpStatus.BAD_REQUEST,
      );
    }

    if (dto.kind === 'FUEL') {
      for (const [field, minimum, code] of [
        ['odometerKm', 0, FLEET_ERROR_CODES.INVALID_ODOMETER],
        ['liters', 0.001, FLEET_ERROR_CODES.INVALID_LITERS],
        ['amountTnd', 0.001, FLEET_ERROR_CODES.INVALID_AMOUNT],
      ] as const) {
        const value = dto[field];
        if (
          value == null ||
          !Number.isFinite(value) ||
          value < minimum ||
          value > 999999999999999 ||
          new Prisma.Decimal(value).decimalPlaces() > 3
        ) {
          throw new FleetException(
            code,
            `Fuel ${field} is required, must be >= ${minimum} and have at most 3 decimals.`,
            HttpStatus.BAD_REQUEST,
          );
        }
      }
    }

    if (
      dto.kind === 'FUEL'
        ? dto.fuelFillType !== 'FULL' && dto.fuelFillType !== 'PARTIAL'
        : dto.fuelFillType !== undefined
    ) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_FUEL_FILL_TYPE,
        'fuelFillType must be FULL or PARTIAL for fuel and omitted otherwise.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const vehicle = await this.findActiveVehicle(companyId, vehicleId);

    if (dto.fuelCardId) {
      const card = await this.prisma.fltFuelCard.findFirst({
        where: { id: dto.fuelCardId, companyId, deletedAt: null },
        select: { id: true, status: true },
      });
      if (!card) {
        throw new FleetException(
          FLEET_ERROR_CODES.NOT_FOUND,
          'Fuel card not found.',
          HttpStatus.NOT_FOUND,
        );
      }
      if (card.status !== FltFuelCardStatus.ACTIVE) {
        throw new FleetException(
          FLEET_ERROR_CODES.FUEL_CARD_INACTIVE,
          'Fuel card is not active.',
          HttpStatus.CONFLICT,
        );
      }
    }

    const result = await this.prisma.$transaction(async (tx) => {
      const log = await tx.fltVehicleLog.create({
        data: {
          companyId,
          vehicleId,
          fuelCardId: dto.fuelCardId ?? null,
          kind: dto.kind as FltLogKind,
          fuelFillType: dto.fuelFillType ?? null,
          fuelReviewStatus:
            dto.kind === 'FUEL' ? FltFuelReviewStatus.PENDING : null,
          fuelStation:
            dto.kind === 'FUEL' ? dto.fuelStation?.trim() || null : null,
          vatRatePct:
            dto.kind === 'FUEL'
              ? new Prisma.Decimal(dto.vatRatePct ?? 19)
              : null,
          createdByUserId: dto.kind === 'FUEL' ? actorUserId : null,
          occurredAt,
          odometerKm:
            dto.odometerKm !== undefined
              ? new Prisma.Decimal(dto.odometerKm)
              : null,
          liters:
            dto.liters !== undefined ? new Prisma.Decimal(dto.liters) : null,
          amountTnd:
            dto.amountTnd !== undefined
              ? new Prisma.Decimal(dto.amountTnd)
              : null,
          notes: dto.notes?.trim() || null,
        },
      });

      let nextOdo = vehicle.odometerKm;
      if (dto.odometerKm !== undefined) {
        const current = vehicle.odometerKm
          ? Number(vehicle.odometerKm.toString())
          : null;
        if (current === null || dto.odometerKm >= current) {
          nextOdo = new Prisma.Decimal(dto.odometerKm);
        }
      }

      let nextServiceKm = vehicle.nextServiceKm;
      let nextServiceAt = vehicle.nextServiceAt;
      if (dto.kind === 'OIL_CHANGE') {
        if (dto.odometerKm !== undefined) {
          nextServiceKm = new Prisma.Decimal(dto.odometerKm + 10000);
        }
        const base = new Date(occurredAt);
        base.setUTCMonth(base.getUTCMonth() + 6);
        nextServiceAt = startOfUtcDay(base);
      }

      const updatedVehicle = await tx.fltVehicle.update({
        where: { id: vehicleId },
        data: {
          ...(nextOdo !== vehicle.odometerKm
            ? { odometerKm: nextOdo }
            : {}),
          ...(dto.kind === 'OIL_CHANGE'
            ? { nextServiceKm, nextServiceAt }
            : {}),
          version: { increment: 1 },
        },
      });

      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'flt_vehicle_log',
        aggregateId: log.id,
        eventType: FLEET_EVENT_TYPES.VEHICLE_LOG_CREATED,
        payloadJson: {
          logId: log.id,
          vehicleId,
          kind: log.kind,
          odometerKm: log.odometerKm?.toString() ?? null,
        },
      });

      if (log.kind === 'FUEL') {
        await this.audit.append(tx, {
          companyId,
          actorUserId,
          action: 'fleet.vehicle.log.created',
          entityType: 'flt_vehicle_log',
          entityId: log.id,
          afterJson: serializeLog(log),
        });
      }

      return { log, vehicle: updatedVehicle };
    });

    let fuelLog = result.log;
    if (fuelLog.kind === 'FUEL' && this.fuelAccounting && fuelLog.amountTnd) {
      try {
        const billId = await this.fuelAccounting.postFuelBill(
          companyId,
          fuelLog,
          result.vehicle.plate,
        );
        if (billId) {
          fuelLog = await this.prisma.fltVehicleLog.update({
            where: { id: fuelLog.id },
            data: { apBillId: billId },
          });
        }
      } catch (error) {
        this.logger.warn(
          `Fuel AP bill failed for log ${fuelLog.id}: ${error instanceof Error ? error.message : String(error)}`,
        );
      }
    }

    return {
      log: serializeLog(fuelLog),
      vehicle: serializeVehicle(result.vehicle),
    };
  }

  async listFuelCards(
    companyId: string,
    query: FleetFuelCardQueryDto,
  ): Promise<{ items: FleetFuelCardDto[] }> {
    const q = query.q?.trim();
    const rows = await this.prisma.fltFuelCard.findMany({
      where: {
        companyId,
        deletedAt: null,
        ...(query.status ? { status: query.status as FltFuelCardStatus } : {}),
        ...(q
          ? {
              OR: [
                { label: { contains: q, mode: 'insensitive' as const } },
                { provider: { contains: q, mode: 'insensitive' as const } },
                { last4: { contains: q } },
              ],
            }
          : {}),
      },
      orderBy: [{ status: 'asc' }, { label: 'asc' }],
      include: FUEL_CARD_INCLUDE,
    });
    return { items: rows.map(serializeFuelCard) };
  }

  async createFuelCard(
    companyId: string,
    dto: CreateFuelCardDto,
    actorUserId: string,
  ): Promise<FleetFuelCardDto> {
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        const card = await tx.fltFuelCard.create({
          data: {
            companyId,
            label: dto.label.trim(),
            provider: dto.provider?.trim() || null,
            last4: dto.last4,
            notes: dto.notes?.trim() || null,
          },
        });
        await this.audit.append(tx, {
          companyId,
          actorUserId,
          action: 'fleet.fuel_card.created',
          entityType: 'flt_fuel_card',
          entityId: card.id,
          afterJson: serializeFuelCard({ ...card, assignments: [] }),
        });
        return card;
      });
      return serializeFuelCard({ ...row, assignments: [] });
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new FleetException(
          FLEET_ERROR_CODES.FUEL_CARD_DUP,
          'Fuel card label already exists for this company.',
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
  }

  async updateFuelCard(
    companyId: string,
    cardId: string,
    dto: UpdateFuelCardDto,
    actorUserId: string,
  ): Promise<FleetFuelCardDto> {
    const existing = await this.prisma.fltFuelCard.findFirst({
      where: { id: cardId, companyId, deletedAt: null },
      select: { id: true },
    });
    if (!existing) {
      throw new FleetException(
        FLEET_ERROR_CODES.NOT_FOUND,
        'Fuel card not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    try {
      const row = await this.prisma.$transaction(async (tx) => {
        await tx.fltFuelCard.update({
          where: { id: cardId },
          data: {
            ...(dto.label !== undefined ? { label: dto.label.trim() } : {}),
            ...(dto.provider !== undefined
              ? { provider: dto.provider.trim() || null }
              : {}),
            ...(dto.status !== undefined
              ? { status: dto.status as FltFuelCardStatus }
              : {}),
            ...(dto.notes !== undefined
              ? { notes: dto.notes.trim() || null }
              : {}),
            version: { increment: 1 },
          },
        });
        if (dto.status === 'ARCHIVED') {
          await tx.fltFuelCardAssignment.updateMany({
            where: { companyId, cardId, releasedAt: null },
            data: {
              releasedAt: new Date(),
              releasedByUserId: actorUserId,
            },
          });
        }
        const updated = await tx.fltFuelCard.findUniqueOrThrow({
          where: { id: cardId },
          include: FUEL_CARD_INCLUDE,
        });
        await this.audit.append(tx, {
          companyId,
          actorUserId,
          action: 'fleet.fuel_card.updated',
          entityType: 'flt_fuel_card',
          entityId: cardId,
          afterJson: serializeFuelCard(updated),
        });
        return updated;
      });
      return serializeFuelCard(row);
    } catch (error) {
      if (
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === 'P2002'
      ) {
        throw new FleetException(
          FLEET_ERROR_CODES.FUEL_CARD_DUP,
          'Fuel card label already exists for this company.',
          HttpStatus.CONFLICT,
        );
      }
      throw error;
    }
  }

  async assignFuelCard(
    companyId: string,
    cardId: string,
    dto: AssignFuelCardDto,
    actorUserId: string,
  ): Promise<FleetFuelCardAssignmentDto> {
    const card = await this.prisma.fltFuelCard.findFirst({
      where: { id: cardId, companyId, deletedAt: null },
      select: { id: true, status: true },
    });
    if (!card) {
      throw new FleetException(
        FLEET_ERROR_CODES.NOT_FOUND,
        'Fuel card not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (card.status !== FltFuelCardStatus.ACTIVE) {
      throw new FleetException(
        FLEET_ERROR_CODES.FUEL_CARD_INACTIVE,
        'Fuel card is not active.',
        HttpStatus.CONFLICT,
      );
    }
    const employee = await this.prisma.hrEmployee.findFirst({
      where: {
        id: dto.employeeId,
        companyId,
        deletedAt: null,
        status: 'ACTIVE',
      },
      select: { id: true, displayName: true, matricule: true },
    });
    if (!employee) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_DRIVER,
        'Driver not found or inactive.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const assignment = await this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.fltFuelCardAssignment.updateMany({
        where: { companyId, cardId, releasedAt: null },
        data: { releasedAt: now, releasedByUserId: actorUserId },
      });
      const created = await tx.fltFuelCardAssignment.create({
        data: {
          companyId,
          cardId,
          employeeId: employee.id,
          employeeName: employee.displayName,
          employeeMatricule: employee.matricule,
          assignedAt: now,
          assignedByUserId: actorUserId,
        },
      });
      await this.audit.append(tx, {
        companyId,
        actorUserId,
        action: 'fleet.fuel_card.assigned',
        entityType: 'flt_fuel_card',
        entityId: cardId,
        afterJson: {
          assignmentId: created.id,
          employeeId: employee.id,
          employeeMatricule: employee.matricule,
        },
      });
      return created;
    });
    return serializeFuelCardAssignment(assignment);
  }

  async releaseFuelCard(
    companyId: string,
    cardId: string,
    actorUserId: string,
  ): Promise<{ released: number }> {
    const card = await this.prisma.fltFuelCard.findFirst({
      where: { id: cardId, companyId, deletedAt: null },
      select: { id: true },
    });
    if (!card) {
      throw new FleetException(
        FLEET_ERROR_CODES.NOT_FOUND,
        'Fuel card not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return this.prisma.$transaction(async (tx) => {
      const result = await tx.fltFuelCardAssignment.updateMany({
        where: { companyId, cardId, releasedAt: null },
        data: { releasedAt: new Date(), releasedByUserId: actorUserId },
      });
      if (result.count > 0) {
        await this.audit.append(tx, {
          companyId,
          actorUserId,
          action: 'fleet.fuel_card.released',
          entityType: 'flt_fuel_card',
          entityId: cardId,
          afterJson: { released: result.count },
        });
      }
      return { released: result.count };
    });
  }

  async listFuelCardAssignments(
    companyId: string,
    cardId: string,
    limitRaw?: number,
  ): Promise<{ items: FleetFuelCardAssignmentDto[] }> {
    const card = await this.prisma.fltFuelCard.findFirst({
      where: { id: cardId, companyId, deletedAt: null },
      select: { id: true },
    });
    if (!card) {
      throw new FleetException(
        FLEET_ERROR_CODES.NOT_FOUND,
        'Fuel card not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    const limit = Math.min(Math.max(limitRaw ?? 50, 1), 200);
    const rows = await this.prisma.fltFuelCardAssignment.findMany({
      where: { companyId, cardId },
      orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
      take: limit,
    });
    return { items: rows.map(serializeFuelCardAssignment) };
  }

  async fuelCardsOverview(
    companyId: string,
    query: FleetFuelRangeQueryDto,
  ): Promise<FleetFuelCardsOverviewDto> {
    const to = normalizeReadOn(query.to);
    const from = normalizeReadOn(query.from ?? shiftIso(to, -29));
    if (from > to) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_READING,
        'from must be before to.',
        HttpStatus.BAD_REQUEST,
      );
    }
    const [cards, fills] = await Promise.all([
      this.prisma.fltFuelCard.findMany({
        where: { companyId, deletedAt: null },
        orderBy: [{ label: 'asc' }],
        include: {
          assignments: {
            orderBy: [{ assignedAt: 'asc' }, { id: 'asc' }],
          },
        },
      }),
      this.prisma.fltVehicleLog.findMany({
        where: {
          companyId,
          deletedAt: null,
          kind: FltLogKind.FUEL,
          fuelCardId: { not: null },
          occurredAt: { gte: dateOnlyToUtc(from), lt: nextDayUtc(to) },
        },
        select: {
          fuelCardId: true,
          liters: true,
          amountTnd: true,
          occurredAt: true,
        },
      }),
    ]);

    const usage = new Map<string, FleetFuelCardUsageDto>();
    const byDriver = new Map<
      string,
      {
        employeeId: string | null;
        employeeName: string;
        employeeMatricule: string | null;
        fills: number;
        liters: number;
        amountTnd: number;
      }
    >();
    const assignmentsByCard = new Map(
      cards.map((card) => [card.id, card.assignments] as const),
    );

    for (const fill of fills) {
      const cardId = fill.fuelCardId as string;
      const liters = fill.liters ? Number(fill.liters.toString()) : 0;
      const amountTnd = fill.amountTnd ? Number(fill.amountTnd.toString()) : 0;
      const current = usage.get(cardId) ?? {
        cardId,
        fills: 0,
        liters: 0,
        amountTnd: 0,
      };
      current.fills += 1;
      current.liters += liters;
      current.amountTnd += amountTnd;
      usage.set(cardId, current);

      const holder = (assignmentsByCard.get(cardId) ?? []).find(
        (assignment) =>
          assignment.assignedAt.getTime() <= fill.occurredAt.getTime() &&
          (assignment.releasedAt === null ||
            assignment.releasedAt.getTime() > fill.occurredAt.getTime()),
      );
      const key = holder?.employeeId ?? '__unassigned__';
      const driver = byDriver.get(key) ?? {
        employeeId: holder?.employeeId ?? null,
        employeeName: holder?.employeeName ?? 'Sans carte affectée',
        employeeMatricule: holder?.employeeMatricule ?? null,
        fills: 0,
        liters: 0,
        amountTnd: 0,
      };
      driver.fills += 1;
      driver.liters += liters;
      driver.amountTnd += amountTnd;
      byDriver.set(key, driver);
    }

    const totals = { fills: 0, liters: 0, amountTnd: 0 };
    const cardItems = cards.map((card) => {
      const row = usage.get(card.id) ?? {
        cardId: card.id,
        fills: 0,
        liters: 0,
        amountTnd: 0,
      };
      totals.fills += row.fills;
      totals.liters += row.liters;
      totals.amountTnd += row.amountTnd;
      return {
        ...serializeFuelCard(card),
        usage: {
          cardId: card.id,
          fills: row.fills,
          liters: round3(row.liters),
          amountTnd: round3(row.amountTnd),
        },
      };
    });

    return {
      from,
      to,
      totals: {
        fills: totals.fills,
        liters: round3(totals.liters),
        amountTnd: round3(totals.amountTnd),
      },
      cards: cardItems,
      byDriver: Array.from(byDriver.values())
        .map((driver) => ({
          ...driver,
          liters: round3(driver.liters),
          amountTnd: round3(driver.amountTnd),
        }))
        .sort((a, b) => b.amountTnd - a.amountTnd),
    };
  }

  async listAssignments(
    companyId: string,
    opts: {
      roundId?: string;
      vehicleId?: string;
      includeCancelled?: boolean;
      limit?: number;
      cursor?: string;
    } = {},
  ): Promise<{ items: FleetAssignmentDto[]; nextCursor: string | null }> {
    const limit = Math.min(Math.max(opts.limit ?? 50, 1), 100);
    const where: Prisma.FltAssignmentWhereInput = {
      companyId,
      ...(opts.includeCancelled ? {} : { deletedAt: null }),
      ...(opts.roundId ? { roundId: opts.roundId } : {}),
      ...(opts.vehicleId ? { vehicleId: opts.vehicleId } : {}),
    };

    const rows = await this.prisma.fltAssignment.findMany({
      where,
      include: {
        vehicle: true,
        round: true,
      },
      orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(opts.cursor
        ? { cursor: { id: opts.cursor }, skip: 1 }
        : {}),
    });

    const page = rows.slice(0, limit);
    const nextCursor = rows.length > limit ? page[page.length - 1].id : null;
    return {
      items: page.map((row) =>
        serializeAssignment(row, row.vehicle, row.round),
      ),
      nextCursor,
    };
  }

  async getAssignHints(
    companyId: string,
    roundId: string,
  ): Promise<FleetAssignHintsDto> {
    const round = await this.prisma.dlvRound.findFirst({
      where: { id: roundId, companyId, deletedAt: null },
      select: { id: true },
    });
    if (!round) {
      throw new FleetException(
        FLEET_ERROR_CODES.ROUND_NOT_FOUND,
        'Delivery round not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    const perishableProductCount = await this.countPerishableProducts(
      companyId,
      roundId,
    );
    return {
      roundId,
      requiresCold: perishableProductCount > 0,
      perishableProductCount,
    };
  }

  async createAssignment(
    companyId: string,
    dto: CreateAssignmentDto,
  ): Promise<FleetAssignmentDto> {
    const driverLabel = dto.driverLabel.trim();
    if (!driverLabel) {
      throw new FleetException(
        FLEET_ERROR_CODES.NOT_FOUND,
        'driverLabel is required.',
        HttpStatus.BAD_REQUEST,
      );
    }
    if (dto.payloadKg !== undefined && dto.payloadKg < 0) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_PAYLOAD,
        'payloadKg must be >= 0.',
        HttpStatus.BAD_REQUEST,
      );
    }

    const vehicle = await this.findActiveVehicle(companyId, dto.vehicleId);
    if (vehicle.status !== FltVehicleStatus.ACTIVE) {
      throw new FleetException(
        FLEET_ERROR_CODES.VEHICLE_NOT_ACTIVE,
        'Vehicle must be ACTIVE to assign.',
        HttpStatus.CONFLICT,
      );
    }

    const round = await this.prisma.dlvRound.findFirst({
      where: { id: dto.roundId, companyId, deletedAt: null },
    });
    if (!round) {
      throw new FleetException(
        FLEET_ERROR_CODES.ROUND_NOT_FOUND,
        'Delivery round not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (round.status === DlvRoundStatus.DONE) {
      throw new FleetException(
        FLEET_ERROR_CODES.ROUND_DONE,
        'Cannot assign vehicle to a DONE round.',
        HttpStatus.CONFLICT,
      );
    }

    await this.assertColdRequirement(companyId, dto.roundId, vehicle);
    this.assertCapacity(vehicle, dto.payloadKg);

    const created = await this.prisma.$transaction(async (tx) => {
      await tx.fltAssignment.updateMany({
        where: {
          companyId,
          roundId: dto.roundId,
          deletedAt: null,
        },
        data: { deletedAt: new Date(), version: { increment: 1 } },
      });

      const assignment = await tx.fltAssignment.create({
        data: {
          companyId,
          roundId: dto.roundId,
          vehicleId: vehicle.id,
          driverLabel,
          payloadKg:
            dto.payloadKg !== undefined
              ? new Prisma.Decimal(dto.payloadKg)
              : null,
          notes: dto.notes?.trim() || null,
        },
        include: { vehicle: true, round: true },
      });

      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'flt_assignment',
        aggregateId: assignment.id,
        eventType: FLEET_EVENT_TYPES.ASSIGNMENT_CREATED,
        payloadJson: {
          assignmentId: assignment.id,
          roundId: assignment.roundId,
          vehicleId: assignment.vehicleId,
          driverLabel: assignment.driverLabel,
        },
      });

      return assignment;
    });

    return serializeAssignment(created, created.vehicle, created.round);
  }

  async cancelAssignment(
    companyId: string,
    id: string,
  ): Promise<FleetAssignmentDto> {
    const existing = await this.prisma.fltAssignment.findFirst({
      where: { id, companyId, deletedAt: null },
      include: { vehicle: true, round: true },
    });
    if (!existing) {
      throw new FleetException(
        FLEET_ERROR_CODES.NOT_FOUND,
        'Assignment not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    const cancelled = await this.prisma.$transaction(async (tx) => {
      const row = await tx.fltAssignment.update({
        where: { id },
        data: {
          deletedAt: new Date(),
          version: { increment: 1 },
        },
        include: { vehicle: true, round: true },
      });

      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'flt_assignment',
        aggregateId: row.id,
        eventType: FLEET_EVENT_TYPES.ASSIGNMENT_CANCELLED,
        payloadJson: {
          assignmentId: row.id,
          roundId: row.roundId,
          vehicleId: row.vehicleId,
        },
      });

      return row;
    });

    return serializeAssignment(cancelled, cancelled.vehicle, cancelled.round);
  }

  /**
   * ADV only — copy assignment.driverLabel onto dlv_round.driverLabel.
   * Never called automatically from createAssignment (D255).
   */
  async copyDriverToRound(
    companyId: string,
    assignmentId: string,
  ): Promise<{
    assignment: FleetAssignmentDto;
    roundDriverLabel: string;
  }> {
    const existing = await this.prisma.fltAssignment.findFirst({
      where: { id: assignmentId, companyId, deletedAt: null },
      include: { vehicle: true, round: true },
    });
    if (!existing) {
      throw new FleetException(
        FLEET_ERROR_CODES.NOT_FOUND,
        'Assignment not found.',
        HttpStatus.NOT_FOUND,
      );
    }

    const driverLabel = existing.driverLabel.trim();
    if (!driverLabel) {
      throw new FleetException(
        FLEET_ERROR_CODES.INVALID_DRIVER,
        'Assignment driverLabel is empty.',
        HttpStatus.BAD_REQUEST,
      );
    }

    if (!existing.round || existing.round.deletedAt) {
      throw new FleetException(
        FLEET_ERROR_CODES.ROUND_NOT_FOUND,
        'Delivery round not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (existing.round.status === DlvRoundStatus.DONE) {
      throw new FleetException(
        FLEET_ERROR_CODES.ROUND_DONE,
        'Cannot copy driver onto a DONE round.',
        HttpStatus.CONFLICT,
      );
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      await tx.dlvRound.update({
        where: { id: existing.roundId },
        data: {
          driverLabel,
          version: { increment: 1 },
        },
      });

      await this.outbox.enqueue(tx, {
        companyId,
        aggregateType: 'flt_assignment',
        aggregateId: existing.id,
        eventType: FLEET_EVENT_TYPES.ASSIGNMENT_DRIVER_COPIED,
        payloadJson: {
          assignmentId: existing.id,
          roundId: existing.roundId,
          driverLabel,
        },
      });

      return tx.fltAssignment.findFirstOrThrow({
        where: { id: existing.id },
        include: { vehicle: true, round: true },
      });
    });

    return {
      assignment: serializeAssignment(
        updated,
        updated.vehicle,
        updated.round,
      ),
      roundDriverLabel: driverLabel,
    };
  }

  private async assertColdRequirement(
    companyId: string,
    roundId: string,
    vehicle: FltVehicle,
  ): Promise<void> {
    if (vehicle.cold) return;
    const count = await this.countPerishableProducts(companyId, roundId);
    if (count > 0) {
      throw new FleetException(
        FLEET_ERROR_CODES.NOT_COLD,
        'Round includes perishable products — vehicle must be cold.',
        HttpStatus.CONFLICT,
      );
    }
  }

  private async countPerishableProducts(
    companyId: string,
    roundId: string,
  ): Promise<number> {
    const shipments = await this.prisma.dlvShipment.findMany({
      where: { companyId, roundId, deletedAt: null },
      select: { orderId: true },
    });
    const orderIds = [...new Set(shipments.map((s) => s.orderId))];
    if (orderIds.length === 0) return 0;

    const lines = await this.prisma.salOrderLine.findMany({
      where: { companyId, orderId: { in: orderIds } },
      select: { productId: true },
    });
    const productIds = [...new Set(lines.map((l) => l.productId))];
    if (productIds.length === 0) return 0;

    return this.prisma.prdProduct.count({
      where: {
        companyId,
        id: { in: productIds },
        perishable: true,
        deletedAt: null,
      },
    });
  }

  private assertCapacity(vehicle: FltVehicle, payloadKg?: number): void {
    if (payloadKg === undefined || vehicle.capacityKg == null) return;
    if (new Prisma.Decimal(payloadKg).greaterThan(vehicle.capacityKg)) {
      throw new FleetException(
        FLEET_ERROR_CODES.CAPACITY,
        'payloadKg exceeds vehicle capacityKg.',
        HttpStatus.CONFLICT,
        {
          capacityKg: vehicle.capacityKg.toString(),
          payloadKg: String(payloadKg),
        },
      );
    }
  }

  private async findActiveVehicle(
    companyId: string,
    id: string,
  ): Promise<FltVehicle> {
    const row = await this.prisma.fltVehicle.findFirst({
      where: { id, companyId, deletedAt: null },
    });
    if (!row) {
      throw new FleetException(
        FLEET_ERROR_CODES.NOT_FOUND,
        'Vehicle not found.',
        HttpStatus.NOT_FOUND,
      );
    }
    return row;
  }
}

function fuelParams(vehicle: FltVehicle): FuelVehicleParams {
  return {
    tankCapacityL: decimalToNumber(vehicle.tankCapacityL),
    consumptionRefL100: decimalToNumber(vehicle.consumptionRefL100),
    gaugeCalibration: normalizeCalibration(vehicle.gaugeCalibration),
    reeferConsumptionLh: decimalToNumber(vehicle.reeferConsumptionLh),
    reeferHoursPerDay: decimalToNumber(vehicle.reeferHoursPerDay),
    alertThresholdPct: vehicle.fuelAlertThresholdPct ?? 20,
  };
}

function decimalToNumber(value: Prisma.Decimal | null): number | null {
  return value === null ? null : Number(value.toString());
}

function calibrationJson(
  points?: FleetGaugeCalibrationPointDto[] | null,
): Prisma.InputJsonValue | Prisma.NullableJsonNullValueInput {
  if (!points || points.length === 0) return Prisma.DbNull;
  const normalized = normalizeCalibration(points);
  return normalized === null
    ? Prisma.DbNull
    : (normalized as unknown as Prisma.InputJsonValue);
}

function assertFuelConfig(dto: {
  tankCapacityL?: number | null;
  consumptionRefL100?: number | null;
  reeferConsumptionLh?: number | null;
  reeferHoursPerDay?: number | null;
  fuelAlertThresholdPct?: number | null;
}): void {
  const fail = (message: string): never => {
    throw new FleetException(
      FLEET_ERROR_CODES.INVALID_FUEL_CONFIG,
      message,
      HttpStatus.BAD_REQUEST,
    );
  };
  if (
    dto.tankCapacityL !== undefined &&
    dto.tankCapacityL !== null &&
    (!Number.isFinite(dto.tankCapacityL) ||
      dto.tankCapacityL <= 0 ||
      dto.tankCapacityL > 2000)
  ) {
    fail('tankCapacityL must be between 0 and 2000 litres.');
  }
  if (
    dto.consumptionRefL100 !== undefined &&
    dto.consumptionRefL100 !== null &&
    (!Number.isFinite(dto.consumptionRefL100) ||
      dto.consumptionRefL100 <= 0 ||
      dto.consumptionRefL100 > 100)
  ) {
    fail('consumptionRefL100 must be between 0 and 100 L/100 km.');
  }
  if (
    dto.reeferConsumptionLh !== undefined &&
    dto.reeferConsumptionLh !== null &&
    (!Number.isFinite(dto.reeferConsumptionLh) ||
      dto.reeferConsumptionLh < 0 ||
      dto.reeferConsumptionLh > 50)
  ) {
    fail('reeferConsumptionLh must be between 0 and 50 L/h.');
  }
  if (
    dto.reeferHoursPerDay !== undefined &&
    dto.reeferHoursPerDay !== null &&
    (!Number.isFinite(dto.reeferHoursPerDay) ||
      dto.reeferHoursPerDay < 0 ||
      dto.reeferHoursPerDay > 24)
  ) {
    fail('reeferHoursPerDay must be between 0 and 24.');
  }
  if (
    dto.fuelAlertThresholdPct !== undefined &&
    dto.fuelAlertThresholdPct !== null &&
    (!Number.isInteger(dto.fuelAlertThresholdPct) ||
      dto.fuelAlertThresholdPct < 1 ||
      dto.fuelAlertThresholdPct > 100)
  ) {
    fail('fuelAlertThresholdPct must be an integer between 1 and 100.');
  }
}

function normalizeReadOn(raw?: string): string {
  const value = (raw?.trim() || todayIso()).slice(0, 10);
  const parsed = new Date(`${value}T00:00:00.000Z`);
  if (
    !/^\d{4}-\d{2}-\d{2}$/.test(value) ||
    Number.isNaN(parsed.getTime()) ||
    parsed.toISOString().slice(0, 10) !== value
  ) {
    throw new FleetException(
      FLEET_ERROR_CODES.INVALID_READING,
      'Invalid reading date.',
      HttpStatus.BAD_REQUEST,
    );
  }
  return value;
}

function todayIso(): string {
  return new Date().toISOString().slice(0, 10);
}

function dateOnlyToUtc(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

function shiftIso(date: string, days: number): string {
  const value = dateOnlyToUtc(date);
  value.setUTCDate(value.getUTCDate() + days);
  return value.toISOString().slice(0, 10);
}

function nextDayUtc(date: string): Date {
  return dateOnlyToUtc(shiftIso(date, 1));
}

function toReadingInput(row: FltVehicleReading): FuelReadingInput {
  return {
    readOn: row.readOn.toISOString().slice(0, 10),
    odometerKm: Number(row.odometerKm.toString()),
    gaugePercent: row.gaugePercent,
    litersInTank:
      row.litersInTank === null ? null : Number(row.litersInTank.toString()),
  };
}

function toFillInput(row: {
  occurredAt: Date;
  liters: Prisma.Decimal | null;
  amountTnd: Prisma.Decimal | null;
  odometerKm: Prisma.Decimal | null;
  fuelFillType: FltFuelFillType | null;
}): FuelLogInput {
  return {
    occurredAt: row.occurredAt.toISOString(),
    liters: row.liters === null ? 0 : Number(row.liters.toString()),
    amountTnd:
      row.amountTnd === null ? null : Number(row.amountTnd.toString()),
    odometerKm:
      row.odometerKm === null ? null : Number(row.odometerKm.toString()),
    fillType: row.fuelFillType,
  };
}

function roundN(value: number, digits: number): number {
  const factor = 10 ** digits;
  return Math.round(value * factor) / factor;
}

function serializeVehicle(row: FltVehicle): FleetVehicleDto {
  const today = startOfUtcDay(new Date());
  const nextAt = row.nextServiceAt ? startOfUtcDay(row.nextServiceAt) : null;
  const odo = row.odometerKm ? Number(row.odometerKm.toString()) : null;
  const nextKm = row.nextServiceKm
    ? Number(row.nextServiceKm.toString())
    : null;
  const dueByDate = nextAt !== null && nextAt.getTime() <= today.getTime();
  const dueByKm =
    odo !== null && nextKm !== null && !Number.isNaN(odo) && !Number.isNaN(nextKm)
      ? odo >= nextKm
      : false;

  return {
    id: row.id,
    companyId: row.companyId,
    code: row.code,
    plate: row.plate,
    capacityKg: row.capacityKg?.toString() ?? null,
    cold: row.cold,
    odometerKm: row.odometerKm?.toString() ?? null,
    tankCapacityL: row.tankCapacityL?.toString() ?? null,
    consumptionRefL100: row.consumptionRefL100?.toString() ?? null,
    fuelType: row.fuelType,
    gaugeCalibration: normalizeCalibration(row.gaugeCalibration),
    reeferConsumptionLh: row.reeferConsumptionLh?.toString() ?? null,
    reeferHoursPerDay: row.reeferHoursPerDay?.toString() ?? null,
    fuelAlertThresholdPct: row.fuelAlertThresholdPct,
    usualDriverLabel: row.usualDriverLabel,
    nextServiceKm: row.nextServiceKm?.toString() ?? null,
    nextServiceAt: row.nextServiceAt
      ? toDateOnly(row.nextServiceAt)
      : null,
    serviceDue: dueByDate || dueByKm,
    status: row.status,
    notes: row.notes,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeReading(row: FltVehicleReading): FleetReadingDto {
  return {
    id: row.id,
    companyId: row.companyId,
    vehicleId: row.vehicleId,
    readOn: row.readOn.toISOString().slice(0, 10),
    odometerKm: row.odometerKm.toString(),
    gaugePercent: row.gaugePercent,
    litersInTank: row.litersInTank?.toString() ?? null,
    createdByUserId: row.createdByUserId,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeLog(row: FltVehicleLog): FleetVehicleLogDto {
  return {
    id: row.id,
    companyId: row.companyId,
    vehicleId: row.vehicleId,
    fuelCardId: row.fuelCardId,
    kind: row.kind,
    fuelFillType: row.fuelFillType,
    fuelReviewStatus: row.fuelReviewStatus,
    fuelStation: row.fuelStation,
    vatRatePct: row.vatRatePct?.toString() ?? null,
    apBillId: row.apBillId,
    createdByUserId: row.createdByUserId,
    occurredAt: row.occurredAt.toISOString(),
    odometerKm: row.odometerKm?.toString() ?? null,
    liters: row.liters?.toString() ?? null,
    amountTnd: row.amountTnd?.toString() ?? null,
    notes: row.notes,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

function serializeAssignment(
  row: FltAssignment,
  vehicle?: FltVehicle | null,
  round?: {
    id: string;
    date: Date;
    driverLabel: string;
    status: DlvRoundStatus;
  } | null,
): FleetAssignmentDto {
  return {
    id: row.id,
    companyId: row.companyId,
    roundId: row.roundId,
    vehicleId: row.vehicleId,
    driverLabel: row.driverLabel,
    payloadKg: row.payloadKg?.toString() ?? null,
    notes: row.notes,
    assignedAt: row.assignedAt.toISOString(),
    cancelledAt: row.deletedAt?.toISOString() ?? null,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    ...(vehicle
      ? {
          vehicle: {
            id: vehicle.id,
            code: vehicle.code,
            plate: vehicle.plate,
            cold: vehicle.cold,
            capacityKg: vehicle.capacityKg?.toString() ?? null,
            status: vehicle.status,
          },
        }
      : {}),
    ...(round
      ? {
          round: {
            id: round.id,
            date: round.date.toISOString().slice(0, 10),
            driverLabel: round.driverLabel,
            status: round.status,
          },
        }
      : {}),
  };
}

function serializeDriverAssignment(row: DriverAssignmentRow) {
  return {
    id: row.id,
    vehicleId: row.vehicleId,
    employeeId: row.employeeId,
    employeeName: row.employeeName,
    employeeMatricule: row.employeeMatricule,
    assignedAt: row.assignedAt.toISOString(),
    releasedAt: row.releasedAt?.toISOString() ?? null,
    assignedByUserId: row.assignedByUserId,
    releasedByUserId: row.releasedByUserId,
    vehicle: row.vehicle,
    employee: row.employee,
  };
}

function serializeDriverVehicle(
  vehicle: Pick<FltVehicle, 'id' | 'code' | 'plate' | 'status' | 'version'>,
  assignment: {
    employeeId: string;
    employee: { displayName: string; matricule: string };
  } | null,
) {
  return {
    id: vehicle.id,
    code: vehicle.code,
    plate: vehicle.plate,
    status: vehicle.status,
    version: vehicle.version,
    currentDriver: assignment
      ? {
          employeeId: assignment.employeeId,
          employeeName: assignment.employee.displayName,
          employeeMatricule: assignment.employee.matricule,
        }
      : null,
  };
}

function throwInvalidDriverCursor(): never {
  throw new FleetException(
    FLEET_ERROR_CODES.INVALID_CURSOR,
    'Cursor does not belong to this list.',
    HttpStatus.BAD_REQUEST,
  );
}

function normalizePlate(plate: string): string {
  return plate.trim().toUpperCase();
}

function isVehicleStatus(value: string): value is FltVehicleStatus {
  return (FLEET_VEHICLE_STATUSES as readonly string[]).includes(value);
}

function isLogKind(value: string): value is (typeof FLEET_LOG_KINDS)[number] {
  return (FLEET_LOG_KINDS as readonly string[]).includes(value);
}

function parseOptionalDate(raw: string | null | undefined): Date | null {
  if (raw === undefined || raw === null || raw === '') return null;
  const d = new Date(raw);
  if (Number.isNaN(d.getTime())) {
    throw new FleetException(
      FLEET_ERROR_CODES.INVALID_STATUS,
      'Invalid date.',
      HttpStatus.BAD_REQUEST,
    );
  }
  return startOfUtcDay(d);
}

function round3(value: number): number {
  return Math.round(value * 1000) / 1000;
}

function serializeFuelCard(
  row: Pick<
    FltFuelCard,
    | 'id'
    | 'companyId'
    | 'label'
    | 'provider'
    | 'last4'
    | 'status'
    | 'notes'
    | 'version'
    | 'createdAt'
    | 'updatedAt'
  > & {
    assignments: Array<
      Pick<
        FltFuelCardAssignment,
        'employeeId' | 'employeeName' | 'employeeMatricule' | 'assignedAt'
      >
    >;
  },
): FleetFuelCardDto {
  const open = row.assignments[0] ?? null;
  return {
    id: row.id,
    companyId: row.companyId,
    label: row.label,
    provider: row.provider,
    last4: row.last4,
    status: row.status,
    notes: row.notes,
    version: row.version,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    holder: open
      ? {
          employeeId: open.employeeId,
          employeeName: open.employeeName,
          employeeMatricule: open.employeeMatricule,
          assignedAt: open.assignedAt.toISOString(),
        }
      : null,
  };
}

function serializeFuelCardAssignment(
  row: FltFuelCardAssignment,
): FleetFuelCardAssignmentDto {
  return {
    id: row.id,
    companyId: row.companyId,
    cardId: row.cardId,
    employeeId: row.employeeId,
    employeeName: row.employeeName,
    employeeMatricule: row.employeeMatricule,
    assignedAt: row.assignedAt.toISOString(),
    releasedAt: row.releasedAt?.toISOString() ?? null,
    assignedByUserId: row.assignedByUserId,
    releasedByUserId: row.releasedByUserId,
  };
}

function startOfUtcDay(d: Date): Date {
  return new Date(
    Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()),
  );
}

function toDateOnly(d: Date): string {
  return startOfUtcDay(d).toISOString().slice(0, 10);
}

function throwUniqueDup(err: unknown): void {
  if (
    err instanceof Prisma.PrismaClientKnownRequestError &&
    err.code === 'P2002'
  ) {
    const target = Array.isArray(err.meta?.target)
      ? (err.meta?.target as string[]).join(',')
      : String(err.meta?.target ?? '');
    if (target.includes('plate')) {
      throw new FleetException(
        FLEET_ERROR_CODES.PLATE_DUP,
        'Plate already exists for this company.',
        HttpStatus.CONFLICT,
      );
    }
    throw new FleetException(
      FLEET_ERROR_CODES.CODE_DUP,
      'Vehicle code already exists for this company.',
      HttpStatus.CONFLICT,
    );
  }
}
