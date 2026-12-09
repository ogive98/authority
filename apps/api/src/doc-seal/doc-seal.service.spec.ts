import { HttpStatus } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  DOC_SEAL_ERROR_CODES,
  DOC_SEAL_SETTING_KEYS,
  DOC_SEAL_TYPES,
  DOC_SEAL_VISIBILITIES,
} from './doc-seal.constants';
import { DocSealException } from './doc-seal.exception';
import { DocSealService, type SealInput } from './doc-seal.service';
import { PERMISSION_KEYS } from '../permissions/permission.constants';

const COMPANY_ID = '11111111-2222-3333-4444-555555555555';
const OTHER_COMPANY_ID = '99999999-8888-7777-6666-555555555555';

function sha256(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

function build(prisma: {
  docSeal?: {
    findUnique?: jest.Mock;
    findFirst?: jest.Mock;
    findMany?: jest.Mock;
    create?: jest.Mock;
    update?: jest.Mock;
  };
  setValue?: { findFirst?: jest.Mock; upsert?: jest.Mock };
  setDef?: { upsert?: jest.Mock };
  orgCompany?: { findUnique?: jest.Mock };
  $transaction?: jest.Mock;
}) {
  return new DocSealService(
    prisma as never,
    { evaluate: jest.fn().mockResolvedValue(false) } as never,
  );
}

function sealRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'seal-1',
    companyId: COMPANY_ID,
    docNumber: 'FA-2026-0001',
    docType: DOC_SEAL_TYPES.INVOICE,
    moduleRef: 'inv-1',
    visibility: DOC_SEAL_VISIBILITIES.PUBLIC,
    status: 'VALID',
    pdfSha256: 'deadbeef'.repeat(8),
    signature: 'sig',
    prevSealHash: '',
    sealHash: 'hash-1',
    issuedAt: new Date('2026-12-07T10:00:00.000Z'),
    issuedByUserId: 'user-1',
    voidedAt: null,
    voidedReason: null,
    createdAt: new Date('2026-12-07T10:00:00.000Z'),
    updatedAt: new Date('2026-12-07T10:00:00.000Z'),
    artifacts: [],
    ...overrides,
  };
}

