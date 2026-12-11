import { HttpStatus, Injectable } from '@nestjs/common';
import { IamLifecycleStatus, IamMfaPurpose, Prisma } from '@prisma/client';
import * as argon2 from 'argon2';
import { randomBytes } from 'node:crypto';
import { passwordPolicyError } from '../identity/password-policy';
import { PrismaService } from '../prisma/prisma.service';
import { encryptMfaSecret } from '../super-admin/mfa-crypto';
import { generateRecoveryBatch } from '../super-admin/recovery-codes';
import { SETUP_DEFAULTS, SETUP_ERROR_CODES } from './setup.constants';
import { SetupException } from './setup.exception';

const BASE32_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function generateTotpSecret(): string {
  const bytes = randomBytes(16);
  let secret = '';
  for (const byte of bytes) secret += BASE32_ALPHABET[byte % 32];
  return secret;
}

export type SetupStatus = { needsSetup: boolean };

export type SetupResult = {
  username: string;
  email: string;
  otpauth: string;
  recoveryCodes: string[];
};

@Injectable()
export class SetupService {
  constructor(private readonly prisma: PrismaService) {}

  /**
   * Verrou définitif : la présence d'UNE membership super-admin, même
   * suspendue, ferme l'assistant. Sinon une désactivation volontaire du compte
   * rouvrirait la création d'admin à quiconque atteint la machine.
   */
  async status(): Promise<SetupStatus> {
    const memberships = await this.prisma.iamSuperAdminMembership.count();
    return { needsSetup: memberships === 0 };
  }

  async createSuperAdmin(input: {
    username: string;
    password: string;
  }): Promise<SetupResult> {
    const username = input.username.trim().toLowerCase();
    const email =
      process.env.AUTHORITY_SUPER_ADMIN_EMAIL?.trim().toLowerCase() ||
      SETUP_DEFAULTS.email;
    const displayName = SETUP_DEFAULTS.displayName;

    const policyError = passwordPolicyError(input.password, {
      identifiers: [username, email, displayName],
    });
    if (policyError) {
      throw new SetupException(
        SETUP_ERROR_CODES.PASSWORD_POLICY,
        policyError,
        HttpStatus.BAD_REQUEST,
      );
    }

    const passwordHash = await argon2.hash(input.password, {
      type: argon2.argon2id,
    });
    const secret = generateTotpSecret();
    const otpauth = `otpauth://totp/AUTHORITY:${encodeURIComponent(email)}?secret=${secret}&issuer=AUTHORITY`;
    const recovery = await generateRecoveryBatch();

    try {
      await this.prisma.$transaction(
        async (tx) => {
          const completed = await tx.iamSuperAdminMembership.count();
          if (completed > 0) {
            throw new SetupException(
              SETUP_ERROR_CODES.ALREADY_COMPLETED,
              "L'installation est déjà configurée.",
              HttpStatus.CONFLICT,
            );
          }

          const clash = await tx.iamUser.findFirst({
            where: { username, NOT: { email } },
            select: { email: true },
          });
          if (clash) {
            throw new SetupException(
              SETUP_ERROR_CODES.USERNAME_TAKEN,
              `L'identifiant « ${username} » est déjà utilisé.`,
              HttpStatus.CONFLICT,
            );
          }

          const user = await tx.iamUser.upsert({
            where: { email },
            update: {
              username,
              passwordHash,
              displayName,
              status: 'ACTIVE',
              mfaEnabled: true,
              deletedAt: null,
              version: { increment: 1 },
            },
            create: {
              email,
              username,
              passwordHash,
              displayName,
              status: 'ACTIVE',
              mfaEnabled: true,
            },
          });

          await tx.iamSuperAdminMembership.create({
            data: { userId: user.id, status: IamLifecycleStatus.ACTIVE },
          });

          const existingDevice = await tx.iamMfaDevice.findFirst({
            where: {
              userId: user.id,
              purpose: IamMfaPurpose.SUPER_ADMIN,
              status: IamLifecycleStatus.ACTIVE,
            },
          });
          const deviceData = {
            secretEnc: encryptMfaSecret(secret),
            status: IamLifecycleStatus.ACTIVE,
          };
          if (existingDevice) {
            await tx.iamMfaDevice.update({
              where: { id: existingDevice.id },
              data: deviceData,
            });
          } else {
            await tx.iamMfaDevice.create({
              data: {
                userId: user.id,
                purpose: IamMfaPurpose.SUPER_ADMIN,
                ...deviceData,
              },
            });
          }

          await tx.iamRecoveryCode.updateMany({
            where: { userId: user.id, usedAt: null },
            data: { usedAt: new Date() },
          });
          await tx.iamRecoveryCode.createMany({
            data: recovery.hashes.map((codeHash, index) => ({
              userId: user.id,
              batchId: recovery.batchId,
              position: index + 1,
              codeHash,
            })),
          });
        },
        { isolationLevel: Prisma.TransactionIsolationLevel.Serializable },
      );
    } catch (error) {
      if (error instanceof SetupException) throw error;
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === 'P2034') {
          throw new SetupException(
            SETUP_ERROR_CODES.ALREADY_COMPLETED,
            "L'installation est déjà configurée.",
            HttpStatus.CONFLICT,
          );
        }
        if (error.code === 'P2002') {
          throw new SetupException(
            SETUP_ERROR_CODES.USERNAME_TAKEN,
            `L'identifiant « ${username} » est déjà utilisé.`,
            HttpStatus.CONFLICT,
          );
        }
      }
      throw error;
    }

    return { username, email, otpauth, recoveryCodes: recovery.codes };
  }
}
