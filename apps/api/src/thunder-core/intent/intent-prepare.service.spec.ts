import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { validate } from 'class-validator';
import type { ModuleRegistryService } from '../../modules-registry/module-registry.service';
import {
  PERMISSION_KEYS,
  type PermissionKey,
} from '../../permissions/permission.constants';
import type { PermissionService } from '../../permissions/permission.service';
import type { PrismaService } from '../../prisma/prisma.service';
import { IntentCatalogueService } from './intent-catalogue.service';
import { IntentEntityResolver } from './intent-entity-resolver.service';
import { IntentPrepareService } from './intent-prepare.service';
import { IntentPrepareDto } from './intent.dto';
import { IntentAliasesService } from './intent-aliases.service';

// Only infrastructure imports are inert. Parser, resolver, catalogue, DTO and preparation are real.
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
const CUSTOMER_ID = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
const EMPLOYEE_ID = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
const OTHER_ID = 'dddddddd-dddd-4ddd-8ddd-dddddddddddd';
type Supplier = { id: string; code: string; party: { legalName: string } };
type Customer = Supplier & { nickname: string | null };
type Employee = { id: string; matricule: string; displayName: string };
type Product = { id: string; sku: string; name: string; uom: string };
type Entry = {
  id: string;
  productId: string;
  version: number;
  supplier: Supplier;
  prices: {
    id: string;
    unitPrice: Prisma.Decimal;
    priceBasis: 'HT' | 'TTC';
    uom: string;
    validFrom: Date;
    taxCodeId: string;
    revision: number;
    taxCode: {
      companyId: string;
      deletedAt: Date | null;
      kind: string;
      active: boolean;
      status: string;
    };
  }[];
};
const SUPPLIER: Supplier = {
  id: SUPPLIER_ID,
  code: 'SUP-A',
  party: { legalName: 'Ahmed' },
};
const CUSTOMER: Customer = {
  id: CUSTOMER_ID,
  code: 'CUS-A',
  nickname: 'Ahmed',
  party: { legalName: 'Ahmed SARL' },
};
const EMPLOYEE: Employee = {
  id: EMPLOYEE_ID,
  matricule: 'EMP-L',
  displayName: 'Leïla',
};
const PRODUCT: Product = {
  id: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
  sku: 'LAIT',
  name: 'Lait',
  uom: 'L',
};
const catalogueEntry = (product: Product = PRODUCT): Entry => ({
  id: 'catalogue-entry',
  productId: product.id,
  version: 3,
  supplier: SUPPLIER,
  prices: [
    {
      id: 'price-id',
      unitPrice: new Prisma.Decimal('1.250'),
      priceBasis: 'HT',
      uom: product.uom,
      validFrom: new Date('2026-10-01T00:00:00Z'),
      taxCodeId: 'vat-id',
      revision: 2,
      taxCode: {
        companyId: COMPANY,
        deletedAt: null,
        kind: 'VAT',
        active: true,
        status: 'ACTIVE',
      },
    },
  ],
});

function setup(
  options: { denied?: PermissionKey[]; disabled?: string[] } = {},
) {
  const mutation = jest.fn(() => {
    throw new Error('Intent preparation must be read-only');
  });
  const delegate = <Row, Args>() => ({
    findMany: jest.fn<Promise<Row[]>, [Args]>().mockResolvedValue([]),
    findFirst: jest.fn<Promise<Row | null>, [Args]>().mockResolvedValue(null),
    create: mutation,
    createMany: mutation,
    update: mutation,
    updateMany: mutation,
    delete: mutation,
    deleteMany: mutation,
    upsert: mutation,
  });
  const db = {
    supSupplier: delegate<Supplier, Prisma.SupSupplierFindManyArgs>(),
    cusCustomer: delegate<Customer, Prisma.CusCustomerFindManyArgs>(),
    hrEmployee: delegate<Employee, Prisma.HrEmployeeFindManyArgs>(),
    prdProduct: delegate<Product, Prisma.PrdProductFindManyArgs>(),
    supSupplierProduct: delegate<
      Entry,
      Prisma.SupSupplierProductFindManyArgs
    >(),
    procReceiptLine: delegate<
      {
        id: string;
        qty: Prisma.Decimal;
        unitPrice: Prisma.Decimal;
        productId: string;
        receipt: { poId: string };
      },
      Prisma.ProcReceiptLineFindManyArgs
    >(),
    procPo: delegate<
      {
        id: string;
        number: string;
        supplierId: string;
        currency: string;
      },
      Prisma.ProcPoFindManyArgs
    >(),
    setValue: {
      findUnique: jest.fn<Promise<null>, [unknown]>().mockResolvedValue(null),
      create: mutation,
      updateMany: mutation,
      upsert: mutation,
    },
    $transaction: mutation,
    $executeRaw: mutation,
    $executeRawUnsafe: mutation,
  };
  const permissions = {
    evaluate: jest
      .fn<
        ReturnType<PermissionService['evaluate']>,
        Parameters<PermissionService['evaluate']>
      >()
      .mockImplementation((_user, permission) =>
        Promise.resolve(!options.denied?.some((key) => key === permission)),
      ),
    evaluateMany: jest
      .fn<
        ReturnType<PermissionService['evaluateMany']>,
        Parameters<PermissionService['evaluateMany']>
      >()
      .mockImplementation((_user, keys) => {
        const decisions = new Map<string, boolean>();
        for (const key of keys)
          decisions.set(key, !options.denied?.some((denied) => denied === key));
        return Promise.resolve(decisions);
      }),
  };
  const modules = {
    isEnabled: jest
      .fn<
        ReturnType<ModuleRegistryService['isEnabled']>,
        Parameters<ModuleRegistryService['isEnabled']>
      >()
      .mockImplementation((_company, module) =>
        Promise.resolve(!options.disabled?.includes(module)),
      ),
    isEnabledMany: jest
      .fn<
        ReturnType<ModuleRegistryService['isEnabledMany']>,
        Parameters<ModuleRegistryService['isEnabledMany']>
      >()
      .mockImplementation((_company, keys) => {
        const enabled = new Map<string, boolean>();
        for (const key of keys)
          enabled.set(key, !options.disabled?.includes(key));
        return Promise.resolve(enabled);
      }),
  };
  const entities = new IntentEntityResolver(db as unknown as PrismaService);
  const catalogue = new IntentCatalogueService(db as unknown as PrismaService);
  const resolve = jest.spyOn(entities, 'resolve');
  const find = jest.spyOn(catalogue, 'find');
  const service = new IntentPrepareService(
    entities,
    catalogue,
    permissions as unknown as PermissionService,
    modules as unknown as ModuleRegistryService,
    new IntentAliasesService(db as unknown as PrismaService),
    db as unknown as PrismaService,
  );
  const run = (raw: string, dto: Partial<IntentPrepareDto> = {}) =>
    service.prepare({
      companyId: COMPANY,
      siteId: SITE,
      userId: USER,
      dto: { raw, ...dto },
      correlationId: 'request-correlation',
    });
  const reads = [
    db.supSupplier.findMany,
    db.cusCustomer.findMany,
    db.hrEmployee.findMany,
    db.prdProduct.findMany,
    db.supSupplierProduct.findMany,
  ];
  return {
    db,
    permissions,
    modules,
    service,
    run,
    resolve,
    find,
    reads,
    mutation,
  };
}

