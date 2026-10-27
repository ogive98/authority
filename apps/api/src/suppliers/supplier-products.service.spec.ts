import { ValidationPipe } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { SupplierProductsService } from './supplier-products.service';
import {
  AppendSupplierPriceDto,
  CreateSupplierProductDto,
  SupplierProductsQueryDto,
  UpdateSupplierProductDto,
} from './supplier-products.dto';

// Do not import load-env, connect Prisma, or initialize the event registry.
jest.mock('../prisma/prisma.service', () => ({ PrismaService: class {} }));
jest.mock('../audit/outbox.service', () => ({ OutboxService: class {} }));

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const COMPANY = id(1);
const SUPPLIER = id(2);
const OTHER_SUPPLIER = id(3);
const PRODUCT = id(4);
const TAX = id(5);
const ENTRY = id(6);
const FOREIGN_COMPANY = id(7);
const NOW = new Date('2026-10-27T12:00:00.000Z');
const input: CreateSupplierProductDto = {
  productId: PRODUCT,
  unitPrice: '12.345',
  priceBasis: 'HT',
  uom: 'KG',
  validFrom: '2026-10-01',
  taxCodeId: TAX,
};
const appendInput: AppendSupplierPriceDto = {
  version: 1,
  unitPrice: '14.5',
  priceBasis: 'TTC',
  uom: 'KG',
  validFrom: '2026-10-01',
  taxCodeId: TAX,
};

type StoredEntry = {
  id: string;
  companyId: string;
  supplierId: string;
  productId: string;
  preferred: boolean;
  active: boolean;
  version: number;
  createdAt: Date;
  updatedAt: Date;
};
type StoredPrice = {
  id: string;
  companyId: string;
  supplierProductId: string;
  unitPrice: Prisma.Decimal;
  priceBasis: 'HT' | 'TTC';
  uom: string;
  validFrom: Date;
  taxCodeId: string;
  revision: number;
  createdAt: Date;
};
type Where = Record<string, unknown>;
const matches = (row: object, where: Where) =>
  Object.entries(where).every(([key, value]) => {
    const actual = (row as Record<string, unknown>)[key];
    return value && typeof value === 'object' && 'not' in value
      ? actual !== value.not
      : actual === value;
  });

