import { HttpStatus } from '@nestjs/common';
import { CusCustomerStatus, MdPartyType, Prisma } from '@prisma/client';
import { CUSTOMERS_ERROR_CODES } from './customers.constants';
import { CustomersException } from './customers.exception';
import { CustomersService } from './customers.service';

describe('CustomersService', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';
  const customerId = '33333333-3333-3333-3333-333333333333';

  function build(opts?: { blocked?: boolean; version?: number }) {
    const party = {
      id: '22222222-2222-2222-2222-222222222222',
      companyId,
      type: MdPartyType.CUSTOMER,
      legalName: 'Fromagerie Atlas',
      taxId: null,
      defaultLang: null,
      status: 'ACTIVE',
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };

    const zone = {
      id: '44444444-4444-4444-4444-444444444444',
      companyId,
      code: 'SF-NORD',
      name: 'Zone Nord',
      active: true,
      version: 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
    };

    const customer = {
      id: customerId,
      companyId,
      partyId: party.id,
      code: 'C-001',
      nickname: null,
      salesRep: null,
      paymentTerms: null as string | null,
      invoicePrintSettings: null as Prisma.JsonValue,
      creditLimit: null as Prisma.Decimal | null,
      zoneId: zone.id as string | null,
      blocked: opts?.blocked ?? false,
      blockedAt: opts?.blocked ? new Date() : null,
      blockedReason: opts?.blocked ? 'Retard' : null,
      salubritaEmail: false,
      salubritaWhatsapp: false,
      salubritaPortal: true,
      enableCreditControl: false,
      alertBeforeCreditLimit: true,
      blockOnCreditLimit: false,
      allowExceptionalOverride: false,
      blockOnCriticalOverdue: false,
      notifyResponsible: false,
      creditStatus: 'NORMAL',
      fulfillmentDoc: 'DELIVERY_NOTE',
      status: CusCustomerStatus.ACTIVE,
      version: opts?.version ?? 0,
      createdAt: new Date(),
      updatedAt: new Date(),
      deletedAt: null,
      party,
      zone,
    };

    const financialWrite = jest.fn(() => {
      throw new Error('Print settings must not write financial data.');
    });
    const financialDelegates = {
      finInvoice: {
        create: financialWrite,
        update: financialWrite,
        updateMany: financialWrite,
      },
      finPayment: {
        create: financialWrite,
        update: financialWrite,
        updateMany: financialWrite,
      },
    };
    const tx = {
      ...financialDelegates,
      cusCustomer: {
        create: jest
          .fn<Promise<typeof customer>, [Prisma.CusCustomerCreateArgs]>()
          .mockResolvedValue(customer),
        updateMany: jest
          .fn<Promise<{ count: number }>, [Prisma.CusCustomerUpdateManyArgs]>()
          .mockResolvedValue({ count: 1 }),
      },
      cusContact: { createMany: jest.fn() },
      mdParty: { update: jest.fn() },
    };

    const prisma = {
      ...financialDelegates,
      cusCustomer: {
        findMany: jest.fn().mockResolvedValue([customer]),
        findFirst: jest.fn().mockResolvedValue(customer),
        create: jest.fn().mockResolvedValue(customer),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      cusContact: {
        findMany: jest.fn().mockResolvedValue([]),
        create: jest.fn(),
        createMany: jest.fn(),
        findFirst: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      cusCustomerPrice: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      prdProduct: {
        findFirst: jest.fn(),
        findMany: jest.fn().mockResolvedValue([]),
      },
      salOrderLine: {
        findMany: jest.fn().mockResolvedValue([]),
      },
      cusZone: {
        findMany: jest.fn().mockResolvedValue([zone]),
        findFirst: jest.fn().mockResolvedValue(zone),
        create: jest.fn().mockResolvedValue(zone),
      },
      cusAddress: {
        findMany: jest.fn().mockResolvedValue([]),
        findFirst: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      mdParty: {
        update: jest.fn(),
      },
      $transaction: jest.fn(
        async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
      ),
    };

    const masterData = {
      createParty: jest.fn().mockResolvedValue(party),
      requireParty: jest.fn().mockResolvedValue(party),
    };

    const outbox = {
      enqueue: jest.fn().mockResolvedValue({ id: 'outbox-1' }),
    };

    const service = new CustomersService(
      prisma as never,
      masterData as never,
      outbox as never,
    );
    return {
      service,
      prisma,
      tx,
      financialWrite,
      masterData,
      outbox,
      customer,
      party,
      zone,
    };
  }

  it('lists customers with party legalName', async () => {
    const { service } = build();
    const result = await service.list(companyId);
    expect(result.items).toHaveLength(1);
    expect(result.items[0].legalName).toBe('Fromagerie Atlas');
    expect(result.items[0].code).toBe('C-001');
    expect(result.items[0].zoneCode).toBe('SF-NORD');
    expect(result.items[0].blocked).toBe(false);
    expect(result.items[0].fulfillmentDoc).toBe('DELIVERY_NOTE');
  });

  it('creates customer with inline party', async () => {
    const { service, masterData, prisma, customer } = build();
    prisma.cusCustomer.findFirst.mockResolvedValue(customer);
    const created = await service.create(companyId, {
      code: 'C-001',
      legalName: 'Fromagerie Atlas',
    });
    expect(masterData.createParty).toHaveBeenCalled();
    expect(created.code).toBe('C-001');
  });

  describe('invoice print settings', () => {
    it('serializes only non-empty trimmed strings in list and get', async () => {
      const { service, customer } = build();
      customer.invoicePrintSettings = {
        bank: '  Banque client  ',
        transportFees: '  12,500 TND  ',
        packageCount: '   ',
        weightKg: 25,
        totalFees: null,
        creditLimit: '99999',
        vatRate: '20',
      };
      const expected = { bank: 'Banque client', transportFees: '12,500 TND' };
      expect(
        (await service.list(companyId)).items[0].invoicePrintSettings,
      ).toEqual(expected);
      expect(
        (await service.get(companyId, customerId)).invoicePrintSettings,
      ).toEqual(expected);
    });

    it('serializes SQL null as an empty object without defaults', async () => {
      const { service } = build();
      expect(
        (await service.get(companyId, customerId)).invoicePrintSettings,
      ).toEqual({});
    });

    it('creates normalized print settings without changing financial data', async () => {
      const baseline = build();
      const printed = build();
      const input = { code: 'C-001', legalName: 'Fromagerie Atlas' };
      const settings = {
        bank: '  Banque client  ',
        transportFees: '  Selon accord  ',
        totalFees: '',
        weightKg: null,
        vatRate: '20',
        creditLimit: '99999',
      };
      await baseline.service.create(companyId, input);
      await printed.service.create(companyId, {
        ...input,
        invoicePrintSettings: settings,
      });
      expect(printed.tx.cusCustomer.create).toHaveBeenCalledTimes(1);
      expect(printed.tx.cusCustomer.create.mock.calls[0][0]).toEqual({
        ...baseline.tx.cusCustomer.create.mock.calls[0][0],
        data: {
          ...baseline.tx.cusCustomer.create.mock.calls[0][0].data,
          invoicePrintSettings: {
            bank: 'Banque client',
            transportFees: 'Selon accord',
          },
        },
      });
      expect(printed.financialWrite).not.toHaveBeenCalled();
      expect(printed.prisma.cusCustomerPrice.create).not.toHaveBeenCalled();
      expect(printed.prisma.cusCustomerPrice.update).not.toHaveBeenCalled();
      expect(printed.outbox.enqueue.mock.calls[0][1]).toEqual(
        baseline.outbox.enqueue.mock.calls[0][1],
      );
    });

    it('creates explicit null as Prisma.DbNull and omits undefined', async () => {
      const cleared = build();
      await cleared.service.create(companyId, {
        code: 'C-001',
        legalName: 'Fromagerie Atlas',
        invoicePrintSettings: null,
      });
      expect(
        cleared.tx.cusCustomer.create.mock.calls[0][0].data
          .invoicePrintSettings,
      ).toBe(Prisma.DbNull);
      expect(cleared.financialWrite).not.toHaveBeenCalled();
      const omitted = build();
      await omitted.service.create(companyId, {
        code: 'C-001',
        legalName: 'Fromagerie Atlas',
        invoicePrintSettings: undefined,
      });
      expect(
        omitted.tx.cusCustomer.create.mock.calls[0][0].data,
      ).not.toHaveProperty('invoicePrintSettings');
      expect(omitted.financialWrite).not.toHaveBeenCalled();
    });

    it('updates only normalized print settings and version, never financial data', async () => {
      const { service, prisma, tx, outbox, customer, financialWrite } = build();
      const settings = {
        bank: '  Banque client  ',
        packagingContribution: '  Selon accord  ',
        transportFees: '  18,000  ',
        totalFees: '  25,000  ',
        transportBy: '  Client  ',
        productAppearance: '  Cartons  ',
        transportReason: '  Vente  ',
        packageCount: '  12  ',
        weightKg: '  45,5  ',
        transportMode: '  Route  ',
        amountTotal: '99999',
        creditLimit: '99999',
        vatRate: '20',
      };
      const normalized = {
        bank: 'Banque client',
        packagingContribution: 'Selon accord',
        transportFees: '18,000',
        totalFees: '25,000',
        transportBy: 'Client',
        productAppearance: 'Cartons',
        transportReason: 'Vente',
        packageCount: '12',
        weightKg: '45,5',
        transportMode: 'Route',
      };
      prisma.cusCustomer.findFirst
        .mockResolvedValueOnce(customer)
        .mockResolvedValue({
          ...customer,
          invoicePrintSettings: normalized,
          version: 1,
        });
      const result = await service.update(companyId, customerId, {
        invoicePrintSettings: settings,
        version: 0,
      });
      expect(tx.cusCustomer.updateMany).toHaveBeenCalledTimes(1);
      expect(tx.cusCustomer.updateMany).toHaveBeenCalledWith({
        where: { id: customerId, companyId, version: 0, deletedAt: null },
        data: { invoicePrintSettings: normalized, version: { increment: 1 } },
      });
      expect(result.invoicePrintSettings).toEqual(normalized);
      expect(result.creditLimit).toBe(customer.creditLimit);
      expect(result.creditStatus).toBe(customer.creditStatus);
      expect(result.version).toBe(1);
      expect(tx.mdParty.update).not.toHaveBeenCalled();
      expect(tx.cusCustomer.create).not.toHaveBeenCalled();
      expect(tx.cusContact.createMany).not.toHaveBeenCalled();
      expect(prisma.cusCustomer.update).not.toHaveBeenCalled();
      expect(prisma.cusCustomer.updateMany).not.toHaveBeenCalled();
      expect(prisma.cusCustomerPrice.create).not.toHaveBeenCalled();
      expect(prisma.cusCustomerPrice.update).not.toHaveBeenCalled();
      expect(financialWrite).not.toHaveBeenCalled();
      expect(outbox.enqueue).not.toHaveBeenCalled();
    });

    it('resets null to SQL NULL, not JSON null', async () => {
      const { service, prisma, tx, customer, financialWrite } = build();
      customer.invoicePrintSettings = { bank: 'Ancienne mention' };
      prisma.cusCustomer.findFirst
        .mockResolvedValueOnce(customer)
        .mockResolvedValue({
          ...customer,
          invoicePrintSettings: null,
          version: 1,
        });
      const result = await service.update(companyId, customerId, {
        invoicePrintSettings: null,
        version: 0,
      });
      expect(tx.cusCustomer.updateMany).toHaveBeenCalledWith({
        where: { id: customerId, companyId, version: 0, deletedAt: null },
        data: {
          invoicePrintSettings: Prisma.DbNull,
          version: { increment: 1 },
        },
      });
      expect(
        tx.cusCustomer.updateMany.mock.calls[0][0].data.invoicePrintSettings,
      ).toBe(Prisma.DbNull);
      expect(result.invoicePrintSettings).toEqual({});
      expect(financialWrite).not.toHaveBeenCalled();
    });

    it('preserves existing settings when undefined', async () => {
      const { service, tx, customer, financialWrite } = build();
      customer.invoicePrintSettings = { bank: 'À conserver' };
      const result = await service.update(companyId, customerId, {
        invoicePrintSettings: undefined,
        version: 0,
      });
      expect(tx.cusCustomer.updateMany).toHaveBeenCalledWith({
        where: { id: customerId, companyId, version: 0, deletedAt: null },
        data: { version: { increment: 1 } },
      });
      expect(result.invoicePrintSettings).toEqual({ bank: 'À conserver' });
      expect(financialWrite).not.toHaveBeenCalled();
    });

    it.each([{}, { bank: '  ', transportFees: '', weightKg: null }])(
      'replaces existing settings with an empty object for %j',
      async (settings) => {
        const { service, tx, customer, financialWrite } = build();
        customer.invoicePrintSettings = { bank: 'Ancienne mention' };
        await service.update(companyId, customerId, {
          invoicePrintSettings: settings,
          version: 0,
        });
        expect(tx.cusCustomer.updateMany).toHaveBeenCalledWith({
          where: { id: customerId, companyId, version: 0, deletedAt: null },
          data: { invoicePrintSettings: {}, version: { increment: 1 } },
        });
        expect(financialWrite).not.toHaveBeenCalled();
      },
    );

    it('rejects another company before any write', async () => {
      const { service, prisma, tx, customer, financialWrite } = build();
      const otherCompanyId = '55555555-5555-5555-5555-555555555555';
      prisma.cusCustomer.findFirst.mockImplementation(
        async (args: Prisma.CusCustomerFindFirstArgs) =>
          args.where?.companyId === companyId ? customer : null,
      );
      await expect(
        service.update(otherCompanyId, customerId, {
          invoicePrintSettings: { bank: 'Interdit' },
          version: 0,
        }),
      ).rejects.toMatchObject({
        code: CUSTOMERS_ERROR_CODES.NOT_FOUND,
        status: HttpStatus.NOT_FOUND,
      });
      expect(prisma.cusCustomer.findFirst).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: customerId, companyId: otherCompanyId, deletedAt: null },
        }),
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(tx.cusCustomer.updateMany).not.toHaveBeenCalled();
      expect(financialWrite).not.toHaveBeenCalled();
    });

    it('rejects a stale version before any write', async () => {
      const { service, prisma, tx, financialWrite } = build({ version: 3 });
      await expect(
        service.update(companyId, customerId, {
          invoicePrintSettings: { bank: 'Interdit' },
          version: 2,
        }),
      ).rejects.toMatchObject({
        code: CUSTOMERS_ERROR_CODES.VERSION_CONFLICT,
        status: HttpStatus.CONFLICT,
      });
      expect(prisma.$transaction).not.toHaveBeenCalled();
      expect(tx.cusCustomer.updateMany).not.toHaveBeenCalled();
      expect(financialWrite).not.toHaveBeenCalled();
    });

    it('rejects a concurrent version change using the scoped update guard', async () => {
      const { service, prisma, tx, outbox, financialWrite } = build();
      tx.cusCustomer.updateMany.mockResolvedValue({ count: 0 });
      await expect(
        service.update(companyId, customerId, {
          invoicePrintSettings: { bank: 'Interdit' },
          version: 0,
        }),
      ).rejects.toMatchObject({
        code: CUSTOMERS_ERROR_CODES.VERSION_CONFLICT,
        status: HttpStatus.CONFLICT,
      });
      expect(tx.cusCustomer.updateMany).toHaveBeenCalledWith({
        where: { id: customerId, companyId, version: 0, deletedAt: null },
        data: {
          invoicePrintSettings: { bank: 'Interdit' },
          version: { increment: 1 },
        },
      });
      expect(prisma.cusCustomer.findFirst).toHaveBeenCalledTimes(1);
      expect(outbox.enqueue).not.toHaveBeenCalled();
      expect(financialWrite).not.toHaveBeenCalled();
    });

    it('clears payment terms with null while preserving print settings', async () => {
      const { service, tx, customer, financialWrite } = build();
      customer.paymentTerms = '30 jours';
      customer.invoicePrintSettings = { bank: 'À conserver' };
      await service.update(companyId, customerId, {
        paymentTerms: null,
        version: 0,
      });
      expect(tx.cusCustomer.updateMany).toHaveBeenCalledWith({
        where: { id: customerId, companyId, version: 0, deletedAt: null },
        data: { paymentTerms: null, version: { increment: 1 } },
      });
      expect(financialWrite).not.toHaveBeenCalled();
    });
  });

  it('updates fulfillmentDoc', async () => {
    const { service, prisma } = build();
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    (prisma.$transaction as jest.Mock).mockImplementation(
      async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          cusCustomer: { create: jest.fn(), updateMany },
          cusContact: { createMany: jest.fn() },
          mdParty: { update: jest.fn() },
        }),
    );
    await service.update(companyId, customerId, {
      fulfillmentDoc: 'INVOICE',
      version: 0,
    });
    expect(updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ fulfillmentDoc: 'INVOICE' }),
      }),
    );
  });

  it('rejects update on version conflict', async () => {
    const { service } = build();
    await expect(
      service.update(companyId, customerId, {
        legalName: 'X',
        version: 9,
      }),
    ).rejects.toMatchObject({
      code: CUSTOMERS_ERROR_CODES.VERSION_CONFLICT,
      status: HttpStatus.CONFLICT,
    });
  });

  it('throws NOT_FOUND when customer missing', async () => {
    const { service, prisma } = build();
    prisma.cusCustomer.findFirst.mockResolvedValue(null);
    await expect(service.get(companyId, customerId)).rejects.toBeInstanceOf(
      CustomersException,
    );
  });

  it('lists zones', async () => {
    const { service } = build();
    const zones = await service.listZones(companyId);
    expect(zones).toHaveLength(1);
    expect(zones[0].code).toBe('SF-NORD');
  });

  it('sets credit limit', async () => {
    const { service, prisma, customer } = build();
    const after = {
      ...customer,
      creditLimit: new Prisma.Decimal('1500.000'),
      version: 1,
    };
    prisma.cusCustomer.findFirst
      .mockResolvedValueOnce(customer)
      .mockResolvedValueOnce(after);
    const result = await service.setCredit(companyId, customerId, {
      creditLimit: '1500.000',
      version: 0,
    });
    expect(prisma.cusCustomer.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          creditLimit: expect.any(Prisma.Decimal),
        }),
      }),
    );
    expect(result.creditLimit).toBe('1500');
  });

  it('blocks customer', async () => {
    const { service, prisma, customer } = build();
    const after = {
      ...customer,
      blocked: true,
      blockedAt: new Date(),
      blockedReason: 'Impayé',
      version: 1,
    };
    prisma.cusCustomer.findFirst
      .mockResolvedValueOnce(customer)
      .mockResolvedValueOnce(after);
    const result = await service.block(companyId, customerId, {
      reason: 'Impayé',
      version: 0,
    });
    expect(result.blocked).toBe(true);
    expect(result.blockedReason).toBe('Impayé');
  });

  it('rejects block when already blocked', async () => {
    const { service } = build({ blocked: true });
    await expect(
      service.block(companyId, customerId, { version: 0 }),
    ).rejects.toMatchObject({
      code: CUSTOMERS_ERROR_CODES.ALREADY_BLOCKED,
      status: HttpStatus.CONFLICT,
    });
  });

  it('unblocks customer', async () => {
    const { service, prisma, customer } = build({ blocked: true });
    const after = {
      ...customer,
      blocked: false,
      blockedAt: null,
      blockedReason: null,
      version: 1,
    };
    prisma.cusCustomer.findFirst
      .mockResolvedValueOnce(customer)
      .mockResolvedValueOnce(after);
    const result = await service.unblock(companyId, customerId, {
      version: 0,
    });
    expect(result.blocked).toBe(false);
  });

  it('rejects unblock when not blocked', async () => {
    const { service } = build({ blocked: false });
    await expect(
      service.unblock(companyId, customerId, { version: 0 }),
    ).rejects.toMatchObject({
      code: CUSTOMERS_ERROR_CODES.NOT_BLOCKED,
      status: HttpStatus.CONFLICT,
    });
  });
});
