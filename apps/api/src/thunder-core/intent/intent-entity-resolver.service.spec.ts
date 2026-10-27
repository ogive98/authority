import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../../prisma/prisma.service';
import { IntentEntityResolver } from './intent-entity-resolver.service';

// Keep environment loading and real database connections outside these unit tests.
jest.mock('../../prisma/prisma.service', () => ({ PrismaService: class {} }));

type Customer = {
  id: string;
  code: string;
  nickname: string | null;
  party: { legalName: string };
};
type Supplier = { id: string; code: string; party: { legalName: string } };
type Employee = { id: string; matricule: string; displayName: string };
const COMPANY = '00000000-0000-4000-8000-000000000001';

function setup() {
  const db = {
    cusCustomer: {
      findMany: jest
        .fn<Promise<Customer[]>, [Prisma.CusCustomerFindManyArgs]>()
        .mockResolvedValue([]),
    },
    supSupplier: {
      findMany: jest
        .fn<Promise<Supplier[]>, [Prisma.SupSupplierFindManyArgs]>()
        .mockResolvedValue([]),
    },
    hrEmployee: {
      findMany: jest
        .fn<Promise<Employee[]>, [Prisma.HrEmployeeFindManyArgs]>()
        .mockResolvedValue([]),
    },
  };
  return {
    db,
    resolver: new IntentEntityResolver(db as unknown as PrismaService),
  };
}

const contains = (text: string) => ({ contains: text, mode: 'insensitive' });

