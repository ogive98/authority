import { HttpStatus } from '@nestjs/common';
import { HrAdvanceStatus, Prisma } from '@prisma/client';
import {
  addMonthsYm,
  buildSchedule,
  HrAdvanceService,
  lastDayOfYm,
} from './hr-advance.service';
import { HR_ERROR_CODES, HR_EVENT_TYPES } from './hr.constants';

describe('HrAdvanceService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const employeeId = '22222222-2222-2222-2222-222222222222';
  const advanceId = '33333333-3333-3333-3333-333333333333';
  const bulletinId = '44444444-4444-4444-4444-444444444444';
  const userId = '55555555-5555-5555-5555-555555555555';

  function installment(
    overrides: Record<string, unknown> = {},
  ): Record<string, unknown> {
    return {
      id: '66666666-6666-6666-6666-666666666666',
      companyId,
      advanceId,
      seq: 1,
      dueYm: '2026-11',
      amount: new Prisma.Decimal('250.000'),
      status: 'PENDING',
      bulletinId: null,
      deductedAt: null,
      version: 0,
      createdAt: new Date('2026-11-05T09:00:00.000Z'),
      updatedAt: new Date('2026-11-05T09:00:00.000Z'),
      ...overrides,
    };
  }

  function advanceRow(overrides: Record<string, unknown> = {}) {
    return {
      id: advanceId,
      companyId,
      number: 'AV-2026-0001',
      employeeId,
      amount: new Prisma.Decimal('500.000'),
      currency: 'TND',
      installmentsCount: 2,
      firstDueYm: '2026-11',
      reason: 'Frais médicaux',
      notes: null,
      status: HrAdvanceStatus.APPROVED,
      requestedByUserId: userId,
      decidedByUserId: userId,
      decidedAt: new Date('2026-11-05T09:00:00.000Z'),
      decisionNote: null,
      disbursedAt: null,
      disbursementMethod: null,
      cshDisbursementId: null,
      finPaymentId: null,
      disbursementGlEntryId: null,
      disbursedByUserId: null,
      version: 1,
      createdAt: new Date('2026-11-05T09:00:00.000Z'),
      updatedAt: new Date('2026-11-05T09:00:00.000Z'),
      deletedAt: null,
      employee: { displayName: 'Amine Ben Ali', matricule: 'E-001' },
      installments: [
        installment({ seq: 1, dueYm: '2026-11', amount: new Prisma.Decimal('250') }),
        installment({
          id: '77777777-7777-7777-7777-777777777777',
          seq: 2,
          dueYm: '2026-12',
          amount: new Prisma.Decimal('250'),
        }),
      ],
      ...overrides,
    };
  }

  function build() {
    const prisma = {
      hrEmployee: {
        findFirst: jest.fn().mockResolvedValue({
          id: employeeId,
          status: 'ACTIVE',
        }),
      },
      hrAdvance: {
        findFirst: jest.fn().mockResolvedValue(advanceRow()),
        findMany: jest.fn().mockResolvedValue([advanceRow()]),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(async ({ data }: { data: Record<string, unknown> }) =>
          advanceRow({ ...data, status: HrAdvanceStatus.REQUESTED }),
        ),
        update: jest.fn(
          async ({ data }: { data: Record<string, unknown> }) =>
            advanceRow(data),
        ),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      hrAdvanceInstallment: {
        findMany: jest.fn(),
        createMany: jest.fn().mockResolvedValue({ count: 2 }),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        count: jest.fn().mockResolvedValue(0),
      },
      accAccount: {
        findFirst: jest.fn(
          async ({ where }: { where: { code: string } }) => ({
            id: where.code === '421' ? 'acc-421' : 'acc-425',
            code: where.code,
          }),
        ),
      },
      accJournal: {
        findFirst: jest.fn().mockResolvedValue({ id: 'j-sal' }),
      },
      accFiscalPeriod: {
        findFirst: jest.fn().mockResolvedValue({ id: 'period-11' }),
      },
      accJournalEntry: {
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $queryRaw: jest.fn().mockResolvedValue([{ id: advanceId }]),
      $transaction: jest.fn(
        async (fn: (tx: unknown) => Promise<unknown>): Promise<unknown> =>
          fn(prisma),
      ),
    };
    const outbox = { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) };
    const accounting = {
      createEntry: jest.fn().mockResolvedValue({ id: 'entry-1' }),
      postEntry: jest
        .fn()
        .mockResolvedValue({ id: 'entry-1', number: 'SAL-2026-0001' }),
    };
    const glMapping = {
      resolve: jest.fn().mockResolvedValue({
        payroll: '421',
        employeeAdvance: '425',
      }),
    };
    const cash = {
      create: jest.fn().mockResolvedValue({ id: 'dec-1' }),
      confirm: jest.fn().mockResolvedValue({
        status: 'CONFIRMED',
        finPaymentId: 'pay-1',
        method: 'BANK_TRANSFER',
      }),
    };
    const service = new HrAdvanceService(
      prisma as never,
      outbox as never,
      accounting as never,
      glMapping as never,
      cash as never,
    );
    return { service, prisma, outbox, accounting, glMapping, cash };
  }

  it('splits the principal exactly across installments', () => {
    const schedule = buildSchedule(500, 3, '2026-11');
    expect(schedule.map((line) => line.amount)).toEqual([
      166.666, 166.666, 166.668,
    ]);
    expect(schedule.map((line) => line.dueYm)).toEqual([
      '2026-11',
      '2026-12',
      '2027-01',
    ]);
    expect(addMonthsYm('2026-12', 1)).toBe('2027-01');
    expect(lastDayOfYm('2026-11')).toBe('2026-11-30');
  });

  it('approves a REQUESTED advance and creates the schedule', async () => {
    const { service, prisma, outbox } = build();
    prisma.hrAdvance.findFirst.mockResolvedValue(
      advanceRow({
        status: HrAdvanceStatus.REQUESTED,
        installments: [],
      }),
    );

    const result = await service.approve(companyId, userId, advanceId, {
      note: 'OK RH',
    });

    expect(prisma.hrAdvanceInstallment.createMany).toHaveBeenCalledWith({
      data: [
        expect.objectContaining({ seq: 1, dueYm: '2026-11' }),
        expect.objectContaining({ seq: 2, dueYm: '2026-12' }),
      ],
    });
    expect(result.status).toBe(HrAdvanceStatus.APPROVED);
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventType: HR_EVENT_TYPES.ADVANCE_APPROVED }),
    );
  });

  it('refuses to reject a non-REQUESTED advance', async () => {
    const { service } = build();
    await expect(
      service.reject(companyId, userId, advanceId),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: expect.objectContaining({
        code: HR_ERROR_CODES.ADVANCE_INVALID_STATUS,
      }),
    });
  });

  it('cancels installments when an approved advance is cancelled', async () => {
    const { service, prisma } = build();
    const result = await service.cancel(companyId, userId, advanceId);
    expect(prisma.hrAdvanceInstallment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: { status: 'CANCELLED' },
      }),
    );
    expect(result.status).toBe(HrAdvanceStatus.CANCELLED);
  });

  it('disburses through cash and stores the payment + GL entry', async () => {
    const { service, prisma, cash } = build();
    prisma.accJournalEntry.findFirst.mockResolvedValue({
      id: 'entry-dec',
      number: 'BQ-2026-0042',
    });

    const result = await service.disburse(
      companyId,
      userId,
      advanceId,
      { method: 'BANK_TRANSFER' },
    );

    expect(cash.create).toHaveBeenCalledWith(
      companyId,
      userId,
      expect.objectContaining({
        category: 'ADVANCE',
        payeeType: 'EMPLOYEE',
        amount: 500,
      }),
    );
    expect(cash.confirm).toHaveBeenCalledWith(companyId, userId, 'dec-1');
    expect(result.status).toBe(HrAdvanceStatus.DISBURSED);
    expect(result.finPaymentId).toBe('pay-1');
    expect(result.disbursementGlEntryId).toBe('entry-dec');
  });

  it('applies due installments to the bulletin and posts Dr 421 / Cr 425', async () => {
    const { service, prisma, accounting, outbox } = build();
    prisma.hrAdvanceInstallment.findMany.mockResolvedValue([
      {
        ...installment(),
        advance: { id: advanceId, number: 'AV-2026-0001' },
      },
    ]);

    const result = await service.applyToBulletin(prisma as never, {
      companyId,
      employeeId,
      periodYm: '2026-11',
      bulletinId,
      bulletinNumber: 'BUL-2026-11-0001',
      netAvailable: 1200,
    });

    expect(result.amount).toBe(250);
    expect(result.glEntryNumber).toBe('SAL-2026-0001');
    expect(prisma.hrAdvanceInstallment.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          status: 'DEDUCTED',
          bulletinId,
        }),
      }),
    );
    expect(accounting.createEntry).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        sourceType: 'hr_advance_deduction',
        sourceId: bulletinId,
        lines: [
          expect.objectContaining({
            accountId: 'acc-421',
            debit: 250,
            credit: 0,
          }),
          expect.objectContaining({
            accountId: 'acc-425',
            debit: 0,
            credit: 250,
          }),
        ],
      }),
      prisma,
    );
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventType: HR_EVENT_TYPES.ADVANCE_DEDUCTED }),
    );
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ eventType: HR_EVENT_TYPES.ADVANCE_CLOSED }),
    );
  });

  it('caps the recovery at the bulletin net', async () => {
    const { service, prisma } = build();
    prisma.hrAdvanceInstallment.findMany.mockResolvedValue([
      {
        ...installment({ amount: new Prisma.Decimal('900') }),
        advance: { id: advanceId, number: 'AV-2026-0001' },
      },
    ]);

    const result = await service.applyToBulletin(prisma as never, {
      companyId,
      employeeId,
      periodYm: '2026-11',
      bulletinId,
      bulletinNumber: 'BUL-2026-11-0001',
      netAvailable: 500,
    });

    expect(result.amount).toBe(0);
    expect(prisma.hrAdvanceInstallment.updateMany).not.toHaveBeenCalled();
  });

  it('rejects a lead that does not own the advance (portal IDOR)', async () => {
    const { service, prisma } = build();
    prisma.hrAdvance.findFirst.mockResolvedValue(null);
    await expect(
      service.cancel(companyId, userId, advanceId, 'other-employee'),
    ).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
      response: expect.objectContaining({
        code: HR_ERROR_CODES.ADVANCE_NOT_FOUND,
      }),
    });
  });
});
