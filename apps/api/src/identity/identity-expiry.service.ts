import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { IamLifecycleStatus, IamUserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

const SWEEP_INTERVAL_MS = 5 * 60 * 1000;

/**
 * In-app watchdog for provisional accounts. Authority-owned timer only —
 * expiry must never depend on an OS scheduler.
 */
@Injectable()
export class IdentityExpiryService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(IdentityExpiryService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit(): void {
    this.timer = setInterval(() => void this.sweep(), SWEEP_INTERVAL_MS);
    this.timer.unref();
    void this.sweep();
  }

  onModuleDestroy(): void {
    if (this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  async sweep(): Promise<number> {
    try {
      const expired = await this.prisma.iamUser.findMany({
        where: {
          status: IamUserStatus.ACTIVE,
          deletedAt: null,
          expiresAt: { lte: new Date() },
        },
        select: { id: true },
      });
      if (expired.length === 0) {
        return 0;
      }
      const ids = expired.map((user) => user.id);
      await this.prisma.$transaction([
        this.prisma.iamUser.updateMany({
          where: { id: { in: ids } },
          data: {
            status: IamUserStatus.DISABLED,
            version: { increment: 1 },
          },
        }),
        this.prisma.iamSession.updateMany({
          where: {
            userId: { in: ids },
            status: IamLifecycleStatus.ACTIVE,
          },
          data: { status: IamLifecycleStatus.REVOKED },
        }),
      ]);
      this.logger.log(
        `Expired ${ids.length} provisional account(s); active sessions revoked.`,
      );
      return ids.length;
    } catch (error) {
      this.logger.warn(
        `Expiry sweep failed: ${error instanceof Error ? error.message : String(error)}`,
      );
      return 0;
    }
  }
}