function setup() {
  let counter = 100;
  let state = {
    suppliers: [SUPPLIER, OTHER_SUPPLIER].map((supplierId) => ({
      id: supplierId,
      companyId: COMPANY,
      code: `SUP-${supplierId}`,
      status: 'ACTIVE',
      deletedAt: null as Date | null,
    })),
    products: [
      {
        id: PRODUCT,
        companyId: COMPANY,
        sku: 'MILK',
        name: 'Milk',
        uom: 'KG',
        status: 'ACTIVE',
        deletedAt: null as Date | null,
      },
    ],
    taxes: [
      {
        id: TAX,
        companyId: COMPANY,
        code: 'VAT19',
        label: 'TVA 19%',
        kind: 'VAT',
        status: 'ACTIVE',
        active: true,
        deletedAt: null as Date | null,
      },
    ],
    entries: [] as StoredEntry[],
    prices: [] as StoredPrice[],
    events: [] as unknown[],
  };
  const enrich = (row: StoredEntry) => ({
    ...row,
    supplier: state.suppliers.find((s) => s.id === row.supplierId),
    product: state.products.find((p) => p.id === row.productId),
    prices: state.prices
      .filter((p) => p.supplierProductId === row.id)
      .map((p) => ({
        ...p,
        taxCode: state.taxes.find((t) => t.id === p.taxCodeId),
      })),
  });
  const tx = {
    supSupplier: {
      findFirst: jest.fn(
        async ({ where }: { where: Where }) =>
          state.suppliers.find((row) => matches(row, where)) ?? null,
      ),
    },
    prdProduct: {
      findFirst: jest.fn(
        async ({ where }: { where: Where }) =>
          state.products.find((row) => matches(row, where)) ?? null,
      ),
    },
    taxCode: {
      findFirst: jest.fn(
        async ({ where }: { where: Where }) =>
          state.taxes.find((row) => matches(row, where)) ?? null,
      ),
    },
    supSupplierProduct: {
      findFirst: jest.fn(async ({ where }: { where: Where }) => {
        const row = state.entries.find((r) => matches(r, where));
        return row ? enrich(row) : null;
      }),
      findMany: jest.fn(
        async ({
          where,
          take,
          cursor,
          skip,
        }: {
          where: Where;
          take?: number;
          cursor?: { id: string };
          skip?: number;
        }) => {
          let rows = state.entries
            .filter((row) => matches(row, where))
            .sort((a, b) => a.id.localeCompare(b.id));
          if (cursor)
            rows = rows.slice(
              rows.findIndex((row) => row.id === cursor.id) + (skip ?? 0),
            );
          return rows.slice(0, take).map(enrich);
        },
      ),
      create: jest.fn(
        async ({
          data,
        }: {
          data: Pick<StoredEntry, 'companyId' | 'supplierId' | 'productId'>;
        }) => {
          const row: StoredEntry = {
            ...data,
            id: id(counter++),
            version: 0,
            preferred: false,
            active: true,
            createdAt: NOW,
            updatedAt: NOW,
          };
          state.entries.push(row);
          return { ...row };
        },
      ),
      updateMany: jest.fn(
        async ({
          where,
          data,
        }: {
          where: Where;
          data: {
            version: { increment: number };
            preferred?: boolean;
            active?: boolean;
          };
        }) => {
          const rows = state.entries.filter((row) => matches(row, where));
          for (const row of rows) {
            if (data.active !== undefined) row.active = data.active;
            if (data.preferred !== undefined) row.preferred = data.preferred;
            row.version += data.version.increment;
          }
          return { count: rows.length };
        },
      ),
    },
    supSupplierPrice: {
      create: jest.fn(
        async ({ data }: { data: Omit<StoredPrice, 'id' | 'createdAt'> }) => {
          const row = { ...data, id: id(counter++), createdAt: NOW };
          state.prices.push(row);
          return { ...row };
        },
      ),
    },
  };
  const committed = jest.fn();
  const rolledBack = jest.fn();
  let commitError: Error | undefined;
  const prisma = {
    $transaction: jest.fn(
      async (
        work: (client: typeof tx) => Promise<unknown>,
        _options: unknown,
      ) => {
        const before = {
          suppliers: state.suppliers.map((r) => ({ ...r })),
          products: state.products.map((r) => ({ ...r })),
          taxes: state.taxes.map((r) => ({ ...r })),
          entries: state.entries.map((r) => ({ ...r })),
          prices: state.prices.map((r) => ({ ...r })),
          events: [...state.events],
        };
        try {
          const result = await work(tx);
          if (commitError) throw commitError;
          committed();
          return result;
        } catch (error) {
          state = before;
          rolledBack();
          throw error;
        }
      },
    ),
  };
  const outbox = {
    enqueue: jest.fn(async (_client: unknown, event: unknown) => {
      state.events.push(event);
      return { id: id(counter++) };
    }),
  };
  const service = new SupplierProductsService(prisma as never, outbox as never);
  const seedEntry = (overrides: Partial<StoredEntry> = {}) => {
    const row: StoredEntry = {
      id: ENTRY,
      companyId: COMPANY,
      supplierId: SUPPLIER,
      productId: PRODUCT,
      preferred: false,
      active: true,
      version: 1,
      createdAt: NOW,
      updatedAt: NOW,
      ...overrides,
    };
    state.entries.push(row);
    state.prices.push({
      id: id(counter++),
      companyId: COMPANY,
      supplierProductId: row.id,
      unitPrice: new Prisma.Decimal('10'),
      priceBasis: 'HT',
      uom: 'KG',
      validFrom: new Date('2026-10-01T00:00:00.000Z'),
      taxCodeId: TAX,
      revision: 1,
      createdAt: NOW,
    });
    return row;
  };
  const noWrites = () => {
    expect(tx.supSupplierProduct.create).not.toHaveBeenCalled();
    expect(tx.supSupplierProduct.updateMany).not.toHaveBeenCalled();
    expect(tx.supSupplierPrice.create).not.toHaveBeenCalled();
    expect(outbox.enqueue).not.toHaveBeenCalled();
  };
  return {
    service,
    prisma,
    tx,
    outbox,
    seedEntry,
    noWrites,
    committed,
    rolledBack,
    failCommit: (error: Error) => {
      commitError = error;
    },
    get state() {
      return state;
    },
  };
}

function prismaError(code: string) {
  return new Prisma.PrismaClientKnownRequestError('test conflict', {
    code,
    clientVersion: 'test',
  });
}

beforeEach(() => {
  jest.useFakeTimers();
  jest.setSystemTime(NOW);
});
afterEach(() => {
  jest.useRealTimers();
});

