import 'reflect-metadata';
import { Prisma } from '@prisma/client';
import type { FltVehicleLog, TaxCode } from '@prisma/client';
import type { ApBillService } from '../finance/ap-bill.service';
import type { PrismaService } from '../prisma/prisma.service';
import { FleetFuelAccountingService } from './fleet-fuel-accounting.service';

jest.mock('../load-env', () => ({}));

const companyId = '11111111-1111-4111-8111-111111111111';
const logId = '55555555-5555-4555-8555-555555555555';
const taxCodeId = '99999999-9999-4999-8999-999999999999';
const billId = '88888888-8888-4888-8888-888888888888';
const occurredAt = new Date('2026-10-28T12:00:00.000Z');

function taxCode(overrides: Partial<TaxCode> = {}): TaxCode {
  return {
    id: taxCodeId,
    companyId,
    code: 'TVA19',
    label: 'TVA 19%',
    currency: 'TND',
    kind: 'VAT',
    calcMethod: 'RATE',
    status: 'ACTIVE',
    active: true,
    unit: null,
    description: null,
    priority: 0,
    lawRef: null,
    validatedBy: null,
    validatedAt: null,
    validationComment: null,
    version: 0,
    createdAt: occurredAt,
    updatedAt: occurredAt,
    deletedAt: null,
    ...overrides,
  };
}

function fuelLog(overrides: Partial<FltVehicleLog> = {}): FltVehicleLog {
  return {
    id: logId,
    companyId,
    vehicleId: '22222222-2222-4222-8222-222222222222',
    fuelCardId: null,
    kind: 'FUEL',
    fuelFillType: 'FULL',
    fuelReviewStatus: 'PENDING',
    fuelStation: null,
    vatRatePct: null,
    apBillId: null,
    createdByUserId: '77777777-7777-4777-8777-777777777777',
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
  const prisma = {
    taxCode: { findFirst: jest.fn().mockResolvedValue(taxCode()) },
  };
  const apBills = {
    create: jest.fn().mockResolvedValue({ id: billId, number: 'FA-0001' }),
    post: jest.fn().mockResolvedValue({ id: billId, status: 'POSTED' }),
  };
  const service = new FleetFuelAccountingService(
    prisma as unknown as PrismaService,
    apBills as unknown as ApBillService,
  );
  return { prisma, apBills, service };
}

describe('FleetFuelAccountingService', () => {
  it('creates and posts one AP bill per fill with deductible VAT (19% default)', async () => {
    const { apBills, service } = setup();

    const id = await service.postFuelBill(companyId, fuelLog(), '123TU4567');

    expect(id).toBe(billId);
    expect(apBills.create).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        vendorName: 'Station carburant — 123TU4567',
        billDate: '2026-10-28',
        currency: 'TND',
        reference: `FLT-${logId}`,
        lines: [
          {
            description: 'Carburant — 123TU4567',
            amountHt: 80,
            taxCodeId,
          },
        ],
      }),
    );
    expect(apBills.post).toHaveBeenCalledWith(companyId, billId);
  });

  it('uses the station name and per-fill VAT rate', async () => {
    const { apBills, service } = setup();

    await service.postFuelBill(
      companyId,
      fuelLog({
        fuelStation: 'Shell La Marsa',
        vatRatePct: new Prisma.Decimal(13),
      }),
      '123TU4567',
    );

    expect(apBills.create).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        vendorName: 'Shell La Marsa',
        lines: [
          expect.objectContaining({
            amountHt: 84.248,
            taxCodeId,
          }),
        ],
      }),
    );
  });

  it('falls back to a header-only bill when no validated tax code matches', async () => {
    const { prisma, apBills, service } = setup();
    prisma.taxCode.findFirst.mockResolvedValue(null);

    await service.postFuelBill(companyId, fuelLog(), '123TU4567');

    expect(apBills.create).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({ amountTotal: 95.2 }),
    );
    expect(apBills.create.mock.calls[0][1]).not.toHaveProperty('lines');
    expect(apBills.post).toHaveBeenCalledWith(companyId, billId);
  });

  it('skips non-fuel logs and fills without a positive amount', async () => {
    const { apBills, service } = setup();

    await expect(
      service.postFuelBill(
        companyId,
        fuelLog({ kind: 'ODOMETER' }),
        '123TU4567',
      ),
    ).resolves.toBeNull();
    await expect(
      service.postFuelBill(
        companyId,
        fuelLog({ amountTnd: new Prisma.Decimal(0) }),
        '123TU4567',
      ),
    ).resolves.toBeNull();
    expect(apBills.create).not.toHaveBeenCalled();
  });
});
