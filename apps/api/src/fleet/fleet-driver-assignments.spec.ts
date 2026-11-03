import 'reflect-metadata';
import {
  HttpStatus,
  ParseUUIDPipe,
  RequestMethod,
  ValidationPipe,
} from '@nestjs/common';
import {
  GUARDS_METADATA,
  METHOD_METADATA,
  PATH_METADATA,
  ROUTE_ARGS_METADATA,
} from '@nestjs/common/constants';
import { RouteParamtypes } from '@nestjs/common/enums/route-paramtypes.enum';
import { ExecutionContextHost } from '@nestjs/core/helpers/execution-context-host';
import type {
  FltVehicle,
  FltVehicleDriverAssignment,
  HrEmployee,
  IamUser,
  Prisma,
} from '@prisma/client';
import type { AuditService } from '../audit/audit.service';
import type { OutboxService } from '../audit/outbox.service';
import { SessionGuard } from '../identity/session.guard';
import { ModuleGuard } from '../modules-registry/module.guard';
import { MODULE_METADATA_KEY } from '../modules-registry/modules.constants';
import type { TenancyContext } from '../organization/organization.constants';
import { TenancyGuard } from '../organization/tenancy.guard';
import {
  PERMISSION_KEYS,
  PERMISSION_METADATA_KEY,
} from '../permissions/permission.constants';
import { PermissionGuard } from '../permissions/permission.guard';
import type { PrismaService } from '../prisma/prisma.service';
import { FLEET_ERROR_CODES, FLEET_EVENT_TYPES } from './fleet.constants';
import { FleetController } from './fleet.controller';
import {
  FleetDriverAssignmentsQueryDto,
  FleetDriverLookupQueryDto,
  FleetDriverVehicleQueryDto,
  UpdateVehicleDriverDto,
} from './fleet.dto';
import { FleetService } from './fleet.service';

jest.mock('../load-env', () => ({}));

const companyId = '11111111-1111-4111-8111-111111111111';
const otherCompanyId = '11111111-1111-4111-8111-111111111112';
const vehicleId = '22222222-2222-4222-8222-222222222221';
const secondVehicleId = '22222222-2222-4222-8222-222222222222';
const employeeId = '33333333-3333-4333-8333-333333333331';
const previousEmployeeId = '33333333-3333-4333-8333-333333333332';
const assignmentId = '44444444-4444-4444-8444-444444444441';
const previousAssignmentId = '44444444-4444-4444-8444-444444444442';
const cursorId = '55555555-5555-4555-8555-555555555555';
const actorUserId = '77777777-7777-4777-8777-777777777777';
const previousActorId = '88888888-8888-4888-8888-888888888888';
const changedAt = new Date('2026-10-29T12:00:00.000Z');
const assignedAt = new Date('2026-10-01T08:00:00.000Z');

const employeeSelect = {
  id: true,
  displayName: true,
  matricule: true,
  status: true,
} as const;
const vehicleSelect = {
  id: true,
  code: true,
  plate: true,
  status: true,
  version: true,
} as const;
const assignmentInclude = {
  employee: { select: employeeSelect },
  vehicle: { select: vehicleSelect },
} as const;

type EmployeeRow = Pick<
  HrEmployee,
  'id' | 'displayName' | 'matricule' | 'status'
>;
type VehicleSummary = Pick<
  FltVehicle,
  'id' | 'code' | 'plate' | 'status' | 'version'
>;
type AssignmentRow = FltVehicleDriverAssignment & {
  employee: EmployeeRow;
  vehicle: VehicleSummary;
};
type VehicleLookupRow = VehicleSummary & { driverAssignments: AssignmentRow[] };

function vehicle(overrides: Partial<FltVehicle> = {}): FltVehicle {
  return {
    id: vehicleId,
    companyId,
    code: 'CAM-01',
    plate: '123TU4567',
    capacityKg: null,
    cold: false,
    odometerKm: null,
    tankCapacityL: null,
    consumptionRefL100: null,
    fuelType: null,
    gaugeCalibration: null,
    reeferConsumptionLh: null,
    reeferHoursPerDay: null,
    fuelAlertThresholdPct: 20,
    usualDriverLabel: null,
    nextServiceKm: null,
    nextServiceAt: null,
    status: 'ACTIVE',
    notes: null,
    version: 7,
    createdAt: assignedAt,
    updatedAt: assignedAt,
    deletedAt: null,
    ...overrides,
  };
}

function vehicleSummary(row: FltVehicle = vehicle()): VehicleSummary {
  return {
    id: row.id,
    code: row.code,
    plate: row.plate,
    status: row.status,
    version: row.version,
  };
}

function employee(overrides: Partial<EmployeeRow> = {}): EmployeeRow {
  return {
    id: employeeId,
    displayName: 'Amine Ben Ali',
    matricule: 'EMP-007',
    status: 'ACTIVE',
    ...overrides,
  };
}

function assignment(overrides: Partial<AssignmentRow> = {}): AssignmentRow {
  return {
    id: assignmentId,
    companyId,
    vehicleId,
    employeeId,
    employeeName: 'Amine Ben Ali',
    employeeMatricule: 'EMP-007',
    assignedAt,
    releasedAt: null,
    assignedByUserId: previousActorId,
    releasedByUserId: null,
    employee: employee(),
    vehicle: vehicleSummary(),
    ...overrides,
  };
}

function previousAssignment(): AssignmentRow {
  return assignment({
    id: previousAssignmentId,
    employeeId: previousEmployeeId,
    employeeName: 'Sami Ancien',
    employeeMatricule: 'EMP-001',
    employee: employee({
      id: previousEmployeeId,
      displayName: 'Sami Renommé',
      matricule: 'EMP-001-NEW',
    }),
  });
}

function serializedAssignment(row: AssignmentRow) {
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
    employee: row.employee,
    vehicle: row.vehicle,
  };
}

function assignmentDelegate() {
  return {
    findFirst: jest
      .fn<
        Promise<AssignmentRow | null>,
        [Prisma.FltVehicleDriverAssignmentFindFirstArgs]
      >()
      .mockResolvedValue(null),
    findMany: jest
      .fn<
        Promise<AssignmentRow[]>,
        [Prisma.FltVehicleDriverAssignmentFindManyArgs]
      >()
      .mockResolvedValue([]),
    create: jest
      .fn<
        Promise<AssignmentRow>,
        [Prisma.FltVehicleDriverAssignmentCreateArgs]
      >()
      .mockResolvedValue(
        assignment({
          assignedAt: changedAt,
          assignedByUserId: actorUserId,
          vehicle: vehicleSummary(vehicle({ version: 8 })),
        }),
      ),
    update: jest
      .fn<
        Promise<AssignmentRow>,
        [Prisma.FltVehicleDriverAssignmentUpdateArgs]
      >()
      .mockResolvedValue(
        assignment({ releasedAt: changedAt, releasedByUserId: actorUserId }),
      ),
  };
}

function mockPrisma() {
  const tx = {
    $queryRaw: jest
      .fn<
        Promise<Array<{ id: string }>>,
        [TemplateStringsArray, ...unknown[]]
      >()
      .mockResolvedValue([]),
    $queryRawUnsafe: jest.fn(),
    fltVehicle: {
      findFirst: jest
        .fn<Promise<FltVehicle | null>, [Prisma.FltVehicleFindFirstArgs]>()
        .mockResolvedValue(vehicle()),
      updateMany: jest
        .fn<Promise<{ count: number }>, [Prisma.FltVehicleUpdateManyArgs]>()
        .mockResolvedValue({ count: 1 }),
    },
    hrEmployee: {
      findFirst: jest
        .fn<Promise<EmployeeRow | null>, [Prisma.HrEmployeeFindFirstArgs]>()
        .mockResolvedValue(employee()),
    },
    fltVehicleDriverAssignment: assignmentDelegate(),
  };
  // Root and transaction delegates are deliberately distinct: accidental root writes fail assertions.
  const prisma = {
    fltVehicle: {
      findFirst: jest
        .fn<Promise<FltVehicle | null>, [Prisma.FltVehicleFindFirstArgs]>()
        .mockResolvedValue(vehicle()),
      findMany: jest
        .fn<Promise<VehicleLookupRow[]>, [Prisma.FltVehicleFindManyArgs]>()
        .mockResolvedValue([]),
      updateMany: jest.fn(),
    },
    hrEmployee: {
      findFirst: jest
        .fn<Promise<EmployeeRow | null>, [Prisma.HrEmployeeFindFirstArgs]>()
        .mockResolvedValue(employee()),
      findMany: jest
        .fn<Promise<EmployeeRow[]>, [Prisma.HrEmployeeFindManyArgs]>()
        .mockResolvedValue([]),
    },
    fltVehicleDriverAssignment: assignmentDelegate(),
    // This executes the callback, not PostgreSQL: it does not simulate locks, constraints or rollback.
    $transaction: jest.fn<
      Promise<unknown>,
      [(client: typeof tx) => Promise<unknown>]
    >((fn) => fn(tx)),
  };
  return { prisma, tx };
}