describe('SupplierProductsService: catalogue and immutable prices', () => {
  it('creates association and first price atomically with the exact UI contract and audit', async () => {
    const h = setup();
    const item = await h.service.create(COMPANY, SUPPLIER, input);
    expect(item).toEqual({
      id: expect.any(String),
      productId: PRODUCT,
      sku: 'MILK',
      name: 'Milk',
      uom: 'KG',
      preferred: false,
      active: true,
      version: 1,
      prices: [
        {
          id: expect.any(String),
          unitPrice: '12.345',
          priceBasis: 'HT',
          uom: 'KG',
          validFrom: '2026-10-01',
          taxCodeId: TAX,
          taxCode: 'VAT19',
          taxLabel: 'TVA 19%',
          revision: 1,
          createdAt: NOW.toISOString(),
        },
      ],
      currentPrice: expect.objectContaining({
        unitPrice: '12.345',
        revision: 1,
      }),
    });
    expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(h.prisma.$transaction).toHaveBeenCalledWith(expect.any(Function), {
      isolationLevel: 'Serializable',
    });
    expect(h.tx.supSupplierProduct.updateMany).toHaveBeenCalledWith({
      where: {
        id: item.id,
        companyId: COMPANY,
        supplierId: SUPPLIER,
        version: 0,
      },
      data: { preferred: false, version: { increment: 1 } },
    });
    expect(h.outbox.enqueue).toHaveBeenCalledWith(
      h.tx,
      expect.objectContaining({
        eventType: 'suppliers.supplier.updated.v1',
        aggregateId: SUPPLIER,
        payloadJson: expect.objectContaining({
          sourceId: item.id,
          supplierId: SUPPLIER,
          productId: PRODUCT,
          previousVersion: 0,
          version: 1,
          action: 'catalogue.created',
          price: item.prices[0],
        }),
      }),
    );
    expect(h.committed).toHaveBeenCalledTimes(1);
  });

  it('appends a same-date correction, retains the original and increments the catalogue version', async () => {
    const h = setup();
    h.seedEntry();
    const original = { ...h.state.prices[0] };
    const item = await h.service.append(COMPANY, SUPPLIER, ENTRY, appendInput);
    expect(item.version).toBe(2);
    expect(item.prices.map((p) => [p.unitPrice, p.revision])).toEqual([
      ['14.500', 2],
      ['10.000', 1],
    ]);
    expect(item.currentPrice).toEqual(item.prices[0]);
    expect(h.state.prices[0]).toEqual(original);
    expect(h.tx.supSupplierProduct.updateMany).toHaveBeenCalledWith({
      where: {
        id: ENTRY,
        companyId: COMPANY,
        supplierId: SUPPLIER,
        version: 1,
      },
      data: { version: { increment: 1 } },
    });
  });

  it('metadata changes share the version sequence with subsequent price revisions', async () => {
    const h = setup();
    h.seedEntry();
    await h.service.update(COMPANY, SUPPLIER, ENTRY, {
      version: 1,
      preferred: true,
    });
    const item = await h.service.append(COMPANY, SUPPLIER, ENTRY, {
      ...appendInput,
      version: 2,
    });
    expect(item.version).toBe(3);
    expect(item.prices.map((p) => p.revision)).toEqual([3, 1]);
  });

  it('deactivates without deleting history; reactivation does not restore preference', async () => {
    const h = setup();
    h.seedEntry({ preferred: true });
    const inactive = await h.service.update(COMPANY, SUPPLIER, ENTRY, {
      version: 1,
      active: false,
    });
    expect(inactive).toMatchObject({
      active: false,
      preferred: false,
      version: 2,
    });
    const active = await h.service.update(COMPANY, SUPPLIER, ENTRY, {
      version: 2,
      active: true,
    });
    expect(active).toMatchObject({
      active: true,
      preferred: false,
      version: 3,
    });
    expect(active.prices).toEqual(inactive.prices);
    expect(h.tx.supSupplierPrice.create).not.toHaveBeenCalled();
  });

  it('rejects duplicate associations, including inactive ones', async () => {
    const h = setup();
    h.seedEntry({ active: false });
    await expect(
      h.service.create(COMPANY, SUPPLIER, input),
    ).rejects.toMatchObject({ status: 409 });
    h.noWrites();
  });

  it.each(['create', 'update'] as const)(
    'de-prefers peers transactionally during %s and versions/audits them',
    async (operation) => {
      const h = setup();
      const peer = h.seedEntry({
        id: id(20),
        supplierId: OTHER_SUPPLIER,
        preferred: true,
        version: 7,
      });
      let item;
      if (operation === 'create')
        item = await h.service.create(COMPANY, SUPPLIER, {
          ...input,
          preferred: true,
        });
      else {
        h.seedEntry();
        item = await h.service.update(COMPANY, SUPPLIER, ENTRY, {
          version: 1,
          preferred: true,
        });
      }
      expect(item.preferred).toBe(true);
      expect(peer).toMatchObject({ preferred: false, version: 8 });
      expect(h.tx.supSupplierProduct.updateMany).toHaveBeenCalledWith({
        where: {
          id: peer.id,
          companyId: COMPANY,
          supplierId: OTHER_SUPPLIER,
          version: 7,
        },
        data: { preferred: false, version: { increment: 1 } },
      });
      expect(h.outbox.enqueue).toHaveBeenCalledWith(
        h.tx,
        expect.objectContaining({
          aggregateId: OTHER_SUPPLIER,
          payloadJson: expect.objectContaining({
            action: 'catalogue.preference.removed',
            previousVersion: 7,
            version: 8,
            triggeredBySupplierProductId: item.id,
            price: expect.objectContaining({ taxCodeId: TAX, revision: 1 }),
          }),
        }),
      );
      const calls = h.tx.supSupplierProduct.updateMany.mock.calls;
      expect(calls[0][0].where.id).toBe(peer.id);
      expect(
        h.state.entries.filter((r) => r.active && r.preferred),
      ).toHaveLength(1);
    },
  );

  it('does not demote a preferred entry in another company', async () => {
    const h = setup();
    const foreign = h.seedEntry({
      id: id(20),
      companyId: FOREIGN_COMPANY,
      supplierId: OTHER_SUPPLIER,
      preferred: true,
    });
    await h.service.create(COMPANY, SUPPLIER, { ...input, preferred: true });
    expect(foreign.preferred).toBe(true);
    expect(foreign.version).toBe(1);
  });

  it.each(['append', 'update'] as const)(
    'rejects stale versions before any write (%s)',
    async (operation) => {
      const h = setup();
      h.seedEntry({ version: 3 });
      const promise =
        operation === 'append'
          ? h.service.append(COMPANY, SUPPLIER, ENTRY, appendInput)
          : h.service.update(COMPANY, SUPPLIER, ENTRY, {
              version: 1,
              preferred: true,
            });
      await expect(promise).rejects.toMatchObject({ status: 409 });
      h.noWrites();
    },
  );

  it.each(['append', 'update'] as const)(
    'rejects a lost updateMany CAS (%s)',
    async (operation) => {
      const h = setup();
      h.seedEntry();
      h.tx.supSupplierProduct.updateMany.mockResolvedValueOnce({ count: 0 });
      const promise =
        operation === 'append'
          ? h.service.append(COMPANY, SUPPLIER, ENTRY, appendInput)
          : h.service.update(COMPANY, SUPPLIER, ENTRY, {
              version: 1,
              active: false,
            });
      await expect(promise).rejects.toMatchObject({ status: 409 });
      expect(h.tx.supSupplierPrice.create).not.toHaveBeenCalled();
      expect(h.outbox.enqueue).not.toHaveBeenCalled();
      expect(h.rolledBack).toHaveBeenCalledTimes(1);
    },
  );

  it('accepts version zero when it is the stored catalogue version', async () => {
    const h = setup();
    h.seedEntry({ version: 0 });
    h.state.prices = [];
    const item = await h.service.append(COMPANY, SUPPLIER, ENTRY, {
      ...appendInput,
      version: 0,
    });
    expect(item).toMatchObject({ version: 1, currentPrice: { revision: 1 } });
  });
});