describe('IntentPrepareService with real entity and catalogue services', () => {
  let h: ReturnType<typeof setup>;
  beforeEach(() => {
    h = setup();
  });
  afterEach(() => {
    expect(h.mutation).not.toHaveBeenCalled();
    jest.useRealTimers();
  });

  it.each(['', ' \n\t '])(
    'short-circuits blank input %p before every service and permission read',
    async (raw) => {
      const result = await h.run(raw);
      expect(result).toMatchObject({
        correlationId: 'request-correlation',
        source: 'thunder',
        entities: [],
        suggestions: [],
        notices: [],
        ambiguous: false,
        openWorkflow: null,
      });
      expect(h.resolve).not.toHaveBeenCalled();
      expect(h.find).not.toHaveBeenCalled();
      expect(h.permissions.evaluateMany).not.toHaveBeenCalled();
      expect(h.modules.isEnabledMany).not.toHaveBeenCalled();
      h.reads.forEach((read) => expect(read).not.toHaveBeenCalled());
    },
  );

  it.each(['Ahmed -1dt', 'achat lait 10ml', 'Ahmed 999999999999999.999dt'])(
    'rejects parser issues for %p before querying anything',
    async (raw) => {
      const result = await h.run(raw);
      expect(result.suggestions).toEqual([]);
      expect(result.entities).toEqual([]);
      expect(result.openWorkflow).toBeNull();
      expect(result.notices.length).toBeGreaterThan(0);
      expect(h.resolve).not.toHaveBeenCalled();
      expect(h.find).not.toHaveBeenCalled();
      expect(h.permissions.evaluateMany).not.toHaveBeenCalled();
      expect(h.modules.isEnabledMany).not.toHaveBeenCalled();
      h.reads.forEach((read) => expect(read).not.toHaveBeenCalled());
    },
  );

  it.each([
    [PERMISSION_KEYS.suppliersRead, 'supSupplier'],
    [PERMISSION_KEYS.customersRead, 'cusCustomer'],
    [PERMISSION_KEYS.hrEmployeeRead, 'hrEmployee'],
  ] as const)(
    'does not query unauthorized people for denied %s',
    async (permission, delegate) => {
      h = setup({ denied: [permission] });
      await h.run('Ahmed 100dt');
      expect(h.db[delegate].findMany).not.toHaveBeenCalled();
      expect(h.reads.filter((read) => read.mock.calls.length)).toHaveLength(2);
    },
  );

  it('does not query any people or catalogue when all person-read rights are denied', async () => {
    h = setup({
      denied: [
        PERMISSION_KEYS.suppliersRead,
        PERMISSION_KEYS.customersRead,
        PERMISSION_KEYS.hrEmployeeRead,
      ],
    });
    const result = await h.run('Ahmed 100dt');
    expect(result.entities).toEqual([]);
    expect(result.suggestions).toEqual([]);
    h.reads.forEach((read) => expect(read).not.toHaveBeenCalled());
  });

  it.each([
    { denied: [PERMISSION_KEYS.productsRead] },
    { disabled: ['products'] },
    { denied: [PERMISSION_KEYS.procurementReceiptPost] },
    { denied: [PERMISSION_KEYS.procurementPoWrite] },
    { denied: [PERMISSION_KEYS.procurementPoApprove] },
    { disabled: ['procurement'] },
  ])(
    'gates purchase/product reads before the catalogue for %p',
    async (options) => {
      h = setup(options);
      const result = await h.run('achat lait 10l');
      expect(result.suggestions).toEqual([]);
      expect(result.openWorkflow).toBeNull();
      expect(result.notices.join(' ')).toContain('droits ou modules');
      expect(h.find).not.toHaveBeenCalled();
      expect(h.db.prdProduct.findMany).not.toHaveBeenCalled();
      expect(h.db.supSupplierProduct.findMany).not.toHaveBeenCalled();
    },
  );

  it.each([
    { denied: [PERMISSION_KEYS.suppliersRead] },
    { disabled: ['suppliers'] },
    { denied: [PERMISSION_KEYS.taxRead] },
    { disabled: ['tax'] },
  ])(
    'does not read supplier prices or attached tax rows without all access gates: %p',
    async (options) => {
      h = setup(options);
      h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
      h.db.supSupplierProduct.findMany.mockResolvedValue([catalogueEntry()]);
      const result = await h.run('achat lait 10l');
      expect(h.db.prdProduct.findMany).toHaveBeenCalledTimes(1);
      expect(h.db.supSupplierProduct.findMany).not.toHaveBeenCalled();
      expect(result.suggestions[0]).toMatchObject({
        entity: null,
        product: { price: null },
      });
      expect(result.suggestions[0].requirements).toContain(
        'Tarif fournisseur applicable à renseigner',
      );
      if (
        options.disabled?.includes('suppliers') ||
        options.denied?.some((key) => key === PERMISSION_KEYS.suppliersRead)
      ) {
        expect(h.db.supSupplier.findMany).not.toHaveBeenCalled();
      }
    },
  );

  it('reads every gate once per preparation with tenant/site/user forwarded', async () => {
    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
    await h.run('Ahmed2500litre');
    expect(h.permissions.evaluateMany).toHaveBeenCalledTimes(1);
    const [user, permissions, context] =
      h.permissions.evaluateMany.mock.calls[0];
    expect(user).toBe(USER);
    expect(context).toEqual({ companyId: COMPANY, siteId: SITE });
    expect(permissions).toEqual(
      expect.arrayContaining([
        PERMISSION_KEYS.suppliersRead,
        PERMISSION_KEYS.procurementReceiptPost,
        PERMISSION_KEYS.productsRead,
        PERMISSION_KEYS.taxRead,
      ]),
    );
    expect(new Set(permissions).size).toBe(permissions.length);
    expect(h.modules.isEnabledMany).toHaveBeenCalledTimes(1);
    const [company, modules] = h.modules.isEnabledMany.mock.calls[0];
    expect(company).toBe(COMPANY);
    expect(new Set(modules).size).toBe(modules.length);
    expect(h.resolve).toHaveBeenCalledWith(
      COMPANY,
      'Ahmed',
      ['supplier'],
      true,
    );
  });

  it.each([
    { entityId: OTHER_ID, entityKind: 'supplier' },
    { entityId: SUPPLIER_ID, entityKind: 'customer' },
    { entityId: SUPPLIER_ID, entityKind: 'contact' },
    { entityId: SUPPLIER_ID },
    { entityKind: 'supplier' },
  ])(
    'rejects forged or incomplete entity selection %p before product reads',
    async (dto) => {
      h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
      await expect(h.run('Ahmed2500litre', dto)).rejects.toBeInstanceOf(
        BadRequestException,
      );
      expect(h.find).not.toHaveBeenCalled();
      expect(h.db.prdProduct.findMany).not.toHaveBeenCalled();
      expect(h.db.supSupplierProduct.findMany).not.toHaveBeenCalled();
    },
  );

  it('rejects a formerly valid selected UUID when person-read rights are gone', async () => {
    h = setup({ denied: [PERMISSION_KEYS.suppliersRead] });
    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
    await expect(
      h.run('Ahmed2500litre', {
        entityId: SUPPLIER_ID,
        entityKind: 'supplier',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(h.db.supSupplier.findMany).not.toHaveBeenCalled();
    expect(h.find).not.toHaveBeenCalled();
  });

  it('does not silently pick the highest-ranked real contact across different kinds', async () => {
    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
    h.db.cusCustomer.findMany.mockResolvedValue([
      { ...CUSTOMER, nickname: 'Ahmed SARL' },
    ]);
    const result = await h.run('Ahmed 100dt');
    expect(
      result.entities.map((entity) => [entity.kind, entity.score]),
    ).toEqual([
      ['supplier', 100],
      ['customer', 80],
    ]);
    expect(result).toMatchObject({
      ambiguous: true,
      suggestions: [],
      openWorkflow: null,
    });
    expect(h.find).not.toHaveBeenCalled();
  });

  it.each([20, 21])(
    'requires selection among %i real contacts and asks refinement at 21',
    async (count) => {
      h.db.supSupplier.findMany.mockResolvedValue(
        Array.from({ length: count }, (_, index) => ({
          ...SUPPLIER,
          id: `supplier-${index}`,
          code: `SUP-${index}`,
          party: { legalName: `Ahmed ${index}` },
        })),
      );
      const result = await h.run('Ahmed2500litre');
      expect(result.entities).toHaveLength(count);
      expect(result).toMatchObject({
        ambiguous: true,
        suggestions: [],
        openWorkflow: null,
      });
      expect(result.notices.some((notice) => notice.includes('Affinez'))).toBe(
        count >= 21,
      );
      expect(h.find).not.toHaveBeenCalled();
    },
  );

  it('accepts a case-insensitive UUID only from the current real matches and scopes its catalogue', async () => {
    const selected = { ...SUPPLIER, id: OTHER_ID, code: 'SUP-B' };
    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER, selected]);
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
    const result = await h.run('Ahmed2500litre', {
      entityId: OTHER_ID.toUpperCase(),
      entityKind: 'supplier',
    });
    expect(result.ambiguous).toBe(false);
    expect(result.entities).toHaveLength(1);
    expect(result.suggestions[0].entity?.id).toBe(OTHER_ID);
    expect(
      h.db.prdProduct.findMany.mock.calls[0][0].where?.supplierProducts,
    ).toEqual({
      some: { companyId: COMPANY, supplierId: OTHER_ID, active: true },
    });
  });

  it('offers only a quantity purchase for Ahmed2500litre from the actual supplier catalogue', async () => {
    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
    h.db.supSupplierProduct.findMany.mockResolvedValue([catalogueEntry()]);
    const result = await h.run('Ahmed2500litre', { at: '2026-10-22' });
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]).toMatchObject({
      actionId: 'purchase',
      amount: 3125,
      currency: 'TND',
      relevance: 'high',
      entity: { id: SUPPLIER_ID, source: 'api' },
      product: { id: PRODUCT.id, price: { unitPrice: '1.250' } },
      requirements: [],
      score: 100,
      prefill: {
        quantity: '2500',
        uom: 'L',
        amount: '3125',
        productId: PRODUCT.id,
        entityId: SUPPLIER_ID,
        at: '2026-10-22',
      },
    });
    expect(result.suggestions[0].description).toContain(
      'Total calculé : 2500 L × 1.250 TND = 3125 TND HT',
    );
    expect(h.find).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: COMPANY,
        query: '',
        uom: 'L',
        supplier: expect.objectContaining({ id: SUPPLIER_ID }),
        readPrices: true,
      }),
    );
    expect(h.db.prdProduct.findMany.mock.calls[0][0].where?.uom).toEqual({
      in: ['l', 'litre', 'litres'],
      mode: 'insensitive',
    });
    expect(result.openWorkflow).toEqual({
      href: `/procurement?source=authority_x&tab=pos&create=1&supplierId=${SUPPLIER_ID}&supplierName=Ahmed&productId=${PRODUCT.id}&productName=LAIT+%E2%80%94+Lait&quantity=2500&uom=L&amount=3125`,
      prefill: result.suggestions[0].prefill,
    });
  });

  it('removes resolved supplier words but preserves the product search and explicit quantity', async () => {
    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
    const result = await h.run('achat lait Ahmed 2.5l');
    expect(h.find).toHaveBeenCalledWith(
      expect.objectContaining({ query: 'lait', uom: 'L' }),
    );
    expect(result.suggestions[0].prefill).toMatchObject({
      quantity: '2.5',
      uom: 'L',
      entityId: SUPPLIER_ID,
    });
    expect(result.suggestions[0].amount).toBeNull();
  });

  it('attaches the preferred supplier for achat plastique1700dt and labels the entered total TTC before withholding', async () => {
    const plastic = { ...PRODUCT, sku: 'PLAST', name: 'Plastique', uom: 'kg' };
    h.db.prdProduct.findMany.mockResolvedValue([plastic]);
    h.db.supSupplierProduct.findMany.mockResolvedValue([
      catalogueEntry(plastic),
    ]);
    const result = await h.run('achat plastique1700dt', { at: '2026-10-22' });
    expect(result.entities).toEqual([]);
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]).toMatchObject({
      actionId: 'purchase',
      amount: 1700,
      currency: 'TND',
      entity: { id: SUPPLIER_ID, source: 'api' },
      product: { id: PRODUCT.id },
    });
    expect(result.suggestions[0].description).toContain(
      '1700 TND TTC avant retenue',
    );
    expect(result.suggestions[0].description).toContain(
      'Tarif 1.250 TND HT/kg au 2026-10-22',
    );
    expect(result.suggestions[0].prefill).toMatchObject({
      amount: '1700',
      entityId: SUPPLIER_ID,
    });
    expect(result.suggestions[0].prefill).not.toHaveProperty('quantity');
  });

  it('returns no suggestion or price when the requested product/unit has no active match', async () => {
    const result = await h.run('achat lait 10kg');
    expect(result).toMatchObject({
      entities: [],
      suggestions: [],
      openWorkflow: null,
    });
    expect(result.notices.join(' ')).toContain('Aucun article actif');
    expect(h.db.prdProduct.findMany.mock.calls[0][0].where?.uom).toEqual({
      in: ['kg', 'kilo', 'kilos', 'kilogramme', 'kilogrammes'],
      mode: 'insensitive',
    });
    expect(h.db.supSupplierProduct.findMany).not.toHaveBeenCalled();
  });

  it('does not invent products or tariffs for a supplier with an empty catalogue', async () => {
    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
    const result = await h.run('Ahmed2500litre');
    expect(result.suggestions[0].product).toBeNull();
    expect(result.suggestions[0].requirements).toEqual(
      expect.arrayContaining([
        'Choisir un article',
        'Tarif fournisseur applicable à renseigner',
      ]),
    );
    expect(result.suggestions[0].prefill).not.toHaveProperty('productId');
    expect(result.suggestions[0].description).not.toContain('Tarif 1.250');
    expect(h.db.supSupplierProduct.findMany).not.toHaveBeenCalled();
  });

  it('requires a tariff rather than displaying an invalid-tax catalogue price', async () => {
    const invalid = catalogueEntry();
    invalid.prices[0].taxCode.status = 'DRAFT';
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
    h.db.supSupplierProduct.findMany.mockResolvedValue([invalid]);
    const result = await h.run('achat lait 10l');
    expect(result.suggestions[0].product?.price).toBeNull();
    expect(result.suggestions[0].requirements).toContain(
      'Tarif fournisseur applicable à renseigner',
    );
    expect(result.suggestions[0].description).not.toContain('Tarif 1.250');
  });

  it.each([20, 21])(
    'offers at most twenty product choices and asks refinement for %i rows',
    async (count) => {
      h.db.prdProduct.findMany.mockResolvedValue(
        Array.from({ length: count }, (_, index) => ({
          ...PRODUCT,
          id: `product-${index}`,
        })),
      );
      const result = await h.run('achat lait 10l');
      if (count === 20) {
        expect(result.suggestions).toHaveLength(20);
        expect(
          result.suggestions.every(
            (suggestion) => suggestion.relevance === undefined,
          ),
        ).toBe(true);
      } else {
        expect(result.suggestions).toEqual([]);
        expect(result.openWorkflow).toBeNull();
        expect(result.notices.join(' ')).toContain(
          'précisez le nom ou le code produit',
        );
      }
    },
  );

  it('offers receipt first and sale second for a real client plus money without an explicit operation', async () => {
    h.db.cusCustomer.findMany.mockResolvedValue([CUSTOMER]);
    const result = await h.run('Ahmed1000dt');
    expect(result.suggestions.map((suggestion) => suggestion.actionId)).toEqual(
      ['ar_payment', 'sale'],
    );
    expect(
      result.suggestions.every(
        (suggestion) =>
          suggestion.entity?.id === CUSTOMER_ID && suggestion.amount === 1000,
      ),
    ).toBe(true);
    expect(
      result.suggestions.every(
        (suggestion) => suggestion.relevance === undefined,
      ),
    ).toBe(true);
    expect(result.suggestions[1].requirements).toContain(
      'Valider les lignes et taxes de vente',
    );
    expect(result.openWorkflow?.href).toContain(
      `/finance/payments?source=authority_x&create=1&customerId=${CUSTOMER_ID}`,
    );
    expect(h.db.prdProduct.findMany).not.toHaveBeenCalled();
    expect(h.db.supSupplierProduct.findMany).not.toHaveBeenCalled();
  });

  it('offers only receipt for explicit encaisser, never queries supplier/employee/product tables', async () => {
    h.db.cusCustomer.findMany.mockResolvedValue([CUSTOMER]);
    const result = await h.run('encaisser Ahmed1000dt');
    expect(result.suggestions.map((suggestion) => suggestion.actionId)).toEqual(
      ['ar_payment'],
    );
    expect(result.suggestions[0]).toMatchObject({
      relevance: 'high',
      prefill: { amount: '1000', entityKind: 'customer' },
    });
    expect(h.db.supSupplier.findMany).not.toHaveBeenCalled();
    expect(h.db.hrEmployee.findMany).not.toHaveBeenCalled();
    expect(h.db.prdProduct.findMany).not.toHaveBeenCalled();
  });

  it('offers a cash-till collection for an unnamed remittance without reading people tables', async () => {
    const result = await h.run('encaissement caisse 500dt');
    expect(result.suggestions.map((suggestion) => suggestion.actionId)).toEqual(
      ['cash_collection'],
    );
    expect(result.suggestions[0]).toMatchObject({
      route: '/cash?source=authority_x&tab=collections&create=1&amount=500',
      amount: 500,
      currency: 'TND',
      entity: null,
      prefill: { amount: '500' },
    });
    expect(result.suggestions[0].requirements).toContain(
      'Choisir le livreur et vérifier la date',
    );
    expect(result.suggestions[0].requirements).not.toContain(
      'Choisir le fournisseur',
    );
    h.reads.forEach((read) => expect(read).not.toHaveBeenCalled());
  });

  it.each([{ denied: [PERMISSION_KEYS.cashCollect] }, { disabled: ['cash'] }])(
    'does not offer a cash collection without the cash gate: %p',
    async (options) => {
      h = setup(options);
      const result = await h.run('encaissement caisse 500dt');
      expect(result.suggestions).toEqual([]);
      expect(result.openWorkflow).toBeNull();
      expect(result.notices.join(' ')).toContain('Aucune opération accessible');
    },
  );

  it('offers only supplier payment for an explicit supplier settlement, not a purchase', async () => {
    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
    const result = await h.run('payer fournisseur Ahmed 1000dt');
    expect(result.suggestions.map((suggestion) => suggestion.actionId)).toEqual(
      ['ap_payment'],
    );
    expect(result.suggestions[0]).toMatchObject({
      route:
        '/finance/banking?source=authority_x&create=1&amount=1000&vendorName=Ahmed',
      amount: 1000,
      entity: { id: SUPPLIER_ID },
    });
    expect(result.suggestions[0].requirements).toContain(
      'Choisir le mode et la source du règlement',
    );
    expect(h.db.cusCustomer.findMany).not.toHaveBeenCalled();
    expect(h.db.hrEmployee.findMany).not.toHaveBeenCalled();
    expect(h.find).not.toHaveBeenCalled();
  });

  it('offers explicit sale with real product/customer but never reads purchase tariffs', async () => {
    h.db.cusCustomer.findMany.mockResolvedValue([CUSTOMER]);
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
    const result = await h.run('vente lait Ahmed 10l pour 100dt');
    expect(result.suggestions.map((suggestion) => suggestion.actionId)).toEqual(
      ['sale'],
    );
    expect(result.suggestions[0]).toMatchObject({
      entity: { id: CUSTOMER_ID },
      product: { id: PRODUCT.id, price: null },
      prefill: { quantity: '10', amount: '100' },
    });
    expect(h.find).toHaveBeenCalledWith(
      expect.objectContaining({
        query: 'lait',
        readPrices: false,
        supplier: null,
      }),
    );
    expect(h.db.supSupplierProduct.findMany).not.toHaveBeenCalled();
    expect(h.db.supSupplier.findMany).not.toHaveBeenCalled();
    expect(h.db.hrEmployee.findMany).not.toHaveBeenCalled();
  });

  it.each([
    { denied: [PERMISSION_KEYS.salesWrite], expected: ['ar_payment'] },
    { disabled: ['sales'], expected: ['ar_payment'] },
    { denied: [PERMISSION_KEYS.financeAllocate], expected: ['sale'] },
    { disabled: ['finance'], expected: ['sale'] },
  ])(
    'filters inaccessible money-based client alternatives: %p',
    async ({ expected, ...options }) => {
      h = setup(options);
      h.db.cusCustomer.findMany.mockResolvedValue([CUSTOMER]);
      const result = await h.run('Ahmed1000dt');
      expect(
        result.suggestions.map((suggestion) => suggestion.actionId),
      ).toEqual(expected);
      expect(result.suggestions[0].relevance).toBe('high');
    },
  );

  it('does not fabricate a contact from a name and amount when every table is empty', async () => {
    const result = await h.run('Ahmed1000dt');
    expect(result).toMatchObject({
      entities: [],
      suggestions: [],
      openWorkflow: null,
    });
    expect(result.notices.join(' ')).toContain('Aucune opération accessible');
  });

  it.each(['supSupplier', 'prdProduct', 'supSupplierProduct'] as const)(
    'propagates %s DB failures rather than returning a fake successful preparation',
    async (delegate) => {
      h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
      h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
      const error = new Error('database unavailable');
      h.db[delegate].findMany.mockRejectedValue(error);
      await expect(h.run('Ahmed2500litre')).rejects.toBe(error);
    },
  );

  it('requires an actual employee and a confirmed bulletin selection for salary payment', async () => {
    h.db.hrEmployee.findMany.mockResolvedValue([EMPLOYEE]);
    const result = await h.run('payer salaire Leïla 1000dt');
    expect(result.suggestions.map((suggestion) => suggestion.actionId)).toEqual(
      ['salary_payment'],
    );
    expect(result.suggestions[0]).toMatchObject({
      entity: { id: EMPLOYEE_ID, kind: 'employee', source: 'api' },
      route: '/hr',
      amount: 1000,
    });
    expect(result.suggestions[0].requirements).toContain(
      'Choisir un bulletin dont la validation est confirmée',
    );
    expect(result.suggestions[0].requirements).toContain(
      'Vérifier le net et le mode de paiement',
    );
    expect(result.suggestions[0].prefill).not.toHaveProperty('bulletinId');
    expect(h.permissions.evaluateMany).toHaveBeenCalledWith(
      USER,
      expect.arrayContaining([PERMISSION_KEYS.hrWageRead]),
      { companyId: COMPANY, siteId: SITE },
    );
    expect(h.db.supSupplier.findMany).not.toHaveBeenCalled();
    expect(h.db.cusCustomer.findMany).not.toHaveBeenCalled();
    expect(h.find).not.toHaveBeenCalled();
  });

  it('prepares a salary advance for a named employee and routes to the advances tab', async () => {
    h.db.hrEmployee.findMany.mockResolvedValue([EMPLOYEE]);
    const result = await h.run('avance Leïla 1000dt');
    expect(result.suggestions.map((suggestion) => suggestion.actionId)).toEqual(
      ['salary_advance'],
    );
    expect(result.suggestions[0]).toMatchObject({
      actionId: 'salary_advance',
      entity: { id: EMPLOYEE_ID, kind: 'employee', source: 'api' },
      route: `/hr?source=authority_x&tab=advances&create=1&employeeId=${EMPLOYEE_ID}&amount=1000`,
      amount: 1000,
    });
    expect(result.suggestions[0].requirements).toContain(
      'Vérifier la fiche employé et la période',
    );
    expect(h.db.supSupplier.findMany).not.toHaveBeenCalled();
    expect(h.db.cusCustomer.findMany).not.toHaveBeenCalled();
    expect(h.find).not.toHaveBeenCalled();
  });

  it('does not substitute a supplier/customer with the same name for a missing employee', async () => {
    h.db.supSupplier.findMany.mockResolvedValue([
      { ...SUPPLIER, party: { legalName: 'Leïla' } },
    ]);
    h.db.cusCustomer.findMany.mockResolvedValue([
      { ...CUSTOMER, nickname: 'Leïla' },
    ]);
    const result = await h.run('payer salaire Leïla 1000dt');
    expect(result).toMatchObject({
      entities: [],
      suggestions: [],
      openWorkflow: null,
    });
    expect(h.db.supSupplier.findMany).not.toHaveBeenCalled();
    expect(h.db.cusCustomer.findMany).not.toHaveBeenCalled();
  });

  it.each([
    { denied: [PERMISSION_KEYS.hrWageRead] },
    { denied: [PERMISSION_KEYS.hrEmployeeWrite] },
    { denied: [PERMISSION_KEYS.hrEmployeeRead] },
    { disabled: ['hr'] },
  ])(
    'does not offer salary without every required HR gate: %p',
    async (options) => {
      h = setup(options);
      h.db.hrEmployee.findMany.mockResolvedValue([EMPLOYEE]);
      const result = await h.run('payer salaire Leïla 1000dt');
      expect(result.suggestions).toEqual([]);
      expect(result.openWorkflow).toBeNull();
      if (
        'disabled' in options ||
        options.denied?.some((key) => key === PERMISSION_KEYS.hrEmployeeRead)
      ) {
        expect(h.db.hrEmployee.findMany).not.toHaveBeenCalled();
        expect(result.entities).toEqual([]);
      }
    },
  );

  it('treats a transfer to a real employee as salary preparation, not an unrestricted bank transfer', async () => {
    h.db.hrEmployee.findMany.mockResolvedValue([EMPLOYEE]);
    const result = await h.run('virement Leïla 1000dt');
    expect(result.suggestions.map((suggestion) => suggestion.actionId)).toEqual(
      ['salary_payment'],
    );
    expect(result.suggestions[0].requirements).toContain(
      'Choisir un bulletin dont la validation est confirmée',
    );
  });

  it('respects an explicit as-of date in catalogue filtering, descriptions and workflow prefill', async () => {
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
    h.db.supSupplierProduct.findMany.mockResolvedValue([catalogueEntry()]);
    const result = await h.run('achat lait 10l', { at: '2026-10-02' });
    expect(h.find).toHaveBeenCalledWith(
      expect.objectContaining({ at: '2026-10-02' }),
    );
    expect(
      h.db.supSupplierProduct.findMany.mock.calls[0][0].include?.prices,
    ).toMatchObject({
      where: { validFrom: { lte: new Date('2026-10-02T00:00:00Z') } },
    });
    expect(result.suggestions[0].description).toContain('au 2026-10-02');
    expect(result.openWorkflow?.prefill.at).toBe('2026-10-02');
  });

  it('defaults the date to Africa/Tunis rather than the UTC day around midnight', async () => {
    jest.useFakeTimers().setSystemTime(new Date('2026-10-22T23:30:00Z'));
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
    const result = await h.run('achat lait 10l');
    expect(h.find).toHaveBeenCalledWith(
      expect.objectContaining({ at: '2026-10-23' }),
    );
    expect(result.openWorkflow?.prefill.at).toBe('2026-10-23');
  });

  it('understands scattered wording and calculates the total from the typed unit price', async () => {
    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
    h.db.supSupplierProduct.findMany.mockResolvedValue([catalogueEntry()]);
    const result = await h.run('1000 l lait à 1,2 dt achat Ahmed', {
      at: '2026-10-22',
    });
    expect(result.entities).toEqual([
      expect.objectContaining({ id: SUPPLIER_ID, kind: 'supplier' }),
    ]);
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]).toMatchObject({
      actionId: 'purchase',
      amount: 1200,
      currency: 'TND',
      product: { id: PRODUCT.id },
      prefill: {
        quantity: '1000',
        uom: 'L',
        amount: '1200',
        entityId: SUPPLIER_ID,
      },
    });
    expect(result.suggestions[0].requirements).not.toContain(
      'Tarif fournisseur applicable à renseigner',
    );
    expect(result.suggestions[0].description).toContain(
      'Calcul : 1000 L × 1.2 TND = 1200 TND',
    );
  });

  it('understands reversed supplier payment wording', async () => {
    h.db.supSupplier.findMany.mockResolvedValue([SUPPLIER]);
    const result = await h.run('fournisseur Ahmed payer 500 dt');
    expect(result.suggestions.map((suggestion) => suggestion.actionId)).toEqual(
      ['ap_payment'],
    );
    expect(result.suggestions[0]).toMatchObject({
      entity: { id: SUPPLIER_ID, kind: 'supplier' },
      amount: 500,
      prefill: { amount: '500' },
    });
  });

  it('calculates a sale total from the typed unit price for a scattered sentence', async () => {
    h.db.cusCustomer.findMany.mockResolvedValue([CUSTOMER]);
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
    const result = await h.run('10 u lait à 5 dt vente Ahmed');
    expect(result.suggestions.map((suggestion) => suggestion.actionId)).toEqual(
      ['sale'],
    );
    expect(result.suggestions[0]).toMatchObject({
      entity: { id: CUSTOMER_ID, kind: 'customer' },
      product: { id: PRODUCT.id, price: null },
      amount: 50,
      currency: 'TND',
      prefill: { quantity: '10', uom: 'unité', amount: '50' },
    });
    expect(result.suggestions[0].description).toContain(
      'Calcul : 10 unité × 5 TND = 50 TND',
    );
  });
});

