import { randomInt } from 'node:crypto';
import { HttpStatus, Injectable } from '@nestjs/common';
import {
  IamGrantEffect,
  IamGrantSubject,
  IamLifecycleStatus,
  IamUserStatus,
  Prisma,
} from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { AUDIT_ACTIONS, AUDIT_ENTITY_TYPES } from '../audit/audit.constants';
import {
  BUSINESS_ROLE_CODES,
  ROLE_PERMISSION_PACKS,
  type BusinessRoleCode,
} from '../identity/business-roles';
import { PasswordService } from '../identity/password.service';
import { PrismaService } from '../prisma/prisma.service';
import { SUPER_ADMIN_ERROR_CODES } from './super-admin.constants';
import { SuperAdminException } from './super-admin.exception';

const MANAGED_ROLES = BUSINESS_ROLE_CODES.filter((code) => code !== 'employee');
const SESSION_PROTECTED_KEYS = [
  'identity.self.read',
  'identity.session.revoke',
] as const;
const PASSWORD_ALPHABET =
  'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%*-_';

export interface ManagedUserView {
  id: string;
  email: string;
  displayName: string;
  status: IamUserStatus;
  roleCode: string | null;
  mustChangePassword: boolean;
  mfaEnabled: boolean;
  companyId: string;
  createdAt: string;
}

