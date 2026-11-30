import { BadRequestException, ConflictException } from '@nestjs/common';
import type { PrismaService } from '../../prisma/prisma.service';
import { IntentAliasesService } from './intent-aliases.service';

const COMPANY = '00000000-0000-4000-8000-000000000001';
const USER = '00000000-0000-4000-8000-000000000003';
const context = { companyId: COMPANY, userId: USER };

function setup() {
  const rows = new Map<
    string,
    { valueJson: unknown; version: number; deletedAt: Date | null }
  >();
  const prisma = {
    setValue: {
      findUnique: async ({
        where,
      }: {
        where: { defKey_scopeKey: { scopeKey: string } };
      }) => rows.get(where.defKey_scopeKey.scopeKey) ?? null,
      create: async ({
        data,
      }: {
        data: { scopeKey: string; valueJson: unknown; version: number };
      }) => {
        const row = {
          valueJson: data.valueJson,
          version: data.version,
          deletedAt: null,
        };
        rows.set(data.scopeKey, row);
        return row;
      },
      updateMany: async ({
        where,
        data,
      }: {
        where: { scopeKey: string; version: number };
        data: { valueJson: unknown };
      }) => {
        const row = rows.get(where.scopeKey);
        if (!row || row.version !== where.version || row.deletedAt)
          return { count: 0 };
        row.valueJson = data.valueJson;
        row.version += 1;
        return { count: 1 };
      },
      findUniqueOrThrow: async ({
        where,
      }: {
        where: { defKey_scopeKey: { scopeKey: string } };
      }) => rows.get(where.defKey_scopeKey.scopeKey),
    },
    setDef: { upsert: async () => ({}) },
    $transaction: async <T>(fn: (tx: unknown) => Promise<T>) => fn(prisma),
  };
  return {
    rows,
    service: new IntentAliasesService(prisma as unknown as PrismaService),
  };
}

describe('IntentAliasesService', () => {
  it('starts empty', async () => {
    const { service } = setup();
    await expect(service.list(context)).resolves.toEqual({
      aliases: [],
      version: 0,
    });
  });

  it('saves and expands a shorthand, keeping extra tokens', async () => {
    const { service } = setup();
    const saved = await service.save(context, {
      aliases: [{ alias: 'plein1', raw: 'plein 123 TUN 4567' }],
      version: 0,
    });
    expect(saved.version).toBe(1);
    await expect(service.list(context)).resolves.toEqual(saved);
    await expect(service.expand(context, 'plein1 60l 130dt')).resolves.toBe(
      'plein 123 TUN 4567 60l 130dt',
    );
    await expect(service.expand(context, 'plein1')).resolves.toBe(
      'plein 123 TUN 4567',
    );
    await expect(service.expand(context, 'plein 60l')).resolves.toBe(
      'plein 60l',
    );
  });

  it('rejects duplicate and reserved shorthands', async () => {
    const { service } = setup();
    await expect(
      service.save(context, {
        aliases: [
          { alias: 'cli1', raw: 'mouvements Ahmed' },
          { alias: 'CLI1', raw: 'mouvements Leila' },
        ],
        version: 0,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
    await expect(
      service.save(context, {
        aliases: [{ alias: 'plein', raw: 'plein 123 TUN 4567' }],
        version: 0,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('refuses a stale version', async () => {
    const { service } = setup();
    await service.save(context, {
      aliases: [{ alias: 'cli1', raw: 'mouvements Ahmed' }],
      version: 0,
    });
    await expect(
      service.save(context, {
        aliases: [{ alias: 'cli2', raw: 'mouvements Leila' }],
        version: 2,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });
});