describe('Supplier catalogue: strict validation and tenant boundaries', () => {
  it.each([
    '0',
    '0.000',
    '-1',
    '-0.001',
    '1000000000000000',
    '999999999999999.9999',
    '1.0001',
    'NaN',
    'Infinity',
    '1e3',
    '.5',
    '1.',
    '+1',
    ' 1',
    '1 ',
    '1\n',
    '',
    1,
    NaN,
    null,
    undefined,
  ])(
    'rejects invalid string price %p without entering a transaction',
    async (unitPrice) => {
      const h = setup();
      await expect(
        h.service.create(COMPANY, SUPPLIER, { ...input, unitPrice } as never),
      ).rejects.toMatchObject({ status: 400 });
      expect(h.prisma.$transaction).not.toHaveBeenCalled();
      h.noWrites();
    },
  );

  it.each(['0.001', '999999999999999.999', '1', '001.2'])(
    'accepts exact bounded decimal %s',
    async (unitPrice) => {
      const h = setup();
      const item = await h.service.create(COMPANY, SUPPLIER, {
        ...input,
        unitPrice,
      });
      expect(item.prices[0].unitPrice).toBe(
        new Prisma.Decimal(unitPrice).toFixed(3),
      );
    },
  );

  it.each([
    '2026-02-31',
    '2026-02-29',
    '1900-02-29',
    '2026-04-31',
    '2026-13-01',
    '2026-00-01',
    '2026-01-00',
    '2026-1-01',
    '2026-10-01T00:00:00Z',
    '2026-10-01\n',
    '0000-01-01',
    '',
    null,
  ])('rejects invalid date %p in queries and writes', async (date) => {
    const h = setup();
    await expect(
      h.service.list(COMPANY, SUPPLIER, { at: date } as never),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      h.service.create(COMPANY, SUPPLIER, {
        ...input,
        validFrom: date,
      } as never),
    ).rejects.toMatchObject({ status: 400 });
    expect(h.prisma.$transaction).not.toHaveBeenCalled();
    h.noWrites();
  });

  it.each(['2024-02-29', '2000-02-29', '0001-01-01', '9999-12-31'])(
    'accepts real date %s',
    async (validFrom) => {
      const h = setup();
      expect(
        (await h.service.create(COMPANY, SUPPLIER, { ...input, validFrom }))
          .prices[0].validFrom,
      ).toBe(validFrom);
    },
  );

  it.each([
    { preferred: null },
    { preferred: 'true' },
    { priceBasis: 'NET' },
    { priceBasis: null },
    { productId: 'not-uuid' },
    { taxCodeId: 'not-uuid' },
    { uom: 1 },
    { uom: '' },
    { uom: ' ' },
    { unexpected: true },
  ])('rejects malformed create body %p', async (overrides) => {
    const h = setup();
    await expect(
      h.service.create(COMPANY, SUPPLIER, { ...input, ...overrides } as never),
    ).rejects.toMatchObject({ status: 400 });
    h.noWrites();
  });

  it.each([-1, 0.5, '1', null, NaN, Infinity, 2147483647, undefined])(
    'rejects invalid version %p on both mutation APIs',
    async (version) => {
      const h = setup();
      await expect(
        h.service.append(COMPANY, SUPPLIER, ENTRY, {
          ...appendInput,
          version,
        } as never),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        h.service.update(COMPANY, SUPPLIER, ENTRY, {
          version,
          active: false,
        } as never),
      ).rejects.toMatchObject({ status: 400 });
      expect(h.prisma.$transaction).not.toHaveBeenCalled();
    },
  );

  it.each([
    { active: null },
    { active: 'false' },
    { preferred: null },
    { preferred: 1 },
  ])('rejects invalid patch booleans %p', async (overrides) => {
    const h = setup();
    await expect(
      h.service.update(COMPANY, SUPPLIER, ENTRY, {
        version: 1,
        ...overrides,
      } as never),
    ).rejects.toMatchObject({ status: 400 });
    h.noWrites();
  });

  it.each(['L', 'kg', 'KG '])(
    'requires current product UOM, with no conversion (%s)',
    async (uom) => {
      const h = setup();
      h.seedEntry();
      await expect(
        h.service.append(COMPANY, SUPPLIER, ENTRY, { ...appendInput, uom }),
      ).rejects.toMatchObject({ status: 400 });
      h.noWrites();
    },
  );

  it.each(['ARCHIVED', 'BLOCKED', 'ON_HOLD'])(
    'blocks all writes for %s suppliers but allows historical reads',
    async (status) => {
      const h = setup();
      h.seedEntry();
      h.state.suppliers[0].status = status;
      await expect(
        h.service.create(COMPANY, SUPPLIER, input),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        h.service.append(COMPANY, SUPPLIER, ENTRY, appendInput),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        h.service.update(COMPANY, SUPPLIER, ENTRY, {
          version: 1,
          active: false,
        }),
      ).rejects.toMatchObject({ status: 400 });
      h.noWrites();
      expect((await h.service.list(COMPANY, SUPPLIER)).items).toHaveLength(1);
    },
  );

  it.each(['DRAFT', 'OBSOLETE'])('blocks %s products', async (status) => {
    const h = setup();
    h.state.products[0].status = status;
    await expect(
      h.service.create(COMPANY, SUPPLIER, input),
    ).rejects.toMatchObject({ status: 400 });
    h.noWrites();
  });

  it.each([
    { active: false },
    { status: 'DRAFT' },
    { status: 'INACTIVE' },
    { status: 'VALIDATED' },
    { kind: 'WITHHOLDING' },
  ])('rejects invalid VAT state %p', async (change) => {
    const h = setup();
    Object.assign(h.state.taxes[0], change);
    await expect(
      h.service.create(COMPANY, SUPPLIER, input),
    ).rejects.toMatchObject({ status: 400 });
    h.noWrites();
  });

  it.each(['suppliers', 'products', 'taxes'] as const)(
    'returns 404 for cross-company %s without any write',
    async (table) => {
      const h = setup();
      h.state[table][0].companyId = FOREIGN_COMPANY;
      await expect(
        h.service.create(COMPANY, SUPPLIER, input),
      ).rejects.toMatchObject({ status: 404 });
      h.noWrites();
    },
  );

  it.each(['suppliers', 'products', 'taxes'] as const)(
    'returns 404 for deleted %s',
    async (table) => {
      const h = setup();
      h.state[table][0].deletedAt = NOW;
      await expect(
        h.service.create(COMPANY, SUPPLIER, input),
      ).rejects.toMatchObject({ status: 404 });
      h.noWrites();
    },
  );

  it.each([{ companyId: FOREIGN_COMPANY }, { supplierId: OTHER_SUPPLIER }])(
    'scopes cursor and mutation entry to company and supplier (%p)',
    async (scope) => {
      const h = setup();
      h.seedEntry(scope);
      await expect(
        h.service.list(COMPANY, SUPPLIER, { cursor: ENTRY }),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        h.service.append(COMPANY, SUPPLIER, ENTRY, appendInput),
      ).rejects.toMatchObject({ status: 404 });
      await expect(
        h.service.update(COMPANY, SUPPLIER, ENTRY, {
          version: 1,
          active: false,
        }),
      ).rejects.toMatchObject({ status: 404 });
      h.noWrites();
    },
  );

  it.each(['product', 'tax', 'price'] as const)(
    'rejects corrupt cross-company %s relations on reads',
    async (relation) => {
      const h = setup();
      h.seedEntry();
      if (relation === 'product')
        h.state.products[0].companyId = FOREIGN_COMPANY;
      if (relation === 'tax') h.state.taxes[0].companyId = FOREIGN_COMPANY;
      if (relation === 'price') h.state.prices[0].companyId = FOREIGN_COMPANY;
      await expect(h.service.list(COMPANY, SUPPLIER)).rejects.toMatchObject({
        status: 404,
      });
      h.noWrites();
    },
  );

  it('allows historical product/tax records even when subsequently deleted/inactive', async () => {
    const h = setup();
    h.seedEntry();
    Object.assign(h.state.products[0], { status: 'OBSOLETE', deletedAt: NOW });
    Object.assign(h.state.taxes[0], {
      active: false,
      status: 'INACTIVE',
      deletedAt: NOW,
    });
    expect(
      (await h.service.list(COMPANY, SUPPLIER)).items[0].prices,
    ).toHaveLength(1);
  });

  it('rejects missing or malformed cursors, deleted suppliers and missing entries', async () => {
    const h = setup();
    await expect(
      h.service.list(COMPANY, SUPPLIER, { cursor: id(999) }),
    ).rejects.toMatchObject({ status: 404 });
    await expect(
      h.service.list(COMPANY, SUPPLIER, { cursor: 'oops' }),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      h.service.append(COMPANY, SUPPLIER, ENTRY, appendInput),
    ).rejects.toMatchObject({ status: 404 });
    h.state.suppliers[0].deletedAt = NOW;
    await expect(h.service.list(COMPANY, SUPPLIER)).rejects.toMatchObject({
      status: 404,
    });
    h.noWrites();
  });

  it('blocks new prices and preference on an inactive entry until explicitly reactivated', async () => {
    const h = setup();
    h.seedEntry({ active: false });
    await expect(
      h.service.append(COMPANY, SUPPLIER, ENTRY, appendInput),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      h.service.update(COMPANY, SUPPLIER, ENTRY, {
        version: 1,
        preferred: true,
      }),
    ).rejects.toMatchObject({ status: 400 });
    h.noWrites();
    const result = await h.service.update(COMPANY, SUPPLIER, ENTRY, {
      version: 1,
      active: true,
      preferred: true,
    });
    expect(result).toMatchObject({ active: true, preferred: true });
  });
});

