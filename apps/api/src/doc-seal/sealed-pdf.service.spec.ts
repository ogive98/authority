jest.mock('../common/pdf-renderer.service', () => ({
  PdfRendererService: class {},
}));

import { computeSealBox, resolveSealVisibility } from './sealed-pdf.service';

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
