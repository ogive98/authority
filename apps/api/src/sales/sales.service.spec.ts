import { HttpStatus } from '@nestjs/common';
import {
  CusCustomerStatus,
  MdPartyStatus,
  Prisma,
  SalOrderStatus,
} from '@prisma/client';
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
    cycle?: {
      fulfilledAt?: Date | null;
      invoicedAt?: Date | null;
      accountedAt?: Date | null;
    };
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
      fulfilledAt: opts?.cycle?.fulfilledAt ?? null,
      invoicedAt: opts?.cycle?.invoicedAt ?? null,
      accountedAt: opts?.cycle?.accountedAt ?? null,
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
      finInvoice: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      hrEmployee: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn().mockResolvedValue(null),
      },
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) => {
        const tx = {
          salOrder: {
            create: jest
              .fn()
              .mockImplementation(
                async ({ data }: { data: Record<string, unknown> }) => {
                  order = {
                    ...order,
                    id: orderId,
                    number: (data.number as string) ?? order.number,
                    status: SalOrderStatus.DRAFT,
                    lines: [line],
                  };
                  return order;
                },
              ),
            updateMany: jest
              .fn()
              .mockImplementation(
                async ({
                  data,
                }: {
                  data: { status?: SalOrderStatus; stockShortage?: boolean };
                }) => {
                  order = {
                    ...order,
                    ...(data.status ? { status: data.status } : {}),
                    ...(data.stockShortage !== undefined
                      ? { stockShortage: data.stockShortage }
                      : {}),
                    lines: order.lines,
                  };
                  return { count: 1 };
                },
              ),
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
    return {
      service,
      inventory,
      outbox,
      prisma,
      setOrder: (o: typeof order) => {
        order = o;
      },
    };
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
    const { service, inventory } = build({
      partyStatus: MdPartyStatus.BLOCKED,
    });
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
    const { service, inventory } = build();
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

  it('list filtre sur la date demandée et le livreur (D342)', async () => {
    const { service, prisma } = build();
    prisma.salOrder.findMany.mockResolvedValue([]);
    prisma.hrEmployee.findFirst.mockResolvedValue({ displayName: 'Karim' });
    const driverId = '77777777-7777-7777-7777-777777777777';

    await service.list(companyId, { date: '2026-10-24', driverId });

    const args = prisma.salOrder.findMany.mock.calls[0][0] as {
      where: { AND: Array<Record<string, unknown>> };
    };
    expect(args.where.AND).toEqual(
      expect.arrayContaining([
        {
          requestedDate: {
            gte: new Date('2026-10-24T00:00:00.000Z'),
            lt: new Date('2026-10-25T00:00:00.000Z'),
          },
        },
        {
          OR: [
            { preferredDriverId: driverId },
            {
              preferredDriver: {
                equals: 'Karim',
                mode: 'insensitive',
              },
            },
          ],
        },
      ]),
    );
  });

  it('list filtre uniquement les clients bloqués (D342)', async () => {
    const { service, prisma } = build();
    prisma.salOrder.findMany.mockResolvedValue([]);
    prisma.cusCustomer.findMany.mockResolvedValue([{ id: customerId }]);

    await service.list(companyId, { blocked: true });

    const args = prisma.salOrder.findMany.mock.calls[0][0] as {
      where: { AND: Array<Record<string, unknown>> };
    };
    expect(args.where.AND).toEqual(
      expect.arrayContaining([{ customerId: { in: [customerId] } }]),
    );
  });

  it('list cumule les étapes du cycle (D343)', async () => {
    const { service, prisma } = build();
    prisma.salOrder.findMany.mockResolvedValue([]);

    await service.list(companyId, {
      stages: ['pending,treated,invoiced,accounted'],
    });

    const args = prisma.salOrder.findMany.mock.calls[0][0] as {
      where: { AND: Array<Record<string, unknown>> };
    };
    expect(args.where.AND).toEqual(
      expect.arrayContaining([
        { status: SalOrderStatus.CONFIRMED },
        { invoicedAt: null },
        { fulfilledAt: { not: null } },
        { invoicedAt: { not: null } },
        { accountedAt: { not: null } },
      ]),
    );
  });

  it('list expose les horodatages du cycle (D343)', async () => {
    const { service } = build({
      status: SalOrderStatus.CONFIRMED,
      cycle: {
        fulfilledAt: new Date('2026-10-24T08:30:00.000Z'),
        invoicedAt: new Date('2026-10-24T09:00:00.000Z'),
        accountedAt: new Date('2026-10-24T09:15:00.000Z'),
      },
    });

    const res = await service.list(companyId, {});

    expect(res.items[0]).toMatchObject({
      fulfilledAt: '2026-10-24T08:30:00.000Z',
      invoicedAt: '2026-10-24T09:00:00.000Z',
      accountedAt: '2026-10-24T09:15:00.000Z',
    });
  });

  it('list expose la facture liée à la commande (D342)', async () => {
    const { service, prisma } = build({ status: SalOrderStatus.CONFIRMED });
    prisma.finInvoice.findMany.mockResolvedValue([
      {
        id: '88888888-8888-8888-8888-888888888888',
        number: 'INV-2026-0007',
        status: 'DRAFT',
        salesOrderId: orderId,
      },
    ]);

    const res = await service.list(companyId, {});

    expect(res.items[0]?.invoice).toEqual({
      id: '88888888-8888-8888-8888-888888888888',
      number: 'INV-2026-0007',
      status: 'DRAFT',
    });
    expect(res.items[0]?.customerBlocked).toBe(false);
  });

  it('list signale un client bloqué (D342)', async () => {
    const { service } = build({ customerBlocked: true });

    const res = await service.list(companyId, {});

    expect(res.items[0]?.customerBlocked).toBe(true);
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

  it("refuse l'annulation d'une commande déjà livrée (D336)", async () => {
    const { service, prisma, inventory } = build({
      status: SalOrderStatus.CONFIRMED,
    });
    prisma.salOrder.findFirst.mockResolvedValue({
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
      lines: [
        {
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
        },
      ],
    });

    await expect(service.cancel(companyId, orderId)).rejects.toMatchObject({
      code: SALES_ERROR_CODES.INVALID_STATUS,
    });
    expect(inventory.releaseUpTo).not.toHaveBeenCalled();
  });

  it('annule une commande confirmée sans quantité livrée (D336)', async () => {
    const { service, inventory, outbox } = build({
      status: SalOrderStatus.CONFIRMED,
    });

    const dto = await service.cancel(companyId, orderId);

    expect(dto.status).toBe('CANCELLED');
    expect(inventory.releaseUpTo).toHaveBeenCalled();
    expect(outbox.enqueue).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({
        eventType: 'sales.order.cancelled.v1',
        payloadJson: expect.objectContaining({ orderId }),
      }),
    );
  });

  describe('SalesService preparationQueue (D334)', () => {
    const companyId = '11111111-1111-1111-1111-111111111111';
    const customerId = '22222222-2222-2222-2222-222222222222';

    function buildQueue() {
      const order = {
        id: '55555555-5555-5555-5555-555555555555',
        number: 'SO-2026-0001',
        companyId,
        customerId,
        status: 'CONFIRMED',
        requestedDate: new Date('2026-10-20T00:00:00.000Z'),
        preferredDriver: 'Karim',
        stockShortage: false,
        amountTotal: new Prisma.Decimal(50),
        deletedAt: null,
        lines: [
          {
            id: '66666666-6666-6666-6666-666666666666',
            lineNo: 1,
            productId: '44444444-4444-4444-4444-444444444444',
            qty: new Prisma.Decimal(10),
            deliveredQty: null,
          },
        ],
        preferredDriverEmp: {
          id: '99999999-9999-9999-9999-999999999999',
          displayName: 'Karim',
        },
      };

      const prisma: any = {
        salOrder: { findMany: jest.fn().mockResolvedValue([order]) },
        finInvoice: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: 'inv-1',
              number: 'INV-2026-0001',
              status: 'DRAFT',
              salesOrderId: '55555555-5555-5555-5555-555555555555',
            },
          ]),
        },
        cusCustomer: {
          findMany: jest.fn().mockResolvedValue([
            {
              id: customerId,
              code: 'C-ATLAS',
              party: { legalName: 'Atlas' },
            },
          ]),
        },
      };
      const service = new SalesService(
        prisma as never,
        { enqueue: jest.fn() } as never,
        {
          reserve: jest.fn(),
          release: jest.fn(),
          releaseUpTo: jest.fn(),
        } as never,
        { isEnabled: jest.fn().mockResolvedValue(true) } as never,
        { evaluate: jest.fn().mockResolvedValue(true) } as never,
      );
      return { service };
    }

    it('lists confirmed orders with customer, driver and auto-draft invoice', async () => {
      const { service } = buildQueue();
      const queue = await service.preparationQueue(companyId);
      expect(queue.orders).toHaveLength(1);
      const row = queue.orders[0];
      expect(row.number).toBe('SO-2026-0001');
      expect(row.customerName).toBe('Atlas');
      expect(row.driverLabel).toBe('Karim');
      expect(row.invoice?.status).toBe('DRAFT');
      expect(row.lineCount).toBe(1);
    });
  });
});