function setup() {
  const { prisma, tx } = mockPrisma();
  const audit = {
    append: jest
      .fn<
        ReturnType<AuditService['append']>,
        Parameters<AuditService['append']>
      >()
      .mockResolvedValue({ id: previousActorId }),
  };
  const outbox = {
    enqueue: jest
      .fn<
        ReturnType<OutboxService['enqueue']>,
        Parameters<OutboxService['enqueue']>
      >()
      .mockResolvedValue({ id: cursorId }),
  };
  const service = new FleetService(
    prisma as unknown as PrismaService,
    outbox as unknown as OutboxService,
    audit as unknown as AuditService,
  );
  return { prisma, tx, audit, outbox, service };
}

type Mocks = ReturnType<typeof setup>;

function expectNoHistoryWrites(m: Mocks) {
  expect(m.tx.fltVehicleDriverAssignment.update).not.toHaveBeenCalled();
  expect(m.tx.fltVehicleDriverAssignment.create).not.toHaveBeenCalled();
  expect(m.prisma.fltVehicleDriverAssignment.update).not.toHaveBeenCalled();
  expect(m.prisma.fltVehicleDriverAssignment.create).not.toHaveBeenCalled();
  expect(m.prisma.fltVehicle.updateMany).not.toHaveBeenCalled();
  expect(m.audit.append).not.toHaveBeenCalled();
  expect(m.outbox.enqueue).not.toHaveBeenCalled();
}

function expectNoWrites(m: Mocks) {
  expect(m.tx.fltVehicle.updateMany).not.toHaveBeenCalled();
  expectNoHistoryWrites(m);
}

function expectReadOnly(m: Mocks) {
  expectNoWrites(m);
  expect(m.prisma.$transaction).not.toHaveBeenCalled();
  expect(m.tx.$queryRaw).not.toHaveBeenCalled();
}

function expectTaggedLock(
  m: Mocks,
  index: number,
  table: string,
  id: string,
  mode: 'UPDATE' | 'SHARE',
) {
  const [strings, ...values] = m.tx.$queryRaw.mock.calls[index];
  expect(Array.isArray(strings.raw)).toBe(true);
  expect(strings.join('?').replace(/\s+/g, ' ').trim()).toBe(
    `SELECT id FROM ${table} WHERE id = ?::uuid AND company_id = ?::uuid AND deleted_at IS NULL FOR ${mode}`,
  );
  expect(values).toEqual([id, companyId]);
  expect(m.tx.$queryRawUnsafe).not.toHaveBeenCalled();
}

const changeKinds = ['assign', 'reassign', 'remove'] as const;

