/* eslint-disable @typescript-eslint/require-await -- mocks synchrones enveloppés en promesses */
import { DocLinkType, ShdProtectionMode } from '@prisma/client';
import type { AuditService } from '../../audit/audit.service';
import type { DocumentsService } from '../../documents/documents.service';
import type { ShieldVaultService } from '../vault/vault.service';
import { ShieldProtectionService } from './protection.service';

const COMPANY = '11111111-1111-1111-1111-111111111111';
const USER = '22222222-2222-2222-2222-222222222222';
const DOC = '33333333-3333-3333-3333-333333333333';
const FILE = '44444444-4444-4444-4444-444444444444';

type PendingRow = {
  id: string;
  number: string;
  title: string;
  coreFileId: string;
  linkType: DocLinkType;
  visibility: string;
  createdAt: Date;
};

function harness(input?: {
  mode?: ShdProtectionMode;
  pending?: PendingRow[];
  vaulted?: { documentId: string | null }[];
}) {
  const mode = input?.mode ?? null;
  const pending = input?.pending ?? [];
  const vaulted = input?.vaulted ?? [];
  const audits: { action: string; afterJson?: Record<string, unknown> }[] = [];

  const prisma: any = {
    shdProtectionPolicy: {
      findUnique: jest.fn(async () =>
        mode
          ? {
              companyId: COMPANY,
              mode,
              updatedByUserId: USER,
              createdAt: new Date('2026-11-18T08:00:00Z'),
              updatedAt: new Date('2026-11-18T08:00:00Z'),
            }
          : null,
      ),
      upsert: jest.fn(
        async (args: {
          create: { mode: ShdProtectionMode };
          update: { mode: ShdProtectionMode };
        }) => ({
          companyId: COMPANY,
          mode: args.update.mode,
          updatedByUserId: USER,
          createdAt: new Date('2026-11-18T08:00:00Z'),
          updatedAt: new Date('2026-11-18T08:30:00Z'),
        }),
      ),
    },
    shdVaultItem: { findMany: jest.fn(async () => vaulted) },
    docDocument: { findMany: jest.fn(async () => pending) },
    $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn(prisma),
    ),
  };

  const vault = {
    encrypt: jest.fn(async () => ({ id: 'vault-1' })),
  };

  const audit = {
    append: jest.fn(
      async (
        _tx: unknown,
        event: { action: string; afterJson?: Record<string, unknown> },
      ) => {
        audits.push(event);
        return { id: `audit-${audits.length}` };
      },
    ),
  };

  const documents = {
    setDocumentCreatedListener: jest.fn(),
  } as unknown as DocumentsService;

  const service = new ShieldProtectionService(
    prisma,
    vault as unknown as ShieldVaultService,
    audit as unknown as AuditService,
    documents,
  );

  return { service, prisma, vault, audits, documents };
}

function pendingDoc(id: string, linkType: DocLinkType): PendingRow {
  return {
    id,
    number: `DOC-${id}`,
    title: `Titre ${id}`,
    coreFileId: `file-${id}`,
    linkType,
    visibility: 'INTERNAL',
    createdAt: new Date('2026-11-18T07:00:00Z'),
  };
}