describe('IntentEntityResolver', () => {
  it.each([null, '', ' \n ', 'a', ' a '])(
    'does not query for a missing or short search: %p',
    async (query) => {
      const { db, resolver } = setup();
      await expect(
        resolver.resolve(COMPANY, query, ['supplier', 'customer', 'employee']),
      ).resolves.toEqual([]);
      for (const delegate of Object.values(db))
        expect(delegate.findMany).not.toHaveBeenCalled();
    },
  );

  it.each([{ kinds: [] }, { kinds: ['contact'] }] as const)(
    'does not invent a contact delegate for kinds $kinds',
    async ({ kinds }) => {
      const { db, resolver } = setup();
      await expect(
        resolver.resolve(COMPANY, 'Ahmed', [...kinds]),
      ).resolves.toEqual([]);
      for (const delegate of Object.values(db))
        expect(delegate.findMany).not.toHaveBeenCalled();
    },
  );

  it('reads only the requested supplier projection with active tenant scope and the refinement sentinel', async () => {
    const { db, resolver } = setup();
    db.supSupplier.findMany.mockResolvedValue([
      { id: 'supplier-id', code: 'SUP-A', party: { legalName: 'Ahmed' } },
    ]);
    await expect(
      resolver.resolve(COMPANY, ' Ahmed ', ['supplier']),
    ).resolves.toEqual([
      {
        id: 'supplier-id',
        kind: 'supplier',
        label: 'Ahmed',
        code: 'SUP-A',
        score: 100,
        source: 'api',
      },
    ]);
    expect(db.supSupplier.findMany).toHaveBeenCalledWith({
      where: {
        companyId: COMPANY,
        deletedAt: null,
        status: 'ACTIVE',
        OR: [
          { code: contains('Ahmed') },
          { party: { legalName: contains('Ahmed') } },
        ],
      },
      select: { id: true, code: true, party: { select: { legalName: true } } },
      orderBy: { code: 'asc' },
      take: 21,
    });
    expect(db.cusCustomer.findMany).not.toHaveBeenCalled();
    expect(db.hrEmployee.findMany).not.toHaveBeenCalled();
  });

  it('scopes customer nickname/legal-name and employee matricule/name reads without fetching private fields', async () => {
    const { db, resolver } = setup();
    db.cusCustomer.findMany.mockResolvedValue([
      {
        id: 'c1',
        code: 'C1',
        nickname: ' Ahmed ',
        party: { legalName: 'Legal One' },
      },
      {
        id: 'c2',
        code: 'C2',
        nickname: '  ',
        party: { legalName: 'Ahmed SARL' },
      },
      {
        id: 'c3',
        code: 'C3',
        nickname: null,
        party: { legalName: 'Ben Ahmed' },
      },
    ]);
    db.hrEmployee.findMany.mockResolvedValue([
      { id: 'e1', matricule: 'Ahmed', displayName: 'Employé' },
    ]);
    const hits = await resolver.resolve(COMPANY, 'Ahmed', [
      'customer',
      'employee',
    ]);
    expect(db.cusCustomer.findMany).toHaveBeenCalledWith({
      where: {
        companyId: COMPANY,
        deletedAt: null,
        status: 'ACTIVE',
        OR: [
          { code: contains('Ahmed') },
          { nickname: contains('Ahmed') },
          { party: { legalName: contains('Ahmed') } },
        ],
      },
      select: {
        id: true,
        code: true,
        nickname: true,
        party: { select: { legalName: true } },
      },
      orderBy: { code: 'asc' },
      take: 21,
    });
    expect(db.hrEmployee.findMany).toHaveBeenCalledWith({
      where: {
        companyId: COMPANY,
        deletedAt: null,
        status: 'ACTIVE',
        OR: [
          { matricule: contains('Ahmed') },
          { displayName: contains('Ahmed') },
        ],
      },
      select: { id: true, matricule: true, displayName: true },
      orderBy: { matricule: 'asc' },
      take: 21,
    });
    expect(
      hits.map(({ id, label, score, source }) => ({
        id,
        label,
        score,
        source,
      })),
    ).toEqual([
      { id: 'c1', label: 'Ahmed', score: 100, source: 'api' },
      { id: 'e1', label: 'Employé', score: 100, source: 'api' },
      { id: 'c2', label: 'Ahmed SARL', score: 80, source: 'api' },
      { id: 'c3', label: 'Ben Ahmed', score: 55, source: 'api' },
    ]);
    expect(db.supSupplier.findMany).not.toHaveBeenCalled();
  });

  it('ranks actual matches accent-insensitively and sorts equal scores by label without dropping ambiguity', async () => {
    const { db, resolver } = setup();
    db.supSupplier.findMany.mockResolvedValue([
      { id: 'later', code: 'S1', party: { legalName: 'Zed Ahmed' } },
      { id: 'exact', code: 'S2', party: { legalName: 'Áhmed' } },
      { id: 'earlier', code: 'S3', party: { legalName: 'Ben Ahmed' } },
      { id: 'prefix', code: 'S4', party: { legalName: 'Ahmed SARL' } },
    ]);
    const hits = await resolver.resolve(COMPANY, 'AHMED', ['supplier']);
    expect(hits.map((hit) => [hit.id, hit.score])).toEqual([
      ['exact', 100],
      ['prefix', 80],
      ['earlier', 55],
      ['later', 55],
    ]);
  });

  it('uses a bounded deduplicated word search only when requested', async () => {
    const { db, resolver } = setup();
    const query = 'lait Ahmed Ahmed a bb cc dd ee ff gg hh';
    db.supSupplier.findMany.mockResolvedValue([
      { id: 's1', code: 'S1', party: { legalName: 'Ahmed' } },
    ]);
    const hits = await resolver.resolve(COMPANY, query, ['supplier'], true);
    const terms = [query, 'lait', 'Ahmed', 'bb', 'cc', 'dd', 'ee', 'ff'];
    expect(db.supSupplier.findMany.mock.calls[0][0].where?.OR).toEqual(
      terms.flatMap((term) => [
        { code: contains(term) },
        { party: { legalName: contains(term) } },
      ]),
    );
    expect(hits[0].score).toBe(100);
    await resolver.resolve(COMPANY, 'lait Ahmed', ['supplier']);
    expect(db.supSupplier.findMany.mock.calls[1][0].where?.OR).toEqual([
      { code: contains('lait Ahmed') },
      { party: { legalName: contains('lait Ahmed') } },
    ]);
  });

  it('returns no synthetic entity when all permitted tables return no rows', async () => {
    const { resolver } = setup();
    await expect(
      resolver.resolve(COMPANY, 'Ahmed', ['supplier', 'customer', 'employee']),
    ).resolves.toEqual([]);
  });

  it.each(['supSupplier', 'cusCustomer', 'hrEmployee'] as const)(
    'propagates %s errors rather than replacing missing data with fake matches',
    async (delegate) => {
      const { db, resolver } = setup();
      const error = new Error('database unavailable');
      db[delegate].findMany.mockRejectedValue(error);
      await expect(
        resolver.resolve(COMPANY, 'Ahmed', [
          'supplier',
          'customer',
          'employee',
        ]),
      ).rejects.toBe(error);
    },
  );
});
