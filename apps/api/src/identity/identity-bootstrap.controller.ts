import {
  Controller,
  Get,
  HttpException,
  HttpStatus,
  Req,
} from '@nestjs/common';
import type { Request } from 'express';
import { IamUserStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { ProvisionalClockService } from './provisional-clock.service';

export interface ProvisionalAccountState {
  active: boolean;
  displayName: string | null;
  expiresAt: string | null;
  remainingMs: number | null;
  started: boolean;
  startedAt: string | null;
  durationMs: number | null;
}

/**
 * Desktop-facing provisional account status. Sessionless by design (the tray
 * polls it before any business login exists) but restricted to loopback.
 */
@Controller('api/v1/identity/bootstrap')
export class IdentityBootstrapController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly provisionalClock: ProvisionalClockService,
  ) {}

  @Get('provisional')
  async provisional(@Req() req: Request): Promise<ProvisionalAccountState> {
    assertLoopback(req);
    const user = await this.prisma.iamUser.findFirst({
      where: {
        deletedAt: null,
        OR: [
          { provisionalDurationMs: { not: null } },
          { expiresAt: { not: null } },
        ],
      },
      orderBy: { createdAt: 'asc' },
      select: { id: true, displayName: true, status: true },
    });

    if (!user) {
      return {
        active: false,
        displayName: null,
        expiresAt: null,
        remainingMs: null,
        started: false,
        startedAt: null,
        durationMs: null,
      };
    }

    const clock = await this.provisionalClock.syncUser(user.id);
    if (!clock || !clock.provisional) {
      return {
        active: false,
        displayName: null,
        expiresAt: null,
        remainingMs: null,
        started: false,
        startedAt: null,
        durationMs: null,
      };
    }

    const remainingMs = clock.remainingMs;
    const active =
      user.status === IamUserStatus.ACTIVE &&
      !clock.expired &&
      remainingMs !== null &&
      remainingMs > 0;
    return {
      active,
      displayName: user.displayName,
      expiresAt:
        clock.started && clock.expiresAt ? clock.expiresAt.toISOString() : null,
      remainingMs,
      started: clock.started,
      startedAt: clock.startedAt ? clock.startedAt.toISOString() : null,
      durationMs: clock.durationMs,
    };
  }
}

function assertLoopback(req: Request): void {
  const raw = req.socket?.remoteAddress ?? '';
  const address = raw.startsWith('::ffff:') ? raw.slice(7) : raw;
  if (address !== '127.0.0.1' && address !== '::1') {
    throw new HttpException(
      {
        code: 'IAM.FORBIDDEN',
        message: 'Identity bootstrap is only available from this machine.',
      },
      HttpStatus.FORBIDDEN,
    );
  }
}
