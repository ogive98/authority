/* eslint-disable @typescript-eslint/require-await -- mocks synchrones enveloppés en promesses */
import { randomBytes } from 'node:crypto';
import { ShieldCryptoEngine } from '../core/crypto-engine.service';
import type { ShieldKeyringService } from '../core/keyring.service';
import type { AuditService } from '../../audit/audit.service';
import type { MinioService } from '../../platform/minio.service';
import type { PrismaService } from '../../prisma/prisma.service';
import {
  SHIELD_VAULT_MIME,
  ShieldVaultService,
  vaultObjectKey,
} from './vault.service';

const COMPANY = '11111111-1111-1111-1111-111111111111';
const FILE = '22222222-2222-2222-2222-222222222222';
const FILE2 = '33333333-3333-3333-3333-333333333333';
const DOCUMENT = '44444444-4444-4444-4444-444444444444';
const PLAINTEXT = Buffer.from('Facture FAC-2026-042 — 4 200,00 TND', 'utf8');

type Item = {
  id: string;
  companyId: string;
  coreFileId: string;
  documentId: string | null;
  category: string;
  status: string;
  signatureKeyId: string | null;
  plaintextSha256: string;
  ciphertextSha384: string;
  plaintextSize: bigint;
  ciphertextSize: bigint;
  signature: string | null;
  createdAt: Date;
  fileKey: {
    keyId: string;
    wrappedDek: string;
    wrapIv: string;
    wrapTag: string;
  } | null;
  signatureKey: { publicKey: string | null } | null;
};

type FakePrisma = {
  coreFile: { findFirst: jest.Mock; findMany: jest.Mock };
  docDocument: { findFirst: jest.Mock; findMany: jest.Mock };
  shdVaultItem: {
    findUnique: jest.Mock;
    create: jest.Mock;
    findMany: jest.Mock;
    findFirst: jest.Mock;
    update: jest.Mock;
  };
  $transaction: jest.Mock;
};

function harness(
  documents: { id: string; title: string; coreFileId: string }[] = [],
) {
  const engine = new ShieldCryptoEngine();
  const master = randomBytes(32);
  const signing = engine.generateSigningKeyPair();
  const objects = new Map<string, Buffer>();
  const items: Item[] = [];
  const audits: { action: string; afterJson?: Record<string, unknown> }[] = [];

  const prisma: FakePrisma = {
    coreFile: {
      findFirst: jest.fn(async () => ({
        id: FILE,
        key: `companies/${COMPANY}/${FILE}`,
        mime: 'application/pdf',
      })),
      findMany: jest.fn(async () =>
        items.map((i) => ({ id: i.coreFileId, mime: 'application/pdf' })),
      ),
    },
    docDocument: {
      findFirst: jest.fn(async ({ where }: { where: { id: string } }) => {
        const doc = documents.find((d) => d.id === where.id) ?? null;
        return doc ? { ...doc } : null;
      }),
      findMany: jest.fn(async () =>
        documents.map((d) => ({ id: d.id, title: d.title })),
      ),
    },
    shdVaultItem: {
      findUnique: jest.fn(
        async ({ where }: { where: unknown }) =>
          items.find(
            (i) =>
              where &&
              (i.coreFileId ===
                (where as { companyId_coreFileId?: { coreFileId?: string } })
                  .companyId_coreFileId?.coreFileId ||
                i.id === (where as { id?: string }).id),
          ) ?? null,
      ),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        const fileKey = data.fileKey as {
          create: {
            keyId: string;
            wrappedDek: string;
            wrapIv: string;
            wrapTag: string;
          };
        };
        const item: Item = {
          id: String(data.id),
          companyId: String(data.companyId),
          coreFileId: String(data.coreFileId),
          documentId: (data.documentId as string) ?? null,
          category: String(data.category),
          status: 'ENCRYPTED',
          signatureKeyId: (data.signatureKeyId as string) ?? null,
          plaintextSha256: String(data.plaintextSha256),
          ciphertextSha384: String(data.ciphertextSha384),
          plaintextSize: data.plaintextSize as bigint,
          ciphertextSize: data.ciphertextSize as bigint,
          signature: (data.signature as string) ?? null,
          createdAt: new Date(),
          fileKey: fileKey.create,
          signatureKey: null,
        };
        items.push(item);
        return item;
      }),
      findMany: jest.fn(async () => items),
      findFirst: jest.fn(
        async ({
          where,
        }: {
          where: { id?: string; plaintextSha256?: string };
        }) => {
          const item = where.id
            ? (items.find((i) => i.id === where.id) ?? null)
            : where.plaintextSha256
              ? (items.find(
                  (i) => i.plaintextSha256 === where.plaintextSha256,
                ) ?? null)
              : null;
          if (!item) return null;
          if (where.id) item.signatureKey = { publicKey: signing.publicKeyPem };
          return item;
        },
      ),
      update: jest.fn(
        async ({
          where,
          data,
        }: {
          where: { id: string };
          data: { status?: string };
        }) => {
          const item = items.find((i) => i.id === where.id) ?? null;
          if (item && data.status) item.status = data.status;
          return item;
        },
      ),
    },
    $transaction: jest.fn(async (arg: unknown) => {
      if (typeof arg === 'function') {
        return (arg as (tx: unknown) => Promise<unknown>)(prisma);
      }
      return Promise.all(arg as Promise<unknown>[]);
    }),
  };

  const keyring = {
    activeSigningKey: jest.fn(async () => ({
      id: 'sign-key-1',
      publicKey: signing.publicKeyPem,
    })),
    issueFileKey: jest.fn(async () => {
      const dek = engine.generateDek();
      return {
        keyId: 'kek-key-1',
        dek,
        wrapped: engine.wrapKey(master, dek),
      };
    }),
    signingKeyObject: jest.fn(async () => signing.privateKey),
    requireMaster: jest.fn(() => master),
  };

  const minio = {
    getBucket: jest.fn(() => 'authority'),
    getObjectBuffer: jest.fn(async (key: string) => {
      const found = objects.get(key);
      if (!found) throw new Error(`missing object ${key}`);
      return found;
    }),
    putObject: jest.fn(
      async (input: { key: string; body: Buffer; mime: string }) => {
        expect(input.mime).toBe(SHIELD_VAULT_MIME);
        objects.set(input.key, Buffer.from(input.body));
      },
    ),
  };

  const audit = {
    append: jest.fn(
      async (
        _tx: unknown,
        input: { action: string; afterJson?: Record<string, unknown> },
      ) => {
        audits.push(input);
        return { id: `audit-${audits.length}` };
      },
    ),
  };

  objects.set(`companies/${COMPANY}/${FILE}`, Buffer.from(PLAINTEXT));

  const service = new ShieldVaultService(
    prisma as unknown as PrismaService,
    minio as unknown as MinioService,
    engine,
    keyring as unknown as ShieldKeyringService,
    audit as unknown as AuditService,
  );

  return { service, engine, objects, items, audits, keyring, master, prisma };
}