@Injectable()
export class SuperAdminAccountsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwords: PasswordService,
    private readonly audit: AuditService,
  ) {}

  async list(companyId?: string) {
    const company = await this.resolveCompany(companyId);
    const rows = await this.prisma.orgUserAssignment.findMany({
      where: {
        companyId: company.id,
        deletedAt: null,
        user: { deletedAt: null },
      },
      include: { user: true },
      orderBy: { createdAt: 'desc' },
    });

    const items = rows.map((row) =>
      this.toView(row.user, row.companyId, row.roleCode),
    );
    return {
      companyId: company.id,
      companyName: company.legalName,
      items,
      counts: {
        total: items.length,
        active: items.filter((u) => u.status === 'ACTIVE').length,
        disabled: items.filter((u) => u.status === 'DISABLED').length,
        locked: items.filter((u) => u.status === 'LOCKED').length,
        mustChangePassword: items.filter((u) => u.mustChangePassword).length,
      },
    };
  }

  async create(
    input: {
      email: string;
      displayName: string;
      roleCode: string;
      companyId?: string;
    },
    actorUserId: string,
  ) {
    const roleCode = this.assertRole(input.roleCode);
    const company = await this.resolveCompany(input.companyId);
    const email = input.email.trim().toLowerCase();

    const existing = await this.prisma.iamUser.findUnique({ where: { email } });
    if (existing && !existing.deletedAt) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.VALIDATION,
        `Un compte existe déjà pour ${email}.`,
        HttpStatus.CONFLICT,
      );
    }

    const password = this.generatePassword();
    const passwordHash = await this.passwords.hash(password);

    const user = await this.prisma.$transaction(async (tx) => {
      const created = await tx.iamUser.create({
        data: {
          email,
          displayName: input.displayName.trim(),
          status: IamUserStatus.ACTIVE,
          passwordHash,
          mustChangePassword: true,
        },
      });

      await tx.orgUserAssignment.create({
        data: {
          companyId: company.id,
          userId: created.id,
          roleCode,
        },
      });

      await this.ensureUserSessionGrants(tx, created.id);
      await this.ensureRolePack(tx, company.id, roleCode);

      await this.audit.append(tx, {
        companyId: company.id,
        actorUserId,
        action: AUDIT_ACTIONS.superAdminUserCreate,
        entityType: AUDIT_ENTITY_TYPES.iamUser,
        entityId: created.id,
        afterJson: {
          email: created.email,
          displayName: created.displayName,
          roleCode,
          mustChangePassword: true,
        },
      });

      return created;
    });

    return {
      user: this.toView(user, company.id, roleCode),
      provisionalPassword: password,
    };
  }

  /** Creates admin@ / manager@ once each, with one-time provisional passwords. */
  async provisionDefaults(input: { companyId?: string }, actorUserId: string) {
    const company = await this.resolveCompany(input.companyId);
    const defaults: Array<{ email: string; roleCode: BusinessRoleCode }> = [
      { email: 'admin@authority.local', roleCode: 'admin' },
      { email: 'manager@authority.local', roleCode: 'manager' },
    ];

    const items: Array<{
      email: string;
      roleCode: string;
      outcome: 'created' | 'attached' | 'exists';
      provisionalPassword?: string;
      userId: string;
    }> = [];

    for (const entry of defaults) {
      const existing = await this.prisma.iamUser.findUnique({
        where: { email: entry.email },
      });

      if (existing && !existing.deletedAt) {
        const assignment = await this.prisma.orgUserAssignment.findFirst({
          where: {
            companyId: company.id,
            userId: existing.id,
            deletedAt: null,
          },
        });
        if (assignment) {
          items.push({
            email: entry.email,
            roleCode: assignment.roleCode ?? entry.roleCode,
            outcome: 'exists',
            userId: existing.id,
          });
          continue;
        }

        await this.prisma.$transaction(async (tx) => {
          await tx.orgUserAssignment.create({
            data: {
              companyId: company.id,
              userId: existing.id,
              roleCode: entry.roleCode,
            },
          });
          await this.ensureUserSessionGrants(tx, existing.id);
          await this.ensureRolePack(tx, company.id, entry.roleCode);
          await this.audit.append(tx, {
            companyId: company.id,
            actorUserId,
            action: AUDIT_ACTIONS.superAdminUserProvision,
            entityType: AUDIT_ENTITY_TYPES.iamUser,
            entityId: existing.id,
            afterJson: { email: entry.email, roleCode: entry.roleCode },
          });
        });
        items.push({
          email: entry.email,
          roleCode: entry.roleCode,
          outcome: 'attached',
          userId: existing.id,
        });
        continue;
      }

      const created = await this.create(
        {
          email: entry.email,
          displayName:
            entry.roleCode === 'admin' ? 'Administrateur' : 'Manager',
          roleCode: entry.roleCode,
          companyId: company.id,
        },
        actorUserId,
      );
      items.push({
        email: entry.email,
        roleCode: entry.roleCode,
        outcome: 'created',
        provisionalPassword: created.provisionalPassword,
        userId: created.user.id,
      });
    }

    return { companyId: company.id, items };
  }

  async setStatus(
    userId: string,
    status: 'ACTIVE' | 'DISABLED' | 'LOCKED',
    options: { actorUserId: string; reason?: string },
  ) {
    const target = await this.prisma.iamUser.findUnique({
      where: { id: userId },
    });
    if (!target || target.deletedAt) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.NOT_FOUND,
        'Utilisateur introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (target.id === options.actorUserId) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.FORBIDDEN,
        'Vous ne pouvez pas modifier votre propre statut.',
        HttpStatus.FORBIDDEN,
      );
    }
    await this.assertNotSuperAdmin(target.id);

    const nextStatus = status as IamUserStatus;
    await this.prisma.$transaction(async (tx) => {
      const after = await tx.iamUser.update({
        where: { id: target.id },
        data: {
          status: nextStatus,
          version: { increment: 1 },
        },
      });

      if (nextStatus !== IamUserStatus.ACTIVE) {
        await tx.iamSession.updateMany({
          where: { userId: target.id, status: IamLifecycleStatus.ACTIVE },
          data: { status: IamLifecycleStatus.REVOKED },
        });
      }

      await this.audit.append(tx, {
        actorUserId: options.actorUserId,
        action: AUDIT_ACTIONS.superAdminUserStatus,
        entityType: AUDIT_ENTITY_TYPES.iamUser,
        entityId: target.id,
        beforeJson: { status: target.status },
        afterJson: {
          status: after.status,
          reason: options.reason ?? null,
        },
      });
    });

    return { id: target.id, status: nextStatus };
  }

  async resetPassword(userId: string, actorUserId: string) {
    const target = await this.prisma.iamUser.findUnique({
      where: { id: userId },
    });
    if (!target || target.deletedAt) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.NOT_FOUND,
        'Utilisateur introuvable.',
        HttpStatus.NOT_FOUND,
      );
    }
    if (target.id === actorUserId) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.FORBIDDEN,
        'Réinitialisation interdite sur votre propre compte.',
        HttpStatus.FORBIDDEN,
      );
    }
    await this.assertNotSuperAdmin(target.id);

    const password = this.generatePassword();
    const passwordHash = await this.passwords.hash(password);

    await this.prisma.$transaction(async (tx) => {
      await tx.iamUser.update({
        where: { id: target.id },
        data: {
          passwordHash,
          mustChangePassword: true,
          status: IamUserStatus.ACTIVE,
          version: { increment: 1 },
        },
      });

      await tx.iamSession.updateMany({
        where: { userId: target.id, status: IamLifecycleStatus.ACTIVE },
        data: { status: IamLifecycleStatus.REVOKED },
      });

      await this.audit.append(tx, {
        actorUserId,
        action: AUDIT_ACTIONS.superAdminUserPasswordReset,
        entityType: AUDIT_ENTITY_TYPES.iamUser,
        entityId: target.id,
        afterJson: { mustChangePassword: true, sessionsRevoked: true },
      });
    });

    return { id: target.id, provisionalPassword: password };
  }

  async setRole(
    userId: string,
    roleCodeInput: string,
    options: { actorUserId: string; companyId?: string },
  ) {
    const roleCode = this.assertRole(roleCodeInput);
    const company = await this.resolveCompany(options.companyId);
    const assignment = await this.prisma.orgUserAssignment.findFirst({
      where: {
        companyId: company.id,
        userId,
        deletedAt: null,
        user: { deletedAt: null },
      },
      include: { user: true },
    });
    if (!assignment) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.NOT_FOUND,
        'Utilisateur introuvable dans cette société.',
        HttpStatus.NOT_FOUND,
      );
    }

    await this.prisma.$transaction(async (tx) => {
      await tx.orgUserAssignment.update({
        where: { id: assignment.id },
        data: { roleCode },
      });
      await this.ensureRolePack(tx, company.id, roleCode);
      await this.audit.append(tx, {
        companyId: company.id,
        actorUserId: options.actorUserId,
        action: AUDIT_ACTIONS.superAdminUserRoleSet,
        entityType: AUDIT_ENTITY_TYPES.iamGrant,
        entityId: `${company.id}:${userId}`,
        beforeJson: { roleCode: assignment.roleCode },
        afterJson: { roleCode },
      });
    });

    return { userId, companyId: company.id, roleCode };
  }

  private async assertNotSuperAdmin(userId: string) {
    const membership = await this.prisma.iamSuperAdminMembership.findUnique({
      where: { userId },
    });
    if (membership?.status === IamLifecycleStatus.ACTIVE) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.FORBIDDEN,
        'Un compte Super Admin ne peut pas être administré depuis la gestion des comptes.',
        HttpStatus.FORBIDDEN,
      );
    }
  }

  private async ensureUserSessionGrants(
    tx: Prisma.TransactionClient,
    userId: string,
  ): Promise<void> {
    for (const permissionKey of SESSION_PROTECTED_KEYS) {
      const existing = await tx.iamGrant.findFirst({
        where: {
          subjectType: IamGrantSubject.USER,
          subjectId: userId,
          permissionKey,
          status: IamLifecycleStatus.ACTIVE,
        },
      });
      if (!existing) {
        await tx.iamGrant.create({
          data: {
            permissionKey,
            effect: IamGrantEffect.ALLOW,
            subjectType: IamGrantSubject.USER,
            subjectId: userId,
          },
        });
      }
    }
  }

  private async ensureRolePack(
    tx: Prisma.TransactionClient,
    companyId: string,
    roleCode: BusinessRoleCode,
  ): Promise<void> {
    const keys = new Set<string>([
      ...SESSION_PROTECTED_KEYS,
      ...ROLE_PERMISSION_PACKS[roleCode],
    ]);

    for (const permissionKey of keys) {
      const existing = await tx.iamGrant.findFirst({
        where: {
          subjectType: IamGrantSubject.ROLE,
          subjectId: roleCode,
          permissionKey,
          companyId,
          status: IamLifecycleStatus.ACTIVE,
        },
      });
      if (!existing) {
        await tx.iamGrant.create({
          data: {
            permissionKey,
            effect: IamGrantEffect.ALLOW,
            subjectType: IamGrantSubject.ROLE,
            subjectId: roleCode,
            companyId,
          },
        });
      }
    }
  }

  private async resolveCompany(companyId?: string) {
    if (companyId) {
      const company = await this.prisma.orgCompany.findUnique({
        where: { id: companyId },
      });
      if (!company) {
        throw new SuperAdminException(
          SUPER_ADMIN_ERROR_CODES.NOT_FOUND,
          'Société introuvable.',
          HttpStatus.NOT_FOUND,
        );
      }
      return company;
    }
    const company = await this.prisma.orgCompany.findFirst({
      orderBy: { createdAt: 'asc' },
    });
    if (!company) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.VALIDATION,
        'Aucune société configurée.',
        HttpStatus.BAD_REQUEST,
      );
    }
    return company;
  }

  private assertRole(code: string): BusinessRoleCode {
    const role = MANAGED_ROLES.find((item) => item === code);
    if (!role) {
      throw new SuperAdminException(
        SUPER_ADMIN_ERROR_CODES.VALIDATION,
        `Rôle invalide : ${code}.`,
        HttpStatus.BAD_REQUEST,
      );
    }
    return role;
  }

  toView(
    user: {
      id: string;
      email: string;
      displayName: string;
      status: IamUserStatus;
      mustChangePassword: boolean;
      mfaEnabled: boolean;
      createdAt: Date;
    },
    companyId: string,
    roleCode: string | null,
  ): ManagedUserView {
    return {
      id: user.id,
      email: user.email,
      displayName: user.displayName,
      status: user.status,
      roleCode,
      mustChangePassword: user.mustChangePassword,
      mfaEnabled: user.mfaEnabled,
      companyId,
      createdAt: user.createdAt.toISOString(),
    };
  }

  private generatePassword(length = 16): string {
    const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
    const lower = 'abcdefghijkmnopqrstuvwxyz';
    const digits = '23456789';
    const symbols = '!@#$%*-_';
    const required = [
      upper[randomInt(upper.length)],
      upper[randomInt(upper.length)],
      lower[randomInt(lower.length)],
      lower[randomInt(lower.length)],
      digits[randomInt(digits.length)],
      digits[randomInt(digits.length)],
      symbols[randomInt(symbols.length)],
    ];
    while (required.length < length) {
      required.push(PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]);
    }
    for (let i = required.length - 1; i > 0; i -= 1) {
      const j = randomInt(i + 1);
      [required[i], required[j]] = [required[j], required[i]];
    }
    return required.join('');
  }
}