describe('Fleet driver assignments: transactional changes', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(changedAt);
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it.each(changeKinds)(
    '%s atomically versions the vehicle, snapshots history, audits and emits VEHICLE_UPDATED',
    async (kind) => {
      const m = setup();
      const old = kind === 'assign' ? null : previousAssignment();
      const target = kind === 'remove' ? null : employeeId;
      m.tx.fltVehicleDriverAssignment.findFirst.mockResolvedValue(old);
      const saved = target
        ? assignment({
            assignedAt: changedAt,
            assignedByUserId: actorUserId,
            vehicle: vehicleSummary(vehicle({ version: 8 })),
          })
        : null;
      if (saved)
        m.tx.fltVehicleDriverAssignment.create.mockResolvedValue(saved);

      const result = await m.service.updateVehicleDriver(
        companyId,
        vehicleId,
        { version: 7, employeeId: target },
        actorUserId,
      );

      expect(m.prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(m.tx.$queryRaw).toHaveBeenCalledTimes(target ? 2 : 1);
      expectTaggedLock(m, 0, 'flt_vehicle', vehicleId, 'UPDATE');
      expect(m.tx.fltVehicle.findFirst).toHaveBeenCalledWith({
        where: { id: vehicleId, companyId, deletedAt: null },
      });
      expect(m.tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        m.tx.fltVehicle.findFirst.mock.invocationCallOrder[0],
      );
      if (target) {
        expectTaggedLock(m, 1, 'hr_employee', employeeId, 'SHARE');
        expect(m.tx.hrEmployee.findFirst).toHaveBeenCalledWith({
          where: {
            id: employeeId,
            companyId,
            deletedAt: null,
            status: 'ACTIVE',
          },
          select: employeeSelect,
        });
        expect(
          m.tx.fltVehicle.findFirst.mock.invocationCallOrder[0],
        ).toBeLessThan(m.tx.$queryRaw.mock.invocationCallOrder[1]);
        expect(m.tx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
          m.tx.hrEmployee.findFirst.mock.invocationCallOrder[0],
        );
        expect(
          m.tx.hrEmployee.findFirst.mock.invocationCallOrder[0],
        ).toBeLessThan(
          m.tx.fltVehicleDriverAssignment.findFirst.mock.invocationCallOrder[0],
        );
      } else {
        expect(m.tx.hrEmployee.findFirst).not.toHaveBeenCalled();
      }
      expect(m.tx.fltVehicleDriverAssignment.findFirst).toHaveBeenCalledWith({
        where: { companyId, vehicleId, releasedAt: null },
        include: assignmentInclude,
      });
      expect(m.tx.fltVehicle.updateMany).toHaveBeenCalledTimes(1);
      expect(m.tx.fltVehicle.updateMany).toHaveBeenCalledWith({
        where: { id: vehicleId, companyId, deletedAt: null, version: 7 },
        data: { version: { increment: 1 } },
      });
      expect(
        m.tx.fltVehicleDriverAssignment.findFirst.mock.invocationCallOrder[0],
      ).toBeLessThan(m.tx.fltVehicle.updateMany.mock.invocationCallOrder[0]);
      if (old) {
        expect(m.tx.fltVehicleDriverAssignment.update).toHaveBeenCalledTimes(1);
        expect(m.tx.fltVehicleDriverAssignment.update).toHaveBeenCalledWith({
          where: { id: old.id, companyId, releasedAt: null },
          data: { releasedAt: changedAt, releasedByUserId: actorUserId },
        });
        expect(
          m.tx.fltVehicle.updateMany.mock.invocationCallOrder[0],
        ).toBeLessThan(
          m.tx.fltVehicleDriverAssignment.update.mock.invocationCallOrder[0],
        );
      } else {
        expect(m.tx.fltVehicleDriverAssignment.update).not.toHaveBeenCalled();
      }
      if (target) {
        expect(m.tx.fltVehicleDriverAssignment.create).toHaveBeenCalledTimes(1);
        expect(m.tx.fltVehicleDriverAssignment.create).toHaveBeenCalledWith({
          data: {
            companyId,
            vehicleId,
            employeeId,
            employeeName: 'Amine Ben Ali',
            employeeMatricule: 'EMP-007',
            assignedAt: changedAt,
            assignedByUserId: actorUserId,
          },
          include: assignmentInclude,
        });
        expect(
          m.tx.fltVehicle.updateMany.mock.invocationCallOrder[0],
        ).toBeLessThan(
          m.tx.fltVehicleDriverAssignment.create.mock.invocationCallOrder[0],
        );
        if (old) {
          expect(
            m.tx.fltVehicleDriverAssignment.update.mock.invocationCallOrder[0],
          ).toBeLessThan(
            m.tx.fltVehicleDriverAssignment.create.mock.invocationCallOrder[0],
          );
          expect(
            m.tx.fltVehicleDriverAssignment.update.mock.calls[0][0].data
              .releasedAt,
          ).toBe(
            m.tx.fltVehicleDriverAssignment.create.mock.calls[0][0].data
              .assignedAt,
          );
        }
      } else {
        expect(m.tx.fltVehicleDriverAssignment.create).not.toHaveBeenCalled();
      }
      expect(result).toEqual({
        vehicle: {
          ...vehicleSummary(vehicle({ version: 8 })),
          currentDriver: target
            ? {
                employeeId,
                employeeName: 'Amine Ben Ali',
                employeeMatricule: 'EMP-007',
              }
            : null,
        },
        assignment: saved ? serializedAssignment(saved) : null,
      });
      expect(m.audit.append).toHaveBeenCalledTimes(1);
      expect(m.audit.append).toHaveBeenCalledWith(m.tx, {
        companyId,
        actorUserId,
        action: 'fleet.vehicle.driver.changed',
        entityType: 'flt_vehicle',
        entityId: vehicleId,
        beforeJson: {
          version: 7,
          assignmentId: old?.id ?? null,
          employeeId: old?.employeeId ?? null,
          employeeName: old?.employeeName ?? null,
          employeeMatricule: old?.employeeMatricule ?? null,
        },
        afterJson: {
          version: 8,
          assignmentId: saved?.id ?? null,
          employeeId: target,
          employeeName: target ? 'Amine Ben Ali' : null,
          employeeMatricule: target ? 'EMP-007' : null,
          changedAt: changedAt.toISOString(),
        },
      });
      expect(m.outbox.enqueue).toHaveBeenCalledTimes(1);
      expect(m.outbox.enqueue).toHaveBeenCalledWith(m.tx, {
        companyId,
        aggregateType: 'flt_vehicle',
        aggregateId: vehicleId,
        eventType: FLEET_EVENT_TYPES.VEHICLE_UPDATED,
        payloadJson: {
          vehicleId,
          code: 'CAM-01',
          plate: '123TU4567',
          cold: false,
          status: 'ACTIVE',
          version: 8,
        },
      });
      const lastWrite = target
        ? m.tx.fltVehicleDriverAssignment.create
        : m.tx.fltVehicleDriverAssignment.update;
      expect(lastWrite.mock.invocationCallOrder[0]).toBeLessThan(
        m.audit.append.mock.invocationCallOrder[0],
      );
      expect(m.audit.append.mock.invocationCallOrder[0]).toBeLessThan(
        m.outbox.enqueue.mock.invocationCallOrder[0],
      );
      expect(m.audit.append.mock.calls[0][0]).toBe(m.tx);
      expect(m.outbox.enqueue.mock.calls[0][0]).toBe(m.tx);
      expect(m.prisma.fltVehicle.findFirst).not.toHaveBeenCalled();
      expect(m.prisma.hrEmployee.findFirst).not.toHaveBeenCalled();
      expect(m.prisma.fltVehicle.updateMany).not.toHaveBeenCalled();
      expect(
        m.prisma.fltVehicleDriverAssignment.findFirst,
      ).not.toHaveBeenCalled();
      expect(m.prisma.fltVehicleDriverAssignment.create).not.toHaveBeenCalled();
      expect(m.prisma.fltVehicleDriverAssignment.update).not.toHaveBeenCalled();
    },
  );

  it.each([employeeId, null])(
    'treats the same target %p as a no-op without version, history, audit or event writes',
    async (target) => {
      const m = setup();
      const current = target ? assignment() : null;
      m.tx.fltVehicleDriverAssignment.findFirst.mockResolvedValue(current);
      const result = await m.service.updateVehicleDriver(
        companyId,
        vehicleId,
        { version: 7, employeeId: target },
        actorUserId,
      );
      expect(result.vehicle.version).toBe(7);
      expect(result.assignment).toEqual(
        current ? serializedAssignment(current) : null,
      );
      expect(result.vehicle.currentDriver?.employeeId ?? null).toBe(target);
      expect(m.prisma.$transaction).toHaveBeenCalledTimes(1);
      expectTaggedLock(m, 0, 'flt_vehicle', vehicleId, 'UPDATE');
      expectNoWrites(m);
    },
  );

  it.each(changeKinds)(
    'rejects a repeated %s with the old version before the no-op check',
    async (kind) => {
      const m = setup();
      const old = kind === 'assign' ? null : previousAssignment();
      const target = kind === 'remove' ? null : employeeId;
      m.tx.fltVehicleDriverAssignment.findFirst.mockResolvedValue(old);
      const dto = { version: 7, employeeId: target };
      await m.service.updateVehicleDriver(
        companyId,
        vehicleId,
        dto,
        actorUserId,
      );
      const readCount =
        m.tx.fltVehicleDriverAssignment.findFirst.mock.calls.length;
      m.tx.fltVehicle.findFirst.mockResolvedValue(vehicle({ version: 8 }));
      m.tx.fltVehicleDriverAssignment.findFirst.mockResolvedValue(
        target ? assignment() : null,
      );
      await expect(
        m.service.updateVehicleDriver(companyId, vehicleId, dto, actorUserId),
      ).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
        response: { code: FLEET_ERROR_CODES.VERSION_CONFLICT },
      });
      expect(m.tx.fltVehicleDriverAssignment.findFirst).toHaveBeenCalledTimes(
        readCount,
      );
      expect(m.tx.fltVehicle.updateMany).toHaveBeenCalledTimes(1);
      expect(m.tx.fltVehicleDriverAssignment.create).toHaveBeenCalledTimes(
        target ? 1 : 0,
      );
      expect(m.tx.fltVehicleDriverAssignment.update).toHaveBeenCalledTimes(
        old ? 1 : 0,
      );
      expect(m.audit.append).toHaveBeenCalledTimes(1);
      expect(m.outbox.enqueue).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['absent', 'another company', 'deleted'])(
    'rejects a vehicle that is %s using the scoped post-lock reread',
    async () => {
      const m = setup();
      // Prisma represents all three exclusions as null; the query is the scope contract.
      m.tx.fltVehicle.findFirst.mockResolvedValue(null);
      await expect(
        m.service.updateVehicleDriver(
          companyId,
          vehicleId,
          { version: 7, employeeId },
          actorUserId,
        ),
      ).rejects.toMatchObject({
        status: HttpStatus.NOT_FOUND,
        response: { code: FLEET_ERROR_CODES.NOT_FOUND },
      });
      expectTaggedLock(m, 0, 'flt_vehicle', vehicleId, 'UPDATE');
      expect(m.tx.fltVehicle.findFirst).toHaveBeenCalledWith({
        where: { id: vehicleId, companyId, deletedAt: null },
      });
      expect(m.tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(
        m.tx.fltVehicle.findFirst.mock.invocationCallOrder[0],
      );
      expect(m.tx.hrEmployee.findFirst).not.toHaveBeenCalled();
      expect(m.tx.fltVehicleDriverAssignment.findFirst).not.toHaveBeenCalled();
      expectNoWrites(m);
    },
  );

  it('rejects a stale version before locking or reading the employee', async () => {
    const m = setup();
    await expect(
      m.service.updateVehicleDriver(
        companyId,
        vehicleId,
        { version: 6, employeeId },
        actorUserId,
      ),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: FLEET_ERROR_CODES.VERSION_CONFLICT },
    });
    expect(m.tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(m.tx.hrEmployee.findFirst).not.toHaveBeenCalled();
    expectNoWrites(m);
  });

  it.each(['absent', 'inactive', 'another company', 'deleted'])(
    'rejects an employee that is %s using the active tenant-scoped post-lock reread',
    async () => {
      const m = setup();
      m.tx.hrEmployee.findFirst.mockResolvedValue(null);
      await expect(
        m.service.updateVehicleDriver(
          companyId,
          vehicleId,
          { version: 7, employeeId },
          actorUserId,
        ),
      ).rejects.toMatchObject({
        status: HttpStatus.BAD_REQUEST,
        response: { code: FLEET_ERROR_CODES.INVALID_DRIVER },
      });
      expectTaggedLock(m, 1, 'hr_employee', employeeId, 'SHARE');
      expect(m.tx.hrEmployee.findFirst).toHaveBeenCalledWith({
        where: { id: employeeId, companyId, deletedAt: null, status: 'ACTIVE' },
        select: employeeSelect,
      });
      expect(m.tx.$queryRaw.mock.invocationCallOrder[1]).toBeLessThan(
        m.tx.hrEmployee.findFirst.mock.invocationCallOrder[0],
      );
      expect(m.tx.fltVehicleDriverAssignment.findFirst).not.toHaveBeenCalled();
      expectNoWrites(m);
    },
  );

  it('rejects a new driver for an ARCHIVED vehicle before employee access', async () => {
    const m = setup();
    m.tx.fltVehicle.findFirst.mockResolvedValue(
      vehicle({ status: 'ARCHIVED' }),
    );
    await expect(
      m.service.updateVehicleDriver(
        companyId,
        vehicleId,
        { version: 7, employeeId },
        actorUserId,
      ),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: FLEET_ERROR_CODES.VEHICLE_NOT_ACTIVE },
    });
    expect(m.tx.$queryRaw).toHaveBeenCalledTimes(1);
    expect(m.tx.hrEmployee.findFirst).not.toHaveBeenCalled();
    expectNoWrites(m);
  });

  it.each([true, false])(
    'allows removal from ARCHIVED (has current assignment: %s)',
    async (hasCurrent) => {
      const m = setup();
      m.tx.fltVehicle.findFirst.mockResolvedValue(
        vehicle({ status: 'ARCHIVED' }),
      );
      m.tx.fltVehicleDriverAssignment.findFirst.mockResolvedValue(
        hasCurrent
          ? assignment({ employee: employee({ status: 'LEFT' }) })
          : null,
      );
      const result = await m.service.updateVehicleDriver(
        companyId,
        vehicleId,
        { version: 7, employeeId: null },
        actorUserId,
      );
      expect(result.vehicle).toMatchObject({
        status: 'ARCHIVED',
        version: hasCurrent ? 8 : 7,
        currentDriver: null,
      });
      expect(result.assignment).toBeNull();
      expect(m.tx.hrEmployee.findFirst).not.toHaveBeenCalled();
      expect(m.tx.$queryRaw).toHaveBeenCalledTimes(1);
      expect(m.tx.fltVehicleDriverAssignment.create).not.toHaveBeenCalled();
      if (hasCurrent) {
        expect(m.tx.fltVehicleDriverAssignment.update).toHaveBeenCalledWith({
          where: { id: assignmentId, companyId, releasedAt: null },
          data: { releasedAt: changedAt, releasedByUserId: actorUserId },
        });
        expect(m.audit.append).toHaveBeenCalledTimes(1);
        expect(m.outbox.enqueue).toHaveBeenCalledTimes(1);
      } else {
        expectNoWrites(m);
      }
    },
  );

  it.each([0, 2])(
    'requires exactly one CAS row (count %s), without closing or creating history',
    async (count) => {
      const m = setup();
      m.tx.fltVehicleDriverAssignment.findFirst.mockResolvedValue(
        previousAssignment(),
      );
      m.tx.fltVehicle.updateMany.mockResolvedValue({ count });
      await expect(
        m.service.updateVehicleDriver(
          companyId,
          vehicleId,
          { version: 7, employeeId },
          actorUserId,
        ),
      ).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
        response: { code: FLEET_ERROR_CODES.VERSION_CONFLICT },
      });
      expect(m.tx.fltVehicle.updateMany).toHaveBeenCalledWith({
        where: { id: vehicleId, companyId, deletedAt: null, version: 7 },
        data: { version: { increment: 1 } },
      });
      expectNoHistoryWrites(m);
    },
  );

  it('allows the same employee on two vehicles without searching for or releasing their other assignments', async () => {
    const m = setup();
    const second = vehicle({
      id: secondVehicleId,
      code: 'CAM-02',
      version: 11,
    });
    m.tx.fltVehicle.findFirst
      .mockResolvedValueOnce(vehicle())
      .mockResolvedValueOnce(second);
    m.tx.fltVehicleDriverAssignment.create
      .mockResolvedValueOnce(
        assignment({ assignedAt: changedAt, assignedByUserId: actorUserId }),
      )
      .mockResolvedValueOnce(
        assignment({
          id: previousAssignmentId,
          vehicleId: secondVehicleId,
          vehicle: vehicleSummary(second),
          assignedAt: changedAt,
          assignedByUserId: actorUserId,
        }),
      );
    const first = await m.service.updateVehicleDriver(
      companyId,
      vehicleId,
      { version: 7, employeeId },
      actorUserId,
    );
    const next = await m.service.updateVehicleDriver(
      companyId,
      secondVehicleId,
      { version: 11, employeeId },
      actorUserId,
    );
    expect(first.vehicle.currentDriver?.employeeId).toBe(employeeId);
    expect(next.vehicle.currentDriver?.employeeId).toBe(employeeId);
    expect([first.vehicle.version, next.vehicle.version]).toEqual([8, 12]);
    expect(m.tx.fltVehicleDriverAssignment.findFirst.mock.calls).toEqual([
      [
        {
          where: { companyId, vehicleId, releasedAt: null },
          include: assignmentInclude,
        },
      ],
      [
        {
          where: { companyId, vehicleId: secondVehicleId, releasedAt: null },
          include: assignmentInclude,
        },
      ],
    ]);
    expect(m.tx.fltVehicleDriverAssignment.create).toHaveBeenCalledTimes(2);
    expect(m.tx.fltVehicleDriverAssignment.update).not.toHaveBeenCalled();
    expect(m.tx.fltVehicleDriverAssignment.findMany).not.toHaveBeenCalled();
    expect(m.prisma.fltVehicleDriverAssignment.findMany).not.toHaveBeenCalled();
    expectTaggedLock(m, 2, 'flt_vehicle', secondVehicleId, 'UPDATE');
  });

  it('keeps the original snapshot after a name/matricule change and a same-driver no-op', async () => {
    const m = setup();
    const renamed = employee({
      displayName: 'Amine Nouveau',
      matricule: 'EMP-999',
    });
    const current = assignment({ employee: renamed });
    m.tx.hrEmployee.findFirst.mockResolvedValue(renamed);
    m.tx.fltVehicleDriverAssignment.findFirst.mockResolvedValue(current);
    const result = await m.service.updateVehicleDriver(
      companyId,
      vehicleId,
      { version: 7, employeeId },
      actorUserId,
    );
    expect(result.assignment).toMatchObject({
      employeeName: 'Amine Ben Ali',
      employeeMatricule: 'EMP-007',
      employee: renamed,
      assignedAt: assignedAt.toISOString(),
      assignedByUserId: previousActorId,
    });
    expect(result.vehicle.currentDriver).toEqual({
      employeeId,
      employeeName: 'Amine Nouveau',
      employeeMatricule: 'EMP-999',
    });
    expectNoWrites(m);
  });

  it('does not auto-match or rewrite usualDriverLabel when removing an unassigned legacy vehicle', async () => {
    const m = setup();
    m.tx.fltVehicle.findFirst.mockResolvedValue(
      vehicle({ usualDriverLabel: 'Amine Ben Ali' }),
    );
    const result = await m.service.updateVehicleDriver(
      companyId,
      vehicleId,
      { version: 7, employeeId: null },
      actorUserId,
    );
    expect(result.vehicle.currentDriver).toBeNull();
    expect(result.assignment).toBeNull();
    expect(result.vehicle.version).toBe(7);
    expect(m.tx.hrEmployee.findFirst).not.toHaveBeenCalled();
    expect(m.prisma.hrEmployee.findMany).not.toHaveBeenCalled();
    expectNoWrites(m);
  });

  it('ignores injected tenant/actor/snapshots in direct service input and uses trusted arguments', async () => {
    const m = setup();
    const dto = {
      version: 7,
      employeeId,
      companyId: otherCompanyId,
      actorUserId: previousActorId,
      assignedByUserId: previousActorId,
      employeeName: 'Forged',
      employeeMatricule: 'Forged',
    };
    await m.service.updateVehicleDriver(companyId, vehicleId, dto, actorUserId);
    expect(m.tx.fltVehicleDriverAssignment.create).toHaveBeenCalledWith({
      data: {
        companyId,
        vehicleId,
        employeeId,
        employeeName: 'Amine Ben Ali',
        employeeMatricule: 'EMP-007',
        assignedAt: changedAt,
        assignedByUserId: actorUserId,
      },
      include: assignmentInclude,
    });
    expect(m.audit.append.mock.calls[0][1]).toMatchObject({
      companyId,
      actorUserId,
    });
    expect(m.outbox.enqueue.mock.calls[0][1]).toMatchObject({ companyId });
  });

  it.each(['audit', 'outbox'] as const)(
    'propagates %s failure through the mocked transaction (not a PostgreSQL rollback test)',
    async (stage) => {
      const m = setup();
      const failure = new Error(`${stage} unavailable`);
      m.tx.fltVehicleDriverAssignment.findFirst.mockResolvedValue(
        previousAssignment(),
      );
      if (stage === 'audit') m.audit.append.mockRejectedValue(failure);
      else m.outbox.enqueue.mockRejectedValue(failure);
      await expect(
        m.service.updateVehicleDriver(
          companyId,
          vehicleId,
          { version: 7, employeeId },
          actorUserId,
        ),
      ).rejects.toBe(failure);
      await expect(m.prisma.$transaction.mock.results[0].value).rejects.toBe(
        failure,
      );
      expect(m.tx.fltVehicle.updateMany).toHaveBeenCalledTimes(1);
      expect(m.tx.fltVehicleDriverAssignment.update).toHaveBeenCalledTimes(1);
      expect(m.tx.fltVehicleDriverAssignment.create).toHaveBeenCalledTimes(1);
      expect(m.audit.append).toHaveBeenCalledTimes(1);
      expect(m.audit.append.mock.calls[0][0]).toBe(m.tx);
      expect(m.outbox.enqueue).toHaveBeenCalledTimes(stage === 'audit' ? 0 : 1);
      if (stage === 'outbox')
        expect(m.outbox.enqueue.mock.calls[0][0]).toBe(m.tx);
      // Mock calls remain recorded after rejection; no assertion claims persisted state was rolled back.
    },
  );

  it.each(['lock', 'employee lock', 'CAS', 'close', 'create'] as const)(
    'stops the transaction after %s failure before audit/event',
    async (stage) => {
      const m = setup();
      const failure = new Error(`${stage} failed`);
      m.tx.fltVehicleDriverAssignment.findFirst.mockResolvedValue(
        previousAssignment(),
      );
      if (stage === 'lock') m.tx.$queryRaw.mockRejectedValueOnce(failure);
      if (stage === 'employee lock')
        m.tx.$queryRaw.mockResolvedValueOnce([]).mockRejectedValueOnce(failure);
      if (stage === 'CAS')
        m.tx.fltVehicle.updateMany.mockRejectedValue(failure);
      if (stage === 'close')
        m.tx.fltVehicleDriverAssignment.update.mockRejectedValue(failure);
      if (stage === 'create')
        m.tx.fltVehicleDriverAssignment.create.mockRejectedValue(failure);
      await expect(
        m.service.updateVehicleDriver(
          companyId,
          vehicleId,
          { version: 7, employeeId },
          actorUserId,
        ),
      ).rejects.toBe(failure);
      await expect(m.prisma.$transaction.mock.results[0].value).rejects.toBe(
        failure,
      );
      expect(m.tx.fltVehicle.updateMany).toHaveBeenCalledTimes(
        stage === 'lock' || stage === 'employee lock' ? 0 : 1,
      );
      expect(m.tx.fltVehicleDriverAssignment.update).toHaveBeenCalledTimes(
        stage === 'close' || stage === 'create' ? 1 : 0,
      );
      expect(m.tx.fltVehicleDriverAssignment.create).toHaveBeenCalledTimes(
        stage === 'create' ? 1 : 0,
      );
      expect(m.audit.append).not.toHaveBeenCalled();
      expect(m.outbox.enqueue).not.toHaveBeenCalled();
    },
  );
});