describe('ShieldVaultService', () => {
  it('chiffre un CoreFile en .authvault sans exposer le plaintext', async () => {
    const h = harness();
    const item = await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      category: 'INVOICE',
      actorUserId: 'user-1',
    });

    expect(item.id).toBeTruthy();
    expect(item.coreFileId).toBe(FILE);
    expect(item.documentId).toBeNull();
    expect(item.documentTitle).toBeNull();
    expect(item.category).toBe('INVOICE');
    expect(item.plaintextSize).toBe(String(PLAINTEXT.length));
    expect(item.signed).toBe(true);
    expect(item.signatureKeyId).toBe('sign-key-1');

    const container = h.objects.get(vaultObjectKey(COMPANY, item.id));
    expect(container?.subarray(0, 8).toString('ascii')).toBe('AUTHVLT1');
    expect(container?.includes(PLAINTEXT)).toBe(false);
    expect(h.audits.map((a) => a.action)).toEqual(['shield.vault.encrypt']);
    expect(h.items[0]?.fileKey?.keyId).toBe('kek-key-1');
  });

  it('déchiffre puis vérifie les métadonnées et journalise', async () => {
    const h = harness();
    const item = await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      actorUserId: 'user-1',
    });
    const result = await h.service.decrypt({
      companyId: COMPANY,
      vaultItemId: item.id,
      actorUserId: 'user-2',
    });
    expect(result.buffer.equals(PLAINTEXT)).toBe(true);
    expect(result.mime).toBe('application/pdf');
    expect(h.audits.map((a) => a.action)).toEqual([
      'shield.vault.encrypt',
      'shield.vault.decrypt',
    ]);
  });

  it.each(['header', 'signatureKeyId', 'signature'] as const)(
    'refuse une signature retirée (%s), sans audit decrypt',
    async (source) => {
      const h = harness();
      if (source !== 'header') {
        // Conteneur signé sans marqueur header : seule la DB impose la signature.
        const encrypt = h.engine.encryptVault.bind(h.engine);
        jest.spyOn(h.engine, 'encryptVault').mockImplementation((input) =>
          encrypt({
            ...input,
            header: { ...input.header, signatureKeyId: undefined },
          }),
        );
      }
      const item = await h.service.encrypt({
        companyId: COMPANY,
        coreFileId: FILE,
        actorUserId: 'user-1',
      });
      if (source === 'signatureKeyId') h.items[0].signature = null;
      if (source === 'signature') h.items[0].signatureKeyId = null;
      const key = vaultObjectKey(COMPANY, item.id);
      const container = h.objects.get(key)!;
      expect(container[container.length - 1]).toBe(64);
      h.objects.set(
        key,
        Buffer.concat([container.subarray(0, -65), Buffer.from([0])]),
      );
      await expect(
        h.service.decrypt({
          companyId: COMPANY,
          vaultItemId: item.id,
          actorUserId: 'user-2',
        }),
      ).rejects.toThrow('SHIELD.VAULT_SIGNATURE_REQUIRED');
      expect(h.audits.map((a) => a.action)).toEqual(['shield.vault.encrypt']);
    },
  );

  it('autorise un conteneur intentionnellement unsigned sans exigence DB', async () => {
    const h = harness();
    const encrypt = h.engine.encryptVault.bind(h.engine);
    jest.spyOn(h.engine, 'encryptVault').mockImplementation((input) =>
      encrypt({
        ...input,
        header: { ...input.header, signatureKeyId: undefined },
        signingPrivateKey: undefined,
      }),
    );
    const item = await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      actorUserId: 'user-1',
    });
    h.items[0].signatureKeyId = null;
    expect(h.items[0].signature).toBeNull();
    const result = await h.service.decrypt({
      companyId: COMPANY,
      vaultItemId: item.id,
      actorUserId: 'user-2',
    });
    expect(result.buffer).toEqual(PLAINTEXT);
    expect(h.audits.map((a) => a.action)).toEqual([
      'shield.vault.encrypt',
      'shield.vault.decrypt',
    ]);
  });

  it('refuse un double chiffrement du même fichier', async () => {
    const h = harness();
    await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      actorUserId: 'user-1',
    });
    await expect(
      h.service.encrypt({
        companyId: COMPANY,
        coreFileId: FILE,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('SHIELD.VAULT_ALREADY_ENCRYPTED');
  });

  it('enregistre la provenance document et expose le titre', async () => {
    const h = harness([
      { id: DOCUMENT, title: 'Facture FAC-2026-042', coreFileId: FILE },
    ]);
    const item = await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      documentId: DOCUMENT,
      actorUserId: 'user-1',
    });
    expect(item.documentId).toBe(DOCUMENT);
    expect(item.documentTitle).toBe('Facture FAC-2026-042');
    expect(h.audits[0]?.afterJson?.documentId).toBe(DOCUMENT);
    const rows = await h.service.list(COMPANY);
    expect(rows[0]?.documentTitle).toBe('Facture FAC-2026-042');
  });

  it('refuse un documentId lié à un autre CoreFile', async () => {
    const h = harness([{ id: DOCUMENT, title: 'Facture', coreFileId: FILE2 }]);
    await expect(
      h.service.encrypt({
        companyId: COMPANY,
        coreFileId: FILE,
        documentId: DOCUMENT,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('SHIELD.DOCUMENT_MISMATCH');
    expect(h.items).toHaveLength(0);
    expect(h.audits).toHaveLength(0);
  });

  it('refuse un contenu déjà chiffré (empreinte clair) sans écriture ni audit', async () => {
    const h = harness();
    await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      actorUserId: 'user-1',
    });
    h.prisma.coreFile.findFirst.mockResolvedValue({
      id: FILE2,
      key: `companies/${COMPANY}/${FILE2}`,
      mime: 'application/pdf',
    });
    h.objects.set(`companies/${COMPANY}/${FILE2}`, Buffer.from(PLAINTEXT));
    await expect(
      h.service.encrypt({
        companyId: COMPANY,
        coreFileId: FILE2,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('SHIELD.VAULT_DUPLICATE_CONTENT');
    expect(h.items).toHaveLength(1);
    expect(h.audits.map((a) => a.action)).toEqual(['shield.vault.encrypt']);
    expect(h.keyring.issueFileKey).toHaveBeenCalledTimes(1);
  });

  it('refuse le déchiffrement quand le keyring est verrouillé', async () => {
    const h = harness();
    const item = await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      actorUserId: 'user-1',
    });
    h.keyring.requireMaster.mockImplementation(() => {
      throw new Error('SHIELD.KEYRING_LOCKED');
    });
    await expect(
      h.service.decrypt({
        companyId: COMPANY,
        vaultItemId: item.id,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('SHIELD.KEYRING_LOCKED');
  });

  it('vérifie l’intégrité, marque VERIFIED et journalise sans exposer le clair', async () => {
    const h = harness();
    const item = await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      actorUserId: 'user-1',
    });
    const result = await h.service.verify({
      companyId: COMPANY,
      vaultItemId: item.id,
      actorUserId: 'user-2',
    });
    expect(result.verified).toBe(true);
    expect(result.status).toBe('VERIFIED');
    expect(result.signed).toBe(true);
    expect(result.plaintextSha256).toBe(item.plaintextSha256);
    expect('buffer' in result).toBe(false);
    expect(h.items[0]?.status).toBe('VERIFIED');
    expect(h.audits.map((a) => a.action)).toEqual([
      'shield.vault.encrypt',
      'shield.vault.verify',
    ]);
  });

  it('refuse un conteneur altéré sans audit verify', async () => {
    const h = harness();
    const item = await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      actorUserId: 'user-1',
    });
    const key = vaultObjectKey(COMPANY, item.id);
    const container = Buffer.from(h.objects.get(key)!);
    const headerLength = container.readUInt32BE(12);
    container[16 + headerLength + 1] ^= 0xff;
    h.objects.set(key, container);
    await expect(
      h.service.verify({
        companyId: COMPANY,
        vaultItemId: item.id,
        actorUserId: 'user-2',
      }),
    ).rejects.toThrow('SHIELD.VAULT_DIGEST_MISMATCH');
    expect(h.items[0]?.status).toBe('ENCRYPTED');
    expect(h.audits.map((a) => a.action)).toEqual(['shield.vault.encrypt']);
  });

  it('refuse la vérification quand le keyring est verrouillé', async () => {
    const h = harness();
    const item = await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      actorUserId: 'user-1',
    });
    h.keyring.requireMaster.mockImplementation(() => {
      throw new Error('SHIELD.KEYRING_LOCKED');
    });
    await expect(
      h.service.verify({
        companyId: COMPANY,
        vaultItemId: item.id,
        actorUserId: 'user-1',
      }),
    ).rejects.toThrow('SHIELD.KEYRING_LOCKED');
    expect(h.audits.map((a) => a.action)).toEqual(['shield.vault.encrypt']);
  });

  it('liste les éléments avec le mime du CoreFile', async () => {
    const h = harness();
    await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      actorUserId: 'user-1',
    });
    const rows = await h.service.list(COMPANY);
    expect(rows).toHaveLength(1);
    expect(rows[0]?.mime).toBe('application/pdf');
    expect(rows[0]?.status).toBe('ENCRYPTED');
  });

  it('exporte le conteneur brut sans exposer le plaintext', async () => {
    const h = harness();
    const item = await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      actorUserId: 'user-1',
    });
    const exported = await h.service.exportContainer({
      companyId: COMPANY,
      vaultItemId: item.id,
      actorUserId: 'user-2',
    });
    expect(exported.buffer.subarray(0, 8).toString('ascii')).toBe('AUTHVLT1');
    expect(exported.buffer.includes(PLAINTEXT)).toBe(false);
    expect(h.audits.map((a) => a.action)).toEqual([
      'shield.vault.encrypt',
      'shield.vault.export',
    ]);
  });

  it('ouvre un .authvault externe (double-clic) et journalise', async () => {
    const h = harness();
    const item = await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      actorUserId: 'user-1',
    });
    const container = h.objects.get(vaultObjectKey(COMPANY, item.id))!;
    const opened = await h.service.openContainer({
      companyId: COMPANY,
      actorUserId: 'user-2',
      buffer: Buffer.from(container),
    });
    expect(opened.buffer.equals(PLAINTEXT)).toBe(true);
    expect(opened.mime).toBe('application/pdf');
    expect(opened.filename.endsWith('.pdf')).toBe(true);
    expect(h.audits.map((a) => a.action)).toEqual([
      'shield.vault.encrypt',
      'shield.vault.open',
    ]);
  });

  it('rejette un fichier qui n’est pas un conteneur .authvault', async () => {
    const h = harness();
    await expect(
      h.service.openContainer({
        companyId: COMPANY,
        actorUserId: 'user-1',
        buffer: Buffer.from('fichier quelconque sans en-tête'),
      }),
    ).rejects.toThrow('SHIELD.VAULT_TRUNCATED');
    const wrongMagic = Buffer.alloc(256, 7);
    wrongMagic.write('NOTAVLT1', 0, 'ascii');
    await expect(
      h.service.openContainer({
        companyId: COMPANY,
        actorUserId: 'user-1',
        buffer: wrongMagic,
      }),
    ).rejects.toThrow('SHIELD.VAULT_MAGIC_INVALID');
  });

  it('refuse un conteneur d’une autre entreprise', async () => {
    const h = harness();
    const item = await h.service.encrypt({
      companyId: COMPANY,
      coreFileId: FILE,
      actorUserId: 'user-1',
    });
    const container = h.objects.get(vaultObjectKey(COMPANY, item.id))!;
    // findFirst est filtré par companyId en base : simule un autre tenant.
    h.prisma.shdVaultItem.findFirst.mockResolvedValueOnce(null);
    await expect(
      h.service.openContainer({
        companyId: '99999999-9999-9999-9999-999999999999',
        actorUserId: 'user-1',
        buffer: Buffer.from(container),
      }),
    ).rejects.toThrow('SHIELD.VAULT_NOT_FOUND');
  });
});
