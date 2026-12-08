import { HttpStatus } from '@nestjs/common';
import { createHash } from 'node:crypto';
import {
  DOC_SEAL_ERROR_CODES,
  DOC_SEAL_SETTING_KEYS,
  DOC_SEAL_TYPES,
  DOC_SEAL_VISIBILITIES,
} from './doc-seal.constants';
import { DocSealException } from './doc-seal.exception';
import { DocSealService } from './doc-seal.service';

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
  return new DocSealService(prisma as never);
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

  it('seal() creates a chained seal and updates on reprint', async () => {
    const findUnique = jest.fn().mockResolvedValue(null);
    const findFirst = jest.fn().mockResolvedValue(null);
    const created = sealRow();
    const create = jest.fn().mockResolvedValue(created);
    const update = jest.fn().mockResolvedValue(sealRow({ pdfSha256: 'aa' }));
    const svc = build({
      $transaction: jest.fn().mockImplementation(async (fn: never) => {
        const tx = { docSeal: { findUnique, findFirst, create, update } };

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

    // Reprint: upsert path updates without rewriting the chain.
    findUnique.mockResolvedValue(created);
    const second = await svc.seal({
      companyId: COMPANY_ID,
      docNumber: 'FA-2026-0002',
      docType: DOC_SEAL_TYPES.INVOICE,
      pdfSha256: 'bb'.repeat(8),
    });
    expect(second).toBeDefined();
    expect(create).toHaveBeenCalledTimes(1);
    expect(update).toHaveBeenCalledTimes(1);
    expect(update.mock.calls[0][0].data.pdfSha256).toBe('bb'.repeat(8));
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
        findFirst: jest
          .fn()
          .mockResolvedValue(sealRow({ pdfSha256: sha256(pdf.toString()) })),
      },
      orgCompany: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    const report = await svc.verifyFile(pdf);
    expect(report.found).toBe(true);
    expect(report.docNumber).toBe('FA-2026-0001');
    expect(report.fileMatch).toBe(true);
  });
});
