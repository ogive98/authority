import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { createHash, randomUUID } from 'node:crypto';
import cookieParser from 'cookie-parser';
import {
  PDFArray,
  PDFDocument,
  PDFRawStream,
  decodePDFRawStream,
} from 'pdf-lib';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AppModule } from '../src/app.module';
import { DocSealService } from '../src/doc-seal/doc-seal.service';
import { SealedPdfService } from '../src/doc-seal/sealed-pdf.service';
import { TENANCY_HEADERS } from '../src/organization/organization.constants';
import { PERMISSION_KEYS } from '../src/permissions/permission.constants';
import { PrismaService } from '../src/prisma/prisma.service';

const digest = (bytes: Buffer) =>
  createHash('sha256').update(bytes).digest('hex');

describe('DocSeal persistence and HTTP verification (isolated CI)', () => {
  let app: INestApplication<App>;
  let prisma: PrismaService;
  let seals: DocSealService;
  let renderer: SealedPdfService;
  let companyId: string;
  let otherCompanyId: string;
  let userId: string;
  let original: Buffer;
  let copy: Buffer;
  const docNumber = `AUDIT-${randomUUID()}`;

  jest.setTimeout(90_000);

  beforeAll(async () => {
    if (
      process.env.CI !== 'true' ||
      new URL(process.env.DATABASE_URL ?? 'http://invalid').pathname !==
        '/authority_e2e'
    ) {
      throw new Error(
        'DocSeal E2E requires the ephemeral authority_e2e CI database.',
      );
    }
    const module = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();
    app = module.createNestApplication();
    app.use(cookieParser());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
    seals = app.get(DocSealService);
    renderer = app.get(SealedPdfService);
    const user = await prisma.iamUser.findUniqueOrThrow({
      where: { email: 'demo@authority.local' },
    });
    userId = user.id;
    const company = await prisma.orgCompany.create({
      data: { code: `DS-${randomUUID()}`, legalName: 'DocSeal CI allowed' },
    });
    const other = await prisma.orgCompany.create({
      data: { code: `DS-${randomUUID()}`, legalName: 'DocSeal CI denied' },
    });
    companyId = company.id;
    otherCompanyId = other.id;
    await prisma.iamGrant.createMany({
      data: [
        {
          subjectType: 'USER',
          subjectId: userId,
          permissionKey: PERMISSION_KEYS.documentsRead,
          effect: 'ALLOW',
          companyId,
        },
        {
          subjectType: 'USER',
          subjectId: userId,
          permissionKey: PERMISSION_KEYS.documentsRead,
          effect: 'DENY',
          companyId: otherCompanyId,
        },
      ],
    });
    const input = {
      companyId,
      docNumber,
      docType: 'INVOICE',
      issuedByUserId: userId,
      html: '<!doctype html><html><body><h1>Audit DocSeal</h1><p>Document fictif de test.</p></body></html>',
    };
    original = await renderer.renderSealed({ ...input, visibility: 'PUBLIC' });
    copy = await renderer.renderSealed({
      ...input,
      visibility: 'AUTHENTICATED',
    });
  });

  afterAll(async () => {
    if (app) await app.close();
  });

  async function login() {
    const agent = request.agent(app.getHttpServer());
    await agent
      .post('/api/v1/identity/auth/login')
      .send({ email: 'demo@authority.local', password: 'DemoPass123!' })
      .expect(200);
    return agent;
  }

  it('preserves the original PDF, issuer and visibility after a private reprint', async () => {
    expect((await PDFDocument.load(original)).getPageCount()).toBe(1);
    expect((await PDFDocument.load(copy)).getPageCount()).toBe(1);
    expect(digest(copy)).not.toBe(digest(original));
    const stored = await prisma.docSeal.findUniqueOrThrow({
      where: { companyId_docNumber: { companyId, docNumber } },
    });
    expect(stored.issuedByUserId).toBe(userId);
    expect(stored.pdfSha256).toBe(digest(original));
    const publicResult = await request(app.getHttpServer())
      .post('/api/v1/doc-seal/verify-file')
      .attach('file', original, 'original.pdf')
      .expect(200);
    expect(publicResult.body).toMatchObject({
      status: 'VALID',
      fileMatch: true,
    });
    const privateResult = await request(app.getHttpServer())
      .post('/api/v1/doc-seal/verify-file')
      .attach('file', copy, 'copy.pdf')
      .expect(200);
    expect(privateResult.body).toMatchObject({
      status: 'AUTH_REQUIRED',
      docNumber: null,
      company: null,
    });
    const privateArtifact = await prisma.docSealArtifact.findFirstOrThrow({
      where: { sealId: stored.id, pdfSha256: digest(copy) },
    });
    const agent = await login();
    const verified = await agent
      .post('/api/v1/doc-seal/verify-file-auth')
      .field(
        'd',
        seals.buildPayload(companyId, docNumber, 'INVOICE', privateArtifact.id),
      )
      .attach('file', copy, 'copy.pdf')
      .expect(200);
    expect(verified.body).toMatchObject({
      status: 'VALID',
      fileMatch: true,
      docNumber,
    });
  });

  it('rejects unauthenticated protected verification and evaluates the document company', async () => {
    const number = `PRIVATE-${randomUUID()}`;
    await seals.seal({
      companyId: otherCompanyId,
      docNumber: number,
      docType: 'CONTRACT',
      visibility: 'AUTHENTICATED',
      pdfSha256: digest(original),
    });
    const payload = seals.buildPayload(otherCompanyId, number, 'CONTRACT');
    await request(app.getHttpServer())
      .get('/api/v1/doc-seal/verify-auth')
      .query({ d: payload })
      .expect(401);
    const agent = await login();
    const denied = await agent
      .get('/api/v1/doc-seal/verify-auth')
      .set(TENANCY_HEADERS.companyId, companyId)
      .query({ d: payload })
      .expect(200);
    expect(denied.body).toMatchObject({
      status: 'AUTH_REQUIRED',
      docNumber: null,
      company: null,
    });
  });

  it('refuses to certify an uploaded PDF when no fingerprint was recorded', async () => {
    const number = `NOHASH-${randomUUID()}`;
    await seals.seal({
      companyId,
      docNumber: number,
      docType: 'DOCUMENT',
      visibility: 'PUBLIC',
    });
    const result = await request(app.getHttpServer())
      .post('/api/v1/doc-seal/verify-file')
      .field('uid', number)
      .attach('file', original, 'unknown.pdf')
      .expect(200);
    expect(result.body).toMatchObject({
      status: 'UNVERIFIABLE',
      signatureValid: false,
      fileMatch: null,
    });
  });

  it('rejects an altered file and malformed multipart UID instead of returning a server error', async () => {
    const changed = Buffer.concat([original, Buffer.from('\nmodified')]);
    const result = await request(app.getHttpServer())
      .post('/api/v1/doc-seal/verify-file')
      .field('uid', docNumber)
      .attach('file', changed, 'modified.pdf')
      .expect(200);
    expect(result.body).toMatchObject({
      status: 'SIGNATURE_INVALID',
      signatureValid: false,
    });
    await request(app.getHttpServer())
      .post('/api/v1/doc-seal/verify-file')
      .field('uid', ['one', 'two'])
      .attach('file', original, 'original.pdf')
      .expect(400);
  });

  it('does not substitute another company when a signed prefix is changed', async () => {
    const payload = seals.buildPayload(companyId, docNumber, 'INVOICE');
    const forged = payload.replace(/~[0-9a-f]{8}~/, '~ffffffff~');
    const result = await request(app.getHttpServer())
      .get('/api/v1/doc-seal/verify')
      .query({ d: forged })
      .expect(200);
    expect(result.body.status).not.toBe('VALID');
    expect(result.body.signatureValid).toBe(false);
    expect(result.body.company).toBeNull();
  });

  it('disambiguates shared business numbers by file rather than selecting the newest company', async () => {
    const number = `SHARED-${randomUUID()}`;
    const document = await PDFDocument.create();
    document.addPage();
    const bytes = Buffer.from(await document.save());
    await seals.seal({
      companyId,
      docNumber: number,
      docType: 'INVOICE',
      pdfSha256: digest(bytes),
      visibility: 'PUBLIC',
    });
    await seals.seal({
      companyId: otherCompanyId,
      docNumber: number,
      docType: 'INVOICE',
      pdfSha256: digest(copy),
      visibility: 'PUBLIC',
    });
    await request(app.getHttpServer())
      .get('/api/v1/doc-seal/verify-uid')
      .query({ uid: number })
      .expect(409);
    const result = await request(app.getHttpServer())
      .post('/api/v1/doc-seal/verify-file')
      .field('uid', number)
      .attach('file', bytes, 'shared.pdf')
      .expect(200);
    expect(result.body).toMatchObject({
      status: 'VALID',
      fileMatch: true,
      company: { legalName: 'DocSeal CI allowed' },
    });
  });

  it('requires uploaded bytes to match the supplied signed generation', async () => {
    const artifact = await prisma.docSealArtifact.findFirstOrThrow({
      where: { pdfSha256: digest(original), seal: { companyId, docNumber } },
    });
    const payload = seals.buildPayload(
      companyId,
      docNumber,
      'INVOICE',
      artifact.id,
    );
    const valid = await request(app.getHttpServer())
      .post('/api/v1/doc-seal/verify-file')
      .field('d', payload)
      .attach('file', original, 'original.pdf')
      .expect(200);
    expect(valid.body).toMatchObject({ status: 'VALID', fileMatch: true });
    const mismatch = await request(app.getHttpServer())
      .post('/api/v1/doc-seal/verify-file')
      .field('d', payload)
      .attach('file', copy, 'different-generation.pdf')
      .expect(200);
    expect(mismatch.body).toMatchObject({
      status: 'SIGNATURE_INVALID',
      fileMatch: false,
    });
    const forged = payload.slice(0, -1) + (payload.endsWith('0') ? '1' : '0');
    const invalid = await request(app.getHttpServer())
      .post('/api/v1/doc-seal/verify-file')
      .field('d', forged)
      .attach('file', original, 'original.pdf')
      .expect(200);
    expect(invalid.body).toMatchObject({
      status: 'SIGNATURE_INVALID',
      signatureValid: false,
    });
  });

  it('reserves footer space even when a template declares smaller page margins', async () => {
    const html =
      '<!doctype html><html><head><style>@page { size:A4; margin:8mm; } body { margin:0; font:12px Arial; } .row { height:10mm; }</style></head><body>' +
      Array.from(
        { length: 27 },
        (_, i) => `<div class="row">Ligne ${i + 1}</div>`,
      ).join('') +
      '</body></html>';
    const bytes = await renderer.renderSealed({
      companyId,
      docNumber: `LAYOUT-${randomUUID()}`,
      docType: 'INVOICE',
      html,
      margin: { top: '8mm', bottom: '8mm', left: '8mm', right: '8mm' },
    });
    expect((await PDFDocument.load(bytes)).getPageCount()).toBe(2);
  });

  it('produces one original and one watermarked copy for concurrent first renders', async () => {
    const number = `CONCURRENT-${randomUUID()}`;
    const input = {
      companyId,
      docNumber: number,
      docType: 'INVOICE',
      html: '<html><body><p>Concurrent generation fixture</p></body></html>',
      visibility: 'PUBLIC',
    };
    const files = await Promise.all([
      renderer.renderSealed(input),
      renderer.renderSealed(input),
    ]);
    const marked = await Promise.all(
      files.map(async (bytes) => {
        const pdf = await PDFDocument.load(bytes);
        const contents = pdf.getPage(0).node.Contents();
        expect(contents).toBeInstanceOf(PDFArray);
        const streams = (contents as PDFArray)
          .asArray()
          .map((ref) =>
            Buffer.from(
              decodePDFRawStream(
                pdf.context.lookup(ref) as PDFRawStream,
              ).decode(),
            ).toString('latin1'),
          );
        return streams.some((stream) => /<434f504945>\s*Tj/i.test(stream));
      }),
    );
    expect(marked.filter(Boolean)).toHaveLength(1);
    const stored = await prisma.docSeal.findUniqueOrThrow({
      where: { companyId_docNumber: { companyId, docNumber: number } },
      include: { artifacts: true },
    });
    expect(stored.pdfSha256).toBe(digest(files[marked.indexOf(false)]));
    expect(
      stored.artifacts.map((artifact) => artifact.pdfSha256).sort(),
    ).toEqual(files.map(digest).sort());
    for (const bytes of files) {
      expect(await seals.verifyFile(bytes, number)).toMatchObject({
        status: 'VALID',
        fileMatch: true,
      });
    }
  });

  it('serializes concurrent writers into a single unbroken company chain', async () => {
    const company = await prisma.orgCompany.create({
      data: { code: `CHAIN-${randomUUID()}`, legalName: 'DocSeal CI chain' },
    });
    await Promise.all(
      Array.from({ length: 5 }, (_, i) =>
        seals.seal({
          companyId: company.id,
          docNumber: `CHAIN-${i}`,
          docType: 'DOCUMENT',
          pdfSha256: digest(Buffer.from(`Synthetic chain fixture ${i}`)),
        }),
      ),
    );
    const rows = await prisma.docSeal.findMany({
      where: { companyId: company.id },
      orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
    });
    expect(rows).toHaveLength(5);
    expect(rows[0].prevSealHash).toBe('');
    for (let i = 1; i < rows.length; i += 1) {
      expect(rows[i].prevSealHash).toBe(rows[i - 1].sealHash);
      expect(rows[i].createdAt.getTime()).toBeGreaterThan(
        rows[i - 1].createdAt.getTime(),
      );
    }
    expect(
      await prisma.docSealArtifact.count({
        where: { seal: { companyId: company.id } },
      }),
    ).toBe(5);
  });

  it('voids the original and every reprint together', async () => {
    await seals.void(companyId, docNumber, 'Fin du scénario CI');
    const result = await request(app.getHttpServer())
      .post('/api/v1/doc-seal/verify-file')
      .field('uid', docNumber)
      .attach('file', original, 'original.pdf')
      .expect(200);
    expect(result.body.status).toBe('VOIDED');
    const agent = await login();
    const privateResult = await agent
      .post('/api/v1/doc-seal/verify-file-auth')
      .field('uid', docNumber)
      .attach('file', copy, 'copy.pdf')
      .expect(200);
    expect(privateResult.body.status).toBe('VOIDED');
  });
});