describe('IntentPrepareService recent posted purchase replay', () => {
  const LINE_ID = 'ffffffff-ffff-4fff-8fff-ffffffffffff';
  const PO_ID = '99999999-9999-4999-8999-999999999999';
  const LINE = {
    id: LINE_ID,
    qty: new Prisma.Decimal('1000.000'),
    unitPrice: new Prisma.Decimal('1.250'),
    productId: PRODUCT.id,
    receipt: { poId: PO_ID },
  };
  const PO = {
    id: PO_ID,
    number: 'PO-1',
    supplierId: SUPPLIER_ID,
    currency: 'TND',
  };
  let h: ReturnType<typeof setup>;
  beforeEach(() => {
    h = setup();
  });
  afterEach(() => {
    expect(h.mutation).not.toHaveBeenCalled();
  });

  it('replays a real posted receipt line without reading the catalogue', async () => {
    h.db.procReceiptLine.findFirst.mockResolvedValue(LINE);
    h.db.procPo.findFirst.mockResolvedValue(PO);
    h.db.supSupplier.findFirst.mockResolvedValue(SUPPLIER);
    h.db.prdProduct.findFirst.mockResolvedValue(PRODUCT);
    const result = await h.run('achat', {
      recentPurchaseId: LINE_ID,
      at: '2026-10-22',
    });
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0]).toMatchObject({
      actionId: 'purchase',
      amount: 1250,
      currency: 'TND',
      relevance: 'high',
      score: 70,
      entity: { id: SUPPLIER_ID, kind: 'supplier', source: 'api' },
      product: { id: PRODUCT.id, price: null },
      prefill: {
        quantity: '1000',
        uom: 'L',
        amount: '1250.000',
        entityId: SUPPLIER_ID,
        productId: PRODUCT.id,
        at: '2026-10-22',
      },
    });
    expect(result.suggestions[0].description).toContain('1250.000 TND');
    expect(result.suggestions[0].requirements).toContain(
      'Tarif fournisseur applicable à renseigner',
    );
    expect(result.openWorkflow).toEqual({
      href: `/procurement?source=authority_x&tab=pos&create=1&supplierId=${SUPPLIER_ID}&supplierName=Ahmed&productId=${PRODUCT.id}&productName=LAIT+%E2%80%94+Lait&quantity=1000&uom=L&amount=1250`,
      prefill: result.suggestions[0].prefill,
    });
    expect(h.db.procReceiptLine.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: LINE_ID,
          companyId: COMPANY,
          receipt: expect.objectContaining({
            companyId: COMPANY,
            kind: 'RECEIPT',
            status: 'POSTED',
            deletedAt: null,
          }),
        }),
      }),
    );
    expect(h.find).not.toHaveBeenCalled();
    h.reads.forEach((read) => expect(read).not.toHaveBeenCalled());
  });

  it.each([
    { denied: [PERMISSION_KEYS.procurementReceiptPost] },
    { denied: [PERMISSION_KEYS.productsRead] },
    { disabled: ['procurement'] },
    { disabled: ['products'] },
  ])(
    'checks the purchase gates before reading the receipt: %p',
    async (options) => {
      h = setup(options);
      const result = await h.run('achat', { recentPurchaseId: LINE_ID });
      expect(result.suggestions).toEqual([]);
      expect(result.notices.join(' ')).toContain('droits ou modules');
      expect(h.db.procReceiptLine.findFirst).not.toHaveBeenCalled();
    },
  );

  it('refuses a receipt line that is missing, unposted or from another company', async () => {
    const result = await h.run('achat', { recentPurchaseId: LINE_ID });
    expect(result.suggestions).toEqual([]);
    expect(result.notices.join(' ')).toContain('plus disponible');
    expect(h.db.procPo.findFirst).not.toHaveBeenCalled();
  });

  it('refuses a purchase order outside the company or in a foreign currency', async () => {
    h.db.procReceiptLine.findFirst.mockResolvedValue(LINE);
    const missing = await h.run('achat', { recentPurchaseId: LINE_ID });
    expect(missing.notices.join(' ')).toContain('bon de commande');
    expect(h.db.supSupplier.findFirst).not.toHaveBeenCalled();

    h.db.procPo.findFirst.mockResolvedValue({ ...PO, currency: 'EUR' });
    const foreign = await h.run('achat', { recentPurchaseId: LINE_ID });
    expect(foreign.suggestions).toEqual([]);
    expect(foreign.notices.join(' ')).toContain('devise étrangère');
    expect(h.db.supSupplier.findFirst).not.toHaveBeenCalled();
  });

  it('refuses an inactive supplier or product instead of inventing labels', async () => {
    h.db.procReceiptLine.findFirst.mockResolvedValue(LINE);
    h.db.procPo.findFirst.mockResolvedValue(PO);
    const result = await h.run('achat', { recentPurchaseId: LINE_ID });
    expect(result.suggestions).toEqual([]);
    expect(result.notices.join(' ')).toContain('plus actif');
    expect(h.find).not.toHaveBeenCalled();
  });
});