describe('Supplier catalogue: date resolution and pagination', () => {
  it('resolves by validFrom descending then revision descending, never by revision alone', async () => {
    const h = setup();
    h.seedEntry();
    const base = h.state.prices[0];
    h.state.prices.push(
      { ...base, id: id(200), validFrom: new Date('2026-09-01'), revision: 8 },
      { ...base, id: id(201), validFrom: new Date('2026-10-01'), revision: 3 },
      { ...base, id: id(202), validFrom: new Date('2026-11-01'), revision: 4 },
    );
    const at = (date: string) =>
      h.service.list(COMPANY, SUPPLIER, { at: date });
    expect((await at('2026-10-01')).items[0].currentPrice?.id).toBe(id(201));
    expect((await at('2026-09-30')).items[0].currentPrice?.id).toBe(id(200));
    expect((await at('2026-08-31')).items[0].currentPrice).toBeNull();
    expect((await at('2026-11-01')).items[0].currentPrice?.id).toBe(id(202));
    h.noWrites();
  });

  it('uses Africa/Tunis today rather than UTC around midnight', async () => {
    jest.setSystemTime(new Date('2026-10-26T23:30:00.000Z'));
    const h = setup();
    h.seedEntry();
    h.state.prices[0].validFrom = new Date('2026-10-27T00:00:00.000Z');
    expect(
      (await h.service.list(COMPANY, SUPPLIER)).items[0].currentPrice,
    ).not.toBeNull();
    expect(
      (await h.service.list(COMPANY, SUPPLIER, { at: '2026-10-26' })).items[0]
        .currentPrice,
    ).toBeNull();
  });

  it('returns future price history but null currentPrice and audits the future appended price', async () => {
    const h = setup();
    const item = await h.service.create(COMPANY, SUPPLIER, {
      ...input,
      validFrom: '2027-01-01',
    });
    expect(item.prices).toHaveLength(1);
    expect(item.currentPrice).toBeNull();
    expect(h.outbox.enqueue).toHaveBeenCalledWith(
      h.tx,
      expect.objectContaining({
        payloadJson: expect.objectContaining({
          price: expect.objectContaining({
            validFrom: '2027-01-01',
            revision: 1,
          }),
          currentPrice: null,
        }),
      }),
    );
  });

  it('includes price references when auditing metadata of a future-only catalogue', async () => {
    const h = setup();
    h.seedEntry();
    h.state.prices[0].validFrom = new Date('2027-01-01T00:00:00.000Z');
    const item = await h.service.update(COMPANY, SUPPLIER, ENTRY, {
      version: 1,
      preferred: true,
    });
    expect(item.currentPrice).toBeNull();
    expect(h.outbox.enqueue).toHaveBeenCalledWith(
      h.tx,
      expect.objectContaining({
        payloadJson: expect.objectContaining({
          action: 'catalogue.updated',
          price: expect.objectContaining({
            validFrom: '2027-01-01',
            taxCodeId: TAX,
            unitPrice: '10.000',
            priceBasis: 'HT',
            revision: 1,
          }),
          currentPrice: null,
        }),
      }),
    );
  });

  it('does not silently truncate histories longer than the catalogue page size', async () => {
    const h = setup();
    h.seedEntry();
    const base = h.state.prices[0];
    for (let revision = 2; revision <= 125; revision++)
      h.state.prices.push({ ...base, id: id(1000 + revision), revision });
    const result = await h.service.list(COMPANY, SUPPLIER);
    expect(result.items[0].prices).toHaveLength(125);
    expect(result.items[0].currentPrice?.revision).toBe(125);
    const include = h.tx.supSupplierProduct.findMany.mock
      .calls[0][0] as unknown as {
      include: { prices: Record<string, unknown> };
    };
    expect(include.include.prices).not.toHaveProperty('take');
  });

  it('paginates 50 entries with a stable scoped cursor and includes inactive entries', async () => {
    const h = setup();
    for (let n = 0; n < 51; n++) {
      const productId = id(2000 + n);
      h.state.products.push({ ...h.state.products[0], id: productId });
      h.seedEntry({ id: id(1000 + n), productId, active: n !== 0 });
    }
    const first = await h.service.list(COMPANY, SUPPLIER);
    expect(first.items).toHaveLength(50);
    expect(first.items[0].active).toBe(false);
    expect(first.nextCursor).toBe(id(1049));
    const second = await h.service.list(COMPANY, SUPPLIER, {
      cursor: first.nextCursor!,
    });
    expect(second.items.map((row) => row.id)).toEqual([id(1050)]);
    expect(second.nextCursor).toBeNull();
    expect(h.tx.supSupplierProduct.findMany).toHaveBeenLastCalledWith(
      expect.objectContaining({
        where: { companyId: COMPANY, supplierId: SUPPLIER },
        cursor: { id: id(1049) },
        skip: 1,
        take: 51,
      }),
    );
  });
});

