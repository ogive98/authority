import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
  UseGuards,
} from '@nestjs/common';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { sessionCookieOptions } from '../common/session-cookie';
import type { AuthenticatedRequest } from '../identity/session.guard';
import { SessionService } from '../identity/session.service';
import { assertTailnetOrLoopback, webauthnContext } from './passkey-access';
import {
  CreatePasskeyEnrollmentDto,
  PasskeyEnrollmentOptionsDto,
  PasskeyEnrollmentVerifyDto,
  PasskeyLoginVerifyDto,
} from './passkey.dto';
import { PasskeyService } from './passkey.service';
import { SuperAdminAuthService } from './super-admin-auth.service';
import { SuperAdminSessionGuard } from './super-admin-session.guard';
import {
  SUPER_ADMIN_COOKIE_NAME,
  SUPER_ADMIN_ERROR_CODES,
} from './super-admin.constants';
import { SuperAdminException } from './super-admin.exception';

@Controller('api/super-admin/v1/passkeys')
export class PasskeyController {
  constructor(
    private readonly passkeys: PasskeyService,
    private readonly sessions: SessionService,
    private readonly superAdminAuth: SuperAdminAuthService,
  ) {}

  /** État public : la page de connexion sait s'il existe une clé d'accès. */
  @Get('status')
  async status(@Req() req: Request) {
    assertTailnetOrLoopback(req);
    return this.passkeys.status();
  }

  /** Console locale : génère un code d'enrôlement à usage unique. */
  @Post('enrollment')
  @UseGuards(SuperAdminSessionGuard)
  @Throttle({ default: { limit: 5, ttl: 10 * 60_000 } })
  async createEnrollment(
    @Body() dto: CreatePasskeyEnrollmentDto,
    @Req() req: AuthenticatedRequest,
  ) {
    assertTailnetOrLoopback(req);
    await this.superAdminAuth.verifyStepUp(req.session!.userId, dto.stepUpCode);
    return this.passkeys.createEnrollment(req.session!.userId, req.ip);
  }

  /** Appareil à appairer : options WebAuthn de création de clé. */
  @Post('enroll/options')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 10 * 60_000 } })
  async enrollOptions(
    @Body() dto: PasskeyEnrollmentOptionsDto,
    @Req() req: Request,
  ) {
    assertTailnetOrLoopback(req);
    const context = webauthnContext(req);
    return this.passkeys.startEnrollment(dto.code, context);
  }

  /** Appareil à appairer : vérifie la création et stocke la clé publique. */
  @Post('enroll/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 10, ttl: 10 * 60_000 } })
  async enrollVerify(
    @Body() dto: PasskeyEnrollmentVerifyDto,
    @Req() req: Request,
  ) {
    assertTailnetOrLoopback(req);
    const device = await this.passkeys.finishEnrollment({
      challengeId: dto.challengeId,
      response: dto.response,
      label: dto.label,
    });
    return { verified: true, device };
  }

  /** Page de connexion : options WebAuthn de connexion. */
  @Post('login/options')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async loginOptions(@Req() req: Request) {
    assertTailnetOrLoopback(req);
    const context = webauthnContext(req);
    return this.passkeys.startAuthentication(context);
  }

  /** Page de connexion : vérifie la clé et ouvre la session super-admin. */
  @Post('login/verify')
  @HttpCode(200)
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async loginVerify(
    @Body() dto: PasskeyLoginVerifyDto,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertTailnetOrLoopback(req);
    const result = await this.passkeys.finishAuthentication({
      challengeId: dto.challengeId,
      response: dto.response,
      ip: req.ip,
      userAgent: req.headers['user-agent'],
    });

    res.cookie(
      SUPER_ADMIN_COOKIE_NAME,
      result.token,
      sessionCookieOptions(result.session.expiresAt),
    );

    return {
      realm: 'super_admin',
      user: result.user,
      session: result.session,
    };
  }

  @Get('credentials')
  @UseGuards(SuperAdminSessionGuard)
  async list(@Req() req: AuthenticatedRequest) {
    return { devices: await this.passkeys.listDevices(req.session!.userId) };
  }

  @Delete('credentials/:id')
  @UseGuards(SuperAdminSessionGuard)
  async revoke(@Param('id') id: string, @Req() req: AuthenticatedRequest) {
    await this.passkeys.revoke(req.session!.userId, id);
    return { revoked: true };
  }

  /** Déconnexion explicite (le cookie expire aussi seul en 15 minutes). */
  @Post('logout')
  @HttpCode(200)
  @UseGuards(SuperAdminSessionGuard)
  async logout(
    @Req() req: AuthenticatedRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    try {
      await this.sessions.revokeSession(req.session!.id, req.session!.userId);
    } catch {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.UNAUTHORIZED,
        'Session déjà expirée.',
        401,
      );
    }
    res.clearCookie(SUPER_ADMIN_COOKIE_NAME, { path: '/' });
    return { loggedOut: true };
  }
}
