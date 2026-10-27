import { Prisma } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { IntentCatalogueService } from './intent-catalogue.service';
import type { ResolvedIntentEntity } from './intent-entity-resolver.service';

jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

const COMPANY = '00000000-0000-4000-8000-000000000001';
const OTHER_COMPANY = '00000000-0000-4000-8000-000000000099';
const SUPPLIER: ResolvedIntentEntity = {
  id: '00000000-0000-4000-8000-000000000002',
  kind: 'supplier',
  label: 'Ahmed',
  code: 'SUP-A',
  score: 100,
  source: 'api',
};
type Product = { id: string; sku: string; name: string; uom: string };
type Tax = {
  companyId: string;
  deletedAt: Date | null;
  kind: string;
  active: boolean;
  status: string;
};
type Price = {
  id: string;
  companyId: string;
  unitPrice: Prisma.Decimal;
  priceBasis: 'HT' | 'TTC';
  uom: string;
  validFrom: Date;
  taxCodeId: string;
  revision: number;
  taxCode: Tax;
};
type Entry = {
  id: string;
  productId: string;
  version: number;
  supplier: { id: string; code: string; party: { legalName: string } };
  prices: Price[];
};
const PRODUCT: Product = {
  id: 'product-id',
  sku: 'LAIT',
  name: 'Lait entier',
  uom: 'L',
};
const price = (overrides: Partial<Price> = {}): Price => ({
  id: 'price-id',
  companyId: COMPANY,
  unitPrice: new Prisma.Decimal('1.250'),
  priceBasis: 'HT',
  uom: 'L',
  validFrom: new Date('2026-10-01T00:00:00.000Z'),
  taxCodeId: 'tax-id',
  revision: 2,
  taxCode: {
    companyId: COMPANY,
    deletedAt: null,
    kind: 'VAT',
    active: true,
    status: 'ACTIVE',
  },
  ...overrides,
});
const entry = (prices: Price[] = [price()]): Entry => ({
  id: 'entry-id',
  productId: PRODUCT.id,
  version: 4,
  supplier: {
    id: SUPPLIER.id,
    code: SUPPLIER.code,
    party: { legalName: SUPPLIER.label },
  },
  prices,
});
const QUERY = {
  companyId: COMPANY,
  query: 'lait',
  at: '2026-10-22',
  uom: null,
  supplier: null,
  readPrices: true,
};

function setup() {
  const db = {
    prdProduct: {
      findMany: jest
        .fn<Promise<Product[]>, [Prisma.PrdProductFindManyArgs]>()
        .mockResolvedValue([PRODUCT]),
    },
    supSupplierProduct: {
      findMany: jest
        .fn<Promise<Entry[]>, [Prisma.SupSupplierProductFindManyArgs]>()
        .mockResolvedValue([entry()]),
    },
  };
  return {
    db,
    catalogue: new IntentCatalogueService(db as unknown as PrismaService),
  };
}

