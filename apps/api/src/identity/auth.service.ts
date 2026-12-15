import { createHash } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  IamLifecycleStatus,
  IamSessionRealm,
  IamUser,
  IamUserStatus,
} from '@prisma/client';
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  OUTBOX_EVENT_TYPES,
} from '../audit/audit.constants';
import { AuditService } from '../audit/audit.service';
import { OutboxService } from '../audit/outbox.service';
import { PrismaService } from '../prisma/prisma.service';
import { IDENTITY_DEFAULTS, IDENTITY_ERROR_CODES } from './identity.constants';
import { IdentityException } from './identity.exception';
import { PasswordService } from './password.service';
import { passwordPolicyError } from './password-policy';
import { SessionService } from './session.service';
import { BUSINESS_ROLE_CATALOGUE } from './business-roles';
import type { BusinessRoleCode } from './business-roles';
import { InviteSettingsResolver } from './invite-settings.resolver';
import { ProvisionalClockService } from './provisional-clock.service';
import { AvatarService } from './avatar.service';

/**
 * Hash argon2id factice vérifié quand l'identifiant n'existe pas :
 * égalise le temps de réponse et empêche l'énumération des comptes.
 */
const DUMMY_PASSWORD_HASH =
  '$argon2id$v=19$m=65536,p=4,t=3$JIHgfwACnxMLzbqxmoslAQ$ob3i9DrVW4OR/DnASDq1p1c0D68aXu5vHdR11qY6igY';

