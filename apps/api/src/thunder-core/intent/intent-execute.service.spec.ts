import { BadRequestException } from '@nestjs/common';
import { IntentExecuteService } from './intent-execute.service';
import type { IntentPrepareResult } from './intent-prepare.service';

const context = {
  companyId: 'company-1',
  siteId: 'site-1',
  userId: 'user-1',
};

function prepared(
  actionId: string,
  parsed: Record<string, unknown>,
  extras: Record<string, unknown> = {},
): IntentPrepareResult {
  return {
    correlationId: 'corr-1',
    source: 'thunder',
    parsed,
    entities: [],
    ambiguous: false,
    notices: [],
    openWorkflow: null,
    suggestions: [
      {
        id: `${actionId}-entity-1-product-1`,
        actionId,
        icon: 'x',
        title: 'Test',
        description: 'Test',
        route: '/test?source=authority_x',
        score: 100,
        prefill: { at: '2026-10-22' },
        entity: {
          id: 'entity-1',
          kind: 'supplier',
          label: 'Ahmed',
          code: 'S1',
          score: 100,
          source: 'api',
        },
        product: {
          id: 'product-1',
          sku: 'P1',
          name: 'Lait',
          uom: 'L',
          price: null,
        },
        requirements: [],
        amount: null,
        currency: null,
        ...extras,
      },
    ],
  } as unknown as IntentPrepareResult;
}

function setup(result: IntentPrepareResult) {
  const prepare = { prepare: jest.fn().mockResolvedValue(result) };
  const permissions = {
    evaluateMany: jest.fn((_user, keys: string[]) => {
      const map = new Map<string, boolean>();
      for (const key of keys) map.set(key, true);
      return Promise.resolve(map);
    }),
  };
  const modules = { isEnabled: jest.fn().mockResolvedValue(true) };
  const prisma = {
    procPoLine: { findFirst: jest.fn().mockResolvedValue(null) },
  };
  const procurement = {
    createPo: jest.fn(),
    transitionPo: jest.fn(),
    sendPo: jest.fn(),
    createReceipt: jest.fn(),
    postReceipt: jest.fn(),
    getPo: jest.fn(),
  };
  const fleet = { createVehicleLog: jest.fn() };
  const sales = { create: jest.fn(), confirm: jest.fn() };
  const apPayments = { create: jest.fn() };
  const payments = { create: jest.fn(), confirm: jest.fn() };
  const hrAdvances = {
    create: jest.fn(),
    approve: jest.fn(),
    disburse: jest.fn(),
  };
  const service = new IntentExecuteService(
    prisma as never,
    prepare as never,
    permissions as never,
    modules as never,
    apPayments as never,
    payments as never,
    fleet as never,
    hrAdvances as never,
    procurement as never,
    sales as never,
  );
  return { service, procurement, fleet, sales, prisma };
}

describe('IntentExecuteService audit guards', () => {
  it('rejects a fuel fill whose quantity is not in litres', async () => {
    const result = prepared(
      'fuel_fill',
      {
        raw: 'plein 50 kg gasoil 120 dt',
        operation: 'fuel_fill',
        quantity: '50',
        uom: 'kg',
        amount: 120,
        amountDecimal: '120',
        issues: [],
      },
      {
        route: '/fleet?source=authority_x',
        entity: {
          id: 'vehicle-1',
          kind: 'vehicle',
          label: '123 TUN 4567',
          code: 'VH-1',
          score: 100,
          source: 'api',
        },
      },
    );
    const { service, fleet } = setup(result);
    await expect(
      service.execute(context, {
        raw: 'plein 50 kg gasoil 120 dt',
        suggestionId: `${'fuel_fill'}-entity-1-product-1`,
        confirmed: true,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(fleet.createVehicleLog).not.toHaveBeenCalled();
  });

  it('does not execute a purchase when no positive tariff can be resolved', async () => {
    const result = prepared(
      'purchase',
      {
        raw: 'achat 3 kg lait Ahmed',
        operation: 'purchase',
        quantity: '3',
        uom: 'kg',
        amount: null,
        amountDecimal: null,
        issues: [],
      },
      {
        route: '/procurement?source=authority_x',
        entity: {
          id: 'supplier-1',
          kind: 'supplier',
          label: 'Ahmed',
          code: 'S1',
          score: 100,
          source: 'api',
        },
        product: {
          id: 'product-1',
          sku: 'P1',
          name: 'Lait',
          uom: 'kg',
          price: null,
        },
      },
    );
    const { service, procurement, prisma } = setup(result);
    const outcome = await service.execute(context, {
      raw: 'achat 3 kg lait Ahmed',
      suggestionId: 'purchase-entity-1-product-1',
      confirmed: true,
    });
    expect(prisma.procPoLine.findFirst).toHaveBeenCalled();
    expect(outcome.status).toBe('unsupported');
    expect(outcome.message).toContain('Aucun tarif');
    expect(procurement.createPo).not.toHaveBeenCalled();
  });

  it('does not execute a sale when no positive tariff can be resolved', async () => {
    const result = prepared(
      'sale',
      {
        raw: 'vente 3 kg lait Ahmed',
        operation: 'sale',
        quantity: '3',
        uom: 'kg',
        amount: null,
        amountDecimal: null,
        issues: [],
      },
      {
        route: '/sales?source=authority_x',
        entity: {
          id: 'customer-1',
          kind: 'customer',
          label: 'Ahmed',
          code: 'C1',
          score: 100,
          source: 'api',
        },
        product: {
          id: 'product-1',
          sku: 'P1',
          name: 'Lait',
          uom: 'kg',
          price: null,
        },
      },
    );
    const { service, sales } = setup(result);
    const outcome = await service.execute(context, {
      raw: 'vente 3 kg lait Ahmed',
      suggestionId: 'sale-entity-1-product-1',
      confirmed: true,
    });
    expect(outcome.status).toBe('unsupported');
    expect(sales.create).not.toHaveBeenCalled();
  });
});
