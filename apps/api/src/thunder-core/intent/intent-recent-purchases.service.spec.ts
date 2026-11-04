import { Prisma } from '@prisma/client';
import type { ModuleRegistryService } from '../../modules-registry/module-registry.service';
import { PERMISSION_KEYS } from '../../permissions/permission.constants';
import type { PermissionService } from '../../permissions/permission.service';
import type { PrismaService } from '../../prisma/prisma.service';
import { IntentRecentPurchasesService } from './intent-recent-purchases.service';

jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../../permissions/permission.service', () => ({
  PermissionService: class {},
}));
jest.mock('../../modules-registry/module-registry.service', () => ({
  ModuleRegistryService: class {},
}));

const COMPANY = '00000000-0000-4000-8000-000000000001';
const SITE = '00000000-0000-4000-8000-000000000002';
const USER = '00000000-0000-4000-8000-000000000003';
const SUPPLIER_ID = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const PO_ID = '99999999-9999-4999-8999-999999999999';
const PRODUCT_ID = 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee';
const OTHER_PRODUCT_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddd01';

const SUPPLIER = {
  id: SUPPLIER_ID,
  code: 'SUP-A',
  party: { legalName: 'Ahmed' },
};
const PRODUCT = {
  id: PRODUCT_ID,
  sku: 'LAIT',
  name: 'Lait',
  uom: 'L',
};
const OTHER_PRODUCT = {
  id: OTHER_PRODUCT_ID,
  sku: 'PLAST',
  name: 'Plastique',
  uom: 'kg',
};
const PO = {
  id: PO_ID,
  number: 'PO-1',
  supplierId: SUPPLIER_ID,
  currency: 'TND',
};
const line = (
  id: string,
  productId: string,
  qty: string,
  unitPrice: string,
) => ({
  id,
  productId,
  qty: new Prisma.Decimal(qty),
  unitPrice: new Prisma.Decimal(unitPrice),
});

function setup(
  options: { denied?: string[]; disabled?: string[] } = {},
) {
  const mutation = jest.fn(() => {
    throw new Error('Recent purchases must be read-only');
  });
  const db = {
    procReceipt: {
      findMany: jest.fn().mockResolvedValue([]),
      create: mutation,
      update: mutation,
      updateMany: mutation,
      delete: mutation,
      deleteMany: mutation,
    },
    procPo: { findMany: jest.fn().mockResolvedValue([]) },
    prdProduct: { findMany: jest.fn().mockResolvedValue([]) },
    supSupplier: { findMany: jest.fn().mockResolvedValue([]) },
    $transaction: mutation,
  };
  const permissions = {
    evaluate: jest
      .fn<
        ReturnType<PermissionService['evaluate']>,
        Parameters<PermissionService['evaluate']>
      >()
      .mockImplementation(
        async (_user, permission) => !options.denied?.includes(permission),
      ),
  };
  const modules = {
    isEnabled: jest
      .fn<
        ReturnType<ModuleRegistryService['isEnabled']>,
        Parameters<ModuleRegistryService['isEnabled']>
      >()
      .mockImplementation(
        async (_company, module) => !options.disabled?.includes(module),
      ),
  };
  const service = new IntentRecentPurchasesService(
    db as unknown as PrismaService,
    permissions as unknown as PermissionService,
    modules as unknown as ModuleRegistryService,
  );
  const run = (limit = 20, days = 180) =>
    service.list({
      companyId: COMPANY,
      siteId: SITE,
      userId: USER,
      limit,
      days,
    });
  return { db, permissions, modules, service, run, mutation };
}

