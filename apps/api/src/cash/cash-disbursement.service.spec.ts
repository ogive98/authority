import { Prisma } from '@prisma/client';
import { BadRequestException, ConflictException } from '@nestjs/common';
import type { FinanceGlPostingService } from '../accounting/finance-gl-posting.service';
import type { AuditService } from '../audit/audit.service';
import type { ApPaymentService } from '../finance/ap-payment.service';
import type { PrismaService } from '../prisma/prisma.service';
import { CashDisbursementService } from './cash-disbursement.service';

const companyId = '11111111-1111-4111-8111-111111111111';
const userId = '22222222-2222-4222-8222-222222222222';
const supplierId = '33333333-3333-4333-8333-333333333333';
const employeeId = '44444444-4444-4444-8444-444444444444';
const billId = '55555555-5555-4555-8555-555555555555';
const bulletinId = '66666666-6666-4666-8666-666666666666';
const disbursementId = '77777777-7777-4777-8777-777777777777';
const paymentId = '88888888-8888-4888-8888-888888888888';
const at = new Date('2026-11-05T09:00:00.000Z');

function disbursement(overrides: Record<string, unknown> = {}) {
  return {
    id: disbursementId,
    companyId,
    number: 'DEC-2026-0001',
    category: 'SALARY',
    payeeType: 'EMPLOYEE',
    supplierId: null,
    employeeId,
    customerId: null,
    payeeName: 'Demo Salarié',
    apBillId: null,
    bulletinId: null,
    method: 'CASH',
    reference: null,
    bank: null,
    dueDate: null,
    notes: null,
    amount: new Prisma.Decimal(1200),
    paidAt: at,
    status: 'DRAFT',
    finPaymentId: null,
    createdAt: at,
    updatedAt: at,
    ...overrides,
  };
}

function setup() {
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    cshDisbursement: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      findFirst: jest.fn().mockResolvedValue(null),
    },
  };
  const prisma = {
    $transaction: jest.fn(),
    cshDisbursement: {
      findMany: jest.fn().mockResolvedValue([]),
      findFirst: jest.fn(),
      updateMany: jest.fn(),
    },
    finApBill: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    finApPayment: {
      findFirst: jest.fn().mockResolvedValue(null),
      findMany: jest.fn().mockResolvedValue([]),
    },
    hrBulletin: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
    },
    hrEmployee: {
      findFirst: jest.fn(),
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: employeeId, displayName: 'Demo Salarié' }]),
    },
    hrTransferOrder: { findFirst: jest.fn().mockResolvedValue(null) },
    supSupplier: { findFirst: jest.fn(), findMany: jest.fn() },
    cusCustomer: { findFirst: jest.fn(), findMany: jest.fn() },
  };
  prisma.$transaction.mockImplementation((cb: (client: typeof tx) => unknown) =>
    cb(tx),
  );
  const audit = { append: jest.fn().mockResolvedValue(undefined) };
  const apPayments = { create: jest.fn() };
  const financeGl = {
    postApPaymentPosted: jest
      .fn()
      .mockResolvedValue({ outcome: 'skipped', reason: 'test' }),
  };
  const service = new CashDisbursementService(
    prisma as unknown as PrismaService,
    audit as unknown as AuditService,
    apPayments as unknown as ApPaymentService,
    financeGl as unknown as FinanceGlPostingService,
  );
  return { prisma, tx, audit, apPayments, financeGl, service };
}

