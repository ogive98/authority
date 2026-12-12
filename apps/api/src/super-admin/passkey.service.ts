import { HttpStatus, Injectable } from '@nestjs/common';
import {
  IamLifecycleStatus,
  IamSessionRealm,
  IamUserStatus,
} from '@prisma/client';
import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
} from '@simplewebauthn/server';
import { AuthService } from '../identity/auth.service';
import { SessionService } from '../identity/session.service';
import { PrismaService } from '../prisma/prisma.service';
import {
  generateEnrollmentCode,
  hashEnrollmentCode,
  type WebAuthnContext,
} from './passkey-access';
import {
  SUPER_ADMIN_DEFAULTS,
  SUPER_ADMIN_ERROR_CODES,
  SUPER_ADMIN_PASSKEY_DEFAULTS,
} from './super-admin.constants';
import { SuperAdminException } from './super-admin.exception';

type RegistrationResponse = Parameters<
  typeof verifyRegistrationResponse
>[0]['response'];
type AuthenticationResponse = Parameters<
  typeof verifyAuthenticationResponse
>[0]['response'];
type TransportList = Parameters<
  typeof verifyAuthenticationResponse
>[0]['authenticator']['transports'];

export type PasskeyDeviceView = {
  id: string;
  label: string;
  deviceType: string | null;
  backedUp: boolean;
  status: string;
  createdAt: string;
  lastUsedAt: string | null;
};

export type PasskeyStatus = {
  enrolled: boolean;
  devices: number;
};

function parseTransports(raw: string | null): TransportList {
  if (!raw) return undefined;
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return undefined;
    return parsed.filter(
      (item): item is string => typeof item === 'string',
    ) as TransportList;
  } catch {
    return undefined;
  }
}

