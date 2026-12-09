import { HttpStatus } from '@nestjs/common';
import {
  ProcPoStatus,
  ProcReceiptKind,
  ProcReceiptStatus,
  ProcSuggestionStatus,
} from '@prisma/client';
import { PROCUREMENT_ERROR_CODES } from './procurement.constants';
import { ProcurementService } from './procurement.service';

describe('ProcurementService (unit wiring)', () => {
  it('exposes error codes for AUTHORITY clients', () => {
    expect(PROCUREMENT_ERROR_CODES.NOT_FOUND).toBe('PROC.NOT_FOUND');
    expect(PROCUREMENT_ERROR_CODES.VERSION_CONFLICT).toBe(
      'PROC.VERSION_CONFLICT',
    );
    expect(PROCUREMENT_ERROR_CODES.SUPPLIER_BLOCKED).toBe(
      'PROC.SUPPLIER_BLOCKED',
    );
    expect(PROCUREMENT_ERROR_CODES.QTY_EXCEEDS_ORDERED).toBe(
      'PROC.QTY_EXCEEDS_ORDERED',
    );
  });

  it('rejects PO creation without lines', async () => {
    const prisma = {
      $transaction: jest.fn(),
      procPo: { count: jest.fn() },
      procSuggestion: { count: jest.fn() },
      procReceipt: { count: jest.fn() },
    };
    const svc = new ProcurementService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      { adjust: jest.fn() } as never,
      { create: jest.fn(), post: jest.fn() } as never,
    );

    await expect(
      svc.createPo('company-1', {
        supplierId: 'sup-1',
        lines: [],
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.BAD_REQUEST,
      response: expect.objectContaining({
        code: PROCUREMENT_ERROR_CODES.EMPTY_LINES,
      }),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('blocks PO creation for a non-ACTIVE supplier', async () => {
    const prisma = {
      $transaction: jest.fn(),
      supSupplier: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'sup-1',
          status: 'ON_HOLD',
        }),
      },
      prdProduct: {
        findFirst: jest.fn().mockResolvedValue({ id: 'prod-1' }),
      },
      procPo: { count: jest.fn() },
      procSuggestion: { count: jest.fn() },
      procReceipt: { count: jest.fn() },
    };
    const svc = new ProcurementService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      { adjust: jest.fn() } as never,
      { create: jest.fn(), post: jest.fn() } as never,
    );

    await expect(
      svc.createPo('company-1', {
        supplierId: 'sup-1',
        lines: [{ productId: 'prod-1', qtyOrdered: 5, unitPrice: 10 }],
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: expect.objectContaining({
        code: PROCUREMENT_ERROR_CODES.SUPPLIER_BLOCKED,
      }),
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a PO bound to another company site', async () => {
    const prisma = {
      $transaction: jest.fn(),
      supSupplier: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'sup-1',
          status: 'ACTIVE',
        }),
      },
      orgSite: { findFirst: jest.fn().mockResolvedValue(null) },
      prdProduct: {
        findFirst: jest.fn().mockResolvedValue({ id: 'prod-1' }),
      },
      procPo: { count: jest.fn() },
      procSuggestion: { count: jest.fn() },
      procReceipt: { count: jest.fn() },
    };
    const svc = new ProcurementService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      { adjust: jest.fn() } as never,
      { create: jest.fn(), post: jest.fn() } as never,
    );

    await expect(
      svc.createPo('company-1', {
        supplierId: 'sup-1',
        siteId: '99999999-9999-4999-8999-999999999999',
        lines: [{ productId: 'prod-1', qtyOrdered: 5, unitPrice: 10 }],
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
      response: expect.objectContaining({
        code: PROCUREMENT_ERROR_CODES.NOT_FOUND,
      }),
    });
    expect(prisma.orgSite.findFirst).toHaveBeenCalledWith({
      where: {
        id: '99999999-9999-4999-8999-999999999999',
        companyId: 'company-1',
        deletedAt: null,
      },
      select: { id: true },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects a PO bound to another company warehouse', async () => {
    const prisma = {
      $transaction: jest.fn(),
      supSupplier: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'sup-1',
          status: 'ACTIVE',
        }),
      },
      invWarehouse: { findFirst: jest.fn().mockResolvedValue(null) },
      prdProduct: {
        findFirst: jest.fn().mockResolvedValue({ id: 'prod-1' }),
      },
      procPo: { count: jest.fn() },
      procSuggestion: { count: jest.fn() },
      procReceipt: { count: jest.fn() },
    };
    const svc = new ProcurementService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      { adjust: jest.fn() } as never,
      { create: jest.fn(), post: jest.fn() } as never,
    );

    await expect(
      svc.createPo('company-1', {
        supplierId: 'sup-1',
        warehouseId: '88888888-8888-4888-8888-888888888888',
        lines: [{ productId: 'prod-1', qtyOrdered: 5, unitPrice: 10 }],
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
      response: expect.objectContaining({
        code: PROCUREMENT_ERROR_CODES.NOT_FOUND,
      }),
    });
    expect(prisma.invWarehouse.findFirst).toHaveBeenCalledWith({
      where: {
        id: '88888888-8888-4888-8888-888888888888',
        companyId: 'company-1',
        deletedAt: null,
        active: true,
      },
      select: { id: true },
    });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('rejects receipt creation when qty exceeds remaining ordered qty', async () => {
    const po = {
      id: 'po-1',
      companyId: 'company-1',
      status: ProcPoStatus.CONFIRMED,
      version: 3,
      supplierId: 'sup-1',
      number: 'PO-2026-0001',
      deletedAt: null,
    };
    const prisma = {
      $transaction: jest.fn(),
      procPo: {
        findFirst: jest.fn().mockResolvedValue(po),
        count: jest.fn(),
      },
      procPoLine: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'line-1',
            poId: 'po-1',
            lineNo: 1,
            productId: 'prod-1',
            qtyOrdered: { toString: () => '10' },
            qtyReceived: { toString: () => '8' },
            unitPrice: { toString: () => '5' },
          },
        ]),
      },
      invWarehouse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'wh-1' }),
      },
      procReceipt: { create: jest.fn(), count: jest.fn() },
      procSuggestion: { count: jest.fn() },
    };
    const svc = new ProcurementService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      { adjust: jest.fn() } as never,
      { create: jest.fn(), post: jest.fn() } as never,
    );

    await expect(
      svc.createReceipt('company-1', 'po-1', {
        version: 3,
        warehouseId: 'wh-1',
        lines: [{ poLineId: 'line-1', qty: 3 }],
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: expect.objectContaining({
        code: PROCUREMENT_ERROR_CODES.QTY_EXCEEDS_ORDERED,
      }),
    });
    expect(prisma.procReceipt.create).not.toHaveBeenCalled();
  });

  it('documents status enums for V0', () => {
    expect(Object.values(ProcPoStatus)).toEqual(
      expect.arrayContaining([
        'DRAFT',
        'SUBMITTED',
        'APPROVED',
        'SENT',
        'CONFIRMED',
        'PARTIAL',
        'RECEIVED',
        'CANCELLED',
      ]),
    );
    expect(ProcSuggestionStatus.OPEN).toBe('OPEN');
    expect(ProcReceiptStatus.DRAFT).toBe('DRAFT');
    expect(ProcReceiptKind.RECEIPT).toBe('RECEIPT');
  });
});