const driverSearch = {
  OR: [
    { displayName: { contains: 'Amine', mode: 'insensitive' } },
    { matricule: { contains: 'Amine', mode: 'insensitive' } },
  ],
};
const vehicleSearch = {
  OR: [
    { code: { contains: 'CAM', mode: 'insensitive' } },
    { plate: { contains: 'CAM', mode: 'insensitive' } },
  ],
};
const vehicleLookupSelect = {
  ...vehicleSelect,
  driverAssignments: {
    where: { companyId, releasedAt: null },
    include: { employee: { select: employeeSelect } },
    take: 1,
  },
};

describe('Fleet driver selectors', () => {
  it('lists only active tenant employees with trimmed name/matricule search, minimal fields and a lookahead cursor', async () => {
    const m = setup();
    const rows = [
      employee(),
      employee({ id: previousEmployeeId }),
      employee({ id: cursorId }),
    ];
    m.prisma.hrEmployee.findMany.mockResolvedValue(rows);
    const result = await m.service.listDrivers(companyId, {
      q: '  Amine  ',
      limit: 2,
      cursor: cursorId,
    });
    const where = {
      companyId,
      deletedAt: null,
      status: 'ACTIVE',
      ...driverSearch,
    };
    expect(m.prisma.hrEmployee.findFirst).toHaveBeenCalledWith({
      where: { ...where, id: cursorId },
      select: { id: true },
    });
    expect(m.prisma.hrEmployee.findMany).toHaveBeenCalledWith({
      where,
      select: employeeSelect,
      orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
      take: 3,
      cursor: { id: cursorId },
      skip: 1,
    });
    expect(result).toEqual({
      items: rows.slice(0, 2),
      nextCursor: previousEmployeeId,
    });
    expectReadOnly(m);
  });

  it.each([undefined, '   '])(
    'uses default employee pagination without a search predicate for q=%p',
    async (q) => {
      const m = setup();
      await expect(m.service.listDrivers(companyId, { q })).resolves.toEqual({
        items: [],
        nextCursor: null,
      });
      expect(m.prisma.hrEmployee.findMany).toHaveBeenCalledWith({
        where: { companyId, deletedAt: null, status: 'ACTIVE' },
        select: employeeSelect,
        orderBy: [{ displayName: 'asc' }, { id: 'asc' }],
        take: 51,
      });
      expect(m.prisma.hrEmployee.findFirst).not.toHaveBeenCalled();
      expectReadOnly(m);
    },
  );

  it('does not return a next employee cursor on a full page without lookahead', async () => {
    const m = setup();
    m.prisma.hrEmployee.findMany.mockResolvedValue([employee()]);
    await expect(
      m.service.listDrivers(companyId, { limit: 1 }),
    ).resolves.toEqual({ items: [employee()], nextCursor: null });
    expectReadOnly(m);
  });

  it.each(['other tenant', 'deleted', 'inactive', 'outside q', 'missing'])(
    'rejects an employee cursor %s before querying the page',
    async () => {
      const m = setup();
      m.prisma.hrEmployee.findFirst.mockResolvedValue(null);
      await expect(
        m.service.listDrivers(companyId, { q: ' Amine ', cursor: cursorId }),
      ).rejects.toMatchObject({
        status: 400,
        response: { code: FLEET_ERROR_CODES.INVALID_CURSOR },
      });
      expect(m.prisma.hrEmployee.findFirst).toHaveBeenCalledWith({
        where: {
          companyId,
          deletedAt: null,
          status: 'ACTIVE',
          ...driverSearch,
          id: cursorId,
        },
        select: { id: true },
      });
      expect(m.prisma.hrEmployee.findMany).not.toHaveBeenCalled();
      expectReadOnly(m);
    },
  );

  it('lists minimal vehicle fields/current driver with scoped search and cursor pagination, including ARCHIVED', async () => {
    const m = setup();
    const current = assignment({
      employee: employee({ displayName: 'Amine Nouveau' }),
    });
    const rows: VehicleLookupRow[] = [
      { ...vehicleSummary(), driverAssignments: [current] },
      {
        ...vehicleSummary(vehicle({ id: secondVehicleId, status: 'ARCHIVED' })),
        driverAssignments: [],
      },
      { ...vehicleSummary(vehicle({ id: cursorId })), driverAssignments: [] },
    ];
    m.prisma.fltVehicle.findMany.mockResolvedValue(rows);
    const result = await m.service.listDriverVehicles(companyId, {
      q: ' CAM ',
      limit: 2,
      cursor: cursorId,
    });
    const where = { companyId, deletedAt: null, ...vehicleSearch };
    expect(m.prisma.fltVehicle.findFirst).toHaveBeenCalledWith({
      where: { ...where, id: cursorId },
      select: { id: true },
    });
    expect(m.prisma.fltVehicle.findMany).toHaveBeenCalledWith({
      where,
      select: vehicleLookupSelect,
      orderBy: [{ code: 'asc' }, { id: 'asc' }],
      take: 3,
      cursor: { id: cursorId },
      skip: 1,
    });
    expect(result).toEqual({
      items: [
        {
          ...vehicleSummary(),
          currentDriver: {
            employeeId,
            employeeName: 'Amine Nouveau',
            employeeMatricule: 'EMP-007',
          },
        },
        {
          ...vehicleSummary(
            vehicle({ id: secondVehicleId, status: 'ARCHIVED' }),
          ),
          currentDriver: null,
        },
      ],
      nextCursor: secondVehicleId,
    });
    expectReadOnly(m);
  });

  it.each([undefined, '  '])(
    'uses default vehicle pagination and no search predicate for q=%p',
    async (q) => {
      const m = setup();
      await expect(
        m.service.listDriverVehicles(companyId, { q }),
      ).resolves.toEqual({ items: [], nextCursor: null });
      expect(m.prisma.fltVehicle.findMany).toHaveBeenCalledWith({
        where: { companyId, deletedAt: null },
        select: vehicleLookupSelect,
        orderBy: [{ code: 'asc' }, { id: 'asc' }],
        take: 51,
      });
      expect(m.prisma.fltVehicle.findFirst).not.toHaveBeenCalled();
      expectReadOnly(m);
    },
  );

  it('preserves the id filter together with q and a matching cursor', async () => {
    const m = setup();
    await m.service.listDriverVehicles(companyId, {
      id: vehicleId,
      q: 'CAM',
      cursor: vehicleId,
      limit: 1,
    });
    const where = {
      companyId,
      deletedAt: null,
      id: vehicleId,
      ...vehicleSearch,
    };
    expect(m.prisma.fltVehicle.findFirst).toHaveBeenCalledWith({
      where,
      select: { id: true },
    });
    expect(m.prisma.fltVehicle.findMany).toHaveBeenCalledWith({
      where,
      select: vehicleLookupSelect,
      orderBy: [{ code: 'asc' }, { id: 'asc' }],
      take: 2,
      cursor: { id: vehicleId },
      skip: 1,
    });
    expectReadOnly(m);
  });

  it('rejects a cursor different from the explicit vehicle id without widening the filter', async () => {
    const m = setup();
    await expect(
      m.service.listDriverVehicles(companyId, {
        id: vehicleId,
        cursor: secondVehicleId,
      }),
    ).rejects.toMatchObject({
      status: 400,
      response: { code: FLEET_ERROR_CODES.INVALID_CURSOR },
    });
    expect(m.prisma.fltVehicle.findMany).not.toHaveBeenCalled();
    expectReadOnly(m);
  });

  it.each(['other tenant', 'deleted', 'outside q', 'missing'])(
    'rejects a vehicle cursor %s before querying the page',
    async () => {
      const m = setup();
      m.prisma.fltVehicle.findFirst.mockResolvedValue(null);
      await expect(
        m.service.listDriverVehicles(companyId, {
          q: ' CAM ',
          cursor: cursorId,
        }),
      ).rejects.toMatchObject({
        status: 400,
        response: { code: FLEET_ERROR_CODES.INVALID_CURSOR },
      });
      expect(m.prisma.fltVehicle.findFirst).toHaveBeenCalledWith({
        where: { companyId, deletedAt: null, ...vehicleSearch, id: cursorId },
        select: { id: true },
      });
      expect(m.prisma.fltVehicle.findMany).not.toHaveBeenCalled();
      expectReadOnly(m);
    },
  );

  it('does not infer a driver from an identical legacy usualDriverLabel or expose legacy/private vehicle fields', async () => {
    const m = setup();
    m.prisma.fltVehicle.findMany.mockResolvedValue([
      {
        ...vehicle({
          usualDriverLabel: 'Amine Ben Ali',
          notes: 'Private note',
        }),
        driverAssignments: [],
      },
    ]);
    await expect(
      m.service.listDriverVehicles(companyId, { id: vehicleId, limit: 1 }),
    ).resolves.toEqual({
      items: [{ ...vehicleSummary(), currentDriver: null }],
      nextCursor: null,
    });
    expect(m.prisma.fltVehicle.findMany).toHaveBeenCalledWith({
      where: { companyId, deletedAt: null, id: vehicleId },
      select: vehicleLookupSelect,
      orderBy: [{ code: 'asc' }, { id: 'asc' }],
      take: 2,
    });
    expect(m.prisma.hrEmployee.findFirst).not.toHaveBeenCalled();
    expect(m.prisma.hrEmployee.findMany).not.toHaveBeenCalled();
    expectReadOnly(m);
  });
});

