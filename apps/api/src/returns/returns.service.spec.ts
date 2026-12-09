import { HttpStatus } from '@nestjs/common';
import {
  DlvShipmentStatus,
  Prisma,
  RetDisposition,
  RetRmaStatus,
} from '@prisma/client';
import { RETURNS_ERROR_CODES } from './returns.constants';
import { ReturnsService } from './returns.service';

describe('ReturnsService (D317)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const shipmentId = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const orderId = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const orderLineId = 'cccccccc-cccc-cccc-cccc-cccccccccccc';
  const productId = 'dddddddd-dddd-dddd-dddd-dddddddddddd';
  const warehouseId = 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeeee';
  const customerId = 'ffffffff-ffff-ffff-ffff-ffffffffffff';
  const rmaId = '99999999-9999-9999-9999-999999999999';

  function draftRma(overrides?: {
    status?: RetRmaStatus;
    creditNoteId?: string | null;
  }) {
    return {
      id: rmaId,
      companyId,
      number: 'RET-2026-0001',
      shipmentId,
      orderId,
      customerId,
      warehouseId,
      invoiceId: null as string | null,
      creditNoteId: overrides?.creditNoteId ?? null,
      status: overrides?.status ?? RetRmaStatus.DRAFT,
      notes: null,
      version: 0,
      postedAt: null,
      cancelledAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      lines: [
        {
          id: '11111111-2222-3333-4444-555555555555',
          companyId,
          rmaId,
          lineNo: 1,
          orderLineId,
          productId,
          qty: new Prisma.Decimal(2),
          disposition: RetDisposition.RESTOCK,
          unitPrice: new Prisma.Decimal(5),
          version: 0,
          createdAt: new Date(),
          updatedAt: new Date(),
        },
      ],
    };
  }

  it('rejects create when shipment is not DELIVERED', async () => {
    const prisma = {
      dlvShipment: {
        findFirst: jest.fn().mockResolvedValue({
          id: shipmentId,
          companyId,
          orderId,
          customerId,
          warehouseId,
          status: DlvShipmentStatus.OUT,
          deletedAt: null,
        }),
      },
    };
    const service = new ReturnsService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.create(companyId, {
        shipmentId,
        lines: [
          {
            orderLineId,
            qty: 1,
            disposition: RetDisposition.RESTOCK,
          },
        ],
      }),
    ).rejects.toMatchObject({
      code: RETURNS_ERROR_CODES.SHIPMENT_NOT_DELIVERED,
      status: HttpStatus.CONFLICT,
    });
  });

  it('createCreditNote is idempotent when already linked', async () => {
    const rma = draftRma({
      status: RetRmaStatus.POSTED,
      creditNoteId: 'aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee',
    });
    const prisma = {
      retRma: {
        findFirst: jest.fn().mockResolvedValue(rma),
      },
      dlvShipment: { findMany: jest.fn().mockResolvedValue([]) },
      salOrder: { findMany: jest.fn().mockResolvedValue([]) },
      cusCustomer: { findMany: jest.fn().mockResolvedValue([]) },
      invWarehouse: { findMany: jest.fn().mockResolvedValue([]) },
      finInvoice: { findMany: jest.fn().mockResolvedValue([]) },
      finCreditNote: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            { id: rma.creditNoteId, number: 'AV-2026-0001' },
          ]),
      },
      prdProduct: { findMany: jest.fn().mockResolvedValue([]) },
    };
    const creditNotes = { create: jest.fn() };
    const service = new ReturnsService(
      prisma as never,
      {} as never,
      {} as never,
      creditNotes as never,
    );

    const result = await service.createCreditNote(companyId, rmaId);
    expect(creditNotes.create).not.toHaveBeenCalled();
    expect(result.creditNoteId).toBe(rma.creditNoteId);
  });

  it('update refuses non-DRAFT', async () => {
    const prisma = {
      retRma: {
        findFirst: jest
          .fn()
          .mockResolvedValue(draftRma({ status: RetRmaStatus.POSTED })),
      },
    };
    const service = new ReturnsService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
    );

    await expect(
      service.update(companyId, rmaId, { version: 0, notes: 'x' }),
    ).rejects.toMatchObject({
      code: RETURNS_ERROR_CODES.INVALID_STATUS,
    });
  });

  it('prices the credit note from the matching invoice line when a product repeats', async () => {
    const rma = draftRma({ status: RetRmaStatus.POSTED });
    const prisma: Record<string, unknown> = {
      retRma: {
        findFirst: jest.fn().mockResolvedValue(rma),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findFirstOrThrow: jest.fn().mockResolvedValue({
          ...rma,
          invoiceId: 'inv-1',
          creditNoteId: 'cn-1',
          version: 1,
        }),
      },
      finInvoice: {
        findFirst: jest.fn().mockResolvedValue({
          id: 'inv-1',
          lines: [
            {
              id: 'il-1',
              lineNo: 1,
              description: 'Produit A — lot 1',
              qty: new Prisma.Decimal(10),
              unitPriceHt: new Prisma.Decimal(5),
              taxCodeId: 'tax-1',
              productId,
            },
            {
              id: 'il-2',
              lineNo: 2,
              description: 'Produit A — lot 2',
              qty: new Prisma.Decimal(10),
              unitPriceHt: new Prisma.Decimal(20),
              taxCodeId: 'tax-2',
              productId,
            },
          ],
        }),
        findMany: jest.fn().mockResolvedValue([]),
      },
      finCreditNote: { findMany: jest.fn().mockResolvedValue([]) },
      dlvShipment: { findMany: jest.fn().mockResolvedValue([]) },
      salOrder: { findMany: jest.fn().mockResolvedValue([]) },
      cusCustomer: { findMany: jest.fn().mockResolvedValue([]) },
      invWarehouse: { findMany: jest.fn().mockResolvedValue([]) },
      prdProduct: { findMany: jest.fn().mockResolvedValue([]) },
    };
    prisma.$transaction = jest.fn(async (fn: (tx: unknown) => unknown) =>
      fn(prisma),
    );
    const creditNotes = {
      create: jest.fn().mockResolvedValue({ id: 'cn-1' }),
    };
    const service = new ReturnsService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      {} as never,
      creditNotes as never,
    );

    await service.createCreditNote(companyId, rmaId);

    expect(creditNotes.create).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        sourceInvoiceId: 'inv-1',
        lines: [
          {
            description: 'Produit A — lot 1',
            qty: 2,
            unitPriceHt: 5,
            taxCodeId: 'tax-1',
            productId,
          },
        ],
      }),
    );
  });
});
