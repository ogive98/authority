jest.mock('../common/pdf-renderer.service', () => ({
  PdfRendererService: class {},
}));

import { PDFDocument, PDFPage } from 'pdf-lib';
import { createHash } from 'node:crypto';
import { DocSealService } from './doc-seal.service';
import {
  computeSealBox,
  resolveSealVisibility,
  SealedPdfService,
} from './sealed-pdf.service';

it('records the caller issuer and an artifact UUID bound to the QR and final bytes', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const renderer = {
    render: jest.fn().mockResolvedValue(Buffer.from(await pdf.save())),
  };
  let fingerprint: string | undefined;
  const docSeal = {
    defaultVisibility: jest.fn().mockResolvedValue('PUBLIC'),
    buildQrText: jest.fn().mockResolvedValue('AUTH2~test'),
    seal: jest.fn(
      async (
        _input: unknown,
        finalizePdf: (isReprint: boolean) => Promise<string>,
      ) => {
        fingerprint = await finalizePdf(false);
        return {};
      },
    ),
  };
  const service = new SealedPdfService(
    renderer as never,
    docSeal as never,
    { resolveHtml: jest.fn() } as never,
  );
  const bytes = await service.renderSealed({
    html: '<p>test</p>',
    companyId: 'company',
    docNumber: 'FA-1',
    docType: 'INVOICE',
    issuedByUserId: 'issuer',
  });
  const data = docSeal.seal.mock.calls[0][0] as {
    artifactId: string;
    issuedByUserId: string;
  };
  expect(renderer.render.mock.calls[0][0]).toContain(
    '@page { margin-bottom: 32mm !important; }',
  );
  expect(data.issuedByUserId).toBe('issuer');
  expect(data.artifactId).toMatch(/^[0-9a-f-]{36}$/);
  expect(docSeal.buildQrText).toHaveBeenCalledWith(
    'company',
    'FA-1',
    'INVOICE',
    data.artifactId,
  );
  expect(fingerprint).toBe(createHash('sha256').update(bytes).digest('hex'));
});

it('marks exactly one concurrent first generation as COPIE and persists both final hashes', async () => {
  const pdf = await PDFDocument.create();
  pdf.addPage();
  const raw = Buffer.from(await pdf.save());
  let stored: Record<string, unknown> | null = null;
  const artifacts: Array<{ pdfSha256: string }> = [];
  const tx = {
    $executeRaw: jest.fn().mockResolvedValue(1),
    docSeal: {
      findUnique: jest.fn(async () => stored),
      findFirst: jest.fn().mockResolvedValue(null),
      create: jest.fn(async ({ data }: { data: Record<string, unknown> }) => {
        stored = { id: 'seal', ...data };
        return stored;
      }),
    },
    docSealArtifact: {
      create: jest.fn(async ({ data }: { data: { pdfSha256: string } }) => {
        artifacts.push(data);
        return data;
      }),
    },
  };
  let queue: Promise<unknown> = Promise.resolve();
  const prisma = {
    docSeal: { findUnique: jest.fn().mockResolvedValue(null) },
    setValue: { findFirst: jest.fn().mockResolvedValue(null) },
    $transaction: jest.fn((fn: (client: typeof tx) => Promise<unknown>) => {
      const result = queue.then(() => fn(tx));
      queue = result.catch(() => undefined);
      return result;
    }),
  };
  const seals = new DocSealService(prisma as never, {} as never);
  const service = new SealedPdfService(
    { render: jest.fn().mockResolvedValue(raw) } as never,
    seals,
    { resolveHtml: jest.fn() } as never,
  );
  const input = {
    html: '<p>concurrent</p>',
    companyId: '11111111-2222-3333-4444-555555555555',
    docNumber: 'FA-CONCURRENT',
    docType: 'INVOICE',
  };
  const drawText = jest.spyOn(PDFPage.prototype, 'drawText');
  try {
    const files = await Promise.all([
      service.renderSealed(input),
      service.renderSealed(input),
    ]);
    expect(
      drawText.mock.calls.filter(([text]) => text === 'COPIE'),
    ).toHaveLength(1);
    expect(tx.docSeal.create).toHaveBeenCalledTimes(1);
    expect(artifacts).toHaveLength(2);
    expect(artifacts.map((item) => item.pdfSha256).sort()).toEqual(
      files
        .map((bytes) => createHash('sha256').update(bytes).digest('hex'))
        .sort(),
    );
    expect(tx.docSeal.create.mock.calls[0][0].data.pdfSha256).toBe(
      artifacts[0].pdfSha256,
    );
  } finally {
    drawText.mockRestore();
  }
});

const A4_WIDTH = 595.92;
const RIGHT_MARGIN = 14;
const TEXT_PAD = 6;

describe('computeSealBox (footer de scellement)', () => {
  it('garde le texte UID dans la page avec un QR (régression : texte hors page)', () => {
    const uidWidth = 112.4;
    const box = computeSealBox(A4_WIDTH, uidWidth, true);

    expect(box.rectX).toBeGreaterThanOrEqual(0);
    expect(box.rectX + box.rectW).toBeCloseTo(A4_WIDTH - RIGHT_MARGIN, 5);
    expect(box.textX).toBeLessThan(A4_WIDTH - RIGHT_MARGIN);
    expect(box.textX + uidWidth).toBeLessThanOrEqual(
      A4_WIDTH - RIGHT_MARGIN + 0.001,
    );
  });

  it('aligne le QR à gauche du bloc et le texte à sa droite', () => {
    const box = computeSealBox(A4_WIDTH, 112.4, true);

    expect(box.qrX).toBeCloseTo(box.rectX + TEXT_PAD, 5);
    expect(box.textX).toBeGreaterThan(box.qrX);
  });

  it('sans QR, le texte reste dans la page', () => {
    const box = computeSealBox(A4_WIDTH, 112.4, false);

    expect(box.rectW).toBeGreaterThanOrEqual(120);
    expect(box.textX + 112.4).toBeLessThanOrEqual(
      A4_WIDTH - RIGHT_MARGIN + 0.001,
    );
  });

  it('un numéro de document long élargit le bloc vers la gauche', () => {
    const box = computeSealBox(A4_WIDTH, 300, true);

    expect(box.rectX).toBeGreaterThanOrEqual(0);
    expect(box.textX + 300).toBeLessThanOrEqual(
      A4_WIDTH - RIGHT_MARGIN + 0.001,
    );
  });
});

describe('resolveSealVisibility (choix par génération)', () => {
  it('le choix de la requête prime sur tout', () => {
    expect(resolveSealVisibility('AUTHENTICATED', 'PUBLIC', 'PUBLIC')).toBe(
      'AUTHENTICATED',
    );
    expect(
      resolveSealVisibility('PUBLIC', 'AUTHENTICATED', 'AUTHENTICATED'),
    ).toBe('PUBLIC');
  });

  it("sans choix de requête, l'appelant puis le défaut société s'appliquent", () => {
    expect(resolveSealVisibility(null, 'AUTHENTICATED', 'PUBLIC')).toBe(
      'AUTHENTICATED',
    );
    expect(resolveSealVisibility(null, undefined, 'AUTHENTICATED')).toBe(
      'AUTHENTICATED',
    );
  });

  it('normalise toute valeur inconnue en PUBLIC', () => {
    expect(resolveSealVisibility(null, 'NOPE', 'garbage')).toBe('PUBLIC');
  });
});
