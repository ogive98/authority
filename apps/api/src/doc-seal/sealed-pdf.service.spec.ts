jest.mock('../common/pdf-renderer.service', () => ({
  PdfRendererService: class {},
}));

import { PDFDocument } from 'pdf-lib';
import { createHash } from 'node:crypto';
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
  const docSeal = {
    defaultVisibility: jest.fn().mockResolvedValue('PUBLIC'),
    exists: jest.fn().mockResolvedValue(false),
    buildQrText: jest.fn().mockResolvedValue('AUTH2~test'),
    seal: jest.fn().mockResolvedValue({}),
  };
  const service = new SealedPdfService(renderer as never, docSeal as never);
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
    pdfSha256: string;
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
  expect(data.pdfSha256).toBe(createHash('sha256').update(bytes).digest('hex'));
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