describe('IntentPrepareService audit guarantees', () => {
  let h: ReturnType<typeof setup>;
  afterEach(() => {
    expect(h.mutation).not.toHaveBeenCalled();
  });

  it('requires litres for a fuel fill even when a weight quantity is typed', async () => {
    h = setup();
    h.resolve.mockResolvedValue([]);
    const result = await h.run('plein 50 kg gasoil 120 dt');
    expect(result.suggestions).toHaveLength(1);
    expect(result.suggestions[0].actionId).toBe('fuel_fill');
    expect(result.suggestions[0].requirements).toContain(
      'Préciser le volume en litres',
    );
    expect(result.suggestions[0].amount).toBe(120);
  });

  it('discloses the rounded line total when amount ÷ quantity has three decimals', async () => {
    h = setup();
    const plastic = { ...PRODUCT, sku: 'TOM', name: 'Tomate', uom: 'kg' };
    h.db.prdProduct.findMany.mockResolvedValue([plastic]);
    h.db.supSupplierProduct.findMany.mockResolvedValue([
      catalogueEntry(plastic),
    ]);
    const result = await h.run('achat 3 kg tomate 2 dt', {
      at: '2026-10-22',
    });
    expect(result.suggestions[0].description).toContain(
      'Arrondi ligne : 3 kg × 0.667 TND = 2.001 TND',
    );
  });

  it('labels a catalogue-computed purchase total with its price basis, not TTC', async () => {
    h = setup();
    h.db.prdProduct.findMany.mockResolvedValue([PRODUCT]);
    h.db.supSupplierProduct.findMany.mockResolvedValue([catalogueEntry()]);
    const result = await h.run('Ahmed2500litre', { at: '2026-10-22' });
    expect(result.suggestions[0].description).toContain('3125 TND HT');
    expect(result.suggestions[0].description).not.toContain(
      '3125 TND TTC avant retenue',
    );
  });

  it('binds the suggestion id to the parsed values', async () => {
    h = setup();
    const plastic = { ...PRODUCT, sku: 'PLAST', name: 'Plastique', uom: 'kg' };
    h.db.prdProduct.findMany.mockResolvedValue([plastic]);
    h.db.supSupplierProduct.findMany.mockResolvedValue([
      catalogueEntry(plastic),
    ]);
    const first = await h.run('achat plastique1700dt', { at: '2026-10-22' });
    const second = await h.run('achat plastique1800dt', { at: '2026-10-22' });
    expect(first.suggestions[0].id).not.toBe(second.suggestions[0].id);
  });
});

