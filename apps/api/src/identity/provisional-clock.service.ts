import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import {
  IamLifecycleStatus,
  IamUserStatus,
  type IamUser,
} from '@prisma/client';
import { uptime } from 'node:os';
import { PrismaService } from '../prisma/prisma.service';

const TICK_INTERVAL_MS = 5_000;
const PERSIST_EVERY_MS = 1_000;

export type ProvisionalClockState = {
  provisional: boolean;
  started: boolean;
  expired: boolean;
  remainingMs: number | null;
  durationMs: number | null;
  startedAt: Date | null;
  expiresAt: Date | null;
};

type ClockUser = Pick<
  IamUser,
  | 'id'
  | 'status'
  | 'expiresAt'
  | 'provisionalStartedAt'
  | 'provisionalDurationMs'
  | 'provisionalRemainingMs'
  | 'provisionalLastTickAt'
  | 'provisionalLastUptimeMs'
>;

const NOT_PROVISIONAL: ProvisionalClockState = {
  provisional: false,
  started: false,
  expired: false,
  remainingMs: null,
  durationMs: null,
  startedAt: null,
  expiresAt: null,
};

/**
 * Provisional account countdown.
 *
 * The budget starts on the first successful login (never at installation), and
 * elapsed time is measured from the OS monotonic uptime — not from the wall
 * clock — so changing the PC date/time cannot extend a trial. When a machine
 * reboots (uptime reset), the downtime falls back to the wall-clock delta
 * clamped at zero: moving the clock backwards never refunds time.
 */