describe('DocSealService', () => {
  beforeEach(() => {
    process.env.AUTHORITY_MFA_ENCRYPTION_KEY = 'test-doc-seal-key';
  });

  it('builds a signed payload with 8-hex company prefix and 16-hex signature', () => {
    const svc = build({});
    const payload = svc.buildPayload(
      COMPANY_ID,
      'FA-2026-0001',
      DOC_SEAL_TYPES.INVOICE,
    );
    expect(payload).toMatch(/^AUTH1~[0-9a-f]{8}~FA-2026-0001~[0-9a-f]{16}$/);
    expect(payload).toContain(COMPANY_ID.replace(/-/g, '').slice(0, 8));
  });

  it('signature depends on company, number and type (anti-falsification)', () => {
    const svc = build({});
    const base = svc.signatureFor(COMPANY_ID, 'FA-1', DOC_SEAL_TYPES.INVOICE);
    expect(
      svc.signatureFor(OTHER_COMPANY_ID, 'FA-1', DOC_SEAL_TYPES.INVOICE),
    ).not.toBe(base);
    expect(
      svc.signatureFor(COMPANY_ID, 'FA-2', DOC_SEAL_TYPES.INVOICE),
    ).not.toBe(base);
    expect(svc.signatureFor(COMPANY_ID, 'FA-1', DOC_SEAL_TYPES.QUOTE)).not.toBe(
      base,
    );
    expect(svc.signatureFor(COMPANY_ID, 'FA-1', DOC_SEAL_TYPES.INVOICE)).toBe(
      base,
    );
  });

  it('parses payloads and rejects malformed input', () => {
    const svc = build({});
    const payload = svc.buildPayload(COMPANY_ID, 'FA-9', DOC_SEAL_TYPES.QUOTE);
    const parsed = svc.parsePayload(payload);
    expect(parsed).not.toBeNull();
    expect(parsed?.docNumber).toBe('FA-9');
    expect(svc.parsePayload('AUTH1~zz~FA-9~nope')).toBeNull();
    expect(svc.parsePayload('random text')).toBeNull();
  });

  it('verifies a valid payload end-to-end', async () => {
    const payload = build({}).buildPayload(
      COMPANY_ID,
      'FA-2026-0001',
      DOC_SEAL_TYPES.INVOICE,
    );
    const svc = build({
      docSeal: { findMany: jest.fn().mockResolvedValue([sealRow()]) },
      orgCompany: {
        findUnique: jest.fn().mockResolvedValue({
          code: 'CORP',
          legalName: 'Fromagerie Covelli',
        }),
      },
    });
    const report = await svc.verifyPayload(payload);
    expect(report.status).toBe('VALID');
    expect(report.signatureValid).toBe(true);
    expect(report.docNumber).toBe('FA-2026-0001');
    expect(report.docType).toBe(DOC_SEAL_TYPES.INVOICE);
    expect(report.company?.legalName).toBe('Fromagerie Covelli');
  });

  it('detects a tampered signature (falsification)', async () => {
    const good = build({}).buildPayload(
      COMPANY_ID,
      'FA-2026-0001',
      DOC_SEAL_TYPES.INVOICE,
    );
    const last = good.slice(-1);
    const flipped = last === '0' ? '1' : '0';
    const tampered = `${good.slice(0, -1)}${flipped}`;
    const svc = build({
      docSeal: { findMany: jest.fn().mockResolvedValue([sealRow()]) },
      orgCompany: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    const report = await svc.verifyPayload(tampered);
    expect(report.status).toBe('SIGNATURE_INVALID');
    expect(report.signatureValid).toBe(false);
  });

  it('reports VOIDED seals as voided', async () => {
    const payload = build({}).buildPayload(
      COMPANY_ID,
      'FA-2026-0001',
      DOC_SEAL_TYPES.INVOICE,
    );
    const svc = build({
      docSeal: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            sealRow({ status: 'VOIDED', voidedAt: new Date() }),
          ]),
      },
      orgCompany: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    const report = await svc.verifyPayload(payload);
    expect(report.status).toBe('VOIDED');
  });

  it('hides AUTHENTICATED seals from public verification', async () => {
    const payload = build({}).buildPayload(
      COMPANY_ID,
      'FA-2026-0001',
      DOC_SEAL_TYPES.INVOICE,
    );
    const svc = build({
      docSeal: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            sealRow({ visibility: DOC_SEAL_VISIBILITIES.AUTHENTICATED }),
          ]),
      },
    });
    const report = await svc.verifyPayload(payload);
    expect(report.status).toBe('AUTH_REQUIRED');
    expect(report.requiresAuth).toBe(true);
    expect(report.docNumber).toBeNull();
  });

  it('returns UNKNOWN for unsealed document numbers', async () => {
    const svc = build({
      docSeal: { findMany: jest.fn().mockResolvedValue([]) },
    });
    const report = await svc.verifyUid('FA-9999-9999');
    expect(report.found).toBe(false);
    expect(report.status).toBe('UNKNOWN');
  });

  it('throws INVALID_INPUT on garbage payload', async () => {
    const svc = build({});
    await expect(svc.verifyPayload('not-a-seal')).rejects.toMatchObject({
      response: { code: DOC_SEAL_ERROR_CODES.INVALID_INPUT },
      status: HttpStatus.BAD_REQUEST,
    });
  });

  it('seal() preserves the original and records every reprint in the locked transaction', async () => {
    const findUnique = jest.fn().mockResolvedValue(null);
    const findFirst = jest.fn().mockResolvedValue(null);
    const created = sealRow();
    const create = jest.fn().mockResolvedValue(created);
    const update = jest.fn().mockResolvedValue(sealRow({ pdfSha256: 'aa' }));
    const createArtifact = jest.fn().mockResolvedValue({});
    const lock = jest.fn().mockResolvedValue(1);
    const svc = build({
      $transaction: jest.fn().mockImplementation(async (fn: never) => {
        const tx = {
          docSeal: { findUnique, findFirst, create, update },
          docSealArtifact: { create: createArtifact },
          $executeRaw: lock,
        };

        return (fn as unknown as (t: unknown) => Promise<unknown>)(tx);
      }),
    });
    const first = await svc.seal({
      companyId: COMPANY_ID,
      docNumber: 'FA-2026-0002',
      docType: DOC_SEAL_TYPES.INVOICE,
      pdfSha256: 'ff'.repeat(8),
    });
    expect(first).toBe(created);
    expect(create).toHaveBeenCalledTimes(1);
    const createdData = create.mock.calls[0][0].data;
    expect(createdData.prevSealHash).toBe('');
    expect(createdData.sealHash).toMatch(/^[0-9a-f]{64}$/);

    // Reprint: neither the original metadata nor the chain may be rewritten.
    findUnique.mockResolvedValue(created);
    const second = await svc.seal({
      companyId: COMPANY_ID,
      docNumber: 'FA-2026-0002',
      docType: DOC_SEAL_TYPES.INVOICE,
      pdfSha256: 'bb'.repeat(8),
    });
    expect(second).toBe(created);
    expect(create).toHaveBeenCalledTimes(1);
    expect(update).not.toHaveBeenCalled();
    expect(createArtifact).toHaveBeenCalledTimes(2);
    expect(createArtifact.mock.calls[1][0].data.pdfSha256).toBe('bb'.repeat(8));
    expect(lock).toHaveBeenCalledTimes(2);
    expect(lock.mock.invocationCallOrder[0]).toBeLessThan(
      findUnique.mock.invocationCallOrder[0],
    );
  });

  it('does not persist a seal or artifact when PDF finalization fails', async () => {
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      docSeal: {
        findUnique: jest.fn().mockResolvedValue(null),
        create: jest.fn(),
      },
      docSealArtifact: { create: jest.fn() },
    };
    const svc = build({
      $transaction: jest.fn(
        async (fn: (client: typeof tx) => Promise<unknown>) => fn(tx),
      ),
    });
    const failure = new Error('PDF finalization failed');
    const finalizePdf = jest.fn().mockRejectedValue(failure);
    await expect(
      svc.seal(
        {
          companyId: COMPANY_ID,
          docNumber: 'FA-FAILED',
          docType: DOC_SEAL_TYPES.INVOICE,
          artifactId: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        },
        finalizePdf,
      ),
    ).rejects.toBe(failure);
    expect(finalizePdf).toHaveBeenCalledWith(false);
    expect(tx.$executeRaw.mock.invocationCallOrder[0]).toBeLessThan(
      finalizePdf.mock.invocationCallOrder[0],
    );
    expect(tx.docSeal.create).not.toHaveBeenCalled();
    expect(tx.docSealArtifact.create).not.toHaveBeenCalled();
  });

  it('void() rejects unknown and already-voided seals', async () => {
    const notFound = build({
      docSeal: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    await expect(
      notFound.void(COMPANY_ID, 'FA-X', 'raison'),
    ).rejects.toMatchObject({
      response: { code: DOC_SEAL_ERROR_CODES.NOT_FOUND },
    });

    const alreadyVoided = build({
      docSeal: {
        findUnique: jest
          .fn()
          .mockResolvedValue(
            sealRow({ status: 'VOIDED', voidedAt: new Date() }),
          ),
      },
    });
    await expect(
      alreadyVoided.void(COMPANY_ID, 'FA-2026-0001', 'raison'),
    ).rejects.toMatchObject({
      response: { code: DOC_SEAL_ERROR_CODES.ALREADY_VOIDED },
      status: HttpStatus.CONFLICT,
    });
  });

  it('reads settings from set_value with fallback defaults', async () => {
    const svc = build({
      setValue: {
        findFirst: jest.fn().mockResolvedValue({ valueJson: 'AUTHENTICATED' }),
      },
    });
    const visibility = await svc.defaultVisibility(COMPANY_ID);
    expect(visibility).toBe(DOC_SEAL_VISIBILITIES.AUTHENTICATED);

    const svcDefault = build({
      setValue: { findFirst: jest.fn().mockResolvedValue(null) },
    });
    expect(await svcDefault.defaultVisibility(COMPANY_ID)).toBe(
      DOC_SEAL_VISIBILITIES.PUBLIC,
    );
    expect(
      await svcDefault.getSetting(
        COMPANY_ID,
        DOC_SEAL_SETTING_KEYS.verifyBaseUrl,
        '',
      ),
    ).toBe('');
  });

  it('buildQrText wraps the payload in the verify URL when configured', async () => {
    const svc = build({
      setValue: {
        findFirst: jest
          .fn()
          .mockResolvedValue({ valueJson: 'https://erp.example.tn' }),
      },
    });
    const qr = await svc.buildQrText(
      COMPANY_ID,
      'FA-1',
      DOC_SEAL_TYPES.INVOICE,
    );
    expect(qr).toMatch(/^https:\/\/erp\.example\.tn\/verify\?d=AUTH1~/);
    expect(decodeURIComponent(qr.split('d=')[1])).toMatch(/^AUTH1~/);
  });

  it('never falls back to another company for an unknown QR prefix', async () => {
    const svc = build({
      docSeal: { findMany: jest.fn().mockResolvedValue([sealRow()]) },
      orgCompany: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    const payload = svc.buildPayload(
      OTHER_COMPANY_ID,
      'FA-2026-0001',
      DOC_SEAL_TYPES.INVOICE,
    );
    expect(await svc.verifyPayload(payload)).toMatchObject({
      found: false,
      status: 'UNKNOWN',
    });
  });

  it('rejects ambiguous cross-company UIDs without exposing company details', async () => {
    const svc = build({
      docSeal: {
        findMany: jest
          .fn()
          .mockResolvedValue([
            sealRow(),
            sealRow({ companyId: OTHER_COMPANY_ID }),
          ]),
      },
      orgCompany: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    await expect(svc.verifyUid('FA-2026-0001')).rejects.toMatchObject({
      status: 409,
    });
  });

  it('never validates file bytes when the stored fingerprint is absent', async () => {
    const svc = build({
      docSeal: {
        findMany: jest.fn().mockResolvedValue([sealRow({ pdfSha256: null })]),
      },
      orgCompany: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    expect(
      await svc.verifyFile(Buffer.from('anything'), 'FA-2026-0001'),
    ).toMatchObject({
      status: 'UNVERIFIABLE',
      signatureValid: false,
      fileMatch: null,
    });
  });

  it('strictly rejects embedded or suffixed payloads', () => {
    const svc = build({});
    const payload = svc.buildPayload(
      COMPANY_ID,
      'FA-1',
      DOC_SEAL_TYPES.INVOICE,
    );
    expect(svc.parsePayload(`junk ${payload}`)).toBeNull();
    expect(svc.parsePayload(`${payload}junk`)).toBeNull();
  });

  it('preserves the original issuer on cancellation', async () => {
    const update = jest.fn().mockResolvedValue(sealRow({ status: 'VOIDED' }));
    const svc = build({
      docSeal: { findUnique: jest.fn().mockResolvedValue(sealRow()), update },
    });
    await svc.void(COMPANY_ID, 'FA-2026-0001', 'annulation');
    expect(update.mock.calls[0][0].data).not.toHaveProperty('issuedByUserId');
  });

  describe('immutable generation verification', () => {
    const firstId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
    const copyId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
    function fixture(
      originalVisibility = 'PUBLIC',
      copyVisibility = 'AUTHENTICATED',
    ) {
      const original = {
        id: firstId,
        sealId: 'seal-1',
        pdfSha256: sha256('original'),
        visibility: originalVisibility,
        issuedAt: new Date('2026-12-07T10:00:00Z'),
        issuedByUserId: 'issuer-1',
      };
      const copy = {
        ...original,
        id: copyId,
        pdfSha256: sha256('copy'),
        visibility: copyVisibility,
        issuedAt: new Date('2026-12-08T10:00:00Z'),
        issuedByUserId: 'issuer-2',
      };
      const row = sealRow({
        pdfSha256: original.pdfSha256,
        visibility: originalVisibility,
        artifacts: [original, copy],
      });
      const evaluate = jest.fn().mockResolvedValue(false);
      const prisma = {
        docSeal: { findMany: jest.fn().mockResolvedValue([row]) },
        docSealArtifact: {
          findUnique: jest
            .fn()
            .mockImplementation(({ where }: { where: { id: string } }) => {
              const artifact = [original, copy].find((a) => a.id === where.id);
              return Promise.resolve(
                artifact ? { ...artifact, seal: row } : null,
              );
            }),
        },
        orgCompany: {
          findUnique: jest
            .fn()
            .mockResolvedValue({ code: 'CORP', legalName: 'Company' }),
        },
      };
      const svc = new DocSealService(prisma as never, { evaluate } as never);
      const payload = (id: string) =>
        svc.buildPayload(COMPANY_ID, row.docNumber, row.docType, id);
      return { svc, original, copy, row, evaluate, prisma, payload };
    }

    it.each([
      ['PUBLIC', 'AUTHENTICATED'],
      ['AUTHENTICATED', 'PUBLIC'],
    ])(
      'keeps original/copy hashes and QR visibility independent (%s then %s)',
      async (first, second) => {
        const f = fixture(first, second);
        for (const [artifact, text] of [
          [f.original, 'original'],
          [f.copy, 'copy'],
        ] as const) {
          const expected =
            artifact.visibility === 'PUBLIC' ? 'VALID' : 'AUTH_REQUIRED';
          expect(
            await f.svc.verifyFile(Buffer.from(text), f.row.docNumber),
          ).toMatchObject({ status: expected });
          expect(
            await f.svc.verifyPayload(f.payload(artifact.id)),
          ).toMatchObject({ status: expected });
        }
        f.evaluate.mockResolvedValue(true);
        for (const [artifact, text] of [
          [f.original, 'original'],
          [f.copy, 'copy'],
        ] as const) {
          expect(
            await f.svc.verifyFile(
              Buffer.from(text),
              f.row.docNumber,
              'authorized',
            ),
          ).toMatchObject({
            status: 'VALID',
            fileMatch: true,
            issuedAt: artifact.issuedAt.toISOString(),
          });
          expect(
            await f.svc.verifyPayload(f.payload(artifact.id), 'authorized'),
          ).toMatchObject({
            status: 'VALID',
            signatureValid: true,
            issuedAt: artifact.issuedAt.toISOString(),
          });
        }
      },
    );

    it('AUTH2 binds the artifact ID and cannot be downgraded to AUTH1', async () => {
      const f = fixture('PUBLIC', 'PUBLIC');
      const payload = f.payload(firstId);
      expect(payload).toMatch(/^AUTH2~/);
      expect(f.svc.parsePayload(payload)?.artifactId).toBe(firstId);
      expect(
        await f.svc.verifyPayload(payload.replace(firstId, copyId)),
      ).toMatchObject({ status: 'SIGNATURE_INVALID', signatureValid: false });
      expect(
        await f.svc.verifyPayload(
          payload.replace('AUTH2', 'AUTH1').replace(`~${firstId}`, ''),
        ),
      ).toMatchObject({ status: 'SIGNATURE_INVALID' });
      expect(
        await f.svc.verifyPayload(
          payload.replace(firstId, 'cccccccc-cccc-4ccc-8ccc-cccccccccccc'),
        ),
      ).toMatchObject({ status: 'UNKNOWN' });
      expect(
        await f.svc.verifyPayload(payload.replace('11111111', '99999999')),
      ).toMatchObject({ status: 'UNKNOWN' });
    });

    it('binds an uploaded file to the exact signed generation instead of ignoring the QR', async () => {
      const f = fixture('PUBLIC', 'PUBLIC');
      expect(
        await f.svc.verifyFile(
          Buffer.from('original'),
          undefined,
          undefined,
          f.payload(firstId),
        ),
      ).toMatchObject({
        status: 'VALID',
        fileMatch: true,
      });
      expect(
        await f.svc.verifyFile(
          Buffer.from('copy'),
          undefined,
          undefined,
          f.payload(firstId),
        ),
      ).toMatchObject({
        status: 'SIGNATURE_INVALID',
        signatureValid: false,
        fileMatch: false,
      });
      const forged = f.payload(firstId).replace(firstId, copyId);
      expect(
        await f.svc.verifyFile(
          Buffer.from('copy'),
          undefined,
          undefined,
          forged,
        ),
      ).toMatchObject({
        status: 'SIGNATURE_INVALID',
        signatureValid: false,
      });
      const legacy = f.svc.buildPayload(
        COMPANY_ID,
        f.row.docNumber,
        f.row.docType,
      );
      expect(
        await f.svc.verifyFile(
          Buffer.from('copy'),
          undefined,
          undefined,
          legacy,
        ),
      ).toMatchObject({
        status: 'SIGNATURE_INVALID',
        fileMatch: false,
      });
    });

    it('refuses malformed or conflicting QR input even when the PDF hash is valid', async () => {
      const f = fixture('PUBLIC', 'PUBLIC');
      await expect(
        f.svc.verifyFile(
          Buffer.from('original'),
          undefined,
          undefined,
          'invalid',
        ),
      ).rejects.toMatchObject({ status: 400 });
      await expect(
        f.svc.verifyFile(
          Buffer.from('original'),
          'OTHER-DOC',
          undefined,
          f.payload(firstId),
        ),
      ).rejects.toMatchObject({ status: 400 });
      expect(
        await f.svc.verifyFile(
          Buffer.from('original'),
          undefined,
          undefined,
          f.payload(firstId).replace('11111111', '99999999'),
        ),
      ).toMatchObject({ status: 'UNKNOWN', signatureValid: false });
    });

    it('uses QR generation permissions without leaking a different uploaded generation', async () => {
      const f = fixture('PUBLIC', 'AUTHENTICATED');
      expect(
        await f.svc.verifyFile(
          Buffer.from('original'),
          undefined,
          undefined,
          f.payload(copyId),
        ),
      ).toMatchObject({
        status: 'AUTH_REQUIRED',
        fileMatch: null,
        company: null,
      });
      f.evaluate.mockResolvedValue(true);
      expect(
        await f.svc.verifyFile(
          Buffer.from('copy'),
          undefined,
          'authorized',
          f.payload(copyId),
        ),
      ).toMatchObject({
        status: 'VALID',
        fileMatch: true,
        issuedAt: f.copy.issuedAt.toISOString(),
      });
    });

    it('keeps legacy AUTH1 on original metadata after a differently visible reprint', async () => {
      const f = fixture();
      const legacy = f.svc.buildPayload(
        COMPANY_ID,
        f.row.docNumber,
        f.row.docType,
      );
      expect(await f.svc.verifyPayload(legacy)).toMatchObject({
        status: 'VALID',
        issuedAt: f.original.issuedAt.toISOString(),
      });
      expect(await f.svc.verifyUid(f.row.docNumber)).toMatchObject({
        status: 'VALID',
        issuedAt: f.original.issuedAt.toISOString(),
      });
    });

    it('requires documentsRead on the stored company for payload, UID and file', async () => {
      const f = fixture('AUTHENTICATED', 'AUTHENTICATED');
      const verify = (userId?: string) =>
        Promise.all([
          f.svc.verifyPayload(f.payload(copyId), userId),
          f.svc.verifyUid(f.row.docNumber, undefined, userId),
          f.svc.verifyFile(Buffer.from('copy'), f.row.docNumber, userId),
        ]);
      for (const report of await verify())
        expect(report).toMatchObject({
          status: 'AUTH_REQUIRED',
          company: null,
          docNumber: null,
          issuedAt: null,
        });
      expect(f.evaluate).not.toHaveBeenCalled();
      f.evaluate.mockImplementation(
        (user: string, permission: string, scope: { companyId: string }) =>
          Promise.resolve(
            user === 'allowed' &&
              permission === PERMISSION_KEYS.documentsRead &&
              scope.companyId === COMPANY_ID,
          ),
      );
      for (const user of [
        'wrong-user',
        'other-company-user',
        'documents-write-only',
      ]) {
        for (const report of await verify(user))
          expect(report).toMatchObject({
            status: 'AUTH_REQUIRED',
            signatureValid: false,
            company: null,
          });
      }
      expect(f.prisma.orgCompany.findUnique).not.toHaveBeenCalled();
      for (const report of await verify('allowed'))
        expect(report.status).toBe('VALID');
      expect(f.evaluate).toHaveBeenLastCalledWith(
        'allowed',
        PERMISSION_KEYS.documentsRead,
        { companyId: COMPANY_ID },
      );
    });

    it('fails closed when the permission evaluator fails', async () => {
      const f = fixture('AUTHENTICATED');
      f.evaluate.mockRejectedValue(new Error('permissions unavailable'));
      await expect(
        f.svc.verifyPayload(f.payload(firstId), 'user'),
      ).rejects.toThrow('permissions unavailable');
      expect(f.prisma.orgCompany.findUnique).not.toHaveBeenCalled();
    });

    it('voids every generation including legacy verification without changing visibility', async () => {
      const f = fixture('PUBLIC', 'PUBLIC');
      f.row.status = 'VOIDED';
      for (const id of [firstId, copyId])
        expect((await f.svc.verifyPayload(f.payload(id))).status).toBe(
          'VOIDED',
        );
      for (const bytes of ['original', 'copy', 'tampered'])
        expect(
          (await f.svc.verifyFile(Buffer.from(bytes), f.row.docNumber)).status,
        ).toBe('VOIDED');
      expect(
        (
          await f.svc.verifyPayload(
            f.svc.buildPayload(COMPANY_ID, f.row.docNumber, f.row.docType),
          )
        ).status,
      ).toBe('VOIDED');
    });

    it('disambiguates shared UIDs by the PDF hash, never candidate order', async () => {
      const f = fixture('PUBLIC', 'PUBLIC');
      const other = sealRow({
        id: 'other-seal',
        companyId: OTHER_COMPANY_ID,
        pdfSha256: sha256('other'),
        artifacts: [],
      });
      f.prisma.docSeal.findMany.mockResolvedValue([other, f.row]);
      expect(
        await f.svc.verifyFile(Buffer.from('copy'), f.row.docNumber),
      ).toMatchObject({ status: 'VALID', fileMatch: true });
      expect(f.prisma.orgCompany.findUnique).toHaveBeenLastCalledWith({
        where: { id: COMPANY_ID },
        select: { code: true, legalName: true },
      });
      await expect(
        f.svc.verifyFile(Buffer.from('unknown'), f.row.docNumber),
      ).rejects.toMatchObject({
        status: 409,
        response: {
          code: DOC_SEAL_ERROR_CODES.AMBIGUOUS,
          message: 'Identifiant ambigu. Utilisez le QR ou le PDF du document.',
        },
      });
      expect(await f.svc.verifyFile(Buffer.from('copy'))).toMatchObject({
        status: 'VALID',
      });
      expect(f.prisma.docSeal.findMany).toHaveBeenLastCalledWith({
        where: {
          OR: [
            { pdfSha256: sha256('copy') },
            { artifacts: { some: { pdfSha256: sha256('copy') } } },
          ],
        },
        include: { artifacts: true },
      });
    });

    it('does not accept an unknown file hash without UID or contradict a supplied UID', async () => {
      const f = fixture();
      f.prisma.docSeal.findMany.mockResolvedValue([]);
      expect(await f.svc.verifyFile(Buffer.from('unknown'))).toMatchObject({
        found: false,
        status: 'UNKNOWN',
        signatureValid: false,
      });
      expect(
        await f.svc.verifyFile(Buffer.from('copy'), 'wrong-uid'),
      ).toMatchObject({ status: 'UNKNOWN' });
      expect(f.prisma.docSeal.findMany).toHaveBeenLastCalledWith({
        where: { docNumber: 'wrong-uid' },
        include: { artifacts: true },
      });
    });

    it('parses only complete raw payloads or exactly one URL d parameter', () => {
      const f = fixture();
      const payload = f.payload(firstId);
      expect(
        f.svc.parsePayload(
          `https://example.test/verify?d=${encodeURIComponent(payload)}`,
        )?.artifactId,
      ).toBe(firstId);
      for (const bad of [
        `https://example.test/${payload}`,
        `https://example.test/?d=${payload}&d=${payload}`,
        `https://example.test/?d=${payload}#junk`,
        `https://example.test/?d=junk${payload}`,
        `https://example.test/?d=${encodeURIComponent(payload + '\n')}`,
        `ftp://example.test/?d=${payload}`,
        `${payload}~extra`,
        'x'.repeat(2049),
        [],
        {},
        null,
      ])
        expect(f.svc.parsePayload(bad as string)).toBeNull();
    });

    it('keeps VOIDED but never claims a missing fingerprint is valid', async () => {
      const f = fixture();
      f.original.pdfSha256 = '';
      expect(await f.svc.verifyPayload(f.payload(firstId))).toMatchObject({
        status: 'UNVERIFIABLE',
        signatureValid: false,
      });
      f.row.pdfSha256 = null as never;
      f.row.artifacts = [];
      expect(await f.svc.verifyUid(f.row.docNumber)).toMatchObject({
        status: 'UNVERIFIABLE',
        signatureValid: false,
      });
      f.row.status = 'VOIDED';
      expect(
        await f.svc.verifyFile(Buffer.from('anything'), f.row.docNumber),
      ).toMatchObject({
        status: 'VOIDED',
        signatureValid: false,
        fileMatch: null,
      });
    });
  });

  it('serializes concurrent chain creation and records distinct issuers inside each transaction', async () => {
    const rows: ReturnType<typeof sealRow>[] = [];
    const artifacts: Array<Record<string, unknown>> = [];
    const calls: string[] = [];
    let lockTail = Promise.resolve();
    const transaction = jest.fn(
      async (fn: (tx: unknown) => Promise<unknown>) => {
        let release: (() => void) | undefined;
        const tx = {
          $executeRaw: jest.fn(
            async (sql: TemplateStringsArray, companyKey: string) => {
              expect(sql.join('?')).toContain(
                'pg_advisory_xact_lock(hashtextextended(?, 0))',
              );
              expect(companyKey).toBe(`doc-seal:${COMPANY_ID}`);
              const preceding = lockTail;
              lockTail = new Promise<void>((resolve) => {
                release = resolve;
              });
              await preceding;
              calls.push('lock');
              return 1;
            },
          ),
          docSeal: {
            findUnique: jest.fn(
              ({
                where,
              }: {
                where: { companyId_docNumber: { docNumber: string } };
              }) => {
                expect(calls.at(-1)).toBe('lock');
                return (
                  rows.find(
                    (r) => r.docNumber === where.companyId_docNumber.docNumber,
                  ) ?? null
                );
              },
            ),
            findFirst: jest.fn(({ orderBy }: { orderBy: unknown }) => {
              expect(orderBy).toEqual([{ createdAt: 'desc' }, { id: 'desc' }]);
              return (
                [...rows].sort(
                  (a, b) =>
                    b.createdAt.getTime() - a.createdAt.getTime() ||
                    b.id.localeCompare(a.id),
                )[0] ?? null
              );
            }),
            create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
              const row = sealRow({ ...data, id: `seal-${rows.length}` });
              rows.push(row);
              return row;
            }),
          },
          docSealArtifact: {
            create: jest.fn(({ data }: { data: Record<string, unknown> }) => {
              artifacts.push(data);
              return data;
            }),
          },
        };
        try {
          return await fn(tx);
        } finally {
          release?.();
        }
      },
    );
    const svc = build({ $transaction: transaction });
    const input = (
      number: string,
      user: string,
    ): SealInput & { pdfSha256: string } => ({
      companyId: COMPANY_ID,
      docNumber: number,
      docType: DOC_SEAL_TYPES.INVOICE,
      issuedByUserId: user,
      pdfSha256: sha256(user),
    });
    await Promise.all([
      svc.seal(input('FA-1', 'user-1')),
      svc.seal(input('FA-2', 'user-2')),
      svc.seal(input('FA-3', 'user-3')),
    ]);
    expect(rows).toHaveLength(3);
    expect(rows[0].prevSealHash).toBe('');
    for (let i = 1; i < rows.length; i++) {
      expect(rows[i].prevSealHash).toBe(rows[i - 1].sealHash);
      expect(rows[i].createdAt.getTime()).toBeGreaterThan(
        rows[i - 1].createdAt.getTime(),
      );
    }
    const original = { ...rows[0] };
    await Promise.all([
      svc.seal({
        ...input('FA-1', 'copy-issuer'),
        visibility: 'AUTHENTICATED',
      }),
      svc.seal(input('FA-4', 'user-4')),
    ]);
    expect(rows).toHaveLength(4);
    expect(rows[0]).toEqual(original);
    expect(rows[3].prevSealHash).toBe(rows[2].sealHash);
    expect(artifacts).toHaveLength(5);
    expect(artifacts[0]).toMatchObject({
      sealId: rows[0].id,
      issuedByUserId: 'user-1',
      pdfSha256: sha256('user-1'),
      visibility: 'PUBLIC',
    });
    expect(artifacts[3]).toMatchObject({
      sealId: rows[0].id,
      issuedByUserId: 'copy-issuer',
      pdfSha256: sha256('copy-issuer'),
      visibility: 'AUTHENTICATED',
    });
    expect(new Set(artifacts.map((a) => a.id)).size).toBe(5);
  });

  it('does not return a PDF seal when artifact persistence fails', async () => {
    const failure = new Error('artifact write failed');
    const svc = build({
      $transaction: jest.fn(async (fn: (tx: unknown) => Promise<unknown>) =>
        fn({
          $executeRaw: jest.fn(),
          docSeal: { findUnique: jest.fn().mockResolvedValue(sealRow()) },
          docSealArtifact: { create: jest.fn().mockRejectedValue(failure) },
        }),
      ),
    });
    await expect(
      svc.seal({
        companyId: COMPANY_ID,
        docNumber: 'FA-2026-0001',
        docType: DOC_SEAL_TYPES.INVOICE,
        pdfSha256: sha256('copy'),
      }),
    ).rejects.toBe(failure);
  });

  it('DocSealException carries its code', () => {
    const error = new DocSealException(
      DOC_SEAL_ERROR_CODES.SIGNATURE_INVALID,
      'sig',
      HttpStatus.CONFLICT,
    );
    expect(error.code).toBe(DOC_SEAL_ERROR_CODES.SIGNATURE_INVALID);
    expect(error.getStatus()).toBe(HttpStatus.CONFLICT);
  });

  it('updatePreferences rejects invalid visibility and URL', async () => {
    const svc = build({});
    await expect(
      svc.updatePreferences(COMPANY_ID, { defaultVisibility: 'NOPE' }),
    ).rejects.toMatchObject({
      response: { code: DOC_SEAL_ERROR_CODES.INVALID_INPUT },
    });
    await expect(
      svc.updatePreferences(COMPANY_ID, { verifyBaseUrl: 'ftp://bad' }),
    ).rejects.toMatchObject({
      response: { code: DOC_SEAL_ERROR_CODES.INVALID_INPUT },
    });
  });

  it.each([
    'https://',
    'https://authority.example.tn?tenant=1',
    'https://authority.example.tn#verify',
    'https://audit:fixture@authority.example.tn',
    'https://authority.example.tn:invalid',
    'https://authority.example.tn/line\nbreak',
  ])(
    'rejects a base URL that cannot produce a verifiable QR: %s',
    async (verifyBaseUrl) => {
      const svc = build({
        setDef: { upsert: jest.fn().mockResolvedValue({}) },
        setValue: {
          upsert: jest.fn().mockResolvedValue({}),
          findFirst: jest.fn().mockResolvedValue(null),
        },
      });
      await expect(
        svc.updatePreferences(COMPANY_ID, { verifyBaseUrl }),
      ).rejects.toMatchObject({
        response: { code: DOC_SEAL_ERROR_CODES.INVALID_INPUT },
      });
    },
  );

  it('updatePreferences persists company-scoped set_value rows', async () => {
    const upsertDef = jest.fn().mockResolvedValue({});
    const upsertValue = jest.fn().mockResolvedValue({});
    const svc = build({
      setDef: { upsert: upsertDef },
      setValue: {
        upsert: upsertValue,
        findFirst: jest.fn().mockImplementation(({ where }: never) => {
          const defKey = (where as { defKey: string }).defKey;
          return Promise.resolve({
            valueJson:
              defKey === DOC_SEAL_SETTING_KEYS.defaultVisibility
                ? 'AUTHENTICATED'
                : 'https://authority.example.tn',
          });
        }),
      },
    });

    const result = await svc.updatePreferences(COMPANY_ID, {
      defaultVisibility: DOC_SEAL_VISIBILITIES.AUTHENTICATED,
      verifyBaseUrl: ' https://authority.example.tn ',
    });

    expect(result.defaultVisibility).toBe('AUTHENTICATED');
    expect(result.verifyBaseUrl).toBe('https://authority.example.tn');
    expect(upsertDef).toHaveBeenCalled();
    expect(upsertValue).toHaveBeenCalledTimes(2);
    const firstCall = upsertValue.mock.calls[0][0] as {
      update: { companyId: string };
      create: { level: string; scopeKey: string };
    };
    expect(firstCall.update.companyId).toBe(COMPANY_ID);
    expect(firstCall.create.level).toBe('COMPANY');
    expect(firstCall.create.scopeKey).toBe(`company:${COMPANY_ID}`);
  });

  it('verifyFile matches the uploaded PDF fingerprint', async () => {
    const pdf = Buffer.from('%PDF-1.7 facture scellée');
    const svc = build({
      docSeal: {
        findMany: jest
          .fn()
          .mockResolvedValue([sealRow({ pdfSha256: sha256(pdf.toString()) })]),
      },
      orgCompany: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    const report = await svc.verifyFile(pdf, 'FA-2026-0001');
    expect(report.status).toBe('VALID');
    expect(report.fileMatch).toBe(true);
    expect(report.fileSha256).toBe(sha256(pdf.toString()));
  });

  it('verifyFile flags a tampered file for the same number', async () => {
    const svc = build({
      docSeal: {
        findMany: jest
          .fn()
          .mockResolvedValue([sealRow({ pdfSha256: sha256('original') })]),
      },
      orgCompany: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    const report = await svc.verifyFile(
      Buffer.from('%PDF-1.7 altered'),
      'FA-2026-0001',
    );
    expect(report.status).toBe('SIGNATURE_INVALID');
    expect(report.fileMatch).toBe(false);
  });

  it('verifyFile resolves the seal by fingerprint when no UID is given', async () => {
    const pdf = Buffer.from('%PDF-1.7 sans numéro');
    const svc = build({
      docSeal: {
        findMany: jest
          .fn()
          .mockResolvedValue([sealRow({ pdfSha256: sha256(pdf.toString()) })]),
      },
      orgCompany: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    const report = await svc.verifyFile(pdf);
    expect(report.found).toBe(true);
    expect(report.docNumber).toBe('FA-2026-0001');
    expect(report.fileMatch).toBe(true);
  });
});