describe('CashDisbursementService create', () => {
  it('numérote le décaissement fournisseur et dérive le bénéficiaire de la facture', async () => {
    const { prisma, tx, audit, service } = setup();
    prisma.finApBill.findFirst.mockResolvedValue({
      id: billId,
      vendorName: 'SOTUMA',
      supplierId,
    });
    prisma.supSupplier.findMany.mockResolvedValue([
      { id: supplierId, party: { legalName: 'SOTUMA SARL' } },
    ]);
    tx.cshDisbursement.create.mockResolvedValue(
      disbursement({
        category: 'SUPPLIER',
        payeeType: 'SUPPLIER',
        supplierId,
        employeeId: null,
        payeeName: 'SOTUMA',
        apBillId: billId,
        method: 'BANK_TRANSFER',
      }),
    );

    const view = await service.create(companyId, userId, {
      category: 'SUPPLIER',
      apBillId: billId,
      method: 'BANK_TRANSFER',
      amount: 950,
      paidAt: at.toISOString(),
    });

    expect(tx.cshDisbursement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        number: 'DEC-2026-0001',
        category: 'SUPPLIER',
        payeeType: 'SUPPLIER',
        supplierId,
        payeeName: 'SOTUMA',
        apBillId: billId,
        amount: new Prisma.Decimal(950),
      }),
    });
    expect(audit.append).toHaveBeenCalledWith(
      tx,
      expect.objectContaining({
        action: 'cash.disbursement.create',
        entityId: disbursementId,
      }),
    );
    expect(view.supplierName).toBe('SOTUMA SARL');
    expect(view.apBillNumber).toBeNull();
  });

  it('exige le numéro de chèque avant toute écriture', async () => {
    const { prisma, service } = setup();
    await expect(
      service.create(companyId, userId, {
        category: 'EXPENSE',
        payeeName: 'Carburant',
        method: 'CHEQUE',
        amount: 80,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuse un bulletin déjà réglé par ordre de virement', async () => {
    const { prisma, service } = setup();
    prisma.hrBulletin.findFirst.mockResolvedValue({
      id: bulletinId,
      employeeId,
      employee: { displayName: 'Demo Salarié' },
    });
    prisma.hrTransferOrder.findFirst.mockResolvedValue({
      number: 'VIR-2026-1',
    });

    await expect(
      service.create(companyId, userId, {
        category: 'SALARY',
        bulletinId,
        method: 'BANK_TRANSFER',
        amount: 1200,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('refuse un montant supérieur au net après retenue d’avance', async () => {
    const { prisma, service } = setup();
    prisma.hrBulletin.findFirst.mockResolvedValue({
      id: bulletinId,
      employeeId,
      netPay: new Prisma.Decimal(1200),
      advanceDeduction: new Prisma.Decimal(200),
      netPaid: new Prisma.Decimal(1000),
      employee: { displayName: 'Demo Salarié' },
    });

    await expect(
      service.create(companyId, userId, {
        category: 'SALARY',
        bulletinId,
        method: 'CASH',
        amount: 1200,
      }),
    ).rejects.toMatchObject({
      message: expect.stringContaining('1000.000'),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('accepte le net à payer du bulletin et fixe l’employé du bulletin', async () => {
    const { prisma, tx, service } = setup();
    prisma.hrBulletin.findFirst.mockResolvedValue({
      id: bulletinId,
      employeeId,
      netPay: new Prisma.Decimal(1200),
      advanceDeduction: new Prisma.Decimal(200),
      netPaid: new Prisma.Decimal(1000),
      employee: { displayName: 'Demo Salarié' },
    });
    tx.cshDisbursement.create.mockResolvedValue(
      disbursement({ bulletinId, amount: new Prisma.Decimal(1000) }),
    );

    await service.create(companyId, userId, {
      category: 'SALARY',
      bulletinId,
      method: 'CASH',
      amount: 1000,
    });

    expect(tx.cshDisbursement.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        employeeId,
        bulletinId,
        amount: new Prisma.Decimal(1000),
      }),
    });
  });

  it('refuse un bulletin rattaché à un autre employé', async () => {
    const { prisma, service } = setup();
    prisma.hrBulletin.findFirst.mockResolvedValue({
      id: bulletinId,
      employeeId,
      netPay: new Prisma.Decimal(1200),
      advanceDeduction: new Prisma.Decimal(0),
      netPaid: new Prisma.Decimal(1200),
      employee: { displayName: 'Demo Salarié' },
    });

    await expect(
      service.create(companyId, userId, {
        category: 'SALARY',
        bulletinId,
        employeeId: '99999999-9999-4999-8999-999999999999',
        method: 'CASH',
        amount: 500,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });
});

describe('CashDisbursementService confirm', () => {
  it('crée le règlement AP avec la bonne partie et poste le GL en espèces', async () => {
    const { prisma, tx, apPayments, financeGl, service } = setup();
    prisma.cshDisbursement.findFirst.mockResolvedValue(disbursement());
    prisma.cshDisbursement.updateMany.mockResolvedValue({ count: 1 });
    tx.cshDisbursement.update.mockResolvedValue(
      disbursement({ status: 'CONFIRMED', finPaymentId: paymentId }),
    );
    apPayments.create.mockResolvedValue({
      id: paymentId,
      number: 'AP-2026-0007',
      amount: '1200.000',
      amountRas: '0.000',
      rasApplied: false,
      method: 'CASH',
    });

    const view = await service.confirm(companyId, userId, disbursementId);

    expect(apPayments.create).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        vendorName: 'Demo Salarié',
        amount: 1200,
        method: 'CASH',
        applyRas: false,
        notes: expect.stringContaining(`[decaissement:${disbursementId}]`),
      }),
      { glAccountKind: 'payroll' },
    );
    expect(financeGl.postApPaymentPosted).toHaveBeenCalledWith(companyId, {
      sourceId: paymentId,
      apPaymentId: paymentId,
      amount: 1200,
      amountRas: 0,
      rasApplied: false,
      entryDate: '2026-11-05',
      method: 'CASH',
      accountKind: 'payroll',
    });
    expect(view.status).toBe('CONFIRMED');
    expect(view.finPaymentNumber).toBeNull();
  });

  it('renvoie un décaissement déjà confirmé sans recréer le règlement', async () => {
    const { prisma, apPayments, financeGl, service } = setup();
    prisma.cshDisbursement.findFirst.mockResolvedValue(
      disbursement({ status: 'CONFIRMED', finPaymentId: paymentId }),
    );
    prisma.finApPayment.findMany.mockResolvedValue([
      { id: paymentId, number: 'AP-2026-0007' },
    ]);

    const view = await service.confirm(companyId, userId, disbursementId);

    expect(apPayments.create).not.toHaveBeenCalled();
    expect(financeGl.postApPaymentPosted).not.toHaveBeenCalled();
    expect(view.finPaymentNumber).toBe('AP-2026-0007');
  });

  it('remet le brouillon en place quand le règlement AP échoue', async () => {
    const { prisma, apPayments, service } = setup();
    prisma.cshDisbursement.findFirst.mockResolvedValue(disbursement());
    prisma.cshDisbursement.updateMany.mockResolvedValue({ count: 1 });
    apPayments.create.mockRejectedValue(new Error('boom'));

    await expect(
      service.confirm(companyId, userId, disbursementId),
    ).rejects.toThrow('boom');
    expect(prisma.cshDisbursement.updateMany).toHaveBeenLastCalledWith({
      where: { id: disbursementId, status: 'POSTING' },
      data: { status: 'DRAFT' },
    });
  });

  it('refuse un second décaissement pour le même bulletin', async () => {
    const { prisma, tx, apPayments, service } = setup();
    prisma.cshDisbursement.findFirst.mockResolvedValue(
      disbursement({ bulletinId }),
    );
    tx.cshDisbursement.findFirst.mockResolvedValue({ number: 'DEC-2026-0009' });

    await expect(
      service.confirm(companyId, userId, disbursementId),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(tx.$executeRaw).toHaveBeenCalled();
    expect(apPayments.create).not.toHaveBeenCalled();
  });

  it('refuse un POSTING récent (confirmation réellement en cours)', async () => {
    const { prisma, apPayments, service } = setup();
    prisma.cshDisbursement.findFirst.mockResolvedValue(
      disbursement({ status: 'POSTING', updatedAt: new Date() }),
    );

    await expect(
      service.confirm(companyId, userId, disbursementId),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.cshDisbursement.updateMany).not.toHaveBeenCalled();
    expect(apPayments.create).not.toHaveBeenCalled();
  });

  it('récupère un POSTING orphelin (processus interrompu) puis confirme', async () => {
    const { prisma, tx, apPayments, service } = setup();
    const staleAt = new Date(Date.now() - 20 * 60 * 1000);
    prisma.cshDisbursement.findFirst.mockResolvedValue(
      disbursement({ status: 'POSTING', updatedAt: staleAt }),
    );
    prisma.cshDisbursement.updateMany.mockResolvedValue({ count: 1 });
    tx.cshDisbursement.update.mockResolvedValue(
      disbursement({ status: 'CONFIRMED', finPaymentId: paymentId }),
    );
    apPayments.create.mockResolvedValue({
      id: paymentId,
      number: 'AP-2026-0008',
      amount: '1200.000',
      amountRas: '0.000',
      rasApplied: false,
      method: 'CASH',
    });

    const view = await service.confirm(companyId, userId, disbursementId);

    expect(prisma.cshDisbursement.updateMany).toHaveBeenCalledWith({
      where: {
        id: disbursementId,
        companyId,
        status: 'POSTING',
        updatedAt: staleAt,
      },
      data: { status: 'DRAFT' },
    });
    expect(view.status).toBe('CONFIRMED');
  });
});