function receiptPrisma(overrides: {
  po?: Record<string, unknown>;
  poLines?: Record<string, unknown>[];
  existing?: Record<string, unknown>;
}) {
  const po = overrides.po ?? {
    id: 'po-1',
    companyId: 'company-1',
    status: ProcPoStatus.CONFIRMED,
    version: 0,
    supplierId: null,
    number: 'PO-2026-0001',
  };
  const prisma: Record<string, unknown> = {
    procPo: {
      findFirst: jest.fn().mockResolvedValue(po),
    },
    procReceipt: {
      findFirst: jest.fn().mockResolvedValue(overrides.existing),
    },
    invWarehouse: {
      findFirst: jest.fn().mockResolvedValue({ id: 'wh-1' }),
    },
  };
  return { prisma, po };
}

describe('ProcurementService receipt integrity', () => {
  it('aggregates duplicate receipt lines before checking remaining ordered qty', async () => {
    const prisma = {
      procPo: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'po-1',
          companyId: 'company-1',
          status: ProcPoStatus.CONFIRMED,
          version: 3,
          supplierId: null,
          number: 'PO-2026-0001',
          deletedAt: null,
        }),
      },
      procPoLine: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'line-1',
            poId: 'po-1',
            lineNo: 1,
            productId: 'prod-1',
            qtyOrdered: { toString: () => '10' },
            qtyReceived: { toString: () => '8' },
            unitPrice: { toString: () => '5' },
          },
        ]),
      },
      invWarehouse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'wh-1' }),
      },
      procReceipt: { create: jest.fn(), count: jest.fn() },
      procSuggestion: { count: jest.fn() },
    };
    const svc = new ProcurementService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      { adjust: jest.fn() } as never,
      { create: jest.fn(), post: jest.fn() } as never,
    );

    await expect(
      svc.createReceipt('company-1', 'po-1', {
        version: 3,
        warehouseId: 'wh-1',
        lines: [
          { poLineId: 'line-1', qty: 2, lotCode: 'LOT-A' },
          { poLineId: 'line-1', qty: 2, lotCode: 'LOT-B' },
        ],
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: expect.objectContaining({
        code: PROCUREMENT_ERROR_CODES.QTY_EXCEEDS_ORDERED,
      }),
    });
    expect(prisma.procReceipt.create).not.toHaveBeenCalled();
  });

  it('rejects a supplier return exceeding the received qty', async () => {
    const prisma = {
      procPo: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'po-1',
          companyId: 'company-1',
          status: ProcPoStatus.PARTIAL,
          version: 1,
          supplierId: null,
          number: 'PO-2026-0001',
          deletedAt: null,
        }),
      },
      procPoLine: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'line-1',
            poId: 'po-1',
            lineNo: 1,
            productId: 'prod-1',
            qtyOrdered: { toString: () => '10' },
            qtyReceived: { toString: () => '2' },
            unitPrice: { toString: () => '5' },
          },
        ]),
      },
      invWarehouse: {
        findFirst: jest.fn().mockResolvedValue({ id: 'wh-1' }),
      },
      procReceipt: { create: jest.fn(), count: jest.fn() },
      procSuggestion: { count: jest.fn() },
    };
    const svc = new ProcurementService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      { adjust: jest.fn() } as never,
      { create: jest.fn(), post: jest.fn() } as never,
    );

    await expect(
      svc.createReceipt('company-1', 'po-1', {
        version: 1,
        warehouseId: 'wh-1',
        kind: 'RETURN',
        lines: [{ poLineId: 'line-1', qty: 3 }],
      }),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: expect.objectContaining({
        code: PROCUREMENT_ERROR_CODES.QTY_EXCEEDS_RECEIVED,
      }),
    });
    expect(prisma.procReceipt.create).not.toHaveBeenCalled();
  });

  it('claims the receipt before moving stock so a lost race never adjusts inventory', async () => {
    const { prisma } = receiptPrisma({
      existing: {
        id: 'rec-1',
        companyId: 'company-1',
        number: 'REC-1',
        poId: 'po-1',
        warehouseId: 'wh-1',
        kind: ProcReceiptKind.RECEIPT,
        status: ProcReceiptStatus.DRAFT,
        qcStatus: null,
        apBillId: null,
        postedAt: null,
        version: 4,
        createdAt: new Date('2026-12-01T00:00:00Z'),
        updatedAt: new Date('2026-12-01T00:00:00Z'),
        lines: [],
      },
    });
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      procReceipt: {
        updateMany: jest.fn().mockResolvedValue({ count: 0 }),
        update: jest.fn(),
      },
      procPoLine: { findMany: jest.fn(), update: jest.fn() },
      procPo: { update: jest.fn() },
    };
    prisma.$transaction = jest.fn(async (fn: (t: unknown) => unknown) =>
      fn(tx),
    ) as never;
    const inventory = { adjust: jest.fn() };
    const svc = new ProcurementService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      inventory as never,
      { create: jest.fn(), post: jest.fn() } as never,
    );

    await expect(
      svc.postReceipt('company-1', 'rec-1', 4),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: expect.objectContaining({
        code: PROCUREMENT_ERROR_CODES.RECEIPT_NOT_DRAFT,
      }),
    });
    expect(inventory.adjust).not.toHaveBeenCalled();
    expect(tx.procPoLine.update).not.toHaveBeenCalled();
  });

  it('re-checks the remaining ordered qty at post time for duplicate lines', async () => {
    const line = {
      id: 'rl-1',
      receiptId: 'rec-1',
      lineNo: 1,
      poLineId: 'line-1',
      productId: 'prod-1',
      qty: { toString: () => '2' },
      lotCode: null,
      dlc: null,
      unitPrice: { toString: () => '5' },
    };
    const { prisma } = receiptPrisma({
      existing: {
        id: 'rec-1',
        companyId: 'company-1',
        number: 'REC-1',
        poId: 'po-1',
        warehouseId: 'wh-1',
        kind: ProcReceiptKind.RECEIPT,
        status: ProcReceiptStatus.DRAFT,
        qcStatus: null,
        apBillId: null,
        postedAt: null,
        version: 4,
        createdAt: new Date('2026-12-01T00:00:00Z'),
        updatedAt: new Date('2026-12-01T00:00:00Z'),
        lines: [line, { ...line, id: 'rl-2', lineNo: 2 }],
      },
    });
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      procReceipt: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn(),
      },
      procPoLine: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'line-1',
            lineNo: 1,
            qtyOrdered: { toString: () => '10' },
            qtyReceived: { toString: () => '9' },
          },
        ]),
        update: jest.fn(),
      },
      procPo: { update: jest.fn() },
    };
    prisma.$transaction = jest.fn(async (fn: (t: unknown) => unknown) =>
      fn(tx),
    ) as never;
    const inventory = { adjust: jest.fn().mockResolvedValue({}) };
    const svc = new ProcurementService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      inventory as never,
      { create: jest.fn(), post: jest.fn() } as never,
    );

    await expect(
      svc.postReceipt('company-1', 'rec-1', 4),
    ).rejects.toMatchObject({
      status: HttpStatus.CONFLICT,
      response: expect.objectContaining({
        code: PROCUREMENT_ERROR_CODES.QTY_EXCEEDS_ORDERED,
      }),
    });
    expect(tx.procPoLine.update).not.toHaveBeenCalled();
    expect(tx.procReceipt.update).not.toHaveBeenCalled();
  });

  it('subtracts returned qty from qtyReceived and reopens the PO line', async () => {
    const line = {
      id: 'rl-1',
      receiptId: 'rec-1',
      lineNo: 1,
      poLineId: 'line-1',
      productId: 'prod-1',
      qty: { toString: () => '3' },
      lotCode: null,
      dlc: null,
      unitPrice: { toString: () => '5' },
    };
    const receiptRow = {
      id: 'rec-1',
      companyId: 'company-1',
      number: 'REC-1',
      poId: 'po-1',
      warehouseId: 'wh-1',
      kind: ProcReceiptKind.RETURN,
      status: ProcReceiptStatus.DRAFT,
      qcStatus: null,
      apBillId: null,
      postedAt: null,
      version: 4,
      createdAt: new Date('2026-12-01T00:00:00Z'),
      updatedAt: new Date('2026-12-01T00:00:00Z'),
      lines: [line],
    };
    const { prisma } = receiptPrisma({
      existing: receiptRow,
      po: {
        id: 'po-1',
        companyId: 'company-1',
        status: ProcPoStatus.RECEIVED,
        version: 0,
        supplierId: null,
        number: 'PO-2026-0001',
      },
    });
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      procReceipt: {
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        update: jest.fn().mockResolvedValue(undefined),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          ...receiptRow,
          status: ProcReceiptStatus.POSTED,
          postedAt: new Date('2026-12-09T10:00:00Z'),
          version: 5,
          lines: [
            {
              ...line,
              qty: { toString: () => '3', toFixed: () => '3.000' },
              unitPrice: { toString: () => '5', toFixed: () => '5.000' },
            },
          ],
        }),
      },
      procPoLine: {
        findMany: jest
          .fn()
          .mockResolvedValueOnce([
            {
              id: 'line-1',
              lineNo: 1,
              qtyOrdered: { toString: () => '10' },
              qtyReceived: { toString: () => '10' },
            },
          ])
          .mockResolvedValueOnce([
            {
              id: 'line-1',
              status: 'OPEN',
              qtyReceived: { toString: () => '7' },
            },
          ]),
        update: jest.fn().mockResolvedValue(undefined),
      },
      procPo: { update: jest.fn().mockResolvedValue(undefined) },
    };
    prisma.$transaction = jest.fn(async (fn: (t: unknown) => unknown) =>
      fn(tx),
    ) as never;
    const inventory = { adjust: jest.fn().mockResolvedValue({}) };
    const svc = new ProcurementService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      inventory as never,
      { create: jest.fn(), post: jest.fn() } as never,
    );

    const res = await svc.postReceipt('company-1', 'rec-1', 4);

    expect(inventory.adjust).toHaveBeenCalledWith(
      'company-1',
      expect.objectContaining({ qtyDelta: -3, warehouseId: 'wh-1' }),
      tx,
    );
    const poLineUpdate = tx.procPoLine.update.mock.calls[0][0] as {
      data: { qtyReceived: { toString(): string }; status: string };
    };
    expect(poLineUpdate.data.qtyReceived.toString()).toBe('7');
    expect(poLineUpdate.data.status).toBe('OPEN');
    expect(tx.procPo.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ status: ProcPoStatus.PARTIAL }),
      }),
    );
    expect(res.status).toBe(ProcReceiptStatus.POSTED);
    expect(res.kind).toBe(ProcReceiptKind.RETURN);
  });
});
