import { ConflictException } from '@nestjs/common';
import { validate } from 'class-validator';
import type { PrismaService } from '../../prisma/prisma.service';
import { IntentPreferencesDto } from './intent-preferences.dto';
import { IntentPreferencesService } from './intent-preferences.service';

const COMPANY = '00000000-0000-4000-8000-000000000001';
const USER = '00000000-0000-4000-8000-000000000003';
const context = { companyId: COMPANY, userId: USER };
const SCOPE = `user:${COMPANY}:${USER}`;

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
    prisma,
    service: new IntentPreferencesService(prisma as unknown as PrismaService),
  };
}

describe('IntentPreferencesService', () => {
  it('starts with no default and no automatic pre-check', async () => {
    const { service } = setup();
    await expect(service.get(context)).resolves.toEqual({
      defaultPaymentMethod: null,
      autoActions: [],
      version: 0,
    });
  });

  it('saves canonical actions and default method with CAS', async () => {
    const { service } = setup();
    const saved = await service.save(context, {
      autoActions: ['transfer_order', 'post_accounting'],
      defaultPaymentMethod: 'transfer',
      version: 0,
    });
    expect(saved).toEqual({
      defaultPaymentMethod: 'transfer',
      autoActions: ['post_accounting', 'transfer_order'],
      version: 1,
    });
    await expect(service.get(context)).resolves.toEqual(saved);
    const cleared = await service.save(context, {
      autoActions: [],
      defaultPaymentMethod: null,
      version: 1,
    });
    expect(cleared).toEqual({
      defaultPaymentMethod: null,
      autoActions: [],
      version: 2,
    });
  });

  it('refuses a stale version instead of overwriting newer preferences', async () => {
    const { service } = setup();
    await service.save(context, {
      autoActions: ['post_accounting'],
      defaultPaymentMethod: 'cash',
      version: 0,
    });
    await expect(
      service.save(context, {
        autoActions: ['transfer_order'],
        defaultPaymentMethod: null,
        version: 3,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('fails closed on corrupted stored preferences', async () => {
    const { rows, service } = setup();
    rows.set(SCOPE, {
      valueJson: {
        autoActions: ['execute_everything'],
        defaultPaymentMethod: null,
      },
      version: 2,
      deletedAt: null,
    });
    await expect(service.get(context)).rejects.toBeInstanceOf(
      ConflictException,
    );
  });

  it('validates the DTO: known unique actions and known methods only', async () => {
    const valid = Object.assign(new IntentPreferencesDto(), {
      autoActions: ['post_accounting', 'transfer_order'],
      defaultPaymentMethod: 'cheque',
      version: 0,
    });
    await expect(validate(valid)).resolves.toHaveLength(0);
    for (const patch of [
      { autoActions: ['print_preview', 'print_preview'] },
      { autoActions: ['not_an_action'] },
      { autoActions: [], defaultPaymentMethod: 'bitcoin' },
      { autoActions: [], version: -1 },
    ]) {
      const dto = Object.assign(
        new IntentPreferencesDto(),
        { autoActions: [], version: 0 },
        patch,
      );
      expect((await validate(dto)).length).toBeGreaterThan(0);
    }
  });
});