@Injectable()
export class ProvisionalClockService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(ProvisionalClockService.name);
  private timer: NodeJS.Timeout | null = null;
  private readonly locks = new Map<string, Promise<unknown>>();

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.tickAll(), TICK_INTERVAL_MS);
    this.timer.unref();
    void this.tickAll();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  /** Monotonic OS uptime in ms — immune to wall-clock changes. */
  protected uptimeMs(): number {
    return Math.floor(uptime() * 1000);
  }

  protected wallNowMs(): number {
    return Date.now();
  }

  /** Called right before credentials are accepted (no clock start). */
  async inspect(user: ClockUser): Promise<ProvisionalClockState> {
    return this.withLock(user.id, async () => {
      const fresh = await this.prisma.iamUser.findUnique({
        where: { id: user.id },
      });
      return this.apply(fresh ?? user);
    });
  }

  /** Called after a successful password check: starts the clock on first login. */
  async startOnLogin(userId: string): Promise<ProvisionalClockState | null> {
    return this.withLock(userId, async () => {
      const user = await this.prisma.iamUser.findUnique({
        where: { id: userId },
      });
      if (!user || !this.isProvisional(user)) return null;
      if (user.provisionalDurationMs == null) {
        // Legacy provisional row provisioned before the internal clock.
        return this.apply(user);
      }
      if (user.provisionalStartedAt) {
        return this.apply(user);
      }
      const remaining = Math.max(
        0,
        Number(user.provisionalRemainingMs ?? user.provisionalDurationMs),
      );
      if (remaining <= 0) {
        return this.apply(user);
      }
      const nowMs = this.wallNowMs();
      const now = new Date(nowMs);
      const uptimeNow = BigInt(this.uptimeMs());
      const expiresAt = new Date(nowMs + remaining);
      await this.prisma.iamUser.update({
        where: { id: userId },
        data: {
          provisionalDurationMs:
            user.provisionalDurationMs ?? BigInt(remaining),
          provisionalRemainingMs: BigInt(remaining),
          provisionalStartedAt: now,
          provisionalLastTickAt: now,
          provisionalLastUptimeMs: uptimeNow,
          expiresAt,
        },
      });
      this.logger.log(
        `Provisional countdown started for ${user.email} (${Math.round(remaining / 1000)} s).`,
      );
      return {
        provisional: true,
        started: true,
        expired: false,
        remainingMs: remaining,
        durationMs: Number(user.provisionalDurationMs ?? BigInt(remaining)),
        startedAt: now,
        expiresAt,
      };
    });
  }

  /** Sync one account with the internal clock and return its state. */
  async syncUser(userId: string): Promise<ProvisionalClockState | null> {
    return this.withLock(userId, async () => {
      const user = await this.prisma.iamUser.findUnique({
        where: { id: userId },
      });
      if (!user || !this.isProvisional(user)) return null;
      return this.apply(user);
    });
  }

  async tickAll(): Promise<void> {
    try {
      const rows = await this.prisma.iamUser.findMany({
        where: {
          deletedAt: null,
          OR: [
            { provisionalDurationMs: { not: null } },
            { expiresAt: { not: null } },
          ],
        },
        select: { id: true },
      });
      for (const row of rows) {
        try {
          await this.syncUser(row.id);
        } catch (error) {
          this.logger.warn(
            `Provisional tick failed for ${row.id}: ${error instanceof Error ? error.message : String(error)}`,
          );
        }
      }
    } catch (error) {
      this.logger.warn(
        `Provisional sweep failed: ${error instanceof Error ? error.message : String(error)}`,
      );
    }
  }

  private isProvisional(user: ClockUser): boolean {
    return user.provisionalDurationMs != null || user.expiresAt != null;
  }

  private async apply(user: ClockUser): Promise<ProvisionalClockState> {
    const wallNow = this.wallNowMs();
    const uptimeNow = this.uptimeMs();

    if (user.provisionalDurationMs == null) {
      // Legacy conversion: keep whatever remained under the old deadline, then
      // switch the account to the internal monotonic clock from now on.
      if (!user.expiresAt) return NOT_PROVISIONAL;
      const remaining = Math.max(0, user.expiresAt.getTime() - wallNow);
      const now = new Date(wallNow);
      const startedAt = remaining > 0 ? now : (user.expiresAt ?? now);
      await this.persist(
        user,
        {
          provisionalDurationMs: BigInt(remaining),
          provisionalRemainingMs: BigInt(remaining),
          provisionalStartedAt: startedAt,
          provisionalLastTickAt: now,
          provisionalLastUptimeMs: BigInt(uptimeNow),
          expiresAt: new Date(wallNow + remaining),
        },
        remaining <= 0,
      );
      return {
        provisional: true,
        started: remaining > 0,
        expired: remaining <= 0,
        remainingMs: remaining,
        durationMs: remaining,
        startedAt,
        expiresAt: new Date(wallNow + remaining),
      };
    }

    const durationMs = Number(user.provisionalDurationMs);
    if (!user.provisionalStartedAt) {
      const remaining = Math.max(
        0,
        Number(user.provisionalRemainingMs ?? user.provisionalDurationMs),
      );
      if (remaining <= 0 && user.status === IamUserStatus.ACTIVE) {
        await this.persistExpired(user);
      }
      return {
        provisional: true,
        started: false,
        expired: remaining <= 0,
        remainingMs: remaining,
        durationMs,
        startedAt: null,
        expiresAt: null,
      };
    }

    const before = Math.max(
      0,
      Number(user.provisionalRemainingMs ?? user.provisionalDurationMs),
    );
    const lastUptime =
      user.provisionalLastUptimeMs != null
        ? Number(user.provisionalLastUptimeMs)
        : null;
    const baselineMissing =
      lastUptime == null ||
      user.provisionalLastTickAt == null ||
      user.provisionalLastUptimeMs == null;
    let elapsed: number;
    if (lastUptime != null && uptimeNow >= lastUptime) {
      elapsed = uptimeNow - lastUptime;
    } else if (lastUptime == null) {
      elapsed = 0;
    } else {
      // Machine rebooted (uptime went backwards): charge wall-clock downtime,
      // never a negative delta — rolling the clock back cannot refund time.
      const lastTickMs =
        user.provisionalLastTickAt?.getTime() ??
        user.provisionalStartedAt.getTime();
      elapsed = Math.max(0, wallNow - lastTickMs);
    }
    const remaining = Math.max(0, before - elapsed);
    const now = new Date(wallNow);
    const expiresAt = new Date(wallNow + remaining);

    if (user.status === IamUserStatus.ACTIVE) {
      if (remaining <= 0) {
        await this.persist(
          user,
          {
            provisionalRemainingMs: 0n,
            provisionalLastTickAt: now,
            provisionalLastUptimeMs: BigInt(uptimeNow),
            expiresAt: now,
          },
          true,
        );
        this.logger.log(
          `Provisional account expired: ${user.id} (sessions revoked).`,
        );
      } else if (
        baselineMissing ||
        remaining !== before ||
        elapsed >= PERSIST_EVERY_MS
      ) {
        await this.persist(user, {
          provisionalRemainingMs: BigInt(remaining),
          provisionalLastTickAt: now,
          provisionalLastUptimeMs: BigInt(uptimeNow),
          expiresAt,
        });
      }
    }

    return {
      provisional: true,
      started: true,
      expired: remaining <= 0,
      remainingMs: remaining,
      durationMs,
      startedAt: user.provisionalStartedAt,
      expiresAt: remaining <= 0 ? now : expiresAt,
    };
  }

  private async persist(
    user: ClockUser,
    data: {
      provisionalDurationMs?: bigint;
      provisionalRemainingMs?: bigint;
      provisionalStartedAt?: Date | null;
      provisionalLastTickAt?: Date;
      provisionalLastUptimeMs?: bigint;
      expiresAt?: Date | null;
    },
    expire = false,
  ): Promise<void> {
    const patch = withoutUndefined(data);
    if (!expire || user.status !== IamUserStatus.ACTIVE) {
      await this.prisma.iamUser.update({
        where: { id: user.id },
        data: patch,
      });
      return;
    }
    await this.prisma.$transaction([
      this.prisma.iamUser.update({
        where: { id: user.id },
        data: {
          ...patch,
          status: IamUserStatus.DISABLED,
          version: { increment: 1 },
        },
      }),
      this.prisma.iamSession.updateMany({
        where: {
          userId: user.id,
          status: IamLifecycleStatus.ACTIVE,
        },
        data: { status: IamLifecycleStatus.REVOKED },
      }),
    ]);
  }

  private async persistExpired(user: ClockUser): Promise<void> {
    const now = new Date(this.wallNowMs());
    await this.persist(
      user,
      {
        provisionalRemainingMs: 0n,
        provisionalLastTickAt: now,
        provisionalLastUptimeMs: BigInt(this.uptimeMs()),
        expiresAt: now,
      },
      true,
    );
  }

  private withLock<T>(userId: string, task: () => Promise<T>): Promise<T> {
    const previous = this.locks.get(userId) ?? Promise.resolve();
    const run = previous.then(task, task);
    const cleanup = run.then(
      () => {
        if (this.locks.get(userId) === cleanup) this.locks.delete(userId);
      },
      () => {
        if (this.locks.get(userId) === cleanup) this.locks.delete(userId);
      },
    );
    this.locks.set(userId, cleanup);
    return run;
  }
}

function withoutUndefined<T extends object>(value: T): Partial<T> {
  const out: Partial<T> = {};
  for (const [key, item] of Object.entries(value)) {
    if (item !== undefined) {
      (out as Record<string, unknown>)[key] = item;
    }
  }
  return out;
}
