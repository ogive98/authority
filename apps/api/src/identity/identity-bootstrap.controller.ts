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

export interface ProvisionalAccountState {
  active: boolean;
  displayName: string | null;
  expiresAt: string | null;
  remainingMs: number | null;
}

/**
 * Desktop-facing provisional account status. Sessionless by design (the tray
 * polls it before any business login exists) but restricted to loopback.
 */
@Controller('api/v1/identity/bootstrap')
export class IdentityBootstrapController {
  constructor(private readonly prisma: PrismaService) {}

  @Get('provisional')
  async provisional(@Req() req: Request): Promise<ProvisionalAccountState> {
    assertLoopback(req);
    const user = await this.prisma.iamUser.findFirst({
      where: { deletedAt: null, expiresAt: { not: null } },
      orderBy: { expiresAt: 'asc' },
      select: { displayName: true, status: true, expiresAt: true },
    });

    if (!user || !user.expiresAt) {
      return {
        active: false,
        displayName: null,
        expiresAt: null,
        remainingMs: null,
      };
    }

    const remainingMs = user.expiresAt.getTime() - Date.now();
    return {
      active: user.status === IamUserStatus.ACTIVE && remainingMs > 0,
      displayName: user.displayName,
      expiresAt: user.expiresAt.toISOString(),
      remainingMs: Math.max(0, remainingMs),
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