describe('ShieldProtectionService', () => {
  it('reste en mode MANUAL par défaut et n’auto-protège rien', async () => {
    const h = harness();
    const policy = await h.service.getPolicy(COMPANY);
    expect(policy.mode).toBe(ShdProtectionMode.MANUAL);

    const outcome = await h.service.onDocumentCreated({
      companyId: COMPANY,
      actorUserId: USER,
      document: { id: DOC, coreFileId: FILE, linkType: DocLinkType.CLAIM },
    });
    expect(outcome).toBe('skipped');
    expect(h.vault.encrypt).not.toHaveBeenCalled();
  });

  it('AUTO chiffre chaque document importé avec sa provenance', async () => {
    const h = harness({ mode: ShdProtectionMode.AUTO });
    const outcome = await h.service.onDocumentCreated({
      companyId: COMPANY,
      actorUserId: USER,
      document: { id: DOC, coreFileId: FILE, linkType: DocLinkType.NONE },
    });
    expect(outcome).toBe('protected');
    expect(h.vault.encrypt).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: COMPANY,
        coreFileId: FILE,
        documentId: DOC,
        category: 'DOCUMENT',
        actorUserId: USER,
      }),
    );
  });

  it('HYBRID ne protège que les documents liés à un métier', async () => {
    const h = harness({ mode: ShdProtectionMode.HYBRID });
    const unlinked = await h.service.onDocumentCreated({
      companyId: COMPANY,
      actorUserId: USER,
      document: { id: DOC, coreFileId: FILE, linkType: DocLinkType.NONE },
    });
    const linked = await h.service.onDocumentCreated({
      companyId: COMPANY,
      actorUserId: USER,
      document: { id: DOC, coreFileId: FILE, linkType: DocLinkType.ORDER },
    });
    expect(unlinked).toBe('skipped');
    expect(linked).toBe('protected');
    expect(h.vault.encrypt).toHaveBeenCalledTimes(1);
  });

  it('diffère la protection quand le keyring est verrouillé', async () => {
    const h = harness({ mode: ShdProtectionMode.AUTO });
    h.vault.encrypt.mockRejectedValueOnce(new Error('SHIELD.KEYRING_LOCKED'));
    const outcome = await h.service.onDocumentCreated({
      companyId: COMPANY,
      actorUserId: USER,
      document: { id: DOC, coreFileId: FILE, linkType: DocLinkType.CLAIM },
    });
    expect(outcome).toBe('deferred');
  });

  it('ignore un doublon de contenu sans échouer l’import', async () => {
    const h = harness({ mode: ShdProtectionMode.AUTO });
    h.vault.encrypt.mockRejectedValueOnce(
      new Error('SHIELD.VAULT_DUPLICATE_CONTENT'),
    );
    const outcome = await h.service.onDocumentCreated({
      companyId: COMPANY,
      actorUserId: USER,
      document: { id: DOC, coreFileId: FILE, linkType: DocLinkType.CLAIM },
    });
    expect(outcome).toBe('skipped');
  });

  it('liste les documents en attente en excluant ceux déjà au coffre', async () => {
    const h = harness({
      mode: ShdProtectionMode.HYBRID,
      pending: [pendingDoc('d1', DocLinkType.CLAIM)],
      vaulted: [{ documentId: 'd0' }],
    });
    const result = await h.service.pending(COMPANY);
    expect(result.mode).toBe(ShdProtectionMode.HYBRID);
    expect(result.items).toEqual([
      expect.objectContaining({ id: 'd1', coreFileId: 'file-d1' }),
    ]);
    expect(h.prisma.docDocument.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          id: { notIn: ['d0'] },
          linkType: { not: DocLinkType.NONE },
        }),
      }),
    );
  });

  it('ne liste rien en mode MANUAL', async () => {
    const h = harness();
    const result = await h.service.pending(COMPANY);
    expect(result.items).toEqual([]);
    expect(h.prisma.docDocument.findMany).not.toHaveBeenCalled();
  });

  it('traite la file en attente et compte les doublons ignorés', async () => {
    const h = harness({
      mode: ShdProtectionMode.AUTO,
      pending: [
        pendingDoc('d1', DocLinkType.CLAIM),
        pendingDoc('d2', DocLinkType.NONE),
      ],
    });
    h.vault.encrypt
      .mockResolvedValueOnce({ id: 'v1' })
      .mockRejectedValueOnce(new Error('SHIELD.VAULT_DUPLICATE_CONTENT'));
    const summary = await h.service.processPending({
      companyId: COMPANY,
      actorUserId: USER,
    });
    expect(summary).toEqual({
      mode: ShdProtectionMode.AUTO,
      protected: 1,
      skipped: 1,
      deferred: 0,
      failed: 0,
      remaining: 0,
    });
  });

  it('s’arrête dès que le keyring se verrouille pendant le traitement', async () => {
    const h = harness({
      mode: ShdProtectionMode.AUTO,
      pending: [
        pendingDoc('d1', DocLinkType.CLAIM),
        pendingDoc('d2', DocLinkType.CLAIM),
      ],
    });
    h.vault.encrypt.mockRejectedValueOnce(new Error('SHIELD.KEYRING_LOCKED'));
    const summary = await h.service.processPending({
      companyId: COMPANY,
      actorUserId: USER,
    });
    expect(summary).toEqual({
      mode: ShdProtectionMode.AUTO,
      protected: 0,
      skipped: 0,
      deferred: 1,
      failed: 0,
      remaining: 2,
    });
  });

  it('persiste et journalise le changement de politique', async () => {
    const h = harness();
    const saved = await h.service.setPolicy({
      companyId: COMPANY,
      actorUserId: USER,
      mode: ShdProtectionMode.AUTO,
    });
    expect(saved.mode).toBe(ShdProtectionMode.AUTO);
    expect(saved.updatedAt).toBe('2026-11-18T08:30:00.000Z');
    expect(h.audits).toEqual([
      expect.objectContaining({
        action: 'shield.protection.policy',
        afterJson: { mode: ShdProtectionMode.AUTO },
      }),
    ]);
  });

  it('s’enregistre sur DocumentsService sans cycle de modules', async () => {
    const h = harness({ mode: ShdProtectionMode.AUTO });
    h.service.onModuleInit();
    const listener = (h.documents.setDocumentCreatedListener as jest.Mock).mock
      .calls[0][0] as (input: unknown) => Promise<void>;
    await listener({
      companyId: COMPANY,
      actorUserId: USER,
      document: { id: DOC, coreFileId: FILE, linkType: DocLinkType.NONE },
    });
    expect(h.vault.encrypt).toHaveBeenCalledWith(
      expect.objectContaining({
        companyId: COMPANY,
        coreFileId: FILE,
        documentId: DOC,
      }),
    );
  });
});
