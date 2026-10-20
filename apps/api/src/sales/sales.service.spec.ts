import { HttpStatus } from '@nestjs/common';
import { CusCustomerStatus, MdPartyStatus, Prisma, SalOrderStatus } from '@prisma/client';
import { SALES_ERROR_CODES } from './sales.constants';
import { SalesService } from './sales.service';

describe('SalesService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const customerId = '22222222-2222-2222-2222-222222222222';
  const warehouseId = '33333333-3333-3333-3333-333333333333';
  const productId = '44444444-4444-4444-4444-444444444444';
  const orderId = '55555555-5555-5555-5555-555555555555';

  function build(opts?: {
    status?: SalOrderStatus;
    partyStatus?: MdPartyStatus;
    customerBlocked?: boolean;
  }) {
    const line = {
      id: '66666666-6666-6666-6666-666666666666',
      companyId,
      orderId,
      lineNo: 1,
      productId,
      qty: new Prisma.Decimal(10),
      unitPrice: new Prisma.Decimal(5),
      discountPct: new Prisma.Decimal(0),
      lineTotal: new Prisma.Decimal(50),
      deliveredQty: null as Prisma.Decimal | null,
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };

    let order = {
      id: orderId,
      companyId,
      number: 'SO-2026-0001',
      customerId,
      warehouseId,
      status: opts?.status ?? SalOrderStatus.DRAFT,
      requestedDate: null,
      currency: 'TND',
      notes: null,
      preferredDriver: null,
      amountTotal: new Prisma.Decimal(50),
      version: 0,
      confirmedAt: null,
      cancelledAt: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      lines: [line],
    };

    const customer = {
      id: customerId,
      companyId,
      code: 'C-001',
      status: CusCustomerStatus.ACTIVE,
      blocked: opts?.customerBlocked ?? false,
      deletedAt: null,
      party: {
        legalName: 'Atlas',
        status: opts?.partyStatus ?? MdPartyStatus.ACTIVE,
      },
    };

    const warehouse = {
      id: warehouseId,
      companyId,
      code: 'MAIN',
      active: true,
      deletedAt: null,
    };

    const product = {
      id: productId,
      sku: 'BRIE',
      name: 'Brie',
      status: 'ACTIVE',
      deletedAt: null,
    };

    const outbox = { enqueue: jest.fn().mockResolvedValue({ id: 'o1' }) };
    const inventory = {
      reserve: jest.fn().mockResolvedValue({}),
      release: jest.fn().mockResolvedValue({}),
      releaseUpTo: jest.fn().mockResolvedValue(undefined),
    };

    const prisma = {
      salOrder: {
        findMany: jest.fn().mockResolvedValue([order]),
        findFirst: jest.fn().mockResolvedValue(order),
        findFirstOrThrow: jest.fn().mockResolvedValue(order),
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      salOrderLine: {
        deleteMany: jest.fn(),
        createMany: jest.fn(),
      },
      setValue: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      cusCustomer: {
        findFirst: jest.fn().mockResolvedValue(customer),
        findMany: jest.fn().mockResolvedValue([customer]),
      },
      invWarehouse: {
        findFirst: jest.fn().mockResolvedValue(warehouse),
        findMany: jest.fn().mockResolvedValue([warehouse]),
      },
      prdProduct: {
        findMany: jest.fn().mockResolvedValue([product]),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          salOrder: {
            create: jest.fn().mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
              order = {
                ...order,
                id: orderId,
                number: (data.number as string) ?? order.number,
                status: SalOrderStatus.DRAFT,
                lines: [line],
              };
              return order;
            }),
            updateMany: jest.fn().mockImplementation(async ({ data }: { data: { status?: SalOrderStatus; stockShortage?: boolean } }) => {
              order = {
                ...order,
                ...(data.status ? { status: data.status } : {}),
                ...(data.stockShortage !== undefined ? { stockShortage: data.stockShortage } : {}),
                lines: order.lines,
              };
              return { count: 1 };
            }),
            findFirstOrThrow: jest.fn().mockImplementation(async () => order),
          },
          salOrderLine: {
            deleteMany: jest.fn(),
            createMany: jest.fn(),
          },
        };
        return fn(tx);
      }),
    };

    const service = new SalesService(
      prisma as never,
      outbox as never,
      inventory as never,
      {
        creditSnapshot: jest.fn().mockResolvedValue({
          customerId,
          creditLimit: null,
          outstandingBalance: '0.000',
          currency: 'TND',
        }),
      } as never,
      { create: jest.fn() } as never,
    );
    return { service, inventory, outbox, prisma, setOrder: (o: typeof order) => { order = o; } };
  }

  it('confirm reserves stock then marks CONFIRMED', async () => {
    const { service, inventory } = build();
    const result = await service.confirm(companyId, orderId);
    expect(inventory.reserve).toHaveBeenCalledWith(
      companyId,
      expect.objectContaining({
        productId,
        warehouseId,
        qty: 10,
        refType: 'sales.order',
        refId: orderId,
      }),
    );
    expect(result.status).toBe(SalOrderStatus.CONFIRMED);
  });

  it('confirm denied when party blocked', async () => {
    const { service, inventory } = build({ partyStatus: MdPartyStatus.BLOCKED });
    await expect(service.confirm(companyId, orderId)).rejects.toMatchObject({
      response: { code: SALES_ERROR_CODES.CUSTOMER_BLOCKED },
      status: HttpStatus.CONFLICT,
    });
    expect(inventory.reserve).not.toHaveBeenCalled();
  });

  it('confirm denied when customer.blocked', async () => {
    const { service, inventory } = build({ customerBlocked: true });
    await expect(service.confirm(companyId, orderId)).rejects.toMatchObject({
      response: { code: SALES_ERROR_CODES.CUSTOMER_BLOCKED },
      status: HttpStatus.CONFLICT,
    });
    expect(inventory.reserve).not.toHaveBeenCalled();
  });

  it('confirm denied when credit enforce on and exposure exceeds limit', async () => {
    const finance = {
      creditSnapshot: jest.fn().mockResolvedValue({
        customerId,
        creditLimit: '40.000',
        outstandingBalance: '10.000',
        currency: 'TND',
      }),
    };
    const { inventory, outbox, prisma } = build();
    const service = new SalesService(
      prisma as never,
      outbox as never,
      inventory as never,
      finance as never,
      { create: jest.fn() } as never,
    );
    prisma.setValue.findFirst = jest.fn().mockResolvedValue({
      valueJson: true,
    });

    await expect(service.confirm(companyId, orderId)).rejects.toMatchObject({
      response: { code: SALES_ERROR_CODES.CREDIT_DENIED },
      status: HttpStatus.CONFLICT,
    });
    expect(inventory.reserve).not.toHaveBeenCalled();
    expect(finance.creditSnapshot).toHaveBeenCalled();
  });

  it('confirm tolerates stock shortage and flags it (D333)', async () => {
    const { service, inventory, prisma } = build();
    inventory.reserve.mockReset();
    inventory.reserve.mockRejectedValue(new Error('no stock'));

    const dto = await service.confirm(companyId, orderId);

    expect(dto.status).toBe(SalOrderStatus.CONFIRMED);
    expect(dto.stockShortage).toBe(true);
    expect(inventory.reserve).toHaveBeenCalled();
  });

  it('list accepts optional customerId filter', async () => {
    const { service, prisma } = build();
    prisma.salOrder.findMany.mockResolvedValue([]);

    await service.list(companyId, { customerId, q: 'SO' });

    expect(prisma.salOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId,
          customerId,
          deletedAt: null,
        }),
      }),
    );
  });

  it('list accepts optional status filter (D223)', async () => {
    const { service, prisma } = build();
    prisma.salOrder.findMany.mockResolvedValue([]);

    await service.list(companyId, { status: 'DRAFT' });

    expect(prisma.salOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId,
          status: SalOrderStatus.DRAFT,
          deletedAt: null,
        }),
      }),
    );
  });

  it('list exposes fulfillmentStatus from deliveredQty', async () => {
    const { service, prisma } = build({
      status: SalOrderStatus.CONFIRMED,
    });
    const line = {
      id: '66666666-6666-6666-6666-666666666666',
      companyId,
      orderId,
      lineNo: 1,
      productId,
      qty: new Prisma.Decimal(10),
      unitPrice: new Prisma.Decimal(5),
      discountPct: new Prisma.Decimal(0),
      lineTotal: new Prisma.Decimal(50),
      deliveredQty: new Prisma.Decimal(4),
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
    };
    prisma.salOrder.findMany.mockResolvedValue([
      {
        id: orderId,
        companyId,
        number: 'SO-2026-0001',
        customerId,
        warehouseId,
        status: SalOrderStatus.CONFIRMED,
        requestedDate: null,
        currency: 'TND',
        notes: null,
        preferredDriver: null,
        amountTotal: new Prisma.Decimal(50),
        version: 0,
        confirmedAt: new Date(),
        cancelledAt: null,
        createdAt: new Date(),
        updatedAt: new Date(),
        deletedAt: null,
        lines: [line],
      },
    ]);

    const res = await service.list(companyId, {});
    expect(res.items[0]?.fulfillmentStatus).toBe('PARTIAL');
    expect(res.items[0]?.lines[0]?.deliveredQty).toBe('4');
    expect(res.items[0]?.lines[0]?.remainingQty).toBe('6');
  });

