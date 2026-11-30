import 'reflect-metadata';
import { HttpStatus } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type {
  FltFuelCard,
  FltFuelCardAssignment,
  FltVehicle,
  FltVehicleLog,
} from '@prisma/client';
import type { AuditService } from '../audit/audit.service';
import type { OutboxService } from '../audit/outbox.service';
import type { PrismaService } from '../prisma/prisma.service';
import { FLEET_ERROR_CODES } from './fleet.constants';
import type { FleetFuelAccountingService } from './fleet-fuel-accounting.service';
import { FleetService } from './fleet.service';

jest.mock('../load-env', () => ({}));

const companyId = '11111111-1111-4111-8111-111111111111';
const vehicleId = '22222222-2222-4222-8222-222222222222';
const cardId = '33333333-3333-4333-8333-333333333333';
const secondCardId = '33333333-3333-4333-8333-333333333334';
const employeeId = '44444444-4444-4444-8444-444444444444';
const secondEmployeeId = '44444444-4444-4444-8444-444444444445';
const actorUserId = '77777777-7777-4777-8777-777777777777';
const logId = '55555555-5555-4555-8555-555555555555';

const createdAt = new Date('2026-10-01T08:00:00.000Z');
const occurredAt = new Date('2026-10-28T12:00:00.000Z');

function vehicle(overrides: Partial<FltVehicle> = {}): FltVehicle {
  return {
    id: vehicleId,
    companyId,
    code: 'CAM-01',
    plate: '123TU4567',
    capacityKg: null,
    cold: false,
    odometerKm: null,
    tankCapacityL: new Prisma.Decimal(80),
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
    version: 3,
    createdAt,
    updatedAt: createdAt,
    deletedAt: null,
    ...overrides,
  };
}

function card(overrides: Partial<FltFuelCard> = {}): FltFuelCard {
  return {
    id: cardId,
    companyId,
    label: 'Carte Amine',
    provider: 'Total',
    last4: '1234',
    status: 'ACTIVE',
    notes: null,
    version: 0,
    createdAt,
    updatedAt: createdAt,
    deletedAt: null,
    ...overrides,
  };
}

function cardAssignment(
  overrides: Partial<FltFuelCardAssignment> = {},
): FltFuelCardAssignment {
  return {
    id: '66666666-6666-4666-8666-666666666661',
    companyId,
    cardId,
    employeeId,
    employeeName: 'Amine Ben Ali',
    employeeMatricule: 'EMP-007',
    assignedAt: new Date('2026-10-01T08:00:00.000Z'),
    releasedAt: null,
    assignedByUserId: actorUserId,
    releasedByUserId: null,
    ...overrides,
  };
}

function fuelLog(overrides: Partial<FltVehicleLog> = {}): FltVehicleLog {
  return {
    id: logId,
    companyId,
    vehicleId,
    fuelCardId: null,
    kind: 'FUEL',
    fuelFillType: 'FULL',
    fuelReviewStatus: 'PENDING',
    fuelStation: null,
    vatRatePct: null,
    apBillId: null,
    createdByUserId: actorUserId,
    occurredAt,
    odometerKm: new Prisma.Decimal(50400),
    liters: new Prisma.Decimal(40),
    amountTnd: new Prisma.Decimal(95.2),
    notes: null,
    version: 0,
    createdAt: occurredAt,
    updatedAt: occurredAt,
    deletedAt: null,
    ...overrides,
  };
}

function setup() {
  const tx = {
    fltFuelCard: {
      create: jest.fn(),
      update: jest.fn(),
      findUniqueOrThrow: jest.fn(),
    },
    fltFuelCardAssignment: {
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      create: jest.fn(),
    },
    fltVehicleLog: {
      create: jest.fn(),
      update: jest.fn(),
    },
    fltVehicle: {
      update: jest.fn(),
    },
  };
  const prisma = {
    fltVehicle: {
      findFirst: jest.fn().mockResolvedValue(vehicle()),
      update: jest.fn(),
    },
    fltFuelCard: {
      findFirst: jest.fn().mockResolvedValue(card()),
      findMany: jest.fn().mockResolvedValue([]),
    },
    fltFuelCardAssignment: {
      findMany: jest.fn().mockResolvedValue([]),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
    },
    fltVehicleLog: {
      findMany: jest.fn().mockResolvedValue([]),
      update: jest.fn(),
    },
    hrEmployee: {
      findFirst: jest.fn().mockResolvedValue({
        id: employeeId,
        displayName: 'Amine Ben Ali',
        matricule: 'EMP-007',
      }),
    },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) =>
      fn(tx),
    ),
  };
  const audit = { append: jest.fn().mockResolvedValue({ id: logId }) };
  const outbox = { enqueue: jest.fn().mockResolvedValue({ id: logId }) };
  const fuelAccounting = {
    postFuelBill: jest.fn().mockResolvedValue(null),
  };
  const service = new FleetService(
    prisma as unknown as PrismaService,
    outbox as unknown as OutboxService,
    audit as unknown as AuditService,
    fuelAccounting as unknown as FleetFuelAccountingService,
  );
  return { prisma, tx, audit, outbox, fuelAccounting, service };
}