@Injectable()
export class PasskeyService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly sessionService: SessionService,
    private readonly authService: AuthService,
  ) {}

  async status(): Promise<PasskeyStatus> {
    const singleton = await this.trySingletonUser();
    if (!singleton) return { enrolled: false, devices: 0 };
    const devices = await this.prisma.iamPasskeyCredential.count({
      where: { userId: singleton.id, status: IamLifecycleStatus.ACTIVE },
    });
    return { enrolled: devices > 0, devices };
  }

  async createEnrollment(
    userId: string,
    ip?: string,
  ): Promise<{ code: string; expiresAt: string }> {
    await this.assertSuperAdmin(userId);

    const now = new Date();
    await this.prisma.iamPasskeyEnrollment.updateMany({
      where: { userId, usedAt: null },
      data: { usedAt: now },
    });

    const code = generateEnrollmentCode();
    const expiresAt = new Date(
      now.getTime() +
        SUPER_ADMIN_PASSKEY_DEFAULTS.enrollmentTtlMinutes * 60 * 1000,
    );

    await this.prisma.iamPasskeyEnrollment.create({
      data: {
        userId,
        tokenHash: hashEnrollmentCode(code),
        expiresAt,
        createdIp: ip,
      },
    });

    return { code, expiresAt: expiresAt.toISOString() };
  }

  async startEnrollment(
    code: string,
    context: WebAuthnContext,
  ): Promise<{ challengeId: string; options: unknown }> {
    const enrollment = await this.prisma.iamPasskeyEnrollment.findUnique({
      where: { tokenHash: hashEnrollmentCode(code) },
    });
    if (
      !enrollment ||
      enrollment.usedAt ||
      enrollment.expiresAt <= new Date() ||
      enrollment.attempts >= SUPER_ADMIN_PASSKEY_DEFAULTS.enrollmentMaxAttempts
    ) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_ENROLLMENT,
        'Code d’enrôlement invalide ou expiré. Demandez-en un nouveau depuis la console locale.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    await this.prisma.iamPasskeyEnrollment.update({
      where: { id: enrollment.id },
      data: { attempts: { increment: 1 } },
    });

    const user = await this.assertSuperAdmin(enrollment.userId);
    const existing = await this.prisma.iamPasskeyCredential.findMany({
      where: { userId: user.id, status: IamLifecycleStatus.ACTIVE },
      select: { credentialId: true, transports: true },
    });

    const options = await generateRegistrationOptions({
      rpName: SUPER_ADMIN_PASSKEY_DEFAULTS.remoteRpName,
      rpID: context.rpID,
      userID: new Uint8Array(Buffer.from(user.id, 'utf8')),
      userName: user.email,
      userDisplayName: user.displayName,
      attestationType: 'none',
      excludeCredentials: existing.map((credential) => ({
        id: credential.credentialId,
        transports: parseTransports(credential.transports),
      })),
      authenticatorSelection: {
        residentKey: 'preferred',
        userVerification: 'required',
      },
    });

    const expiresAt = new Date(
      Date.now() + SUPER_ADMIN_PASSKEY_DEFAULTS.challengeTtlMinutes * 60 * 1000,
    );
    const challenge = await this.prisma.iamPasskeyChallenge.create({
      data: {
        purpose: 'REGISTER',
        challenge: options.challenge,
        userId: user.id,
        enrollmentId: enrollment.id,
        rpId: context.rpID,
        origin: context.origin,
        expiresAt,
      },
    });

    return { challengeId: challenge.id, options };
  }

  async finishEnrollment(params: {
    challengeId: string;
    response: Record<string, unknown>;
    label: string;
  }): Promise<PasskeyDeviceView> {
    const challenge = await this.prisma.iamPasskeyChallenge.findUnique({
      where: { id: params.challengeId },
    });
    if (
      !challenge ||
      challenge.purpose !== 'REGISTER' ||
      challenge.usedAt ||
      challenge.expiresAt <= new Date() ||
      !challenge.userId ||
      !challenge.enrollmentId
    ) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_CHALLENGE,
        'Défi d’enrôlement expiré. Recommencez depuis le début.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const enrollment = await this.prisma.iamPasskeyEnrollment.findUnique({
      where: { id: challenge.enrollmentId },
    });
    if (
      !enrollment ||
      enrollment.usedAt ||
      enrollment.expiresAt <= new Date()
    ) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_ENROLLMENT,
        'Code d’enrôlement expiré. Demandez-en un nouveau.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const user = await this.assertSuperAdmin(challenge.userId);

    let verification;
    try {
      verification = await verifyRegistrationResponse({
        response: params.response as unknown as RegistrationResponse,
        expectedChallenge: challenge.challenge,
        expectedOrigin: challenge.origin,
        expectedRPID: challenge.rpId,
        requireUserVerification: true,
      });
    } catch {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
        'Création de clé refusée. Vous pouvez réessayer sans perdre le code.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (!verification.verified || !verification.registrationInfo) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
        'Création de clé refusée. Vous pouvez réessayer sans perdre le code.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const info = verification.registrationInfo;
    const transports = Array.isArray(
      (params.response as { response?: { transports?: unknown } }).response
        ?.transports,
    )
      ? (
          params.response as { response: { transports: unknown[] } }
        ).response.transports.filter(
          (item): item is string => typeof item === 'string',
        )
      : [];

    const duplicate = await this.prisma.iamPasskeyCredential.findUnique({
      where: { credentialId: info.credentialID },
      select: { id: true },
    });
    if (duplicate) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
        'Cette clé d’accès est déjà enregistrée sur cette installation.',
        HttpStatus.CONFLICT,
      );
    }

    const credential = await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.iamPasskeyChallenge.updateMany({
        where: { id: challenge.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new SuperAdminException(
          SUPER_ADMIN_ERROR_CODES.PASSKEY_CHALLENGE,
          'Défi déjà utilisé. Recommencez.',
          HttpStatus.CONFLICT,
        );
      }

      const used = await tx.iamPasskeyEnrollment.updateMany({
        where: { id: enrollment.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (used.count !== 1) {
        throw new SuperAdminException(
          SUPER_ADMIN_ERROR_CODES.PASSKEY_ENROLLMENT,
          'Code d’enrôlement déjà utilisé. Demandez-en un nouveau.',
          HttpStatus.CONFLICT,
        );
      }

      return tx.iamPasskeyCredential.create({
        data: {
          userId: user.id,
          credentialId: info.credentialID,
          publicKey: Buffer.from(info.credentialPublicKey),
          counter: BigInt(info.counter),
          transports: transports.length ? JSON.stringify(transports) : null,
          deviceType: info.credentialDeviceType,
          backedUp: info.credentialBackedUp,
          deviceLabel: params.label.trim(),
          status: IamLifecycleStatus.ACTIVE,
        },
      });
    });

    return this.toView(credential);
  }

  async startAuthentication(
    context: WebAuthnContext,
  ): Promise<{ challengeId: string; options: unknown }> {
    const user = await this.singletonUser();
    const credentials = await this.prisma.iamPasskeyCredential.findMany({
      where: { userId: user.id, status: IamLifecycleStatus.ACTIVE },
      select: { credentialId: true, transports: true },
    });
    if (credentials.length === 0) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_NOT_ENROLLED,
        'Aucune clé d’accès enregistrée. Ouvrez la console sur le poste pour en créer une.',
        HttpStatus.FORBIDDEN,
      );
    }

    const options = await generateAuthenticationOptions({
      rpID: context.rpID,
      allowCredentials: credentials.map((credential) => ({
        id: credential.credentialId,
        transports: parseTransports(credential.transports),
      })),
      userVerification: 'required',
    });

    const expiresAt = new Date(
      Date.now() + SUPER_ADMIN_PASSKEY_DEFAULTS.challengeTtlMinutes * 60 * 1000,
    );
    const challenge = await this.prisma.iamPasskeyChallenge.create({
      data: {
        purpose: 'LOGIN',
        challenge: options.challenge,
        userId: user.id,
        rpId: context.rpID,
        origin: context.origin,
        expiresAt,
      },
    });

    return { challengeId: challenge.id, options };
  }

  async finishAuthentication(params: {
    challengeId: string;
    response: Record<string, unknown>;
    ip?: string;
    userAgent?: string;
  }): Promise<{
    user: ReturnType<AuthService['toMeResponse']>;
    session: { id: string; expiresAt: Date };
    token: string;
  }> {
    const challenge = await this.prisma.iamPasskeyChallenge.findUnique({
      where: { id: params.challengeId },
    });
    if (
      !challenge ||
      challenge.purpose !== 'LOGIN' ||
      challenge.usedAt ||
      challenge.expiresAt <= new Date() ||
      !challenge.userId
    ) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_CHALLENGE,
        'Connexion expirée. Recommencez.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const response = params.response as unknown as AuthenticationResponse;
    const credential = await this.prisma.iamPasskeyCredential.findUnique({
      where: { credentialId: response.id },
    });
    if (
      !credential ||
      credential.userId !== challenge.userId ||
      credential.status !== IamLifecycleStatus.ACTIVE
    ) {
      await this.recordFailure(
        credential?.userId ?? challenge.userId,
        params.ip,
      );
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
        'Clé d’accès inconnue ou révoquée.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const user = await this.assertSuperAdmin(credential.userId);

    let verification;
    try {
      verification = await verifyAuthenticationResponse({
        response,
        expectedChallenge: challenge.challenge,
        expectedOrigin: challenge.origin,
        expectedRPID: challenge.rpId,
        authenticator: {
          credentialID: credential.credentialId,
          credentialPublicKey: new Uint8Array(credential.publicKey),
          counter: Number(credential.counter),
          transports: parseTransports(credential.transports),
        },
        requireUserVerification: true,
      });
    } catch {
      await this.recordFailure(user.id, params.ip);
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
        'Clé d’accès refusée. Vous pouvez réessayer.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    if (!verification.verified) {
      await this.recordFailure(user.id, params.ip);
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
        'Clé d’accès refusée. Vous pouvez réessayer.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    const storedCounter = Number(credential.counter);
    const nextCounter = verification.authenticationInfo.newCounter;
    if (nextCounter > 0 && storedCounter > 0 && nextCounter <= storedCounter) {
      await this.recordFailure(user.id, params.ip);
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_INVALID,
        'Compteur de clé incohérent : l’appareil a peut-être été copié.',
        HttpStatus.UNAUTHORIZED,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.iamPasskeyChallenge.updateMany({
        where: { id: challenge.id, usedAt: null },
        data: { usedAt: new Date() },
      });
      if (consumed.count !== 1) {
        throw new SuperAdminException(
          SUPER_ADMIN_ERROR_CODES.PASSKEY_CHALLENGE,
          'Connexion déjà consommée. Recommencez.',
          HttpStatus.CONFLICT,
        );
      }
      await tx.iamPasskeyCredential.update({
        where: { id: credential.id },
        data: {
          counter: BigInt(nextCounter),
          lastUsedAt: new Date(),
        },
      });
    });

    const { session, token } = await this.sessionService.createSession({
      userId: user.id,
      ip: params.ip,
      userAgent: params.userAgent,
      realm: IamSessionRealm.SUPER_ADMIN,
      ttlMs: SUPER_ADMIN_DEFAULTS.sessionTtlMinutes * 60 * 1000,
    });

    await this.prisma.iamLoginAttempt
      .create({
        data: {
          userId: user.id,
          email: user.email,
          ip: params.ip,
          success: true,
        },
      })
      .catch(() => undefined);

    return {
      user: this.authService.toMeResponse(user),
      session: { id: session.id, expiresAt: session.expiresAt },
      token,
    };
  }

  async listDevices(userId: string): Promise<PasskeyDeviceView[]> {
    const credentials = await this.prisma.iamPasskeyCredential.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
    });
    return credentials.map((credential) => this.toView(credential));
  }

  async revoke(userId: string, credentialId: string): Promise<void> {
    const credential = await this.prisma.iamPasskeyCredential.findFirst({
      where: { id: credentialId, userId },
    });
    if (!credential) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.NOT_FOUND,
        'Appareil introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (credential.status === IamLifecycleStatus.REVOKED) return;

    await this.prisma.iamPasskeyCredential.update({
      where: { id: credential.id },
      data: {
        status: IamLifecycleStatus.REVOKED,
        revokedAt: new Date(),
      },
    });
  }

  private async trySingletonUser() {
    const memberships = await this.prisma.iamSuperAdminMembership.findMany({
      where: { status: IamLifecycleStatus.ACTIVE },
      select: { userId: true },
    });
    if (memberships.length !== 1) return null;
    return this.prisma.iamUser.findUnique({
      where: { id: memberships[0].userId },
    });
  }

  private async singletonUser() {
    const user = await this.trySingletonUser();
    if (!user) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_NOT_ENROLLED,
        'Super-admin unique introuvable. Utilisez la console locale.',
        HttpStatus.FORBIDDEN,
      );
    }
    return this.assertSuperAdmin(user.id);
  }

  private async assertSuperAdmin(userId: string) {
    const user = await this.prisma.iamUser.findUnique({
      where: { id: userId },
    });
    if (!user || user.status !== IamUserStatus.ACTIVE || user.deletedAt) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_NOT_ENROLLED,
        'Compte super-admin inactif.',
        HttpStatus.FORBIDDEN,
      );
    }
    const membership = await this.prisma.iamSuperAdminMembership.findUnique({
      where: { userId },
    });
    if (membership?.status !== IamLifecycleStatus.ACTIVE) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.PASSKEY_NOT_ENROLLED,
        'Super-admin unique introuvable. Utilisez la console locale.',
        HttpStatus.FORBIDDEN,
      );
    }
    return user;
  }

  private async recordFailure(userId: string, ip?: string) {
    await this.prisma.iamLoginAttempt
      .create({ data: { userId, email: 'passkey', ip, success: false } })
      .catch(() => undefined);
  }

  private toView(credential: {
    id: string;
    deviceLabel: string;
    deviceType: string | null;
    backedUp: boolean;
    status: IamLifecycleStatus;
    createdAt: Date;
    lastUsedAt: Date | null;
  }): PasskeyDeviceView {
    return {
      id: credential.id,
      label: credential.deviceLabel,
      deviceType: credential.deviceType,
      backedUp: credential.backedUp,
      status: credential.status,
      createdAt: credential.createdAt.toISOString(),
      lastUsedAt: credential.lastUsedAt?.toISOString() ?? null,
    };
  }
}
