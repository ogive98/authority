import type { Prisma } from '@prisma/client';
import type { PrismaService } from '../prisma/prisma.service';

export type SetDefSeed = {
  key: string;
  valueType: string;
  defaultJson: Prisma.InputJsonValue;
  description?: string;
};

const ensuredByClient = new WeakMap<object, Map<string, Promise<void>>>();

/**
 * Read paths call resolvers on every request; re-seeding set_def each time
 * cost one write round-trip per key (21 for GL mapping). Seed once per
 * process, and only retry after a failed attempt.
 */
export function ensureSetDefsOnce(
  prisma: Pick<PrismaService, 'setDef'>,
  id: string,
  defs: SetDefSeed[],
): Promise<void> {
  const ensured =
    ensuredByClient.get(prisma) ?? new Map<string, Promise<void>>();
  ensuredByClient.set(prisma, ensured);
  const cached = ensured.get(id);
  if (cached) return cached;

  const run = Promise.all(
    defs.map((def) =>
      prisma.setDef.upsert({
        where: { key: def.key },
        update: {
          valueType: def.valueType,
          defaultJson: def.defaultJson,
          description: def.description,
          isPrefOnly: true,
        },
        create: {
          key: def.key,
          valueType: def.valueType,
          defaultJson: def.defaultJson,
          description: def.description,
          isPrefOnly: true,
        },
      }),
    ),
  ).then(() => undefined);
  ensured.set(id, run);
  run.catch(() => ensured.delete(id));
  return run;
}
