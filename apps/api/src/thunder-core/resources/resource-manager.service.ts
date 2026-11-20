import { Injectable } from '@nestjs/common';
import { availableParallelism, cpus, totalmem } from 'node:os';
import type { ThunderQueueFamily } from '../thunder.constants';
import { evaluatePressure } from './pressure';
import {
  QUEUE_DEFAULT_PRIORITY,
  SHEDDABLE_QUEUES,
  type LiveResourceSample,
  type ResourcePressureSnapshot,
} from './resource-manager.types';

/** Caps, fairness, and P4 shed. Does not route jobs to named workers. */
@Injectable()
export class ResourceManagerService {
  private forcedShedP4 = false;
  private pressureReason?: string;
  private live: LiveResourceSample | null = null;
  private readonly tokens = new Map<
    string,
    { tokens: number; updatedAt: number }
  >();

  /** Explicit env wins; otherwise scale to cores and RAM (min 2, max 8). */
  getMaxWorkers(): number {
    const configured = readPositiveInt(process.env.THUNDER_MAX_WORKERS, 0);
    if (configured > 0) return configured;
    const cores = availableParallelism?.() ?? cpus().length;
    const ramGb = totalmem() / 1024 ** 3;
    const byCpu = Math.max(2, Math.floor(cores / 2));
    const byRam = Math.max(2, Math.floor(ramGb / 2));
    return Math.min(8, byCpu, byRam);
  }

  getMaxImportWorkers(): number {
    return readPositiveInt(process.env.THUNDER_MAX_IMPORT_WORKERS, 2);
  }

  getStallThresholdMs(): number {
    return readPositiveInt(process.env.THUNDER_STALL_MS, 60_000);
  }

  /** Closed-loop input from CapacityPlannerWorker (CPU/RAM/PG live). */
  observeLive(sample: LiveResourceSample): void {
    this.live = sample;
  }

  /** Latest live sample from CapacityPlannerWorker, or null before first tick. */
  getLiveSample(): LiveResourceSample | null {
    return this.live;
  }

  getConcurrency(queue: ThunderQueueFamily): number {
    if (queue === 'critical') {
      return Math.max(2, Math.min(4, this.getMaxWorkers()));
    }
    if (queue === 'import' || queue === 'analytics') {
      if (this.getPressure().shedP4) {
        return 0;
      }
      return Math.max(1, this.getMaxImportWorkers());
    }
    return Math.max(1, Math.min(2, this.getMaxWorkers()));
  }

  isSheddableQueue(queue: ThunderQueueFamily): boolean {
    return SHEDDABLE_QUEUES.includes(queue);
  }

  defaultPriority(queue: ThunderQueueFamily): number {
    return QUEUE_DEFAULT_PRIORITY[queue];
  }

  /** Test / ops hook — force P4 shed without real CPU/PG probes. */
  setShedP4(enabled: boolean, reason = 'forced'): void {
    this.forcedShedP4 = enabled;
    if (enabled) {
      this.pressureReason = reason;
    } else {
      this.pressureReason = undefined;
    }
  }

  getPressure(): ResourcePressureSnapshot {
    return evaluatePressure({
      forced: this.forcedShedP4,
      forcedReason: this.pressureReason,
      envShed: process.env.THUNDER_SHED_P4 === 'true',
      envCpu: Number(process.env.THUNDER_CPU_USAGE ?? '0'),
      envPg: Number(process.env.THUNDER_PG_POOL_USAGE ?? '0'),
      liveCpu: this.live?.cpuUsageRatio ?? null,
      liveRam: this.live?.ramUsageRatio ?? null,
      livePg: this.live?.pgPoolUsage ?? null,
    });
  }

  shouldAdmitEnqueue(
    queue: ThunderQueueFamily,
    companyId: string,
  ): {
    allowed: boolean;
    reason?: string;
  } {
    if (this.isSheddableQueue(queue)) {
      const pressure = this.getPressure();
      if (pressure.shedP4) {
        return {
          allowed: false,
          reason: pressure.reason ?? 'shed_p4',
        };
      }
    }

    if (queue === 'import' || queue === 'analytics') {
      if (!this.consumeFairnessToken(companyId, queue)) {
        return { allowed: false, reason: 'fairness_throttle' };
      }
    }

    return { allowed: true };
  }

  private consumeFairnessToken(
    companyId: string,
    queue: ThunderQueueFamily,
  ): boolean {
    const key = `${companyId}:${queue}`;
    const now = Date.now();
    const maxTokens = readPositiveInt(process.env.THUNDER_FAIRNESS_BURST, 5);
    const refillPerSec = readPositiveInt(
      process.env.THUNDER_FAIRNESS_REFILL_PER_SEC,
      1,
    );

    const current = this.tokens.get(key) ?? {
      tokens: maxTokens,
      updatedAt: now,
    };
    const elapsedSec = Math.max(0, (now - current.updatedAt) / 1000);
    const refilled = Math.min(
      maxTokens,
      current.tokens + elapsedSec * refillPerSec,
    );

    if (refilled < 1) {
      this.tokens.set(key, { tokens: refilled, updatedAt: now });
      return false;
    }

    this.tokens.set(key, { tokens: refilled - 1, updatedAt: now });
    return true;
  }
}

function readPositiveInt(raw: string | undefined, fallback: number): number {
  const value = Number(raw);
  if (!Number.isFinite(value) || value <= 0) {
    return fallback;
  }
  return Math.floor(value);
}