describe('Supplier catalogue: transaction failures (isolated transaction mock)', () => {
  it.each(['create', 'append', 'update'] as const)(
    'propagates outbox failure and rolls back %s',
    async (operation) => {
      const h = setup();
      if (operation !== 'create') h.seedEntry();
      const beforeEntries = h.state.entries.map((row) => ({ ...row }));
      const beforePrices = [...h.state.prices];
      const error = new Error('outbox unavailable');
      h.outbox.enqueue.mockRejectedValueOnce(error);
      const promise =
        operation === 'create'
          ? h.service.create(COMPANY, SUPPLIER, input)
          : operation === 'append'
            ? h.service.append(COMPANY, SUPPLIER, ENTRY, appendInput)
            : h.service.update(COMPANY, SUPPLIER, ENTRY, {
                version: 1,
                active: false,
              });
      await expect(promise).rejects.toBe(error);
      expect(h.state.entries).toEqual(beforeEntries);
      expect(h.state.prices).toEqual(beforePrices);
      expect(h.state.events).toEqual([]);
      expect(h.committed).not.toHaveBeenCalled();
      expect(h.rolledBack).toHaveBeenCalledTimes(1);
      expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(h.outbox.enqueue.mock.calls[0][0]).toBe(h.tx);
    },
  );

  it('rolls back peer demotion and its audit if the new price fails', async () => {
    const h = setup();
    h.seedEntry({ id: id(20), supplierId: OTHER_SUPPLIER, preferred: true });
    const error = new Error('price insert failed');
    h.tx.supSupplierPrice.create.mockRejectedValueOnce(error);
    await expect(
      h.service.create(COMPANY, SUPPLIER, { ...input, preferred: true }),
    ).rejects.toBe(error);
    expect(h.state.entries).toHaveLength(1);
    expect(h.state.entries[0]).toMatchObject({ preferred: true, version: 1 });
    expect(h.state.events).toEqual([]);
    expect(h.outbox.enqueue).toHaveBeenCalledTimes(1);
    expect(h.rolledBack).toHaveBeenCalledTimes(1);
  });

  it('rolls back association creation when peer demotion loses its CAS', async () => {
    const h = setup();
    h.seedEntry({ id: id(20), supplierId: OTHER_SUPPLIER, preferred: true });
    h.tx.supSupplierProduct.updateMany.mockResolvedValueOnce({ count: 0 });
    await expect(
      h.service.create(COMPANY, SUPPLIER, { ...input, preferred: true }),
    ).rejects.toMatchObject({ status: 409 });
    expect(h.state.entries).toHaveLength(1);
    expect(h.state.entries[0].preferred).toBe(true);
    expect(h.tx.supSupplierPrice.create).not.toHaveBeenCalled();
    expect(h.outbox.enqueue).not.toHaveBeenCalled();
  });

  it('validates all inputs before creating or de-preferring anything', async () => {
    const h = setup();
    h.seedEntry({ supplierId: OTHER_SUPPLIER, preferred: true });
    await expect(
      h.service.create(COMPANY, SUPPLIER, {
        ...input,
        preferred: true,
        uom: 'L',
      }),
    ).rejects.toMatchObject({ status: 400 });
    expect(h.state.entries[0].preferred).toBe(true);
    h.noWrites();
  });

  it.each(['P2002', 'P2034'])(
    'translates %s to 409 without retrying a non-idempotent write',
    async (code) => {
      const h = setup();
      h.failCommit(prismaError(code));
      await expect(
        h.service.create(COMPANY, SUPPLIER, { ...input, preferred: true }),
      ).rejects.toMatchObject({ status: 409 });
      expect(h.state.entries).toEqual([]);
      expect(h.state.prices).toEqual([]);
      expect(h.state.events).toEqual([]);
      expect(h.prisma.$transaction).toHaveBeenCalledTimes(1);
      expect(h.rolledBack).toHaveBeenCalledTimes(1);
    },
  );

  it('does not mask unexpected database errors as success or conflict', async () => {
    const h = setup();
    const error = prismaError('P2003');
    h.tx.supSupplierProduct.create.mockRejectedValueOnce(error);
    await expect(h.service.create(COMPANY, SUPPLIER, input)).rejects.toBe(
      error,
    );
    expect(h.outbox.enqueue).not.toHaveBeenCalled();
  });
});

describe('Supplier catalogue DTOs through the HTTP validation policy', () => {
  const pipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
  });
  it('accepts DTO inheritance and never coerces a JSON numeric price or string version', async () => {
    await expect(
      pipe.transform(input, {
        type: 'body',
        metatype: CreateSupplierProductDto,
      }),
    ).resolves.toMatchObject(input);
    await expect(
      pipe.transform(
        { ...input, unitPrice: 12.3 },
        { type: 'body', metatype: CreateSupplierProductDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      pipe.transform(
        { ...appendInput, version: '1' },
        { type: 'body', metatype: AppendSupplierPriceDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });
  it('rejects null optional flags, invalid calendar queries and unexpected properties', async () => {
    await expect(
      pipe.transform(
        { version: 1, active: null },
        { type: 'body', metatype: UpdateSupplierProductDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      pipe.transform(
        { at: '2026-02-31' },
        { type: 'query', metatype: SupplierProductsQueryDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
    await expect(
      pipe.transform(
        { ...input, companyId: FOREIGN_COMPANY },
        { type: 'body', metatype: CreateSupplierProductDto },
      ),
    ).rejects.toMatchObject({ status: 400 });
  });
});
