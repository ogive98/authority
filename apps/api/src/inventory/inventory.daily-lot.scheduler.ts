import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
  Optional,
} from '@nestjs/common';
import { ModModuleStatus, SetLevel } from '@prisma/client';
import { JobEnqueueService } from '../thunder-core/jobs/job-enqueue.service';
import {
  THUNDER_JOB_TYPES,
  thunderScheduleTickMs,
} from '../thunder-core/thunder.constants';
import { PrismaService } from '../prisma/prisma.service';
import { buildScopeKey } from '../settings/settings.constants';
import {
  INVENTORY_SETTING_DEFAULTS,
  INVENTORY_SETTING_KEYS,
} from './inventory.constants';
import { bindInventoryDailyLotsRunner } from './inventory-daily-lots.runner';
import { InventoryService } from './inventory.service';
import { shouldRunDailyGen, tunisClock } from './inventory.shelf';

const HOUR_CACHE_TTL_MS = 5 * 60_000;

/**
 * D101 — at the configured Tunis hour, enqueue the Thunder daily-lots job.
 * Thunder owns execution (BullMQ workers, or the inline executor without Redis).
 */
@Injectable()
export class InventoryDailyLotScheduler
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(InventoryDailyLotScheduler.name);
  private timer: NodeJS.Timeout | null = null;
  private readonly lastRunByCompany = new Map<string, string>();
  private readonly hourCache = new Map<
    string,
    { hour: number; expiresAt: number }
  >();
  private ticking = false;

  constructor(
    private readonly prisma: PrismaService,
    private readonly inventory: InventoryService,
    @Optional() private readonly jobs?: JobEnqueueService,
  ) {}

  onModuleInit(): void {
    bindInventoryDailyLotsRunner((companyId, opts) =>
      this.inventory.generateDailyCheeseLots(companyId, opts),
    );
    if (process.env.NODE_ENV === 'test') {
      return;
    }
    this.timer = setInterval(() => {
      void this.tick();
    }, thunderScheduleTickMs());
    // Fire once shortly after boot (idempotent) so demos don't wait until midnight.
    setTimeout(() => void this.tick(), 5_000);
    this.logger.log(
      'Daily cheese lot scheduler armed (Africa/Tunis, default hour=0)',
    );
  }

  onModuleDestroy(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async tick(): Promise<void> {
    if (this.ticking) return;
    this.ticking = true;
    try {
      const clock = tunisClock();
      const states = await this.prisma.modModuleState.findMany({
        where: { moduleKey: 'inventory', status: ModModuleStatus.ENABLED },
        select: { companyId: true },
      });
      for (const state of states) {
        const hour = await this.resolveHour(state.companyId);
        const last = this.lastRunByCompany.get(state.companyId) ?? null;
        if (!shouldRunDailyGen(clock, hour, last)) continue;
        try {
          if (await this.dispatch(state.companyId, clock.date)) {
            this.lastRunByCompany.set(state.companyId, clock.date);
          }
        } catch (err) {
          this.logger.warn(
            `daily lots failed company=${state.companyId}: ${
              err instanceof Error ? err.message : 'unknown'
            }`,
          );
        }
      }
    } catch (err) {
      // A Prisma outage must not reject the timer promise and kill the API.
      this.logger.warn(
        `daily lots schedule skipped: ${
          err instanceof Error ? err.message : 'unknown'
        }`,
      );
    } finally {
      this.ticking = false;
    }
  }

  private async dispatch(
    companyId: string,
    packDate: string,
  ): Promise<boolean> {
    if (!this.jobs) {
      this.logger.warn(
        `daily lots skipped company=${companyId}: Thunder enqueue unavailable`,
      );
      return false;
    }
    const result = await this.jobs.enqueue({
      jobType: THUNDER_JOB_TYPES.inventoryDailyLots,
      companyId,
      queue: 'ops',
      priority: 4,
      idempotencyKey: `inventory.dailyLots:${companyId}:${packDate}`,
      payload: { packDate },
    });
    this.logger.log(
      `daily lots ${result.status} company=${companyId} pack=${packDate}`,
    );
    return result.status !== 'FAILED';
  }

  private async resolveHour(companyId: string): Promise<number> {
    const cached = this.hourCache.get(companyId);
    if (cached && cached.expiresAt > Date.now()) return cached.hour;

    const key = INVENTORY_SETTING_KEYS.DAILY_LOT_GEN_HOUR_TUNIS;
    const fallback = INVENTORY_SETTING_DEFAULTS[key];
    const row = await this.prisma.setValue.findFirst({
      where: {
        defKey: key,
        scopeKey: buildScopeKey(SetLevel.COMPANY, { companyId }),
      },
    });
    let hour: number = fallback;
    const raw = row?.valueJson;
    if (typeof raw === 'number') {
      hour = Math.trunc(raw);
    } else if (typeof raw === 'string') {
      const n = Number(raw.replace(/^"|"$/g, ''));
      if (Number.isFinite(n)) hour = Math.trunc(n);
    }
    this.hourCache.set(companyId, {
      hour,
      expiresAt: Date.now() + HOUR_CACHE_TTL_MS,
    });
    return hour;
  }
}
