import { HttpStatus, ValidationPipe } from '@nestjs/common';
import { DlvRoundStatus, FltVehicleStatus, Prisma } from '@prisma/client';
import type { FltVehicle, FltVehicleLog, IamUser } from '@prisma/client';
import type { AuditService } from '../audit/audit.service';
import type { OutboxService } from '../audit/outbox.service';
import type { PrismaService } from '../prisma/prisma.service';
import { FleetController } from './fleet.controller';
import { FleetService } from './fleet.service';
import { FleetException } from './fleet.exception';
import { FLEET_ERROR_CODES } from './fleet.constants';
import { CreateVehicleLogDto } from './fleet.dto';

jest.mock('../load-env', () => ({}));

function mockAudit() {
  return {
    append: jest
      .fn<
        ReturnType<AuditService['append']>,
        Parameters<AuditService['append']>
      >()
      .mockResolvedValue({ id: '88888888-8888-8888-8888-888888888888' }),
  };
}

function mockPrisma() {
  return {
    fltVehicle: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
    },
    fltVehicleLog: {
      findMany: jest.fn(),
      create: jest.fn(),
    },
    fltAssignment: {
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    dlvRound: { findFirst: jest.fn(), update: jest.fn() },
    dlvShipment: { findMany: jest.fn() },
    salOrderLine: { findMany: jest.fn() },
    prdProduct: { findFirst: jest.fn(), count: jest.fn() },
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        fltVehicle: {
          create: jest.fn(),
          update: jest.fn(),
        },
        fltAssignment: {
          create: jest.fn(),
          update: jest.fn(),
          updateMany: jest.fn().mockResolvedValue({ count: 0 }),
          findFirstOrThrow: jest.fn(),
        },
        dlvRound: {
          update: jest.fn(),
        },
        outbox: undefined,
      }),
    ),
  };
}

