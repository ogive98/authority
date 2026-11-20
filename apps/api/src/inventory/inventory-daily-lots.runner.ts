import type { Prisma } from '@prisma/client';
import type { JobExecutionContext } from '../thunder-core/jobs/job.types';

export type DailyLotsRunResult = {
  packDate: string;
  created: number;
  skipped: number;
};

type DailyLotsRunner = (
  companyId: string,
  opts: { packDate: string },
) => Promise<DailyLotsRunResult>;

let runner: DailyLotsRunner | null = null;

/** Bound by InventoryDailyLotScheduler.onModuleInit — Thunder HOW handler stays DI-free. */
export function bindInventoryDailyLotsRunner(fn: DailyLotsRunner): void {
  runner = fn;
}

export async function executeInventoryDailyLotsJob(
  context: JobExecutionContext,
): Promise<Prisma.InputJsonValue> {
  if (!runner) {
    throw new Error('Inventory daily lots runner not bound');
  }
  const companyId = context.companyId;
  if (!companyId) {
    throw new Error('companyId required for inventory.dailyLots.generate.v1');
  }
  const packDate =
    typeof context.payload?.packDate === 'string'
      ? context.payload.packDate
      : null;
  if (!packDate) {
    throw new Error('packDate required in payload');
  }
  const result = await runner(companyId, { packDate });
  return { ...result, thunderJobId: context.jobId };
}