describe("SalesService preparationQueue (D334)", () => {
  const companyId = "11111111-1111-1111-1111-111111111111";
  const customerId = "22222222-2222-2222-2222-222222222222";

  function buildQueue() {
    const order = {
      id: "55555555-5555-5555-5555-555555555555",
      number: "SO-2026-0001",
      companyId,
      customerId,
      status: "CONFIRMED",
      requestedDate: new Date("2026-10-20T00:00:00.000Z"),
      preferredDriver: "Karim",
      stockShortage: false,
      amountTotal: new Prisma.Decimal(50),
      deletedAt: null,
      lines: [
        {
          id: "66666666-6666-6666-6666-666666666666",
          lineNo: 1,
          productId: "44444444-4444-4444-4444-444444444444",
          qty: new Prisma.Decimal(10),
          deliveredQty: null,
        },
      ],
      preferredDriverEmp: { id: "99999999-9999-9999-9999-999999999999", displayName: "Karim" },
    };
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const prisma: any = {
      salOrder: { findMany: jest.fn().mockResolvedValue([order]) },
      finInvoice: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: "inv-1",
            number: "INV-2026-0001",
            status: "DRAFT",
            salesOrderId: "55555555-5555-5555-5555-555555555555",
          },
        ]),
      },
      cusCustomer: {
        findMany: jest.fn().mockResolvedValue([
          { id: customerId, code: "C-ATLAS", party: { legalName: "Atlas" } },
        ]),
      },
    };
    const service = new SalesService(
      prisma as never,
      { enqueue: jest.fn() } as never,
      { reserve: jest.fn(), release: jest.fn(), releaseUpTo: jest.fn() } as never,
      { isEnabled: jest.fn().mockResolvedValue(true) } as never,
      { evaluate: jest.fn().mockResolvedValue(true) } as never,
    );
    return { service };
  }

  it("lists confirmed orders with customer, driver and auto-draft invoice", async () => {
    const { service } = buildQueue();
    const queue = await service.preparationQueue(companyId);
    expect(queue.orders).toHaveLength(1);
    const row = queue.orders[0];
    expect(row.number).toBe("SO-2026-0001");
    expect(row.customerName).toBe("Atlas");
    expect(row.driverLabel).toBe("Karim");
    expect(row.invoice?.status).toBe("DRAFT");
    expect(row.lineCount).toBe(1);
  });
});});