const historyScopes = [
  { label: 'vehicle', filter: { vehicleId } },
  { label: 'employee', filter: { employeeId } },
];

describe('Fleet driver assignment history', () => {
  it.each([{}, { vehicleId, employeeId }])(
    'requires exactly one entity filter: %p',
    async (query) => {
      const m = setup();
      await expect(
        m.service.listDriverAssignments(companyId, query),
      ).rejects.toMatchObject({
        status: 400,
        response: { code: FLEET_ERROR_CODES.INVALID_FILTER },
      });
      expect(m.prisma.fltVehicle.findFirst).not.toHaveBeenCalled();
      expect(m.prisma.hrEmployee.findFirst).not.toHaveBeenCalled();
      expect(
        m.prisma.fltVehicleDriverAssignment.findFirst,
      ).not.toHaveBeenCalled();
      expect(
        m.prisma.fltVehicleDriverAssignment.findMany,
      ).not.toHaveBeenCalled();
      expectReadOnly(m);
    },
  );

  it.each(
    historyScopes.flatMap((scope) =>
      ['absent', 'other tenant', 'deleted'].map((reason) => ({
        ...scope,
        reason,
      })),
    ),
  )(
    'rejects $label scope $reason before accessing history',
    async ({ label, filter }) => {
      const m = setup();
      m.prisma.fltVehicle.findFirst.mockResolvedValue(null);
      m.prisma.hrEmployee.findFirst.mockResolvedValue(null);
      await expect(
        m.service.listDriverAssignments(companyId, filter),
      ).rejects.toMatchObject({
        status: 404,
        response: { code: FLEET_ERROR_CODES.NOT_FOUND },
      });
      if (label === 'vehicle')
        expect(m.prisma.fltVehicle.findFirst).toHaveBeenCalledWith({
          where: { id: vehicleId, companyId, deletedAt: null },
        });
      else
        expect(m.prisma.hrEmployee.findFirst).toHaveBeenCalledWith({
          where: { id: employeeId, companyId, deletedAt: null },
          select: { id: true },
        });
      expect(
        m.prisma.fltVehicleDriverAssignment.findFirst,
      ).not.toHaveBeenCalled();
      expect(
        m.prisma.fltVehicleDriverAssignment.findMany,
      ).not.toHaveBeenCalled();
      expectReadOnly(m);
    },
  );

  it.each(
    historyScopes.flatMap((scope) =>
      [undefined, '0', '1'].map((currentOnly) => ({ ...scope, currentOnly })),
    ),
  )(
    'paginates $label history currentOnly=$currentOnly in assignedAt DESC/id DESC order',
    async ({ filter, currentOnly }) => {
      const m = setup();
      const rows = [
        assignment({ id: cursorId }),
        assignment({ id: previousAssignmentId }),
        assignment(),
      ];
      m.prisma.fltVehicleDriverAssignment.findFirst.mockResolvedValue(
        assignment(),
      );
      m.prisma.fltVehicleDriverAssignment.findMany.mockResolvedValue(rows);
      const result = await m.service.listDriverAssignments(companyId, {
        ...filter,
        currentOnly,
        limit: 2,
        cursor: assignmentId,
      });
      const where = {
        companyId,
        ...filter,
        ...(currentOnly === '1'
          ? { releasedAt: null, vehicle: { deletedAt: null } }
          : {}),
      };
      expect(
        m.prisma.fltVehicleDriverAssignment.findFirst,
      ).toHaveBeenCalledWith({
        where: { ...where, id: assignmentId },
        select: { id: true },
      });
      expect(m.prisma.fltVehicleDriverAssignment.findMany).toHaveBeenCalledWith(
        {
          where,
          include: assignmentInclude,
          orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
          take: 3,
          cursor: { id: assignmentId },
          skip: 1,
        },
      );
      expect(result).toEqual({
        items: rows.slice(0, 2).map(serializedAssignment),
        nextCursor: previousAssignmentId,
      });
      expectReadOnly(m);
    },
  );

  it.each(
    historyScopes.flatMap((scope) =>
      [
        'other tenant',
        'different entity',
        'released',
        'deleted vehicle',
        'missing',
      ].map((reason) => ({ ...scope, reason })),
    ),
  )(
    'rejects $label cursor $reason with all tenant/filter/currentOnly predicates',
    async ({ filter }) => {
      const m = setup();
      m.prisma.fltVehicleDriverAssignment.findFirst.mockResolvedValue(null);
      await expect(
        m.service.listDriverAssignments(companyId, {
          ...filter,
          currentOnly: '1',
          cursor: cursorId,
        }),
      ).rejects.toMatchObject({
        status: 400,
        response: { code: FLEET_ERROR_CODES.INVALID_CURSOR },
      });
      expect(
        m.prisma.fltVehicleDriverAssignment.findFirst,
      ).toHaveBeenCalledWith({
        where: {
          companyId,
          ...filter,
          releasedAt: null,
          vehicle: { deletedAt: null },
          id: cursorId,
        },
        select: { id: true },
      });
      expect(
        m.prisma.fltVehicleDriverAssignment.findMany,
      ).not.toHaveBeenCalled();
      expectReadOnly(m);
    },
  );

  it('keeps released snapshots and author/date fields after renaming or deactivating an employee', async () => {
    const m = setup();
    const renamed = employee({
      displayName: 'Amine Nouveau',
      matricule: 'EMP-999',
      status: 'LEFT',
    });
    const row = assignment({
      employee: renamed,
      releasedAt: changedAt,
      releasedByUserId: actorUserId,
    });
    m.prisma.hrEmployee.findFirst.mockResolvedValue(renamed);
    m.prisma.fltVehicleDriverAssignment.findMany.mockResolvedValue([row]);
    await expect(
      m.service.listDriverAssignments(companyId, { employeeId }),
    ).resolves.toEqual({
      items: [serializedAssignment(row)],
      nextCursor: null,
    });
    expect(m.prisma.hrEmployee.findFirst).toHaveBeenCalledWith({
      where: { id: employeeId, companyId, deletedAt: null },
      select: { id: true },
    });
    expect(m.prisma.fltVehicleDriverAssignment.findMany).toHaveBeenCalledWith({
      where: { companyId, employeeId },
      include: assignmentInclude,
      orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
      take: 21,
    });
    expect(row.employeeName).toBe('Amine Ben Ali');
    expect(row.employeeMatricule).toBe('EMP-007');
    expectReadOnly(m);
  });

  it('allows history for an ARCHIVED vehicle and returns no cursor without lookahead', async () => {
    const m = setup();
    m.prisma.fltVehicle.findFirst.mockResolvedValue(
      vehicle({ status: 'ARCHIVED' }),
    );
    m.prisma.fltVehicleDriverAssignment.findMany.mockResolvedValue([
      assignment(),
    ]);
    await expect(
      m.service.listDriverAssignments(companyId, { vehicleId, limit: 1 }),
    ).resolves.toEqual({
      items: [serializedAssignment(assignment())],
      nextCursor: null,
    });
    expect(m.prisma.fltVehicle.findFirst).toHaveBeenCalledWith({
      where: { id: vehicleId, companyId, deletedAt: null },
    });
    expect(
      m.prisma.fltVehicleDriverAssignment.findFirst,
    ).not.toHaveBeenCalled();
    expectReadOnly(m);
  });

  it('returns an empty history with default pagination and no cursor', async () => {
    const m = setup();
    await expect(
      m.service.listDriverAssignments(companyId, { vehicleId }),
    ).resolves.toEqual({ items: [], nextCursor: null });
    expect(m.prisma.fltVehicleDriverAssignment.findMany).toHaveBeenCalledWith({
      where: { companyId, vehicleId },
      include: assignmentInclude,
      orderBy: [{ assignedAt: 'desc' }, { id: 'desc' }],
      take: 21,
    });
    expectReadOnly(m);
  });
});

