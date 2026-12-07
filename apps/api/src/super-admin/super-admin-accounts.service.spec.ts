import { SuperAdminAccountsService } from './super-admin-accounts.service';
import { PasswordService } from '../identity/password.service';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

describe('SuperAdminAccountsService.setRole', () => {
  const assignmentId = 'b0b7e3f0-1f2c-4a5d-9e6f-7a8b9c0d1e2f';
  const userId = 'a1b2c3d4-e5f6-4789-abcd-0123456789ef';
  const companyId = '729c2688-83cd-4f08-a566-73f01e13dd5c';
  const actorUserId = 'ac6c01c9-d53c-4552-a79b-b3fe1be476b0';

  let tx: Record<string, unknown>;
  let prisma: Record<string, unknown>;
  let auditAppend: jest.Mock;
  let service: SuperAdminAccountsService;

  beforeEach(() => {
    tx = {
      orgUserAssignment: {
        update: jest
          .fn()
          .mockResolvedValue({ id: assignmentId, roleCode: 'accountant' }),
      },
      iamGrant: {
        findFirst: jest.fn().mockResolvedValue({ id: 'existing-grant' }),
      },
    };
    prisma = {
      orgCompany: {
        findUnique: jest
          .fn()
          .mockResolvedValue({ id: companyId, legalName: 'Demo SARL' }),
      },
      orgUserAssignment: {
        findFirst: jest.fn().mockResolvedValue({
          id: assignmentId,
          userId,
          roleCode: 'operator',
          user: { id: userId, deletedAt: null },
        }),
      },
      $transaction: jest.fn(async (fn: (t: unknown) => Promise<void>) =>
        fn(tx),
      ),
    };
    auditAppend = jest.fn().mockResolvedValue(undefined);
    service = new SuperAdminAccountsService(
      prisma as unknown as PrismaService,
      { hash: jest.fn() } as unknown as PasswordService,
      { append: auditAppend } as unknown as AuditService,
    );
  });

  it('audits with a UUID entityId (audEvent.entityId is a UUID column)', async () => {
    await service.setRole(userId, 'accountant', {
      actorUserId,
      companyId,
    });

    expect(auditAppend).toHaveBeenCalledTimes(1);
    const input = auditAppend.mock.calls[0]![1] as { entityId: string };
    expect(input.entityId).toBe(assignmentId);
    expect(input.entityId).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/,
    );
  });

  it('rejects users not attached to the company', async () => {
    (prisma.orgUserAssignment as { findFirst: jest.Mock }).findFirst = jest
      .fn()
      .mockResolvedValue(null);

    await expect(
      service.setRole(userId, 'accountant', { actorUserId, companyId }),
    ).rejects.toMatchObject({
      message: 'Utilisateur introuvable dans cette société.',
    });
    expect(auditAppend).not.toHaveBeenCalled();
  });
});
