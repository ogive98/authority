import { HttpStatus } from '@nestjs/common';
import { DlvCrateSheetStatus } from '@prisma/client';
import { DELIVERY_ERROR_CODES } from './delivery.constants';
import { DeliveryCratesService } from './delivery-crates.service';

describe('DeliveryCratesService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const userId = '22222222-2222-2222-2222-222222222222';
  const employeeId = '33333333-3333-3333-3333-333333333333';
  const roundId = '44444444-4444-4444-4444-444444444444';
  const sheetId = '55555555-5555-5555-5555-555555555555';
  const customerId = '66666666-6666-6666-6666-666666666666';

  const day = new Date('2026-11-09T00:00:00.000Z');

  function sheetRow(overrides: Record<string, unknown> = {}) {
    return {
      id: sheetId,
      companyId,
      date: day,
      employeeId,
      employeeName: 'Sami Livreur',
      employeeMatricule: 'EMP-0001',
      roundId,
      roundLabel: '2026-11-09 · Sami Livreur',
      status: DlvCrateSheetStatus.DRAFT,
      source: 'OPERATOR',
      kmDriven: null as number | null,
      fuelLiters: null as unknown,
      fuelAmount: null as unknown,
      vehicleId: null as string | null,
      vehiclePlate: null as string | null,
      fuelLogId: null as string | null,
      portalSubmittedAt: null as Date | null,
      smallDeposited: 0,
      smallLoaded: 0,
      largeDeposited: 0,
      largeLoaded: 0,
      smallRefDeposited: 0,
      largeRefDeposited: 0,
      smallRefLoaded: 0,
      largeRefLoaded: 0,
      referenceDate: null as Date | null,
      notes: null as string | null,
      validatedAt: null as Date | null,
      validatedByUserId: null as string | null,
      createdByUserId: userId,
      version: 0,
      createdAt: new Date('2026-11-09T07:00:00.000Z'),
      updatedAt: new Date('2026-11-09T07:00:00.000Z'),
      deletedAt: null as Date | null,
      ...overrides,
    };
  }

  function build(overrides?: {
    existingSheet?: Record<string, unknown> | null;
    previousSheet?: Record<string, unknown> | null;
    updateCount?: number;
    customerExists?: boolean;
    clientAggregate?: Record<string, number | null>;
  }) {
    const tx = {
      dlvCrateSheet: {
        findFirst: jest
          .fn()
          .mockResolvedValue(overrides?.existingSheet ?? null),
        findFirstOrThrow: jest.fn(),
        updateMany: jest
          .fn()
          .mockResolvedValue({ count: overrides?.updateCount ?? 1 }),
      },
    };
    const prisma: any = {
      dlvRound: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      hrEmployee: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: employeeId,
            matricule: 'EMP-0001',
            displayName: 'Sami Livreur',
          },
        ]),
        findFirst: jest.fn().mockResolvedValue({
          id: employeeId,
          displayName: 'Sami Livreur',
          matricule: 'EMP-0001',
        }),
      },
      dlvCrateSheet: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest
          .fn()
          .mockResolvedValue(
            overrides?.existingSheet ?? overrides?.previousSheet ?? null,
          ),
        findFirstOrThrow: jest.fn(),
        findUnique: jest
          .fn()
          .mockResolvedValue(overrides?.existingSheet ?? null),
        create: jest.fn().mockImplementation(({ data }: { data: any }) =>
          Promise.resolve(
            sheetRow({
              ...data,
              id: sheetId,
              version: 0,
              validatedAt: null,
              validatedByUserId: null,
              createdAt: new Date('2026-11-09T07:00:00.000Z'),
              updatedAt: new Date('2026-11-09T07:00:00.000Z'),
              deletedAt: null,
            }),
          ),
        ),
        update: jest
          .fn()
          .mockImplementation(({ data }: { data: any }) =>
            Promise.resolve(sheetRow(data)),
          ),
        updateMany: jest.fn(),
      },
      dlvCrateClientEntry: {
        groupBy: jest.fn().mockResolvedValue([]),
        aggregate: jest.fn().mockResolvedValue({
          _sum: {
            smallDelivered: overrides?.clientAggregate?.smallDelivered ?? 0,
            smallReturned: overrides?.clientAggregate?.smallReturned ?? 0,
            largeDelivered: overrides?.clientAggregate?.largeDelivered ?? 0,
            largeReturned: overrides?.clientAggregate?.largeReturned ?? 0,
          },
        }),
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
        create: jest.fn().mockImplementation(({ data }: { data: any }) =>
          Promise.resolve({
            ...data,
            id: '77777777-7777-7777-7777-777777777777',
            version: 0,
            createdAt: new Date('2026-11-09T08:00:00.000Z'),
            updatedAt: new Date('2026-11-09T08:00:00.000Z'),
          }),
        ),
        update: jest.fn(),
      },
      cusCustomer: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest
          .fn()
          .mockResolvedValue(
            overrides?.customerExists === false
              ? null
              : { id: customerId, code: 'CLI-001' },
          ),
      },
      dlvShipment: {
        groupBy: jest.fn().mockResolvedValue([]),
      },
      fltVehicle: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          plate: 'TN-1234',
        }),
      },
      setValue: {
        findMany: jest.fn().mockResolvedValue([
          { defKey: 'delivery.crates.small_price', valueJson: '0.800' },
          { defKey: 'delivery.crates.large_price', valueJson: '2.500' },
        ]),
      },
      $transaction: jest
        .fn()
        .mockImplementation((fn: (t: unknown) => unknown) => fn(tx)),
    };
    const outbox = { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) };
    const fleet = {
      listActiveVehiclesBrief: jest.fn().mockResolvedValue([
        {
          id: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
          code: 'VAN-1',
          plate: 'TN-1234',
          usualDriverLabel: 'Sami Livreur',
        },
      ]),
      driverVehicleDefaults: jest.fn().mockResolvedValue(
        new Map([
          [
            employeeId,
            {
              vehicleId: 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
              plate: 'TN-1234',
            },
          ],
        ]),
      ),
      recordCrateSheetFuel: jest.fn().mockResolvedValue({
        id: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        plate: 'TN-1234',
        apBillId: 'cccccccc-cccc-cccc-cccc-cccccccccccc',
      }),
    };
    const service = new DeliveryCratesService(
      prisma,
      outbox as any,
      fleet as any,
    );
    return { service, prisma, outbox, fleet, tx };
  }

  it('freezes J-1 references on sheet creation', async () => {
    const { service, prisma } = build({
      previousSheet: sheetRow({
        id: '88888888-8888-8888-8888-888888888888',
        date: new Date('2026-11-08T00:00:00.000Z'),
        status: DlvCrateSheetStatus.VALIDATED,
        smallLoaded: 11,
        largeLoaded: 4,
      }),
    });
    const dto = await service.upsertSheet(companyId, userId, {
      date: '2026-11-09',
      employeeId,
      smallDeposited: 9,
      smallLoaded: 12,
      largeDeposited: 4,
      largeLoaded: 5,
    });

    expect(prisma.dlvCrateSheet.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        referenceDate: new Date('2026-11-08T00:00:00.000Z'),
        smallRefDeposited: 11,
        largeRefDeposited: 4,
        smallRefLoaded: 11,
        largeRefLoaded: 4,
      }),
    });
    expect(dto.referenceDate).toBe('2026-11-08');
    expect(dto.variance.smallDeposited).toBe(-2);
    expect(dto.variance.largeDeposited).toBe(0);
    expect(dto.status).toBe(DlvCrateSheetStatus.DRAFT);
  });

  it('reports no variance when no J-1 reference exists', async () => {
    const { service } = build();
    const dto = await service.upsertSheet(companyId, userId, {
      date: '2026-11-09',
      employeeId,
      smallDeposited: 5,
      smallLoaded: 11,
      largeDeposited: 6,
      largeLoaded: 12,
    });

    expect(dto.referenceDate).toBeNull();
    expect(dto.variance).toEqual({
      smallDeposited: 0,
      largeDeposited: 0,
      smallLoaded: 0,
      largeLoaded: 0,
    });
  });

  it('refuses to edit a validated sheet', async () => {
    const { service } = build({
      existingSheet: sheetRow({ status: DlvCrateSheetStatus.VALIDATED }),
    });
    await expect(
      service.upsertSheet(companyId, userId, {
        date: '2026-11-09',
        employeeId,
        smallDeposited: 1,
        smallLoaded: 1,
        largeDeposited: 1,
        largeLoaded: 1,
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: DELIVERY_ERROR_CODES.CRATE_SHEET_VALIDATED },
    });
  });

  it('validates a draft and publishes the crates event', async () => {
    const draft = sheetRow({ smallDeposited: 3, smallLoaded: 5 });
    const { service, outbox, tx } = build({ existingSheet: draft });
    tx.dlvCrateSheet.findFirstOrThrow.mockResolvedValue({
      ...draft,
      status: DlvCrateSheetStatus.VALIDATED,
      validatedAt: new Date('2026-11-09T07:30:00.000Z'),
      validatedByUserId: userId,
      version: 1,
    });

    const dto = await service.validateSheet(companyId, userId, sheetId);

    expect(dto.status).toBe(DlvCrateSheetStatus.VALIDATED);
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        eventType: 'delivery.crates.validated.v1',
        aggregateId: sheetId,
        payloadJson: expect.objectContaining({
          employeeId,
          smallDeposited: 3,
          smallLoaded: 5,
        }),
      }),
    );
  });

  it('flags concurrent validation through optimistic update', async () => {
    const { service } = build({
      existingSheet: sheetRow(),
      updateCount: 0,
    });
    await expect(
      service.validateSheet(companyId, userId, sheetId),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: DELIVERY_ERROR_CODES.CRATE_SHEET_VALIDATED },
    });
  });

  it('builds a board row per round with resolved employee and previous refs', async () => {
    const { service, prisma } = build();
    prisma.dlvRound.findMany.mockResolvedValue([
      {
        id: roundId,
        companyId,
        date: day,
        driverLabel: 'sami livreur',
        status: 'PLANNED',
      },
      {
        id: '99999999-9999-9999-9999-999999999999',
        companyId,
        date: day,
        driverLabel: 'Inconnu',
        status: 'PLANNED',
      },
    ]);
    prisma.dlvCrateSheet.findMany
      .mockResolvedValueOnce([
        sheetRow({
          smallLoaded: 8,
          status: DlvCrateSheetStatus.VALIDATED,
        }),
      ])
      .mockResolvedValueOnce([
        sheetRow({
          date: new Date('2026-11-08T00:00:00.000Z'),
          smallLoaded: 6,
          largeLoaded: 2,
          status: DlvCrateSheetStatus.VALIDATED,
        }),
      ]);

    const board = await service.board(companyId, { date: '2026-11-09' });

    expect(board.drivers).toHaveLength(2);
    expect(board.drivers[0].employeeId).toBe(employeeId);
    expect(board.drivers[0].sheet?.smallLoaded).toBe(8);
    expect(board.drivers[1].employeeId).toBeNull();
    expect(board.summary.driversExpected).toBe(2);
    expect(board.summary.driversCovered).toBe(1);
    expect(board.summary.driversPending).toBe(1);
  });

  it('returns a zero-filled daily series for metrics', async () => {
    const { service, prisma } = build();
    const recent = new Date(Date.now() - 24 * 60 * 60 * 1000);
    prisma.dlvCrateSheet.findMany
      .mockResolvedValueOnce([]) // today
      .mockResolvedValueOnce([
        sheetRow({
          date: recent,
          status: DlvCrateSheetStatus.VALIDATED,
          smallLoaded: 4,
          largeLoaded: 2,
          smallDeposited: 3,
          smallRefDeposited: 4,
          referenceDate: recent,
        }),
      ]);

    const metrics = await service.metrics(companyId, { days: 7 });

    expect(metrics.series).toHaveLength(7);
    expect(metrics.totals.smallLoaded).toBe(4);
    expect(metrics.totals.varianceSheets).toBe(1);
    expect(metrics.anomalies[0]).toMatchObject({
      employeeName: 'Sami Livreur',
      smallVariance: -1,
    });
  });

  it('rejects a client return above the outstanding balance', async () => {
    const { service } = build({
      clientAggregate: {
        smallDelivered: 5,
        smallReturned: 3,
        largeDelivered: 0,
        largeReturned: 0,
      },
    });
    await expect(
      service.createClientEntry(companyId, userId, {
        date: '2026-11-09',
        customerId,
        smallDelivered: 0,
        smallReturned: 9,
        largeDelivered: 0,
        largeReturned: 0,
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: { code: DELIVERY_ERROR_CODES.CRATE_BALANCE_INSUFFICIENT },
    });
  });

  it('records a client movement and returns the new balances', async () => {
    const { service } = build({
      clientAggregate: {
        smallDelivered: 5,
        smallReturned: 3,
        largeDelivered: 4,
        largeReturned: 1,
      },
    });
    const result = await service.createClientEntry(companyId, userId, {
      date: '2026-11-09',
      customerId,
      smallDelivered: 2,
      smallReturned: 1,
      largeDelivered: 0,
      largeReturned: 2,
    });
    expect(result.balance).toEqual({ small: 3, large: 1 });
    expect(result.entry.date).toBe('2026-11-09');
  });

  it('requires a vehicle before validating a sheet with fuel', async () => {
    const { service } = build({
      existingSheet: sheetRow({
        fuelLiters: '20.000',
        fuelAmount: '60.000',
      }),
    });
    await expect(
      service.validateSheet(companyId, userId, sheetId),
    ).rejects.toMatchObject({
      status: HttpStatus.UNPROCESSABLE_ENTITY,
      response: { code: DELIVERY_ERROR_CODES.CRATE_VEHICLE_REQUIRED },
    });
  });

  it('creates a Flotte fuel log and links it on validation', async () => {
    const vehicleId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const draft = sheetRow({
      vehicleId,
      vehiclePlate: 'TN-1234',
      kmDriven: 180,
      fuelLiters: '20.000',
      fuelAmount: '60.000',
    });
    const { service, fleet, prisma } = build({ existingSheet: draft });

    prisma.dlvCrateSheet.findFirst.mockResolvedValue(draft);
    const fresh = {
      ...draft,
      status: DlvCrateSheetStatus.VALIDATED,
      validatedAt: new Date('2026-11-09T07:30:00.000Z'),
      validatedByUserId: userId,
      version: 1,
    };
    // tx.findFirstOrThrow doit renvoyer la feuille validée.
    const txObj = {
      dlvCrateSheet: {
        findFirst: jest.fn().mockResolvedValue(draft),
        findFirstOrThrow: jest.fn().mockResolvedValue(fresh),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
    };
    prisma.$transaction.mockImplementation((fn: (t: unknown) => unknown) =>
      fn(txObj),
    );
    prisma.dlvCrateSheet.update.mockResolvedValue({
      ...fresh,
      fuelLogId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
      vehiclePlate: 'TN-1234',
    });

    const dto = await service.validateSheet(companyId, userId, sheetId);

    expect(fleet.recordCrateSheetFuel).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        vehicleId,
        liters: 20,
        amountTnd: 60,
        actorUserId: userId,
      }),
    );
    expect(prisma.dlvCrateSheet.update).toHaveBeenCalledWith({
      where: { id: sheetId },
      data: {
        fuelLogId: 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb',
        vehiclePlate: 'TN-1234',
      },
    });
    expect(dto.status).toBe(DlvCrateSheetStatus.VALIDATED);
    expect(dto.fuelLogId).toBe('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb');
  });

  it('computes fuel metrics by vehicle and client prorata', async () => {
    const vehicleId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
    const { service, prisma } = build();
    prisma.dlvCrateSheet.findMany
      .mockResolvedValueOnce([]) // today
      .mockResolvedValueOnce([
        sheetRow({
          status: DlvCrateSheetStatus.VALIDATED,
          vehicleId,
          vehiclePlate: 'TN-1234',
          kmDriven: 200,
          fuelLiters: '20.000',
          fuelAmount: '60.000',
        }),
      ]);
    prisma.dlvShipment.groupBy.mockResolvedValue([
      { roundId, customerId, _count: { _all: 2 } },
    ]);
    prisma.cusCustomer.findMany.mockResolvedValue([
      {
        id: customerId,
        code: 'CLI-001',
        nickname: null,
        party: { legalName: 'Client A' },
      },
    ]);

    const metrics = await service.metrics(companyId, { days: 7 });

    expect(metrics.fuel).toMatchObject({
      sheets: 1,
      liters: 20,
      amount: 60,
      kmDriven: 200,
      l100: 10,
      costPerKm: 0.3,
      pricePerLiter: 3,
    });
    expect(metrics.fuel.byVehicle[0]).toMatchObject({
      vehicleId,
      plate: 'TN-1234',
      liters: 20,
    });
    expect(metrics.fuel.byClient[0]).toMatchObject({
      customerId,
      customerName: 'Client A',
      orders: 2,
      kmDriven: 200,
      liters: 20,
      amount: 60,
    });
  });

  it('exposes active vehicles and driver defaults on the board', async () => {
    const { service, prisma } = build();
    prisma.dlvRound.findMany.mockResolvedValue([
      {
        id: roundId,
        companyId,
        date: day,
        driverLabel: 'sami livreur',
        status: 'PLANNED',
      },
    ]);
    prisma.dlvCrateSheet.findMany.mockResolvedValueOnce([]);

    const board = await service.board(companyId, { date: '2026-11-09' });

    expect(board.vehicles).toHaveLength(1);
    expect(board.vehicles[0].plate).toBe('TN-1234');
    expect(board.drivers[0].defaultVehicleId).toBe(
      'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa',
    );
  });
});