const queryDtos = [
  FleetDriverLookupQueryDto,
  FleetDriverVehicleQueryDto,
  FleetDriverAssignmentsQueryDto,
];
const injectedFields = [
  'actorUserId',
  'assignedByUserId',
  'releasedByUserId',
  'createdByUserId',
  'companyId',
  'tenantId',
  'user',
  'employeeName',
  'employeeMatricule',
  'unknown',
];

describe('Fleet driver DTOs: application ValidationPipe contract', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  const bodyMeta = { type: 'body' as const, metatype: UpdateVehicleDriverDto };

  it.each([employeeId, null])(
    'accepts explicit employeeId %p and numeric version zero',
    async (target) => {
      const result: unknown = await pipe.transform(
        { version: 0, employeeId: target },
        bodyMeta,
      );
      expect(result).toBeInstanceOf(UpdateVehicleDriverDto);
      expect(result).toEqual({ version: 0, employeeId: target });
    },
  );

  it('rejects an omitted employeeId instead of interpreting it as removal', async () => {
    await expect(
      pipe.transform({ version: 7 }, bodyMeta),
    ).rejects.toMatchObject({
      status: 400,
      response: {
        message: expect.arrayContaining([
          expect.stringContaining('employeeId'),
        ]) as unknown,
      },
    });
  });

  it.each(
    [undefined, '', ' ', 'not-a-uuid', 1, false, [], {}, [employeeId]].map(
      (value) => ({ value }),
    ),
  )('rejects invalid employeeId $value', async ({ value }) => {
    await expect(
      pipe.transform({ version: 7, employeeId: value }, bodyMeta),
    ).rejects.toMatchObject({ status: 400 });
  });

  it.each(
    [undefined, null, -1, 1.5, '7', '', true, [], {}, NaN, Infinity].map(
      (version) => ({ version }),
    ),
  )('rejects invalid version $version', async ({ version }) => {
    await expect(
      pipe.transform({ version, employeeId }, bodyMeta),
    ).rejects.toMatchObject({ status: 400 });
  });

  it.each(injectedFields)(
    'rejects forged/unknown PATCH field %s rather than stripping it',
    async (field) => {
      await expect(
        pipe.transform(
          { version: 7, employeeId, [field]: previousActorId },
          bodyMeta,
        ),
      ).rejects.toMatchObject({
        status: 400,
        response: { message: [`property ${field} should not exist`] },
      });
    },
  );

  for (const metatype of queryDtos) {
    const meta = { type: 'query' as const, metatype };

    it.each(['1', '100'])(
      `${metatype.name} transforms the valid limit boundary %s`,
      async (limit) => {
        const result: unknown = await pipe.transform(
          { limit, cursor: cursorId },
          meta,
        );
        expect(result).toBeInstanceOf(metatype);
        expect(result).toMatchObject({
          limit: Number(limit),
          cursor: cursorId,
        });
      },
    );

    it.each(
      ['0', '-1', '101', '1.5', 'abc', '', 'Infinity', ['1'], {}].map(
        (limit) => ({ limit }),
      ),
    )(`${metatype.name} rejects invalid limit $limit`, async ({ limit }) => {
      await expect(pipe.transform({ limit }, meta)).rejects.toMatchObject({
        status: 400,
      });
    });

    it.each(
      ['', 'not-a-uuid', 42, true, [cursorId], {}].map((cursor) => ({
        cursor,
      })),
    )(`${metatype.name} rejects invalid cursor $cursor`, async ({ cursor }) => {
      await expect(pipe.transform({ cursor }, meta)).rejects.toMatchObject({
        status: 400,
      });
    });

    it.each(['companyId', 'actorUserId', 'tenantId', 'unknown'])(
      `${metatype.name} rejects untrusted query field %s`,
      async (field) => {
        await expect(
          pipe.transform({ [field]: otherCompanyId }, meta),
        ).rejects.toMatchObject({
          status: 400,
          response: { message: [`property ${field} should not exist`] },
        });
      },
    );
  }

  for (const metatype of [
    FleetDriverLookupQueryDto,
    FleetDriverVehicleQueryDto,
  ]) {
    it.each([42, true, ['Amine'], {}, 'x'.repeat(121)].map((q) => ({ q })))(
      `${metatype.name} rejects invalid q $q`,
      async ({ q }) => {
        await expect(
          pipe.transform({ q }, { type: 'query', metatype }),
        ).rejects.toMatchObject({ status: 400 });
      },
    );

    it(`${metatype.name} accepts a 120-character search unchanged`, async () => {
      await expect(
        pipe.transform({ q: 'x'.repeat(120) }, { type: 'query', metatype }),
      ).resolves.toMatchObject({ q: 'x'.repeat(120) });
    });
  }

  it.each(
    [
      { metatype: FleetDriverVehicleQueryDto, field: 'id' },
      { metatype: FleetDriverAssignmentsQueryDto, field: 'vehicleId' },
      { metatype: FleetDriverAssignmentsQueryDto, field: 'employeeId' },
    ].flatMap((entry) =>
      ['', 'not-a-uuid', 42, [vehicleId]].map((value) => ({ ...entry, value })),
    ),
  )(
    'rejects invalid query $field=$value',
    async ({ metatype, field, value }) => {
      await expect(
        pipe.transform({ [field]: value }, { type: 'query', metatype }),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  it.each(['0', '1'])(
    'preserves currentOnly=%s without boolean coercion',
    async (currentOnly) => {
      await expect(
        pipe.transform(
          { vehicleId, currentOnly },
          { type: 'query', metatype: FleetDriverAssignmentsQueryDto },
        ),
      ).resolves.toMatchObject({ vehicleId, currentOnly });
    },
  );

  it.each(
    ['true', 'false', 'yes', '', '2', true, false, 0, 1, ['1']].map(
      (currentOnly) => ({ currentOnly }),
    ),
  )('rejects invalid currentOnly=$currentOnly', async ({ currentOnly }) => {
    await expect(
      pipe.transform(
        { employeeId, currentOnly },
        { type: 'query', metatype: FleetDriverAssignmentsQueryDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });
});

type RouteArg = {
  index: number;
  data?: unknown;
  pipes: Array<ParseUUIDPipe | typeof ParseUUIDPipe>;
  factory?: (data: unknown, ctx: ExecutionContextHost) => unknown;
};
function routeArgs(method: string): Record<string, RouteArg> {
  return Reflect.getMetadata(
    ROUTE_ARGS_METADATA,
    FleetController,
    method,
  ) as Record<string, RouteArg>;
}
const routes = [
  {
    method: 'listDrivers',
    path: 'drivers',
    verb: RequestMethod.GET,
    dto: FleetDriverLookupQueryDto,
  },
  {
    method: 'listDriverVehicles',
    path: 'driver-vehicles',
    verb: RequestMethod.GET,
    dto: FleetDriverVehicleQueryDto,
  },
  {
    method: 'listDriverAssignments',
    path: 'driver-assignments',
    verb: RequestMethod.GET,
    dto: FleetDriverAssignmentsQueryDto,
  },
  {
    method: 'updateVehicleDriver',
    path: 'vehicles/:id/driver',
    verb: RequestMethod.PATCH,
    dto: UpdateVehicleDriverDto,
  },
] as const;

describe('Fleet driver routes: metadata and trusted actor/tenant', () => {
  it('retains all existing class guards and the fleet module requirement', () => {
    expect(Reflect.getMetadata(PATH_METADATA, FleetController)).toBe(
      'api/v1/fleet',
    );
    expect(Reflect.getMetadata(GUARDS_METADATA, FleetController)).toEqual([
      SessionGuard,
      ModuleGuard,
      TenancyGuard,
      PermissionGuard,
    ]);
    expect(Reflect.getMetadata(MODULE_METADATA_KEY, FleetController)).toBe(
      'fleet',
    );
  });

  it.each(routes)(
    '$verb $path requires fleet.assign and binds the new DTO',
    ({ method, path, verb, dto }) => {
      const handler: unknown = Object.getOwnPropertyDescriptor(
        FleetController.prototype,
        method,
      )?.value;
      expect(typeof handler).toBe('function');
      expect(Reflect.getMetadata(PATH_METADATA, handler as object)).toBe(path);
      expect(Reflect.getMetadata(METHOD_METADATA, handler as object)).toBe(
        verb,
      );
      expect(
        Reflect.getMetadata(PERMISSION_METADATA_KEY, handler as object),
      ).toBe(PERMISSION_KEYS.fleetAssign);
      expect(PERMISSION_KEYS.fleetAssign).toBe('fleet.assign');
      const types = Reflect.getMetadata(
        'design:paramtypes',
        FleetController.prototype,
        method,
      ) as unknown[];
      const isPatch = verb === RequestMethod.PATCH;
      expect(types[isPatch ? 2 : 1]).toBe(dto);
      const args = routeArgs(method);
      expect(
        args[
          `${isPatch ? RouteParamtypes.BODY : RouteParamtypes.QUERY}:${isPatch ? 2 : 1}`
        ],
      ).toMatchObject({ index: isPatch ? 2 : 1 });
    },
  );

  it('resolves PATCH tenant and actor from actual CurrentTenancy/CurrentUser factories, never body/query', async () => {
    const m = setup();
    const update = jest.spyOn(m.service, 'updateVehicleDriver');
    const controller = new FleetController(m.service);
    const request = {
      user: { id: actorUserId },
      tenancy: { companyId },
      body: {
        version: 7,
        employeeId,
        companyId: otherCompanyId,
        actorUserId: previousActorId,
      },
      query: { companyId: otherCompanyId, actorUserId: previousActorId },
    };
    const ctx = new ExecutionContextHost(
      [request],
      FleetController,
      controller.updateVehicleDriver.bind(controller),
    );
    ctx.setType('http');
    const args = Object.values(routeArgs('updateVehicleDriver'));
    const actor = args.find((arg) => arg.index === 3)!.factory!(
      undefined,
      ctx,
    ) as IamUser;
    const tenancy = args.find((arg) => arg.index === 0)!.factory!(
      undefined,
      ctx,
    ) as TenancyContext;
    expect(actor).toBe(request.user);
    expect(tenancy).toBe(request.tenancy);
    await controller.updateVehicleDriver(
      tenancy,
      vehicleId,
      request.body,
      actor,
    );
    expect(update).toHaveBeenCalledWith(
      companyId,
      vehicleId,
      request.body,
      actorUserId,
    );
    expect(m.audit.append.mock.calls[0][1]).toMatchObject({
      actorUserId,
      companyId,
    });
  });

  it.each([
    'listDrivers',
    'listDriverVehicles',
    'listDriverAssignments',
  ] as const)(
    '%s forwards the extracted tenancy and query without a caller-controlled company',
    async (method) => {
      const m = setup();
      const controller = new FleetController(m.service);
      const invoke = jest.spyOn(m.service, method);
      const query = {
        vehicleId,
        q: ' CAM ',
        currentOnly: '1',
        limit: 2,
        cursor: cursorId,
        companyId: otherCompanyId,
      };
      m.prisma.fltVehicleDriverAssignment.findFirst.mockResolvedValue(
        assignment(),
      );
      const ctx = new ExecutionContextHost(
        [{ tenancy: { companyId }, query }],
        FleetController,
        controller[method].bind(controller),
      );
      ctx.setType('http');
      const tenancy = Object.values(routeArgs(method)).find(
        (arg) => arg.index === 0,
      )!.factory!(undefined, ctx) as TenancyContext;
      await controller[method](tenancy, query);
      expect(invoke).toHaveBeenCalledTimes(1);
      expect(invoke).toHaveBeenCalledWith(companyId, query);
      expectReadOnly(m);
    },
  );

  it.each(['', 'not-a-uuid', '123', [vehicleId]].map((id) => ({ id })))(
    'rejects invalid path id $id using the declared ParseUUIDPipe',
    async ({ id }) => {
      const param = routeArgs('updateVehicleDriver')[
        `${RouteParamtypes.PARAM}:1`
      ];
      expect(param.data).toBe('id');
      expect(param.pipes).toEqual([ParseUUIDPipe]);
      const Declared = param.pipes[0] as typeof ParseUUIDPipe;
      await expect(
        new Declared().transform(id as string, { type: 'param', data: 'id' }),
      ).rejects.toMatchObject({ status: 400 });
    },
  );

  it('accepts a valid vehicle UUID using the declared route pipe', async () => {
    const Declared = routeArgs('updateVehicleDriver')[
      `${RouteParamtypes.PARAM}:1`
    ].pipes[0] as typeof ParseUUIDPipe;
    await expect(
      new Declared().transform(vehicleId, { type: 'param', data: 'id' }),
    ).resolves.toBe(vehicleId);
  });
});