describe('Fleet fuel cards', () => {
  describe('fuel fill → card + AP bill', () => {
    function mockLogPath(m: ReturnType<typeof setup>) {
      m.tx.fltVehicleLog.create.mockResolvedValue(
        fuelLog({
          fuelCardId: cardId,
          fuelStation: 'Station Centre',
          vatRatePct: new Prisma.Decimal(19),
        }),
      );
      m.tx.fltVehicle.update.mockResolvedValue(vehicle());
    }

    it('stores the card, station and VAT then posts the AP bill on the log', async () => {
      const m = setup();
      mockLogPath(m);
      m.fuelAccounting.postFuelBill.mockResolvedValue(
        '99999999-9999-4999-8999-999999999999',
      );
      m.prisma.fltVehicleLog.update.mockResolvedValue(
        fuelLog({
          fuelCardId: cardId,
          fuelStation: 'Station Centre',
          vatRatePct: new Prisma.Decimal(19),
          apBillId: '99999999-9999-4999-8999-999999999999',
        }),
      );

      const result = await m.service.createVehicleLog(
        companyId,
        vehicleId,
        {
          kind: 'FUEL',
          fuelFillType: 'FULL',
          occurredAt: occurredAt.toISOString(),
          odometerKm: 50400,
          liters: 40,
          amountTnd: 95.2,
          fuelCardId: cardId,
          fuelStation: ' Station Centre ',
        },
        actorUserId,
      );

      expect(m.prisma.fltFuelCard.findFirst).toHaveBeenCalledWith({
        where: { id: cardId, companyId, deletedAt: null },
        select: { id: true, status: true },
      });
      expect(m.tx.fltVehicleLog.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          fuelCardId: cardId,
          fuelStation: 'Station Centre',
          vatRatePct: new Prisma.Decimal(19),
        }),
      });
      expect(m.fuelAccounting.postFuelBill).toHaveBeenCalledWith(
        companyId,
        expect.objectContaining({ id: logId }),
        '123TU4567',
      );
      expect(m.prisma.fltVehicleLog.update).toHaveBeenCalledWith({
        where: { id: logId },
        data: { apBillId: '99999999-9999-4999-8999-999999999999' },
      });
      expect(result.log).toEqual(
        expect.objectContaining({
          fuelCardId: cardId,
          apBillId: '99999999-9999-4999-8999-999999999999',
        }),
      );
    });

    it('keeps the fill saved when accounting posting fails', async () => {
      const m = setup();
      mockLogPath(m);
      m.fuelAccounting.postFuelBill.mockRejectedValue(new Error('GL down'));

      const result = await m.service.createVehicleLog(
        companyId,
        vehicleId,
        {
          kind: 'FUEL',
          fuelFillType: 'FULL',
          occurredAt: occurredAt.toISOString(),
          odometerKm: 50400,
          liters: 40,
          amountTnd: 95.2,
          fuelCardId: cardId,
        },
        actorUserId,
      );

      expect(result.log).toEqual(
        expect.objectContaining({ fuelCardId: cardId, apBillId: null }),
      );
      expect(m.prisma.fltVehicleLog.update).not.toHaveBeenCalled();
    });

    it('rejects a fill on an inactive card', async () => {
      const m = setup();
      m.prisma.fltFuelCard.findFirst.mockResolvedValue(
        card({ status: 'BLOCKED' }),
      );

      await expect(
        m.service.createVehicleLog(
          companyId,
          vehicleId,
          {
            kind: 'FUEL',
            fuelFillType: 'FULL',
            occurredAt: occurredAt.toISOString(),
            odometerKm: 50400,
            liters: 40,
            amountTnd: 95.2,
            fuelCardId: cardId,
          },
          actorUserId,
        ),
      ).rejects.toMatchObject({
        status: HttpStatus.CONFLICT,
        code: FLEET_ERROR_CODES.FUEL_CARD_INACTIVE,
      });
      expect(m.prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('card registry', () => {
    it('translates a duplicate label into FLT.FUEL_CARD_DUP', async () => {
      const m = setup();
      m.tx.fltFuelCard.create.mockRejectedValue(
        new Prisma.PrismaClientKnownRequestError('dup', {
          code: 'P2002',
          clientVersion: 'test',
        }),
      );

      await expect(
        m.service.createFuelCard(
          companyId,
          { label: 'Carte Amine', last4: '1234' },
          actorUserId,
        ),
      ).rejects.toMatchObject({ code: FLEET_ERROR_CODES.FUEL_CARD_DUP });
    });

    it('archiving a card releases its open assignment', async () => {
      const m = setup();
      m.tx.fltFuelCard.update.mockResolvedValue(card({ status: 'ARCHIVED' }));
      m.tx.fltFuelCard.findUniqueOrThrow.mockResolvedValue({
        ...card({ status: 'ARCHIVED' }),
        assignments: [],
      });

      const result = await m.service.updateFuelCard(
        companyId,
        cardId,
        { status: 'ARCHIVED' },
        actorUserId,
      );

      expect(m.tx.fltFuelCardAssignment.updateMany).toHaveBeenCalledWith({
        where: { companyId, cardId, releasedAt: null },
        data: { releasedAt: expect.any(Date), releasedByUserId: actorUserId },
      });
      expect(result.status).toBe('ARCHIVED');
    });

    it('assigning a card closes the previous holder and snapshots the new one', async () => {
      const m = setup();
      const created = cardAssignment({
        employeeId: secondEmployeeId,
        employeeName: 'Sami Ben Ali',
        employeeMatricule: 'EMP-008',
      });
      m.prisma.hrEmployee.findFirst.mockResolvedValue({
        id: secondEmployeeId,
        displayName: 'Sami Ben Ali',
        matricule: 'EMP-008',
      });
      m.tx.fltFuelCardAssignment.create.mockResolvedValue(created);

      const result = await m.service.assignFuelCard(
        companyId,
        cardId,
        { employeeId: secondEmployeeId },
        actorUserId,
      );

      expect(m.tx.fltFuelCardAssignment.updateMany).toHaveBeenCalledWith({
        where: { companyId, cardId, releasedAt: null },
        data: { releasedAt: expect.any(Date), releasedByUserId: actorUserId },
      });
      expect(m.tx.fltFuelCardAssignment.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          cardId,
          employeeId: secondEmployeeId,
          employeeName: 'Sami Ben Ali',
          employeeMatricule: 'EMP-008',
        }),
      });
      expect(m.audit.append).toHaveBeenCalledWith(
        m.tx,
        expect.objectContaining({ action: 'fleet.fuel_card.assigned' }),
      );
      expect(result).toEqual(
        expect.objectContaining({
          cardId,
          employeeId: secondEmployeeId,
          releasedAt: null,
        }),
      );
    });

    it('rejects assigning an archived card', async () => {
      const m = setup();
      m.prisma.fltFuelCard.findFirst.mockResolvedValue(
        card({ status: 'ARCHIVED' }),
      );

      await expect(
        m.service.assignFuelCard(
          companyId,
          cardId,
          { employeeId },
          actorUserId,
        ),
      ).rejects.toMatchObject({ code: FLEET_ERROR_CODES.FUEL_CARD_INACTIVE });
      expect(m.prisma.$transaction).not.toHaveBeenCalled();
    });
  });

  describe('overview', () => {
    it('attributes each fill to the card holder at fill time and totals per driver', async () => {
      const m = setup();
      const firstHolder = cardAssignment({
        id: '66666666-6666-4666-8666-666666666661',
        assignedAt: new Date('2026-10-01T00:00:00.000Z'),
        releasedAt: new Date('2026-10-10T00:00:00.000Z'),
      });
      const secondHolder = cardAssignment({
        id: '66666666-6666-4666-8666-666666666662',
        employeeId: secondEmployeeId,
        employeeName: 'Sami Ben Ali',
        employeeMatricule: 'EMP-008',
        assignedAt: new Date('2026-10-10T00:00:00.000Z'),
      });
      m.prisma.fltFuelCard.findMany.mockResolvedValue([
        { ...card(), assignments: [firstHolder, secondHolder] },
        {
          ...card({ id: secondCardId, label: 'Carte réserve', last4: '5678' }),
          assignments: [],
        },
      ]);
      m.prisma.fltVehicleLog.findMany.mockResolvedValue([
        {
          fuelCardId: cardId,
          liters: new Prisma.Decimal(30),
          amountTnd: new Prisma.Decimal(90),
          occurredAt: new Date('2026-10-05T09:00:00.000Z'),
        },
        {
          fuelCardId: cardId,
          liters: new Prisma.Decimal(20),
          amountTnd: new Prisma.Decimal(70),
          occurredAt: new Date('2026-10-12T09:00:00.000Z'),
        },
        {
          fuelCardId: secondCardId,
          liters: new Prisma.Decimal(10),
          amountTnd: new Prisma.Decimal(40),
          occurredAt: new Date('2026-10-12T09:00:00.000Z'),
        },
      ]);

      const result = await m.service.fuelCardsOverview(companyId, {
        from: '2026-10-01',
        to: '2026-10-31',
      });

      expect(result.totals).toEqual({ fills: 3, liters: 60, amountTnd: 200 });
      expect(result.byDriver).toEqual([
        expect.objectContaining({
          employeeId,
          employeeName: 'Amine Ben Ali',
          fills: 1,
          liters: 30,
          amountTnd: 90,
        }),
        expect.objectContaining({
          employeeId: secondEmployeeId,
          employeeName: 'Sami Ben Ali',
          fills: 1,
          liters: 20,
          amountTnd: 70,
        }),
        expect.objectContaining({
          employeeId: null,
          employeeName: 'Sans carte affectée',
          fills: 1,
          liters: 10,
          amountTnd: 40,
        }),
      ]);
      expect(result.cards[0].usage).toEqual({
        cardId,
        fills: 2,
        liters: 50,
        amountTnd: 160,
      });
      expect(result.cards[1].usage).toEqual({
        cardId: secondCardId,
        fills: 1,
        liters: 10,
        amountTnd: 40,
      });
    });
  });
});