describe('FleetService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const vehicleId = '22222222-2222-2222-2222-222222222222';
  const roundId = '33333333-3333-3333-3333-333333333333';
  const actorUserId = '77777777-7777-7777-7777-777777777777';

  const vehicle = {
    id: vehicleId,
    companyId,
    code: 'CAM-01',
    plate: '123TU4567',
    capacityKg: new Prisma.Decimal(1000),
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
    status: FltVehicleStatus.ACTIVE,
    notes: null,
    version: 0,
    createdAt: new Date('2026-09-14T10:00:00Z'),
    updatedAt: new Date('2026-09-14T10:00:00Z'),
    deletedAt: null,
  };

  const round = {
    id: roundId,
    companyId,
    date: new Date('2026-09-14'),
    driverLabel: 'Ali',
    status: DlvRoundStatus.PLANNED,
    notes: null,
    version: 0,
    createdAt: new Date(),
    updatedAt: new Date(),
    deletedAt: null,
  };

  it('rejects dry vehicle when round has perishable products (FLT.NOT_COLD)', async () => {
    const prisma = mockPrisma();
    const outbox = { enqueue: jest.fn() };
    const audit = mockAudit();
    const service = new FleetService(
      prisma as never,
      outbox as never,
      audit as unknown as AuditService,
    );

    prisma.fltVehicle.findFirst.mockResolvedValue(vehicle);
    prisma.dlvRound.findFirst.mockResolvedValue(round);
    prisma.dlvShipment.findMany.mockResolvedValue([{ orderId: 'o1' }]);
    prisma.salOrderLine.findMany.mockResolvedValue([{ productId: 'p1' }]);
    prisma.prdProduct.count.mockResolvedValue(1);

    await expect(
      service.createAssignment(companyId, {
        roundId,
        vehicleId,
        driverLabel: 'Ali',
      }),
    ).rejects.toMatchObject({
      response: { code: FLEET_ERROR_CODES.NOT_COLD },
      status: HttpStatus.CONFLICT,
    });
  });

  it('assign-hints requiresCold when perishable products present', async () => {
    const prisma = mockPrisma();
    const outbox = { enqueue: jest.fn() };
    const audit = mockAudit();
    const service = new FleetService(
      prisma as never,
      outbox as never,
      audit as unknown as AuditService,
    );

    prisma.dlvRound.findFirst.mockResolvedValue({ id: roundId });
    prisma.dlvShipment.findMany.mockResolvedValue([{ orderId: 'o1' }]);
    prisma.salOrderLine.findMany.mockResolvedValue([
      { productId: 'p1' },
      { productId: 'p2' },
    ]);
    prisma.prdProduct.count.mockResolvedValue(2);

    await expect(service.getAssignHints(companyId, roundId)).resolves.toEqual({
      roundId,
      requiresCold: true,
      perishableProductCount: 2,
    });
  });

  it('assign-hints requiresCold false when no perishable', async () => {
    const prisma = mockPrisma();
    const outbox = { enqueue: jest.fn() };
    const audit = mockAudit();
    const service = new FleetService(
      prisma as never,
      outbox as never,
      audit as unknown as AuditService,
    );

    prisma.dlvRound.findFirst.mockResolvedValue({ id: roundId });
    prisma.dlvShipment.findMany.mockResolvedValue([]);
    await expect(service.getAssignHints(companyId, roundId)).resolves.toEqual({
      roundId,
      requiresCold: false,
      perishableProductCount: 0,
    });
  });

  it('lists assignments filtered by vehicleId including cancelled', async () => {
    const prisma = mockPrisma();
    const outbox = { enqueue: jest.fn() };
    const audit = mockAudit();
    const service = new FleetService(
      prisma as never,
      outbox as never,
      audit as unknown as AuditService,
    );

    prisma.fltAssignment.findMany.mockResolvedValue([
      {
        id: '44444444-4444-4444-4444-444444444444',
        companyId,
        roundId,
        vehicleId,
        driverLabel: 'Ali',
        payloadKg: null,
        notes: null,
        assignedAt: new Date('2026-09-14T10:00:00Z'),
        version: 1,
        createdAt: new Date('2026-09-14T10:00:00Z'),
        updatedAt: new Date('2026-09-14T11:00:00Z'),
        deletedAt: new Date('2026-09-14T11:00:00Z'),
        vehicle,
        round,
      },
    ]);

    const res = await service.listAssignments(companyId, {
      vehicleId,
      includeCancelled: true,
    });
    expect(res.items).toHaveLength(1);
    expect(res.items[0].cancelledAt).toBeTruthy();
    expect(prisma.fltAssignment.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId,
          vehicleId,
        }),
      }),
    );
  });

  it('rejects payload above capacity (FLT.CAPACITY)', async () => {
    const prisma = mockPrisma();
    const outbox = { enqueue: jest.fn() };
    const audit = mockAudit();
    const service = new FleetService(
      prisma as never,
      outbox as never,
      audit as unknown as AuditService,
    );

    prisma.fltVehicle.findFirst.mockResolvedValue(vehicle);
    prisma.dlvRound.findFirst.mockResolvedValue(round);
    prisma.dlvShipment.findMany.mockResolvedValue([]);

    await expect(
      service.createAssignment(companyId, {
        roundId,
        vehicleId,
        driverLabel: 'Ali',
        payloadKg: 1500,
      }),
    ).rejects.toBeInstanceOf(FleetException);

    try {
      await service.createAssignment(companyId, {
        roundId,
        vehicleId,
        driverLabel: 'Ali',
        payloadKg: 1500,
      });
    } catch (e) {
      expect((e as FleetException).code).toBe(FLEET_ERROR_CODES.CAPACITY);
    }
  });

  it('cancels open assignment', async () => {
    const prisma = mockPrisma();
    const outbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const audit = mockAudit();
    const service = new FleetService(
      prisma as never,
      outbox as never,
      audit as unknown as AuditService,
    );

    const assignment = {
      id: '44444444-4444-4444-4444-444444444444',
      companyId,
      roundId,
      vehicleId,
      driverLabel: 'Ali',
      payloadKg: null,
      notes: null,
      assignedAt: new Date(),
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      vehicle,
      round,
    };

    prisma.fltAssignment.findFirst.mockResolvedValue(assignment);
    prisma.$transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          fltAssignment: {
            update: jest.fn().mockResolvedValue({
              ...assignment,
              deletedAt: new Date(),
              version: 1,
            }),
          },
        };
        return fn(tx);
      },
    );

    const result = await service.cancelAssignment(companyId, assignment.id);
    expect(result.id).toBe(assignment.id);
    expect(outbox.enqueue).toHaveBeenCalled();
  });

  it('copies assignment driver onto round (D255)', async () => {
    const prisma = mockPrisma();
    const outbox = { enqueue: jest.fn().mockResolvedValue(undefined) };
    const audit = mockAudit();
    const service = new FleetService(
      prisma as never,
      outbox as never,
      audit as unknown as AuditService,
    );

    const assignment = {
      id: '44444444-4444-4444-4444-444444444444',
      companyId,
      roundId,
      vehicleId,
      driverLabel: 'Sami',
      payloadKg: null,
      notes: null,
      assignedAt: new Date(),
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      vehicle,
      round: { ...round, driverLabel: 'Karim' },
    };

    prisma.fltAssignment.findFirst.mockResolvedValue(assignment);
    prisma.$transaction.mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          dlvRound: {
            update: jest.fn().mockResolvedValue({
              ...round,
              driverLabel: 'Sami',
              version: 1,
            }),
          },
          fltAssignment: {
            findFirstOrThrow: jest.fn().mockResolvedValue({
              ...assignment,
              round: { ...round, driverLabel: 'Sami' },
            }),
          },
        };
        return fn(tx);
      },
    );

    const result = await service.copyDriverToRound(companyId, assignment.id);
    expect(result.roundDriverLabel).toBe('Sami');
    expect(result.assignment.round?.driverLabel).toBe('Sami');
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        eventType: 'fleet.assignment.driver_copied.v1',
      }),
    );
  });

  it('rejects copy-driver when round is DONE', async () => {
    const prisma = mockPrisma();
    const outbox = { enqueue: jest.fn() };
    const audit = mockAudit();
    const service = new FleetService(
      prisma as never,
      outbox as never,
      audit as unknown as AuditService,
    );

    prisma.fltAssignment.findFirst.mockResolvedValue({
      id: '44444444-4444-4444-4444-444444444444',
      companyId,
      roundId,
      vehicleId,
      driverLabel: 'Sami',
      payloadKg: null,
      notes: null,
      assignedAt: new Date(),
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      vehicle,
      round: { ...round, status: DlvRoundStatus.DONE },
    });

    await expect(
      service.copyDriverToRound(
        companyId,
        '44444444-4444-4444-4444-444444444444',
      ),
    ).rejects.toMatchObject({
      response: { code: FLEET_ERROR_CODES.ROUND_DONE },
    });
  });

  it('rejects copy-driver when assignment cancelled', async () => {
    const prisma = mockPrisma();
    const outbox = { enqueue: jest.fn() };
    const audit = mockAudit();
    const service = new FleetService(
      prisma as never,
      outbox as never,
      audit as unknown as AuditService,
    );

    prisma.fltAssignment.findFirst.mockResolvedValue(null);

    await expect(
      service.copyDriverToRound(
        companyId,
        '44444444-4444-4444-4444-444444444444',
      ),
    ).rejects.toMatchObject({
      response: { code: FLEET_ERROR_CODES.NOT_FOUND },
    });
  });

  describe('fuel capture', () => {
    const input: CreateVehicleLogDto = {
      kind: 'FUEL',
      fuelFillType: 'FULL',
      occurredAt: '2026-10-28T12:00:00.000Z',
      odometerKm: 50400.125,
      liters: 37.6,
      amountTnd: 95.88,
    };
    const fuelLog: FltVehicleLog = {
      id: '55555555-5555-5555-5555-555555555555',
      companyId,
      vehicleId,
      fuelCardId: null,
      fuelStation: null,
      vatRatePct: null,
      apBillId: null,
      kind: 'FUEL',
      fuelFillType: 'FULL',
      fuelReviewStatus: 'PENDING',
      createdByUserId: actorUserId,
      occurredAt: new Date(input.occurredAt),
      odometerKm: new Prisma.Decimal(50400.125),
      liters: new Prisma.Decimal(37.6),
      amountTnd: new Prisma.Decimal(95.88),
      notes: null,
      version: 0,
      createdAt: new Date('2026-10-29T08:00:00.000Z'),
      updatedAt: new Date('2026-10-29T08:00:00.000Z'),
      deletedAt: null,
    };
    const pipe = new ValidationPipe({
      transform: true,
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    const meta = { type: 'body' as const, metatype: CreateVehicleLogDto };
    const nonFuelKinds = ['ODOMETER', 'OIL_CHANGE', 'TIRES', 'OTHER'] as const;
    const invalidFuelFillTypes: ReadonlyArray<{
      label: string;
      value: unknown;
    }> = [
      { label: 'undefined', value: undefined },
      { label: 'null', value: null },
      { label: 'empty string', value: '' },
      { label: 'whitespace', value: ' ' },
      { label: 'lowercase full', value: 'full' },
      { label: 'lowercase partial', value: 'partial' },
      { label: 'UNKNOWN', value: 'UNKNOWN' },
      { label: 'padded FULL', value: ' FULL ' },
      { label: 'false', value: false },
      { label: 'true', value: true },
      { label: 'zero', value: 0 },
      { label: 'number', value: 1 },
      { label: 'empty array', value: [] },
      { label: 'classification array', value: ['FULL'] },
      { label: 'empty object', value: {} },
      { label: 'classification object', value: { fuelFillType: 'FULL' } },
    ];

    function mockLogService() {
      const tx = {
        fltVehicleLog: {
          create: jest.fn<
            Promise<FltVehicleLog>,
            [Prisma.FltVehicleLogCreateArgs]
          >(),
        },
        fltVehicle: {
          update: jest.fn<Promise<FltVehicle>, [Prisma.FltVehicleUpdateArgs]>(),
        },
      };
      const prisma = {
        fltVehicle: {
          findFirst: jest.fn<
            Promise<FltVehicle | null>,
            [Prisma.FltVehicleFindFirstArgs]
          >(),
          ...tx.fltVehicle,
        },
        fltVehicleLog: {
          findMany: jest.fn<
            Promise<FltVehicleLog[]>,
            [Prisma.FltVehicleLogFindManyArgs]
          >(),
          ...tx.fltVehicleLog,
        },
        $transaction: jest.fn<
          Promise<unknown>,
          [(client: typeof tx) => Promise<unknown>]
        >((fn) => fn(tx)),
      };
      const outbox = {
        enqueue: jest
          .fn<
            ReturnType<OutboxService['enqueue']>,
            Parameters<OutboxService['enqueue']>
          >()
          .mockResolvedValue({ id: '66666666-6666-6666-6666-666666666666' }),
      };
      const audit = mockAudit();
      const service = new FleetService(
        prisma as unknown as PrismaService,
        outbox as unknown as OutboxService,
        audit as unknown as AuditService,
      );
      return { prisma, outbox, audit, service, tx };
    }

    function expectNoLogWrites({
      prisma,
      outbox,
      audit,
      tx,
    }: ReturnType<typeof mockLogService>) {
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(tx.fltVehicleLog.create).not.toHaveBeenCalled();
      expect(tx.fltVehicle.update).not.toHaveBeenCalled();
      expect(outbox.enqueue).not.toHaveBeenCalled();
      expect(audit.append).not.toHaveBeenCalled();
    }

    function expectNoLogAccess(mocks: ReturnType<typeof mockLogService>) {
      expect(mocks.prisma.fltVehicle.findFirst).not.toHaveBeenCalled();
      expect(mocks.prisma.fltVehicleLog.findMany).not.toHaveBeenCalled();
      expectNoLogWrites(mocks);
    }

    it('rejects HTTP FUEL when fuelFillType is missing', async () => {
      const dto = { ...input };
      delete dto.fuelFillType;
      await expect(pipe.transform(dto, meta)).rejects.toMatchObject({
        status: HttpStatus.BAD_REQUEST,
        response: {
          message: expect.arrayContaining([
            expect.stringContaining('fuelFillType'),
          ]) as unknown,
        },
      });
    });

    it.each(invalidFuelFillTypes)(
      'rejects HTTP FUEL fuelFillType: $label',
      async ({ value }) => {
        await expect(
          pipe.transform({ ...input, fuelFillType: value }, meta),
        ).rejects.toMatchObject({
          status: HttpStatus.BAD_REQUEST,
          response: {
            message: expect.arrayContaining([
              expect.stringContaining('fuelFillType'),
            ]) as unknown,
          },
        });
      },
    );

    it.each(['FULL', 'PARTIAL'] as const)(
      'accepts HTTP FUEL fuelFillType %s unchanged',
      async (fuelFillType) => {
        await expect(
          pipe.transform({ ...input, fuelFillType }, meta),
        ).resolves.toMatchObject({ ...input, fuelFillType });
      },
    );

    it.each([
      {
        field: 'createdByUserId',
        value: '99999999-9999-9999-9999-999999999999',
      },
      {
        field: 'actorUserId',
        value: '99999999-9999-9999-9999-999999999999',
      },
      { field: 'fuelReviewStatus', value: 'PENDING' },
      {
        field: 'companyId',
        value: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
      },
      { field: 'version', value: 99 },
    ])(
      'rejects injected HTTP field $field through ValidationPipe',
      async ({ field, value }) => {
        await expect(
          pipe.transform({ ...input, [field]: value }, meta),
        ).rejects.toMatchObject({
          status: HttpStatus.BAD_REQUEST,
          response: { message: [`property ${field} should not exist`] },
        });
      },
    );

    it('rejects missing FUEL fuelFillType before reads or writes', async () => {
      const mocks = mockLogService();
      const dto = { ...input };
      delete dto.fuelFillType;
      await expect(
        mocks.service.createVehicleLog(companyId, vehicleId, dto, actorUserId),
      ).rejects.toMatchObject({
        response: { code: FLEET_ERROR_CODES.INVALID_FUEL_FILL_TYPE },
        status: HttpStatus.BAD_REQUEST,
      });
      expectNoLogAccess(mocks);
    });

    it.each(invalidFuelFillTypes)(
      'rejects service FUEL fuelFillType before reads or writes: $label',
      async ({ value }) => {
        const mocks = mockLogService();
        const dto = {
          ...input,
          fuelFillType: value,
        } as unknown as CreateVehicleLogDto;
        await expect(
          mocks.service.createVehicleLog(
            companyId,
            vehicleId,
            dto,
            actorUserId,
          ),
        ).rejects.toMatchObject({
          response: { code: FLEET_ERROR_CODES.INVALID_FUEL_FILL_TYPE },
          status: HttpStatus.BAD_REQUEST,
        });
        expectNoLogAccess(mocks);
      },
    );

    for (const kind of nonFuelKinds) {
      it.each(['FULL', 'PARTIAL'] as const)(
        `validates but does not strip HTTP ${kind} fuelFillType %s`,
        async (fuelFillType) => {
          await expect(
            pipe.transform(
              { kind, occurredAt: input.occurredAt, fuelFillType },
              meta,
            ),
          ).resolves.toMatchObject({ kind, fuelFillType });
        },
      );

      it.each(invalidFuelFillTypes.filter(({ value }) => value !== undefined))(
        `rejects invalid supplied HTTP ${kind} fuelFillType: $label`,
        async ({ value }) => {
          await expect(
            pipe.transform(
              { kind, occurredAt: input.occurredAt, fuelFillType: value },
              meta,
            ),
          ).rejects.toMatchObject({
            status: HttpStatus.BAD_REQUEST,
            response: {
              message: expect.arrayContaining([
                expect.stringContaining('fuelFillType'),
              ]) as unknown,
            },
          });
        },
      );

      it.each([
        { label: 'FULL', value: 'FULL' },
        { label: 'PARTIAL', value: 'PARTIAL' },
        ...invalidFuelFillTypes.filter(({ value }) => value !== undefined),
      ])(
        `rejects supplied service ${kind} fuelFillType before reads or writes: $label`,
        async ({ value }) => {
          const mocks = mockLogService();
          const dto = {
            kind,
            occurredAt: input.occurredAt,
            fuelFillType: value,
          } as unknown as CreateVehicleLogDto;
          await expect(
            mocks.service.createVehicleLog(
              companyId,
              vehicleId,
              dto,
              actorUserId,
            ),
          ).rejects.toMatchObject({
            response: { code: FLEET_ERROR_CODES.INVALID_FUEL_FILL_TYPE },
            status: HttpStatus.BAD_REQUEST,
          });
          expectNoLogAccess(mocks);
        },
      );
    }

    for (const field of ['odometerKm', 'liters', 'amountTnd'] as const) {
      it.each([
        undefined,
        null,
        '',
        ' ',
        false,
        true,
        'abc',
        -1,
        NaN,
        Infinity,
      ])(`rejects invalid HTTP ${field}: %p`, async (value) => {
        await expect(
          pipe.transform({ ...input, [field]: value }, meta),
        ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
      });

      it.each([undefined, null, -1, NaN, Infinity, 1.0001, 1e15])(
        `rejects invalid fuel ${field} before writes: %p`,
        async (value) => {
          const mocks = mockLogService();
          await expect(
            mocks.service.createVehicleLog(
              companyId,
              vehicleId,
              { ...input, [field]: value },
              actorUserId,
            ),
          ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
          expectNoLogAccess(mocks);
        },
      );
    }

    it.each(['liters', 'amountTnd'] as const)(
      'rejects zero fuel %s',
      async (field) => {
        const mocks = mockLogService();
        await expect(
          mocks.service.createVehicleLog(
            companyId,
            vehicleId,
            { ...input, [field]: 0 },
            actorUserId,
          ),
        ).rejects.toMatchObject({ status: HttpStatus.BAD_REQUEST });
        expectNoLogAccess(mocks);
      },
    );

    it('accepts decimal JSON numbers and numeric strings without coercing blanks', async () => {
      const parsed: unknown = await pipe.transform(
        { ...input, liters: '37.600' },
        meta,
      );
      expect(parsed).toMatchObject(input);
    });

    it.each(['ODOMETER', 'OIL_CHANGE', 'TIRES', 'OTHER'] as const)(
      'keeps numeric values optional for HTTP %s',
      async (kind) => {
        await expect(
          pipe.transform({ kind, occurredAt: input.occurredAt }, meta),
        ).resolves.toMatchObject({ kind });
      },
    );

    it.each(
      (['FULL', 'PARTIAL'] as const).flatMap((fuelFillType) => [
        { fuelFillType, odometerKm: 0, occurredAt: input.occurredAt },
        { fuelFillType, odometerKm: 50400.125, occurredAt: input.occurredAt },
        {
          fuelFillType,
          odometerKm: 49000,
          occurredAt: '2026-09-01T12:00:00.000Z',
        },
      ]),
    )(
      'saves $fuelFillType fuel at $odometerKm km on $occurredAt without lowering the current odometer',
      async ({ fuelFillType, odometerKm, occurredAt }) => {
        const { prisma, outbox, audit, service, tx } = mockLogService();
        const currentVehicle: FltVehicle = {
          ...vehicle,
          odometerKm: new Prisma.Decimal(50000),
        };
        const savedLog: FltVehicleLog = {
          id: '55555555-5555-5555-5555-555555555555',
          companyId,
          vehicleId,
          fuelCardId: null,
          fuelStation: null,
          vatRatePct: null,
          apBillId: null,
          kind: 'FUEL',
          fuelFillType,
          fuelReviewStatus: 'PENDING',
          createdByUserId: actorUserId,
          occurredAt: new Date(occurredAt),
          odometerKm: new Prisma.Decimal(odometerKm),
          liters: new Prisma.Decimal(37.6),
          amountTnd: new Prisma.Decimal(95.88),
          notes: null,
          version: 0,
          createdAt: new Date(input.occurredAt),
          updatedAt: new Date(input.occurredAt),
          deletedAt: null,
        };
        prisma.fltVehicle.findFirst.mockResolvedValue(currentVehicle);
        tx.fltVehicleLog.create.mockResolvedValue(savedLog);
        tx.fltVehicle.update.mockResolvedValue({
          ...currentVehicle,
          odometerKm: new Prisma.Decimal(Math.max(50000, odometerKm)),
          version: 1,
        });
        const result = await service.createVehicleLog(
          companyId,
          vehicleId,
          { ...input, fuelFillType, odometerKm, occurredAt },
          actorUserId,
        );
        const expectedLog = {
          id: savedLog.id,
          companyId,
          vehicleId,
          fuelCardId: null,
          kind: 'FUEL',
          fuelFillType,
          fuelReviewStatus: 'PENDING',
          fuelStation: null,
          vatRatePct: null,
          apBillId: null,
          createdByUserId: actorUserId,
          occurredAt,
          odometerKm: String(odometerKm),
          liters: '37.6',
          amountTnd: '95.88',
          notes: null,
          version: 0,
          createdAt: input.occurredAt,
          updatedAt: input.occurredAt,
        };
        expect(result.log).toStrictEqual(expectedLog);
        expect(result.vehicle).toMatchObject({ id: vehicleId, companyId });
        expect(result.vehicle.odometerKm).toBe(
          String(Math.max(50000, odometerKm)),
        );
        expect(result.vehicle.nextServiceKm).toBeNull();
        expect(result.vehicle.nextServiceAt).toBeNull();
        expect(prisma.fltVehicle.findFirst).toHaveBeenCalledWith({
          where: { id: vehicleId, companyId, deletedAt: null },
        });
        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        expect(tx.fltVehicleLog.create).toHaveBeenCalledTimes(1);
        expect(tx.fltVehicleLog.create).toHaveBeenCalledWith({
          data: {
            companyId,
            vehicleId,
            fuelCardId: null,
            kind: 'FUEL',
            fuelFillType,
            fuelReviewStatus: 'PENDING',
            fuelStation: null,
            vatRatePct: new Prisma.Decimal(19),
            createdByUserId: actorUserId,
            occurredAt: new Date(occurredAt),
            odometerKm: new Prisma.Decimal(odometerKm),
            liters: new Prisma.Decimal(37.6),
            amountTnd: new Prisma.Decimal(95.88),
            notes: null,
          },
        });
        expect(tx.fltVehicle.update).toHaveBeenCalledTimes(1);
        expect(tx.fltVehicle.update).toHaveBeenCalledWith({
          where: { id: vehicleId },
          data: {
            ...(odometerKm >= 50000
              ? { odometerKm: new Prisma.Decimal(odometerKm) }
              : {}),
            version: { increment: 1 },
          },
        });
        expect(outbox.enqueue).toHaveBeenCalledTimes(1);
        expect(outbox.enqueue).toHaveBeenCalledWith(tx, {
          companyId,
          aggregateType: 'flt_vehicle_log',
          aggregateId: savedLog.id,
          eventType: 'fleet.vehicle.log_created.v1',
          payloadJson: {
            logId: savedLog.id,
            vehicleId,
            kind: 'FUEL',
            odometerKm: String(odometerKm),
          },
        });
        expect(audit.append).toHaveBeenCalledTimes(1);
        expect(audit.append.mock.calls).toStrictEqual([
          [
            tx,
            {
              companyId,
              actorUserId,
              action: 'fleet.vehicle.log.created',
              entityType: 'flt_vehicle_log',
              entityId: savedLog.id,
              afterJson: expectedLog,
            },
          ],
        ]);
        expect(tx.fltVehicleLog.create.mock.contexts[0]).toBe(tx.fltVehicleLog);
        expect(tx.fltVehicle.update.mock.contexts[0]).toBe(tx.fltVehicle);
        expect(outbox.enqueue.mock.calls[0][0]).toBe(tx);
        expect(audit.append.mock.calls[0][0]).toBe(tx);
        expect(
          tx.fltVehicleLog.create.mock.invocationCallOrder[0],
        ).toBeLessThan(tx.fltVehicle.update.mock.invocationCallOrder[0]);
        expect(tx.fltVehicle.update.mock.invocationCallOrder[0]).toBeLessThan(
          outbox.enqueue.mock.invocationCallOrder[0],
        );
        expect(outbox.enqueue.mock.invocationCallOrder[0]).toBeLessThan(
          audit.append.mock.invocationCallOrder[0],
        );
      },
    );

    it.each(['FULL', 'PARTIAL'] as const)(
      'ignores injected author, review status, tenant and version for service %s',
      async (fuelFillType) => {
        const { prisma, outbox, audit, service, tx } = mockLogService();
        const dto = {
          ...input,
          fuelFillType,
          createdByUserId: '99999999-9999-9999-9999-999999999999',
          actorUserId: '99999999-9999-9999-9999-999999999999',
          fuelReviewStatus: 'APPROVED',
          companyId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          version: 99,
        } as unknown as CreateVehicleLogDto;
        prisma.fltVehicle.findFirst.mockResolvedValue(vehicle);
        tx.fltVehicleLog.create.mockResolvedValue({ ...fuelLog, fuelFillType });
        tx.fltVehicle.update.mockResolvedValue({
          ...vehicle,
          odometerKm: fuelLog.odometerKm,
          version: 1,
        });

        const result = await service.createVehicleLog(
          companyId,
          vehicleId,
          dto,
          actorUserId,
        );

        expect(prisma.fltVehicle.findFirst).toHaveBeenCalledWith({
          where: { id: vehicleId, companyId, deletedAt: null },
        });
        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        expect(tx.fltVehicleLog.create.mock.calls).toStrictEqual([
          [
            {
              data: {
                companyId,
                vehicleId,
                fuelCardId: null,
                kind: 'FUEL',
                fuelFillType,
                fuelReviewStatus: 'PENDING',
                fuelStation: null,
                vatRatePct: new Prisma.Decimal(19),
                createdByUserId: actorUserId,
                occurredAt: new Date(input.occurredAt),
                odometerKm: new Prisma.Decimal(50400.125),
                liters: new Prisma.Decimal(37.6),
                amountTnd: new Prisma.Decimal(95.88),
                notes: null,
              },
            },
          ],
        ]);
        expect(tx.fltVehicle.update).toHaveBeenCalledWith({
          where: { id: vehicleId },
          data: {
            odometerKm: new Prisma.Decimal(50400.125),
            version: { increment: 1 },
          },
        });
        const expectedLog = {
          id: fuelLog.id,
          companyId,
          vehicleId,
          fuelCardId: null,
          kind: 'FUEL',
          fuelFillType,
          fuelReviewStatus: 'PENDING',
          fuelStation: null,
          vatRatePct: null,
          apBillId: null,
          createdByUserId: actorUserId,
          occurredAt: input.occurredAt,
          odometerKm: '50400.125',
          liters: '37.6',
          amountTnd: '95.88',
          notes: null,
          version: 0,
          createdAt: '2026-10-29T08:00:00.000Z',
          updatedAt: '2026-10-29T08:00:00.000Z',
        };
        expect(result.log).toStrictEqual(expectedLog);
        expect(result.vehicle.companyId).toBe(companyId);
        expect(result.vehicle.version).toBe(1);
        expect(outbox.enqueue).toHaveBeenCalledTimes(1);
        expect(outbox.enqueue).toHaveBeenCalledWith(tx, {
          companyId,
          aggregateType: 'flt_vehicle_log',
          aggregateId: fuelLog.id,
          eventType: 'fleet.vehicle.log_created.v1',
          payloadJson: {
            logId: fuelLog.id,
            vehicleId,
            kind: 'FUEL',
            odometerKm: '50400.125',
          },
        });
        expect(audit.append.mock.calls).toStrictEqual([
          [
            tx,
            {
              companyId,
              actorUserId,
              action: 'fleet.vehicle.log.created',
              entityType: 'flt_vehicle_log',
              entityId: fuelLog.id,
              afterJson: expectedLog,
            },
          ],
        ]);
      },
    );

    it('passes the CurrentUser id to the service in a direct controller call', async () => {
      const { prisma, service, tx } = mockLogService();
      prisma.fltVehicle.findFirst.mockResolvedValue(vehicle);
      tx.fltVehicleLog.create.mockResolvedValue(fuelLog);
      tx.fltVehicle.update.mockResolvedValue({
        ...vehicle,
        odometerKm: fuelLog.odometerKm,
        version: 1,
      });
      const createVehicleLog = jest.spyOn(service, 'createVehicleLog');
      const controller = new FleetController(service);
      const user: Pick<IamUser, 'id'> = { id: actorUserId };

      const result = await controller.createVehicleLog(
        { companyId },
        vehicleId,
        input,
        user as IamUser,
      );

      expect(createVehicleLog).toHaveBeenCalledTimes(1);
      expect(createVehicleLog).toHaveBeenCalledWith(
        companyId,
        vehicleId,
        input,
        user.id,
      );
      expect(result.log.createdByUserId).toBe(user.id);
      expect(result.log.fuelReviewStatus).toBe('PENDING');
    });

    it('rejects the transaction callback and service promise when audit fails', async () => {
      const { prisma, outbox, audit, service, tx } = mockLogService();
      const failure = new Error('Audit append failed');
      prisma.fltVehicle.findFirst.mockResolvedValue(vehicle);
      tx.fltVehicleLog.create.mockResolvedValue(fuelLog);
      tx.fltVehicle.update.mockResolvedValue({
        ...vehicle,
        odometerKm: fuelLog.odometerKm,
        version: 1,
      });
      audit.append.mockRejectedValue(failure);

      await expect(
        service.createVehicleLog(companyId, vehicleId, input, actorUserId),
      ).rejects.toBe(failure);

      expect(prisma.$transaction).toHaveBeenCalledTimes(1);
      await expect(prisma.$transaction.mock.results[0].value).rejects.toBe(
        failure,
      );
      expect(tx.fltVehicleLog.create).toHaveBeenCalledTimes(1);
      expect(tx.fltVehicle.update).toHaveBeenCalledTimes(1);
      expect(outbox.enqueue).toHaveBeenCalledTimes(1);
      expect(audit.append).toHaveBeenCalledTimes(1);
      expect(outbox.enqueue.mock.calls[0][0]).toBe(tx);
      expect(audit.append.mock.calls[0][0]).toBe(tx);
      expect(outbox.enqueue.mock.invocationCallOrder[0]).toBeLessThan(
        audit.append.mock.invocationCallOrder[0],
      );
    });

    it.each(['log', 'vehicle', 'outbox'] as const)(
      'rejects the transaction without auditing when %s fails',
      async (stage) => {
        const { prisma, outbox, audit, service, tx } = mockLogService();
        const failure = new Error(`${stage} write failed`);
        prisma.fltVehicle.findFirst.mockResolvedValue(vehicle);
        tx.fltVehicleLog.create.mockResolvedValue(fuelLog);
        tx.fltVehicle.update.mockResolvedValue({
          ...vehicle,
          odometerKm: fuelLog.odometerKm,
          version: 1,
        });
        if (stage === 'log') {
          tx.fltVehicleLog.create.mockRejectedValue(failure);
        } else if (stage === 'vehicle') {
          tx.fltVehicle.update.mockRejectedValue(failure);
        } else {
          outbox.enqueue.mockRejectedValue(failure);
        }

        await expect(
          service.createVehicleLog(companyId, vehicleId, input, actorUserId),
        ).rejects.toBe(failure);

        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        await expect(prisma.$transaction.mock.results[0].value).rejects.toBe(
          failure,
        );
        expect(tx.fltVehicleLog.create).toHaveBeenCalledTimes(1);
        expect(tx.fltVehicle.update).toHaveBeenCalledTimes(
          stage === 'log' ? 0 : 1,
        );
        expect(outbox.enqueue).toHaveBeenCalledTimes(
          stage === 'outbox' ? 1 : 0,
        );
        expect(audit.append).not.toHaveBeenCalled();
      },
    );

    it.each(nonFuelKinds)(
      'saves and serializes %s with null fuelFillType when omitted',
      async (kind) => {
        const { prisma, outbox, audit, service, tx } = mockLogService();
        const savedLog: FltVehicleLog = {
          id: '55555555-5555-5555-5555-555555555555',
          companyId,
          vehicleId,
          fuelCardId: null,
          fuelStation: null,
          vatRatePct: null,
          apBillId: null,
          kind,
          fuelFillType: null,
          fuelReviewStatus: null,
          createdByUserId: null,
          occurredAt: new Date(input.occurredAt),
          odometerKm: null,
          liters: null,
          amountTnd: null,
          notes: null,
          version: 0,
          createdAt: new Date(input.occurredAt),
          updatedAt: new Date(input.occurredAt),
          deletedAt: null,
        };
        const nextServiceAt =
          kind === 'OIL_CHANGE' ? new Date('2027-04-28T00:00:00.000Z') : null;
        prisma.fltVehicle.findFirst.mockResolvedValue(vehicle);
        tx.fltVehicleLog.create.mockResolvedValue(savedLog);
        tx.fltVehicle.update.mockResolvedValue({
          ...vehicle,
          nextServiceAt,
          version: 1,
        });

        const result = await service.createVehicleLog(
          companyId,
          vehicleId,
          { kind, occurredAt: input.occurredAt },
          actorUserId,
        );

        expect(prisma.fltVehicle.findFirst).toHaveBeenCalledWith({
          where: { id: vehicleId, companyId, deletedAt: null },
        });
        expect(prisma.$transaction).toHaveBeenCalledTimes(1);
        expect(tx.fltVehicleLog.create).toHaveBeenCalledTimes(1);
        expect(tx.fltVehicleLog.create).toHaveBeenCalledWith({
          data: {
            companyId,
            vehicleId,
            fuelCardId: null,
            kind,
            fuelFillType: null,
            fuelReviewStatus: null,
            fuelStation: null,
            vatRatePct: null,
            createdByUserId: null,
            occurredAt: new Date(input.occurredAt),
            odometerKm: null,
            liters: null,
            amountTnd: null,
            notes: null,
          },
        });
        expect(result.log).toStrictEqual({
          id: savedLog.id,
          companyId,
          vehicleId,
          fuelCardId: null,
          kind,
          fuelFillType: null,
          fuelReviewStatus: null,
          fuelStation: null,
          vatRatePct: null,
          apBillId: null,
          createdByUserId: null,
          occurredAt: input.occurredAt,
          odometerKm: null,
          liters: null,
          amountTnd: null,
          notes: null,
          version: 0,
          createdAt: input.occurredAt,
          updatedAt: input.occurredAt,
        });
        expect(tx.fltVehicle.update).toHaveBeenCalledTimes(1);
        expect(tx.fltVehicle.update).toHaveBeenCalledWith({
          where: { id: vehicleId },
          data: {
            ...(kind === 'OIL_CHANGE'
              ? { nextServiceKm: null, nextServiceAt }
              : {}),
            version: { increment: 1 },
          },
        });
        expect(outbox.enqueue).toHaveBeenCalledTimes(1);
        expect(outbox.enqueue).toHaveBeenCalledWith(tx, {
          companyId,
          aggregateType: 'flt_vehicle_log',
          aggregateId: savedLog.id,
          eventType: 'fleet.vehicle.log_created.v1',
          payloadJson: {
            logId: savedLog.id,
            vehicleId,
            kind,
            odometerKm: null,
          },
        });
        expect(audit.append).not.toHaveBeenCalled();
      },
    );

    it('rejects a vehicle outside the active company before writing', async () => {
      const mocks = mockLogService();
      const { prisma, service } = mocks;
      prisma.fltVehicle.findFirst.mockResolvedValue(null);
      await expect(
        service.createVehicleLog(companyId, vehicleId, input, actorUserId),
      ).rejects.toMatchObject({ status: HttpStatus.NOT_FOUND });
      expect(prisma.fltVehicle.findFirst).toHaveBeenCalledWith({
        where: { id: vehicleId, companyId, deletedAt: null },
      });
      expectNoLogWrites(mocks);
    });

    it('reads historical incomplete fuel entries without rewriting them', async () => {
      const mocks = mockLogService();
      const { prisma, service } = mocks;
      const historicalLog: FltVehicleLog = {
        id: '55555555-5555-5555-5555-555555555555',
        companyId,
        vehicleId,
        fuelCardId: null,
        fuelStation: null,
        vatRatePct: null,
        apBillId: null,
        kind: 'FUEL',
        fuelFillType: null,
        fuelReviewStatus: null,
        createdByUserId: null,
        occurredAt: new Date(input.occurredAt),
        odometerKm: null,
        liters: null,
        amountTnd: null,
        notes: null,
        version: 0,
        createdAt: new Date(input.occurredAt),
        updatedAt: new Date(input.occurredAt),
        deletedAt: null,
      };
      prisma.fltVehicle.findFirst.mockResolvedValue(vehicle);
      prisma.fltVehicleLog.findMany.mockResolvedValue([historicalLog]);
      const result = await service.listVehicleLogs(companyId, vehicleId);
      expect(result.items).toHaveLength(1);
      expect(result.items[0]).toStrictEqual({
        id: historicalLog.id,
        companyId,
        vehicleId,
        fuelCardId: null,
        kind: 'FUEL',
        fuelFillType: null,
        fuelReviewStatus: null,
        fuelStation: null,
        vatRatePct: null,
        apBillId: null,
        createdByUserId: null,
        occurredAt: input.occurredAt,
        odometerKm: null,
        liters: null,
        amountTnd: null,
        notes: null,
        version: 0,
        createdAt: input.occurredAt,
        updatedAt: input.occurredAt,
      });
      expect(historicalLog.fuelReviewStatus).toBeNull();
      expect(historicalLog.createdByUserId).toBeNull();
      expectNoLogWrites(mocks);
    });

    it.each([
      { kind: 'FUEL', fuelFillType: 'FULL' },
      { kind: 'FUEL', fuelFillType: 'PARTIAL' },
      { kind: 'FUEL', fuelFillType: null },
      ...nonFuelKinds.map((kind) => ({ kind, fuelFillType: null })),
    ] as const)(
      'reads $kind with fuelFillType $fuelFillType unchanged without writes',
      async ({ kind, fuelFillType }) => {
        const mocks = mockLogService();
        const { prisma, service } = mocks;
        const row: FltVehicleLog = {
          id: '55555555-5555-5555-5555-555555555555',
          companyId,
          vehicleId,
          fuelCardId: null,
          fuelStation: null,
          vatRatePct: null,
          apBillId: null,
          kind,
          fuelFillType,
          fuelReviewStatus: null,
          createdByUserId: null,
          occurredAt: new Date(input.occurredAt),
          odometerKm: new Prisma.Decimal(50400.125),
          liters: kind === 'FUEL' ? new Prisma.Decimal(37.6) : null,
          amountTnd: kind === 'FUEL' ? new Prisma.Decimal(95.88) : null,
          notes: null,
          version: 0,
          createdAt: new Date(input.occurredAt),
          updatedAt: new Date(input.occurredAt),
          deletedAt: null,
        };
        prisma.fltVehicle.findFirst.mockResolvedValue(vehicle);
        prisma.fltVehicleLog.findMany.mockResolvedValue([row]);

        const result = await service.listVehicleLogs(companyId, vehicleId);

        expect(result).toEqual({
          items: [
            {
              id: row.id,
              companyId,
              vehicleId,
              fuelCardId: null,
              kind,
              fuelFillType,
              fuelReviewStatus: null,
              fuelStation: null,
              vatRatePct: null,
              apBillId: null,
              createdByUserId: null,
              occurredAt: input.occurredAt,
              odometerKm: '50400.125',
              liters: kind === 'FUEL' ? '37.6' : null,
              amountTnd: kind === 'FUEL' ? '95.88' : null,
              notes: null,
              version: 0,
              createdAt: input.occurredAt,
              updatedAt: input.occurredAt,
            },
          ],
          nextCursor: null,
        });
        expect(prisma.fltVehicle.findFirst).toHaveBeenCalledWith({
          where: { id: vehicleId, companyId, deletedAt: null },
        });
        expect(prisma.fltVehicleLog.findMany).toHaveBeenCalledWith({
          where: { companyId, vehicleId, deletedAt: null },
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
          take: 51,
        });
        expect(row.fuelFillType).toBe(fuelFillType);
        expect(row.fuelReviewStatus).toBeNull();
        expect(row.createdByUserId).toBeNull();
        expectNoLogWrites(mocks);
      },
    );
  });

  it('creates oil-change log and bumps next service', async () => {
    const prisma = mockPrisma();
    const outbox = { enqueue: jest.fn() };
    const audit = mockAudit();
    const service = new FleetService(
      prisma as never,
      outbox as never,
      audit as unknown as AuditService,
    );

    prisma.fltVehicle.findFirst.mockResolvedValue({
      ...vehicle,
      odometerKm: new Prisma.Decimal(50000),
      usualDriverLabel: 'Karim',
    });
    prisma.$transaction.mockImplementation(async (fn) => {
      const tx = {
        fltVehicleLog: {
          create: jest.fn().mockResolvedValue({
            id: '55555555-5555-5555-5555-555555555555',
            companyId,
            vehicleId,
            kind: 'OIL_CHANGE',
            fuelFillType: null,
            fuelReviewStatus: null,
            createdByUserId: null,
            occurredAt: new Date('2026-09-14T10:00:00Z'),
            odometerKm: new Prisma.Decimal(50200),
            liters: null,
            amountTnd: null,
            notes: 'Castrol',
            version: 0,
            createdAt: new Date(),
            updatedAt: new Date(),
            deletedAt: null,
          }),
        },
        fltVehicle: {
          update: jest.fn().mockResolvedValue({
            ...vehicle,
            odometerKm: new Prisma.Decimal(50200),
            usualDriverLabel: 'Karim',
            nextServiceKm: new Prisma.Decimal(60200),
            nextServiceAt: new Date('2027-03-14'),
            version: 1,
          }),
        },
      };
      return fn(tx);
    });

    const result = await service.createVehicleLog(
      companyId,
      vehicleId,
      {
        kind: 'OIL_CHANGE',
        occurredAt: '2026-09-14T10:00:00.000Z',
        odometerKm: 50200,
        notes: 'Castrol',
      },
      actorUserId,
    );

    expect(result.log.kind).toBe('OIL_CHANGE');
    expect(result.log.fuelFillType).toBeNull();
    expect(result.log.fuelReviewStatus).toBeNull();
    expect(result.log.createdByUserId).toBeNull();
    expect(result.vehicle.odometerKm).toBe('50200');
    expect(result.vehicle.nextServiceKm).toBe('60200');
    expect(result.vehicle.nextServiceAt).toBe('2027-03-14');
    expect(audit.append).not.toHaveBeenCalled();
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventType: 'fleet.vehicle.log_created.v1' }),
    );
  });
});