describe('SalesService preparationSheet (D336)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const warehouseId = '33333333-3333-3333-3333-333333333333';
  const driverA = 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa';
  const driverB = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb';
  const customerAtlas = '22222222-2222-2222-2222-222222222222';
  const customerSfax = '22222222-2222-2222-2222-222222222223';
  const productKg = '44444444-4444-4444-4444-444444444444';
  const productUnit = '44444444-4444-4444-4444-444444444445';

  function sheetLine(
    orderId: string,
    lineNo: number,
    productId: string,
    qty: number,
    unitPrice: number,
    delivered: number | null,
  ) {
    return {
      id: `${orderId}-l${lineNo}`,
      orderId,
      lineNo,
      productId,
      qty: new Prisma.Decimal(qty),
      unitPrice: new Prisma.Decimal(unitPrice),
      discountPct: new Prisma.Decimal(0),
      lineTotal: new Prisma.Decimal(qty * unitPrice),
      deliveredQty: delivered == null ? null : new Prisma.Decimal(delivered),
    };
  }

  function sheetOrder(opts: {
    id: string;
    number: string;
    customerId: string;
    driverId: string | null;
    driverName: string | null;
    amountTotal: number;
    currency?: string;
    lines: ReturnType<typeof sheetLine>[];
  }) {
    return {
      id: opts.id,
      companyId,
      number: opts.number,
      customerId: opts.customerId,
      warehouseId,
      status: SalOrderStatus.CONFIRMED,
      requestedDate: new Date('2026-10-22T00:00:00.000Z'),
      currency: opts.currency ?? 'TND',
      notes: null,
      preferredDriver: opts.driverName,
      preferredDriverId: opts.driverId,
      preferredDriverEmp: opts.driverId
        ? { id: opts.driverId, displayName: opts.driverName }
        : null,
      stockShortage: false,
      version: 1,
      amountTotal: new Prisma.Decimal(opts.amountTotal),
      deletedAt: null,
      lines: opts.lines,
    };
  }

  function buildSheet() {
    const orders = [
      sheetOrder({
        id: 'o1',
        number: 'SO-2026-0001',
        customerId: customerAtlas,
        driverId: driverA,
        driverName: 'Karim',
        amountTotal: 58,
        lines: [
          sheetLine('o1', 1, productKg, 10, 5, null),
          sheetLine('o1', 2, productUnit, 4, 2, null),
        ],
      }),
      sheetOrder({
        id: 'o2',
        number: 'SO-2026-0002',
        customerId: customerSfax,
        driverId: driverA,
        driverName: 'Karim',
        amountTotal: 30,
        lines: [sheetLine('o2', 1, productKg, 6, 5, 2)],
      }),
      sheetOrder({
        id: 'o3',
        number: 'SO-2026-0003',
        customerId: customerAtlas,
        driverId: driverB,
        driverName: 'Sami',
        amountTotal: 6,
        lines: [sheetLine('o3', 1, productUnit, 3, 2, null)],
      }),
    ];

    const prisma: any = {
      salOrder: { findMany: jest.fn().mockResolvedValue(orders) },
      hrEmployee: {
        findFirst: jest.fn().mockResolvedValue({ displayName: 'Sami' }),
      },
      prdProduct: {
        findMany: jest.fn().mockResolvedValue([
          { id: productKg, sku: 'BRIE', name: 'Brie', uom: 'kg' },
          { id: productUnit, sku: 'BARQ12', name: 'Barquette 12', uom: 'U' },
        ]),
      },
      cusCustomer: {
        findMany: jest.fn().mockResolvedValue([
          { id: customerAtlas, code: 'C-ATLAS', party: { legalName: 'Atlas' } },
          {
            id: customerSfax,
            code: 'C-SFAX',
            party: { legalName: 'Sfax Distribution' },
          },
        ]),
      },
      invBalance: {
        findMany: jest.fn().mockResolvedValue([
          {
            warehouseId,
            productId: productKg,
            onHand: new Prisma.Decimal(40),
            reserved: new Prisma.Decimal(10),
          },
        ]),
      },
    };
    const service = new SalesService(
      prisma as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    return { service, prisma };
  }

  it('agrège par livreur puis par client, avec sous-totaux et total général', async () => {
    const { service } = buildSheet();

    const sheet = await service.preparationSheet(companyId, {
      date: '2026-10-22',
    });

    expect(sheet.date).toBe('2026-10-22');
    expect(sheet.drivers).toHaveLength(2);

    const karim = sheet.drivers[0];
    expect(karim?.driverId).toBe(driverA);
    expect(karim?.driverLabel).toBe('Karim');
    expect(karim?.orders).toHaveLength(2);
    expect(karim?.clients.map((c) => c.customerCode)).toEqual([
      'C-ATLAS',
      'C-SFAX',
    ]);

    const atlas = karim?.clients[0];
    expect(atlas?.orderIds).toEqual(['o1']);
    expect(atlas?.totals.orderCount).toBe(1);
    expect(atlas?.totals.lineCount).toBe(2);
    expect(atlas?.totals.qtyByUom).toEqual([
      { uom: 'kg', ordered: '10', remaining: '10' },
      { uom: 'U', ordered: '4', remaining: '4' },
    ]);
    expect(atlas?.totals.amounts).toEqual([{ currency: 'TND', total: '58' }]);

    expect(karim?.clients[1]?.totals.qtyByUom).toEqual([
      { uom: 'kg', ordered: '6', remaining: '4' },
    ]);

    expect(karim?.totals.orderCount).toBe(2);
    expect(karim?.totals.lineCount).toBe(3);
    expect(karim?.totals.qtyByUom).toEqual([
      { uom: 'kg', ordered: '16', remaining: '14' },
      { uom: 'U', ordered: '4', remaining: '4' },
    ]);
    expect(karim?.totals.amounts).toEqual([{ currency: 'TND', total: '88' }]);

    expect(sheet.totals.orderCount).toBe(3);
    expect(sheet.totals.amounts).toEqual([{ currency: 'TND', total: '94' }]);
  });

  it('expose le stock disponible par ligne de la feuille', async () => {
    const { service } = buildSheet();

    const sheet = await service.preparationSheet(companyId);

    const brie = sheet.drivers[0]?.orders[0]?.lines[0];
    expect(brie?.sku).toBe('BRIE');
    expect(brie?.availableQty).toBe('30');
    expect(sheet.drivers[0]?.orders[0]?.lines[1]?.availableQty).toBe('0');
  });

  it('filtre la feuille sur le livreur assigné, id ou texte libre', async () => {
    const { service, prisma } = buildSheet();

    await service.preparationSheet(companyId, { driverId: driverB });

    expect(prisma.hrEmployee.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: driverB, companyId, deletedAt: null },
      }),
    );
    expect(prisma.salOrder.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          companyId,
          status: SalOrderStatus.CONFIRMED,
          OR: [{ preferredDriverId: driverB }, { preferredDriver: 'Sami' }],
        }),
      }),
    );
  });

  it("n'applique aucun filtre livreur quand driverId est vide", async () => {
    const { service, prisma } = buildSheet();

    await service.preparationSheet(companyId, { driverId: '   ' });

    const args = prisma.salOrder.findMany.mock.calls[0][0] as {
      where: Record<string, unknown>;
    };
    expect(args.where.preferredDriverId).toBeUndefined();
    expect(args.where.OR).toBeUndefined();
    expect(prisma.hrEmployee.findFirst).not.toHaveBeenCalled();
  });

  it('groupe les commandes sans livreur et isole les devises', async () => {
    const { service, prisma } = buildSheet();
    prisma.salOrder.findMany.mockResolvedValue([
      sheetOrder({
        id: 'o4',
        number: 'SO-2026-0004',
        customerId: customerAtlas,
        driverId: null,
        driverName: null,
        amountTotal: 12,
        currency: 'EUR',
        lines: [sheetLine('o4', 1, productUnit, 6, 2, null)],
      }),
    ]);

    const sheet = await service.preparationSheet(companyId);

    expect(sheet.drivers).toHaveLength(1);
    expect(sheet.drivers[0]?.driverId).toBeNull();
    expect(sheet.drivers[0]?.driverLabel).toBe('Sans livreur');
    expect(sheet.drivers[0]?.clients[0]?.customerName).toBe('Atlas');
    expect(sheet.totals.amounts).toEqual([{ currency: 'EUR', total: '12' }]);
  });
});