describe('IntentRecentPurchasesService', () => {
  let h: ReturnType<typeof setup>;
  beforeEach(() => {
    h = setup();
  });
  afterEach(() => {
    expect(h.mutation).not.toHaveBeenCalled();
  });

  it.each([
    { denied: [PERMISSION_KEYS.procurementReceiptRead] },
    { disabled: ['procurement'] },
  ])(
    'returns an explicit restriction without reading purchases: %p',
    async (options) => {
      h = setup(options);
      await expect(h.run()).resolves.toEqual({
        purchases: [],
        restricted: true,
        truncated: false,
      });
      expect(h.db.procReceipt.findMany).not.toHaveBeenCalled();
      expect(h.db.procPo.findMany).not.toHaveBeenCalled();
    },
  );

  it('reads only posted same-company receipts since the requested window', async () => {
    h.db.procReceipt.findMany.mockResolvedValue([
      {
        id: 'receipt-2',
        number: 'BR-2',
        poId: PO_ID,
        postedAt: new Date('2026-10-20T10:00:00Z'),
        lines: [line('line-2', PRODUCT_ID, '100.000', '1.500')],
      },
      {
        id: 'receipt-1',
        number: 'BR-1',
        poId: PO_ID,
        postedAt: new Date('2026-10-10T10:00:00Z'),
        lines: [
          line('line-1', PRODUCT_ID, '50.000', '1.400'),
          line('line-3', OTHER_PRODUCT_ID, '10.000', '2.000'),
        ],
      },
    ]);
    h.db.procPo.findMany.mockResolvedValue([PO]);
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT, OTHER_PRODUCT]);
    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
    const result = await h.run();
    expect(h.db.procReceipt.findMany.mock.calls[0][0]).toMatchObject({
      where: expect.objectContaining({
        companyId: COMPANY,
        kind: 'RECEIPT',
        status: 'POSTED',
        deletedAt: null,
        postedAt: { gte: expect.any(Date) },
      }),
      orderBy: [{ postedAt: 'desc' }, { createdAt: 'desc' }],
    });
    expect(h.db.procPo.findMany.mock.calls[0][0].where).toMatchObject({
      companyId: COMPANY,
      id: { in: [PO_ID] },
      deletedAt: null,
    });
    expect(result.restricted).toBe(false);
    expect(result.truncated).toBe(false);
    expect(result.purchases).toEqual([
      {
        id: 'line-2',
        supplier: { id: SUPPLIER_ID, code: 'SUP-A', label: 'Ahmed' },
        product: PRODUCT,
        quantity: '100',
        unitPrice: '1.500',
        amount: '150.000',
        currency: 'TND',
        lastAt: '2026-10-20',
        receiptNumber: 'BR-2',
        poNumber: 'PO-1',
        occurrences: 2,
        raw: 'achat 100 litre Lait',
      },
      {
        id: 'line-3',
        supplier: { id: SUPPLIER_ID, code: 'SUP-A', label: 'Ahmed' },
        product: OTHER_PRODUCT,
        quantity: '10',
        unitPrice: '2.000',
        amount: '20.000',
        currency: 'TND',
        lastAt: '2026-10-10',
        receiptNumber: 'BR-1',
        poNumber: 'PO-1',
        occurrences: 1,
        raw: 'achat 10 kg Plastique',
      },
    ]);
  });

  it('skips lines whose PO, supplier or product is gone or inactive', async () => {
    h.db.procReceipt.findMany.mockResolvedValue([
      {
        id: 'receipt-1',
        number: 'BR-1',
        poId: PO_ID,
        postedAt: new Date('2026-10-10T10:00:00Z'),
        lines: [
          line('line-1', PRODUCT_ID, '5.000', '1.000'),
          line('line-2', 'missing-product', '1.000', '1.000'),
        ],
      },
      {
        id: 'receipt-2',
        number: 'BR-2',
        poId: 'missing-po',
        postedAt: new Date('2026-10-09T10:00:00Z'),
        lines: [line('line-3', PRODUCT_ID, '1.000', '1.000')],
      },
    ]);
    h.db.procPo.findMany.mockResolvedValue([PO]);
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
    h.db.supSupplier.findMany.mockResolvedValue([]);
    const noSupplier = await h.run();
    expect(noSupplier.purchases).toEqual([]);

    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
    const result = await h.run();
    expect(result.purchases.map((purchase) => purchase.id)).toEqual([
      'line-1',
    ]);
  });

  it('caps the list and reports truncation', async () => {
    h.db.procReceipt.findMany.mockResolvedValue([
      {
        id: 'receipt-1',
        number: 'BR-1',
        poId: PO_ID,
        postedAt: new Date('2026-10-10T10:00:00Z'),
        lines: [
          line('line-1', PRODUCT_ID, '1.000', '1.000'),
          line('line-2', OTHER_PRODUCT_ID, '1.000', '1.000'),
        ],
      },
    ]);
    h.db.procPo.findMany.mockResolvedValue([PO]);
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT, OTHER_PRODUCT]);
    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
    const result = await h.run(1);
    expect(result.purchases).toHaveLength(1);
    expect(result.truncated).toBe(true);
  });

  it('returns an empty unrestricted list when nothing was posted', async () => {
    await expect(h.run()).resolves.toEqual({
      purchases: [],
      restricted: false,
      truncated: false,
    });
    expect(h.db.procPo.findMany).not.toHaveBeenCalled();
    expect(h.db.prdProduct.findMany).not.toHaveBeenCalled();
    expect(h.db.supSupplier.findMany).not.toHaveBeenCalled();
  });
});