describe('IntentCatalogueService', () => {
  it('does not query or manufacture products for an empty search without a supplier', async () => {
    const { db, catalogue } = setup();
    await expect(catalogue.find({ ...QUERY, query: ' \n ' })).resolves.toEqual(
      [],
    );
    expect(db.prdProduct.findMany).not.toHaveBeenCalled();
    expect(db.supSupplierProduct.findMany).not.toHaveBeenCalled();
  });

  it('requires all product search terms, active tenant scope, and a bounded read-only projection', async () => {
    const { db, catalogue } = setup();
    await catalogue.find({ ...QUERY, query: ' lait entier ' });
    expect(db.prdProduct.findMany).toHaveBeenCalledWith({
      where: {
        companyId: COMPANY,
        status: 'ACTIVE',
        deletedAt: null,
        AND: ['lait', 'entier'].map((term) => ({
          OR: [
            { sku: { contains: term, mode: 'insensitive' } },
            { name: { contains: term, mode: 'insensitive' } },
          ],
        })),
      },
      orderBy: { sku: 'asc' },
      take: 21,
      select: { id: true, sku: true, name: true, uom: true },
    });
  });

  it('caps catalogue search at eight terms', async () => {
    const { db, catalogue } = setup();
    await catalogue.find({ ...QUERY, query: 'aa bb cc dd ee ff gg hh ii jj' });
    expect(db.prdProduct.findMany.mock.calls[0][0].where?.AND).toHaveLength(8);
  });

  it.each([
    ['L', ['l', 'litre', 'litres']],
    ['kg', ['kg', 'kilo', 'kilos', 'kilogramme', 'kilogrammes']],
    ['g', ['g', 'gramme', 'grammes']],
    [
      'unité',
      [
        'unité',
        'unite',
        'unités',
        'unites',
        'pièce',
        'piece',
        'pièces',
        'pieces',
        'u',
      ],
    ],
    ['custom', ['custom']],
  ])(
    'filters %s by spelling aliases only, not convertible units',
    async (uom, aliases) => {
      const { db, catalogue } = setup();
      await catalogue.find({ ...QUERY, uom: uom as string });
      expect(db.prdProduct.findMany.mock.calls[0][0].where?.uom).toEqual({
        in: aliases,
        mode: 'insensitive',
      });
    },
  );

  it('browses only an identified supplier active catalogue when the product search is empty', async () => {
    const { db, catalogue } = setup();
    const result = await catalogue.find({
      ...QUERY,
      query: '',
      uom: 'L',
      supplier: SUPPLIER,
    });
    expect(db.prdProduct.findMany.mock.calls[0][0].where).toEqual({
      companyId: COMPANY,
      status: 'ACTIVE',
      deletedAt: null,
      uom: { in: ['l', 'litre', 'litres'], mode: 'insensitive' },
      supplierProducts: {
        some: { companyId: COMPANY, supplierId: SUPPLIER.id, active: true },
      },
    });
    expect(db.supSupplierProduct.findMany.mock.calls[0][0].where).toEqual({
      companyId: COMPANY,
      productId: { in: [PRODUCT.id] },
      active: true,
      supplierId: SUPPLIER.id,
      supplier: { companyId: COMPANY, status: 'ACTIVE', deletedAt: null },
    });
    expect(result[0].supplier).toBe(SUPPLIER);
  });

  it('attaches a real active preferred supplier and serializes the price without rounding away millimes', async () => {
    const { db, catalogue } = setup();
    db.supSupplierProduct.findMany.mockResolvedValue([
      entry([
        price({
          unitPrice: new Prisma.Decimal('123456789012345.678'),
          priceBasis: 'TTC',
        }),
      ]),
    ]);
    const result = await catalogue.find(QUERY);
    expect(db.supSupplierProduct.findMany).toHaveBeenCalledWith({
      where: {
        companyId: COMPANY,
        productId: { in: [PRODUCT.id] },
        active: true,
        preferred: true,
        supplier: { companyId: COMPANY, status: 'ACTIVE', deletedAt: null },
      },
      include: {
        supplier: {
          select: {
            id: true,
            code: true,
            party: { select: { legalName: true } },
          },
        },
        prices: {
          where: {
            companyId: COMPANY,
            validFrom: { lte: new Date('2026-10-22T00:00:00.000Z') },
          },
          include: { taxCode: true },
          orderBy: [{ validFrom: 'desc' }, { revision: 'desc' }],
          take: 1,
        },
      },
    });
    expect(result).toEqual([
      {
        supplier: SUPPLIER,
        product: {
          ...PRODUCT,
          supplierProductId: 'entry-id',
          catalogueVersion: 4,
          price: {
            id: 'price-id',
            unitPrice: '123456789012345.678',
            priceBasis: 'TTC',
            uom: 'L',
            validFrom: '2026-10-01',
            taxCodeId: 'tax-id',
            revision: 2,
          },
        },
      },
    ]);
  });

  it.each(['2026-09-30', '2026-10-01', '2026-10-15', '2026-10-22'])(
    'resolves history at %s using date first, then revision, excluding future and foreign rows',
    async (at) => {
      const { db, catalogue } = setup();
      const history = [
        price({
          id: 'older-high-revision',
          validFrom: new Date('2026-10-01T00:00:00Z'),
          revision: 99,
        }),
        price({
          id: 'future',
          validFrom: new Date('2026-10-23T00:00:00Z'),
          revision: 999,
        }),
        price({
          id: 'latest',
          validFrom: new Date('2026-10-15T00:00:00Z'),
          revision: 5,
        }),
        price({
          id: 'same-day-lower-revision',
          validFrom: new Date('2026-10-15T00:00:00Z'),
          revision: 2,
        }),
        price({
          id: 'foreign',
          companyId: OTHER_COMPANY,
          validFrom: new Date('2026-10-22T00:00:00Z'),
          revision: 1000,
        }),
      ];
      // Emulate only the requested nested price read; assert its contract separately.
      db.supSupplierProduct.findMany.mockImplementation(async (args) => {
        const selection = args.include
          ?.prices as Prisma.SupSupplierPriceFindManyArgs;
        expect(selection).toEqual({
          where: {
            companyId: COMPANY,
            validFrom: { lte: new Date(`${at}T00:00:00.000Z`) },
          },
          include: { taxCode: true },
          orderBy: [{ validFrom: 'desc' }, { revision: 'desc' }],
          take: 1,
        });
        const cutoff = (selection.where?.validFrom as { lte: Date }).lte;
        const prices = history
          .filter(
            (p) =>
              p.companyId === selection.where?.companyId &&
              p.validFrom <= cutoff,
          )
          .sort(
            (a, b) =>
              b.validFrom.getTime() - a.validFrom.getTime() ||
              b.revision - a.revision,
          )
          .slice(0, selection.take);
        return [entry(prices)];
      });
      const [result] = await catalogue.find({ ...QUERY, at });
      if (at === '2026-09-30') expect(result.product.price).toBeNull();
      else
        expect(result.product.price?.id).toBe(
          at === '2026-10-01' ? 'older-high-revision' : 'latest',
        );
    },
  );

  it('does not fetch supplier or tax/price data without price-read authorization', async () => {
    const { db, catalogue } = setup();
    await expect(
      catalogue.find({ ...QUERY, readPrices: false }),
    ).resolves.toEqual([
      { product: { ...PRODUCT, price: null }, supplier: null },
    ]);
    expect(db.supSupplierProduct.findMany).not.toHaveBeenCalled();
  });

  it('keeps an already-authorized supplier but no price when price reads are disabled', async () => {
    const { db, catalogue } = setup();
    await expect(
      catalogue.find({ ...QUERY, supplier: SUPPLIER, readPrices: false }),
    ).resolves.toEqual([
      { product: { ...PRODUCT, price: null }, supplier: SUPPLIER },
    ]);
    expect(db.supSupplierProduct.findMany).not.toHaveBeenCalled();
  });

  it('does not query prices or invent products when no active product matches', async () => {
    const { db, catalogue } = setup();
    db.prdProduct.findMany.mockResolvedValue([]);
    await expect(catalogue.find(QUERY)).resolves.toEqual([]);
    expect(db.supSupplierProduct.findMany).not.toHaveBeenCalled();
  });

  it('does not invent a supplier or price when no active preferred link matches', async () => {
    const { db, catalogue } = setup();
    db.supSupplierProduct.findMany.mockResolvedValue([]);
    await expect(catalogue.find(QUERY)).resolves.toEqual([
      { product: { ...PRODUCT, price: null }, supplier: null },
    ]);
  });

  it('does not borrow one product price for another product', async () => {
    const { db, catalogue } = setup();
    db.prdProduct.findMany.mockResolvedValue([
      PRODUCT,
      { ...PRODUCT, id: 'other-product', sku: 'OTHER' },
    ]);
    const result = await catalogue.find(QUERY);
    expect(result[0].product.price?.id).toBe('price-id');
    expect(result[1]).toEqual({
      product: { ...PRODUCT, id: 'other-product', sku: 'OTHER', price: null },
      supplier: null,
    });
  });

  it('keeps the product and supplier but no fabricated tariff when no historical price applies', async () => {
    const { db, catalogue } = setup();
    db.supSupplierProduct.findMany.mockResolvedValue([entry([])]);
    const [result] = await catalogue.find(QUERY);
    expect(result.product.price).toBeNull();
    expect(result.supplier?.id).toBe(SUPPLIER.id);
  });

  it.each([
    ['foreign tenant', { companyId: OTHER_COMPANY }],
    ['deleted', { deletedAt: new Date('2026-10-01') }],
    ['non-VAT', { kind: 'STAMP' }],
    ['inactive', { active: false }],
    ['draft', { status: 'DRAFT' }],
  ] as [string, Partial<Tax>][])(
    'suppresses the tariff for a %s tax code',
    async (_label, invalid) => {
      const { db, catalogue } = setup();
      const invalidPrice = price({
        taxCode: { ...price().taxCode, ...invalid },
      });
      db.supSupplierProduct.findMany.mockResolvedValue([entry([invalidPrice])]);
      const [result] = await catalogue.find(QUERY);
      expect(result.product.price).toBeNull();
      expect(result.product.supplierProductId).toBe('entry-id');
      expect(result.supplier?.id).toBe(SUPPLIER.id);
    },
  );

  it.each(['kg', 'ml', 'litre', 'l', 'L '])(
    'does not convert or reinterpret a mismatched price UOM %p',
    async (uom) => {
      const { db, catalogue } = setup();
      db.supSupplierProduct.findMany.mockResolvedValue([
        entry([price({ uom })]),
      ]);
      const [result] = await catalogue.find({ ...QUERY, uom: 'L' });
      expect(result.product.uom).toBe('L');
      expect(result.product.price).toBeNull();
    },
  );

  it.each(['prdProduct', 'supSupplierProduct'] as const)(
    'propagates %s failures without synthetic product or price fallback',
    async (delegate) => {
      const { db, catalogue } = setup();
      const error = new Error('catalogue unavailable');
      db[delegate].findMany.mockRejectedValue(error);
      await expect(catalogue.find(QUERY)).rejects.toBe(error);
    },
  );
});
