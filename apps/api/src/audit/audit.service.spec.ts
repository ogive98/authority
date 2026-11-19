import { Prisma } from '@prisma/client';
import { AuditService } from './audit.service';
import { OutboxService } from './outbox.service';
import {
  AUDIT_ACTIONS,
  AUDIT_ENTITY_TYPES,
  OUTBOX_EVENT_TYPES,
} from './audit.constants';

describe('Audit + outbox same transaction', () => {
  it('writes aud_event and core_outbox through the same tx client', async () => {
    const tx = {
      audEvent: { create: jest.fn().mockResolvedValue({ id: 'aud-1' }) },
      coreOutbox: { create: jest.fn().mockResolvedValue({ id: 'ob-1' }) },
    };
    const audit = new AuditService({} as never);
    const outbox = new OutboxService({} as never);

    await audit.append(tx as unknown as Prisma.TransactionClient, {
      actorUserId: 'user-1',
      action: AUDIT_ACTIONS.identityUserUpdate,
      entityType: AUDIT_ENTITY_TYPES.iamUser,
      entityId: 'user-1',
      beforeJson: { displayName: 'A' },
      afterJson: { displayName: 'B' },
    });
    await outbox.enqueue(tx as unknown as Prisma.TransactionClient, {
      aggregateType: AUDIT_ENTITY_TYPES.iamUser,
      aggregateId: 'user-1',
      eventType: OUTBOX_EVENT_TYPES.identityUserUpdated,
      payloadJson: { displayName: 'B' },
    });

    expect(tx.audEvent.create).toHaveBeenCalled();
    expect(tx.coreOutbox.create).toHaveBeenCalled();
  });

  it('chaîne les événements d’entreprise (seq, prev_hash, hash)', async () => {
    const tx = {
      audEvent: { create: jest.fn().mockResolvedValue({ id: 'aud-2' }) },
      $executeRaw: jest.fn().mockResolvedValue(1),
      $queryRaw: jest.fn().mockResolvedValue([{ seq: 4n, hash: 'prior-hash' }]),
    };
    const audit = new AuditService({} as never);

    await audit.append(tx as unknown as Prisma.TransactionClient, {
      companyId: '11111111-1111-1111-1111-111111111111',
      actorUserId: 'user-1',
      action: AUDIT_ACTIONS.identityUserUpdate,
      entityType: AUDIT_ENTITY_TYPES.iamUser,
      entityId: 'user-1',
      afterJson: { displayName: 'B' },
    });

    const data = tx.audEvent.create.mock.calls[0][0].data;
    expect(data.chainSeq).toBe(5n);
    expect(data.prevHash).toBe('prior-hash');
    expect(data.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(2);
    expect(tx.$queryRaw).toHaveBeenCalledTimes(1);
  });

  it('ne chaîne pas les événements système sans entreprise', async () => {
    const tx = {
      audEvent: { create: jest.fn().mockResolvedValue({ id: 'aud-3' }) },
      $executeRaw: jest.fn(),
      $queryRaw: jest.fn(),
    };
    const audit = new AuditService({} as never);

    await audit.append(tx as unknown as Prisma.TransactionClient, {
      action: 'system.tick',
    });

    expect(tx.$executeRaw).not.toHaveBeenCalled();
    const data = tx.audEvent.create.mock.calls[0][0].data;
    expect(data.chainSeq).toBeUndefined();
    expect(data.hash).toBeUndefined();
  });
});