export interface LoginResult {
  user: {
    id: string;
    email: string;
    username: string | null;
    displayName: string;
    status: IamUserStatus;
    locale: string;
    timezone: string;
    mfaEnabled: boolean;
    mustChangePassword: boolean;
  };
  session: { id: string; expiresAt: Date };
  token: string;
}

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordService: PasswordService,
    private readonly sessionService: SessionService,
    private readonly auditService: AuditService,
    private readonly outboxService: OutboxService,
    private readonly inviteSettings: InviteSettingsResolver,
    private readonly provisionalClock: ProvisionalClockService,
    private readonly avatarService: AvatarService,
  ) {}

  async login(params: {
    email: string;
    password: string;
    ip?: string;
    userAgent?: string;
  }): Promise<LoginResult> {
    const user = await this.authenticatePassword(params);

    await this.prisma.iamLoginAttempt.create({
      data: {
        userId: user.id,
        email: user.email,
        ip: params.ip,
        success: true,
      },
    });

    const { session, token } = await this.sessionService.createSession({
      userId: user.id,
      ip: params.ip,
      userAgent: params.userAgent,
      realm: IamSessionRealm.BUSINESS,
    });

    return {
      user: {
        id: user.id,
        email: user.email,
        username: user.username,
        displayName: user.displayName,
        status: user.status,
        locale: user.locale,
        timezone: user.timezone,
        mfaEnabled: user.mfaEnabled,
        mustChangePassword: user.mustChangePassword,
      },
      session: { id: session.id, expiresAt: session.expiresAt },
      token,
    };
  }

  async authenticatePassword(params: {
    /** E-mail ou username (champ historique nommé « email »). */
    email: string;
    password: string;
    ip?: string;
  }): Promise<IamUser> {
    const identifier = params.email.trim().toLowerCase();
    const user = await this.findUserByIdentifier(identifier);

    if (!user || user.deletedAt) {
      // Temps de réponse constant : on vérifie un hash factice.
      await this.passwordService.verify(DUMMY_PASSWORD_HASH, params.password);
      await this.recordFailedAttempt(null, identifier, params.ip);
      throw this.invalidCredentials();
    }

    if (user.status === IamUserStatus.LOCKED) {
      throw new IdentityException(
        IDENTITY_ERROR_CODES.LOCKED,
        'Account is locked.',
        HttpStatus.FORBIDDEN,
      );
    }

    // Provisional accounts follow Authority's internal clock (starts on first
    // login, independent from the PC date/time).
    const provisional = await this.provisionalClock.inspect(user);
    if (provisional.expired) {
      throw new IdentityException(
        IDENTITY_ERROR_CODES.EXPIRED,
        'Ce compte provisoire a expiré. Contactez un administrateur pour créer un compte permanent.',
        HttpStatus.FORBIDDEN,
      );
    }

    if (
      user.status !== IamUserStatus.ACTIVE ||
      !user.passwordHash ||
      !(await this.passwordService.verify(user.passwordHash, params.password))
    ) {
      await this.recordFailedAttempt(user.id, user.email, params.ip);
      await this.applyLockoutIfNeeded(user.id);
      throw this.invalidCredentials();
    }

    if (provisional.provisional) {
      await this.provisionalClock.startOnLogin(user.id);
    }

    return user;
  }

  private async findUserByIdentifier(
    identifier: string,
  ): Promise<IamUser | null> {
    if (!identifier) return null;
    if (identifier.includes('@')) {
      return this.prisma.iamUser.findUnique({ where: { email: identifier } });
    }
    return this.prisma.iamUser.findFirst({
      where: { username: identifier },
    });
  }

  /** Session step-up: verify password for the already-authenticated user. */
  async verifyCurrentPassword(params: {
    userId: string;
    password: string;
    ip?: string;
  }): Promise<IamUser> {
    const user = await this.prisma.iamUser.findUnique({
      where: { id: params.userId },
    });
    if (!user || user.deletedAt || user.status !== IamUserStatus.ACTIVE) {
      throw this.invalidCredentials();
    }
    if (
      !user.passwordHash ||
      !(await this.passwordService.verify(user.passwordHash, params.password))
    ) {
      await this.recordFailedAttempt(user.id, user.email, params.ip);
      await this.applyLockoutIfNeeded(user.id);
      throw this.invalidCredentials();
    }
    return user;
  }

  /** Forced first-login / security password change. Keeps the current session. */
  async changePassword(params: {
    userId: string;
    currentPassword: string;
    newPassword: string;
    keepSessionId?: string;
    companyId?: string;
    ip?: string;
    userAgent?: string;
    correlationId?: string;
  }): Promise<void> {
    const current = await this.verifyCurrentPassword({
      userId: params.userId,
      password: params.currentPassword,
      ip: params.ip,
    });

    const nextPassword = params.newPassword.trim();
    let minLen = 8;
    if (params.companyId) {
      try {
        minLen = (await this.inviteSettings.resolve(params.companyId))
          .minPasswordLength;
      } catch {
        minLen = 8;
      }
    }
    const policyError = passwordPolicyError(nextPassword, {
      minLength: minLen,
      identifiers: [current.email, current.username, current.displayName],
    });
    if (policyError) {
      throw new IdentityException(
        IDENTITY_ERROR_CODES.VALIDATION,
        policyError,
        HttpStatus.BAD_REQUEST,
      );
    }

    const passwordHash = await this.passwordService.hash(nextPassword);

    await this.prisma.$transaction(async (tx) => {
      const before = await tx.iamUser.findUniqueOrThrow({
        where: { id: params.userId },
      });
      const after = await tx.iamUser.update({
        where: { id: params.userId },
        data: {
          passwordHash,
          mustChangePassword: false,
          version: { increment: 1 },
        },
      });

      await tx.iamSession.updateMany({
        where: {
          userId: params.userId,
          status: IamLifecycleStatus.ACTIVE,
          ...(params.keepSessionId
            ? { id: { not: params.keepSessionId } }
            : {}),
        },
        data: { status: IamLifecycleStatus.REVOKED },
      });

      await this.auditService.append(tx, {
        companyId: params.companyId,
        actorUserId: params.userId,
        action: AUDIT_ACTIONS.identityUserUpdate,
        entityType: AUDIT_ENTITY_TYPES.iamUser,
        entityId: params.userId,
        beforeJson: this.toMeResponse(before),
        afterJson: {
          ...this.toMeResponse(after),
          passwordChanged: true,
          mustChangePassword: false,
        },
        ip: params.ip,
        device: params.userAgent,
        correlationId: params.correlationId,
      });
    });
  }

  toMeResponse(user: {
    id: string;
    email: string;
    username?: string | null;
    displayName: string;
    status: IamUserStatus;
    locale: string;
    timezone: string;
    mfaEnabled: boolean;
    mustChangePassword?: boolean;
    avatarUrl?: string | null;
    createdAt?: Date;
  }) {
    return {
      id: user.id,
      email: user.email,
      username: user.username ?? null,
      displayName: user.displayName,
      status: user.status,
      locale: user.locale,
      timezone: user.timezone,
      mfaEnabled: user.mfaEnabled,
      mustChangePassword: Boolean(user.mustChangePassword),
      avatarUrl: user.avatarUrl ?? null,
      gravatarUrl: this.gravatarUrlForEmail(user.email),
      createdAt: user.createdAt ? user.createdAt.toISOString() : null,
      lastLoginAt: null as string | null,
      roleCode: null as string | null,
      roleLabel: null as string | null,
      minPasswordLength: null as number | null,
    };
  }

  /** Me payload with company-scoped business role (D114). */
  async buildMeResponse(
    user: {
      id: string;
      email: string;
      username?: string | null;
      displayName: string;
      status: IamUserStatus;
      locale: string;
      timezone: string;
      mfaEnabled: boolean;
      mustChangePassword?: boolean;
      avatarUrl?: string | null;
      createdAt?: Date;
    },
    companyId?: string | null,
  ) {
    const base = this.toMeResponse(user);

    const lastOk = await this.prisma.iamLoginAttempt.findFirst({
      where: { userId: user.id, success: true },
      orderBy: { createdAt: 'desc' },
      select: { createdAt: true, ip: true },
    });
    base.lastLoginAt = lastOk?.createdAt.toISOString() ?? null;

    if (!companyId) {
      return { ...base, lastLoginIp: lastOk?.ip ?? null };
    }

    const assignment = await this.prisma.orgUserAssignment.findFirst({
      where: {
        userId: user.id,
        companyId,
        deletedAt: null,
      },
      select: { roleCode: true },
    });

    const roleCode = assignment?.roleCode ?? null;
    const roleLabel = roleCode
      ? (BUSINESS_ROLE_CATALOGUE.find(
          (r) => r.code === (roleCode as BusinessRoleCode),
        )?.label ?? roleCode)
      : null;

    let minPasswordLength: number | null = null;
    try {
      const cfg = await this.inviteSettings.resolve(companyId);
      minPasswordLength = cfg.minPasswordLength;
    } catch {
      minPasswordLength = 8;
    }

    return {
      ...base,
      lastLoginIp: lastOk?.ip ?? null,
      roleCode,
      roleLabel,
      minPasswordLength,
    };
  }

  private gravatarUrlForEmail(email: string): string {
    const hash = createHash('md5')
      .update(email.trim().toLowerCase())
      .digest('hex');
    return `https://www.gravatar.com/avatar/${hash}?s=256&d=identicon`;
  }

  async updateProfile(params: {
    userId: string;
    displayName?: string;
    locale?: string;
    timezone?: string;
    avatarUrl?: string;
    currentPassword?: string;
    password?: string;
    companyId?: string;
    siteId?: string;
    ip?: string;
    userAgent?: string;
    correlationId?: string;
  }): Promise<Awaited<ReturnType<AuthService['buildMeResponse']>>> {
    const wantsPassword = Boolean(params.password?.trim());
    const wantsAvatar = params.avatarUrl !== undefined;
    if (
      !params.displayName &&
      !params.locale &&
      !params.timezone &&
      !wantsPassword &&
      !wantsAvatar
    ) {
      throw new IdentityException(
        IDENTITY_ERROR_CODES.VALIDATION,
        'Provide displayName, locale, timezone, avatarUrl, and/or password.',
        HttpStatus.BAD_REQUEST,
      );
    }

    let nextAvatarUrl: string | null | undefined;
    if (wantsAvatar) {
      const raw = (params.avatarUrl ?? '').trim();
      if (!raw) {
        await this.avatarService.clear(params.userId);
        nextAvatarUrl = undefined; // already cleared in DB
      } else if (/^https:\/\//i.test(raw)) {
        await this.avatarService.clearFilesOnly(params.userId);
        nextAvatarUrl = raw;
      } else {
        throw new IdentityException(
          IDENTITY_ERROR_CODES.VALIDATION,
          'URL photo : uniquement https://…',
          HttpStatus.BAD_REQUEST,
        );
      }
    }

    let passwordHash: string | undefined;
    if (wantsPassword) {
      if (!params.currentPassword?.trim()) {
        throw new IdentityException(
          IDENTITY_ERROR_CODES.VALIDATION,
          'currentPassword is required to change password.',
          HttpStatus.BAD_REQUEST,
        );
      }
      let minLen = 8;
      if (params.companyId) {
        const cfg = await this.inviteSettings.resolve(params.companyId);
        minLen = cfg.minPasswordLength;
      }
      const current = await this.verifyCurrentPassword({
        userId: params.userId,
        password: params.currentPassword,
        ip: params.ip,
      });
      const nextPassword = params.password!.trim();
      const policyError = passwordPolicyError(nextPassword, {
        minLength: minLen,
        identifiers: [current.email, current.username, current.displayName],
      });
      if (policyError) {
        throw new IdentityException(
          IDENTITY_ERROR_CODES.VALIDATION,
          policyError,
          HttpStatus.BAD_REQUEST,
        );
      }
      passwordHash = await this.passwordService.hash(nextPassword);
    }

    const updated = await this.prisma.$transaction(async (tx) => {
      const before = await tx.iamUser.findUniqueOrThrow({
        where: { id: params.userId },
      });

      const after = await tx.iamUser.update({
        where: { id: params.userId },
        data: {
          ...(params.displayName !== undefined
            ? { displayName: params.displayName }
            : {}),
          ...(params.locale !== undefined ? { locale: params.locale } : {}),
          ...(params.timezone !== undefined
            ? { timezone: params.timezone.trim() }
            : {}),
          ...(nextAvatarUrl !== undefined ? { avatarUrl: nextAvatarUrl } : {}),
          ...(passwordHash !== undefined ? { passwordHash } : {}),
          ...(passwordHash !== undefined ? { mustChangePassword: false } : {}),
          version: { increment: 1 },
        },
      });

      const snapshot = (user: IamUser) => this.toMeResponse(user);

      await this.auditService.append(tx, {
        companyId: params.companyId,
        siteId: params.siteId,
        actorUserId: params.userId,
        action: AUDIT_ACTIONS.identityUserUpdate,
        entityType: AUDIT_ENTITY_TYPES.iamUser,
        entityId: params.userId,
        beforeJson: snapshot(before),
        afterJson: {
          ...snapshot(after),
          ...(passwordHash ? { passwordChanged: true } : {}),
        },
        ip: params.ip,
        device: params.userAgent,
        correlationId: params.correlationId,
      });

      await this.outboxService.enqueue(tx, {
        companyId: params.companyId,
        aggregateType: AUDIT_ENTITY_TYPES.iamUser,
        aggregateId: params.userId,
        eventType: OUTBOX_EVENT_TYPES.identityUserUpdated,
        payloadJson: {
          eventType: OUTBOX_EVENT_TYPES.identityUserUpdated,
          eventVersion: 1,
          source: 'identity',
          actorId: params.userId,
          companyId: params.companyId ?? null,
          siteId: params.siteId ?? null,
          correlationId: params.correlationId ?? null,
          payload: snapshot(after),
        },
      });

      return after;
    });

    return this.buildMeResponse(updated, params.companyId);
  }

  private invalidCredentials(): IdentityException {
    return new IdentityException(
      IDENTITY_ERROR_CODES.INVALID_CREDENTIALS,
      'Invalid email or password.',
      HttpStatus.UNAUTHORIZED,
    );
  }

  private async recordFailedAttempt(
    userId: string | null,
    email: string,
    ip?: string,
  ): Promise<void> {
    await this.prisma.iamLoginAttempt.create({
      data: {
        userId: userId ?? undefined,
        email,
        ip,
        success: false,
      },
    });
  }

  private async applyLockoutIfNeeded(userId: string): Promise<void> {
    const since = new Date(
      Date.now() - IDENTITY_DEFAULTS.lockoutWindowMinutes * 60 * 1000,
    );

    const failures = await this.prisma.iamLoginAttempt.count({
      where: {
        userId,
        success: false,
        createdAt: { gte: since },
      },
    });

    if (failures >= IDENTITY_DEFAULTS.lockoutThreshold) {
      await this.prisma.iamUser.update({
        where: { id: userId },
        data: { status: IamUserStatus.LOCKED },
      });
    }
  }
}