describe('IntentPrepareDto boundary validation', () => {
  it('accepts a real leap date and selected UUID/kind', async () => {
    const dto = Object.assign(new IntentPrepareDto(), {
      raw: 'Ahmed2500litre',
      at: '2028-02-29',
      entityId: SUPPLIER_ID,
      entityKind: 'supplier',
      recentPurchaseId: 'ffffffff-ffff-4fff-8fff-ffffffffffff',
    });
    await expect(validate(dto)).resolves.toEqual([]);
  });

  it('accepts omitted optional fields', async () => {
    await expect(
      validate(Object.assign(new IntentPrepareDto(), { raw: 'Ahmed' })),
    ).resolves.toEqual([]);
  });

  it.each([
    '2026-02-29',
    '2026-04-31',
    '2026-13-01',
    '0000-01-01',
    '2026-1-01',
    '2026-10-22T00:00:00Z',
    null,
  ])('rejects invalid as-of date %p', async (at) => {
    const errors = await validate(
      Object.assign(new IntentPrepareDto(), { raw: 'Ahmed', at }),
    );
    expect(errors.map((error) => error.property)).toContain('at');
  });

  it.each([
    { raw: 'x'.repeat(513) },
    { raw: 100 },
    { raw: null },
    { entityId: 'not-a-uuid' },
    { entityId: null },
    { recentPurchaseId: 'not-a-uuid' },
    { recentPurchaseId: null },
    { entityKind: 'vendor' },
    { entityKind: null },
  ])('rejects malformed boundary fields %p', async (invalid) => {
    const errors = await validate(
      Object.assign(new IntentPrepareDto(), { raw: 'Ahmed', ...invalid }),
    );
    expect(errors.map((error) => error.property)).toEqual(Object.keys(invalid));
  });
});
