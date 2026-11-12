import type { LabelValues } from './print-label';
import {
  emptyLayout,
  layoutHasContent,
  normalizeLayout,
  renderLayoutHtml,
  type LayoutElement,
} from './print-layout';
import { presetLayoutForCode } from './print-presets';

const values: LabelValues = {
  today: '11/11/2026',
  productionDate: '11/11/2026',
  packDate: '11/11/2026',
  dlc: '19/11/2026',
  lotCode: 'L-0042',
  productName: 'Beurre salé',
  productSku: 'BEURRE',
  netWeight: '200',
  customerName: 'La Ferme du Val',
};

function element(overrides: Partial<LayoutElement> = {}): LayoutElement {
  return {
    id: 'e1',
    kind: 'text',
    text: 'Date prod.:{{productionDate}}',
    suffix: null,
    suffixRtl: false,
    suffixGapMm: 0,
    xMm: 12.3,
    yMm: 61.1,
    widthMm: null,
    fontSizeMm: 3,
    bold: true,
    italic: false,
    align: 'center',
    rotationDeg: 0,
    lineHeight: 1.2,
    font: 'sans',
    ...overrides,
  };
}

describe('normalizeLayout', () => {
  it('rejects junk and keeps a valid element', () => {
    const layout = normalizeLayout({
      version: 1,
      elements: [element(), { kind: 'nope' }, null, 'x'],
    });
    expect(layout.elements).toHaveLength(1);
    expect(layout.elements[0]).toMatchObject({
      kind: 'text',
      xMm: 12.3,
      yMm: 61.1,
      fontSizeMm: 3,
    });
  });

  it('clamps positions, font size and width', () => {
    const layout = normalizeLayout({
      elements: [
        element({
          xMm: -50,
          yMm: 999,
          fontSizeMm: 80,
          widthMm: 0,
          lineHeight: 9,
        }),
      ],
    });
    const first = layout.elements[0];
    expect(first.xMm).toBe(-20);
    expect(first.yMm).toBeLessThanOrEqual(400);
    expect(first.fontSizeMm).toBeLessThanOrEqual(30);
    expect(first.widthMm).toBeNull();
    expect(first.lineHeight).toBe(3);
  });

  it('treats an empty layout as no content', () => {
    expect(layoutHasContent(emptyLayout())).toBe(false);
    expect(layoutHasContent(normalizeLayout({ elements: [element()] }))).toBe(
      true,
    );
  });
});

describe('renderLayoutHtml', () => {
  it('positions elements in absolute millimetres and fills placeholders', () => {
    const html = renderLayoutHtml(
      { version: 1, elements: [element()] },
      values,
      99,
      99,
    );
    expect(html).toContain('left:12.3mm');
    expect(html).toContain('top:61.1mm');
    expect(html).toContain('Date prod.:11/11/2026');
    expect(html).not.toContain('{{productionDate}}');
  });

  it('escapes literal text and renders an RTL suffix after a gap', () => {
    const html = renderLayoutHtml(
      {
        version: 1,
        elements: [
          element({
            text: '<b>DLC</b>:{{dlc}}',
            suffix: 'التاريخ',
            suffixRtl: true,
            suffixGapMm: 3,
          }),
        ],
      },
      values,
      75,
      105,
    );
    expect(html).toContain('&lt;b&gt;DLC&lt;/b&gt;:19/11/2026');
    expect(html).toContain('margin-left:3mm');
    expect(html).toContain('direction:rtl');
    expect(html).toContain('التاريخ');
  });

  it('throws when a placeholder has no value', () => {
    const partial = { ...values, dlc: '' };
    expect(() =>
      renderLayoutHtml(
        { version: 1, elements: [element({ text: 'DLC:{{dlc}}' })] },
        partial,
        75,
        105,
      ),
    ).toThrow();
  });

  it('applies underline, invert, letter spacing and free rotation', () => {
    const html = renderLayoutHtml(
      {
        version: 1,
        elements: [
          element({
            text: 'DLC:{{dlc}}',
            underline: true,
            invert: true,
            letterSpacingMm: 0.4,
            rotationDeg: 37,
          }),
        ],
      },
      values,
      75,
      105,
    );
    expect(html).toContain('text-decoration:underline');
    expect(html).toContain('background:#000;color:#fff');
    expect(html).toContain('letter-spacing:0.4mm');
    expect(html).toContain('rotate(37deg)');
  });

  it('embeds a CODE128 barcode rendered from a placeholder', () => {
    const html = renderLayoutHtml(
      {
        version: 1,
        elements: [
          element({
            kind: 'barcode',
            text: '{{lotCode}}',
            barcodeFormat: 'CODE128',
            widthMm: 30,
          }),
        ],
      },
      values,
      75,
      105,
    );
    expect(html).toContain('class="le le-bc"');
    expect(html).toContain('data:image/svg+xml;base64,');
    expect(html).toContain('width:30mm');
  });

  it('embeds a QR barcode without human-readable text', () => {
    const html = renderLayoutHtml(
      {
        version: 1,
        elements: [
          element({
            kind: 'barcode',
            text: '{{productSku}}|{{lotCode}}',
            barcodeFormat: 'QR',
          }),
        ],
      },
      values,
      75,
      105,
    );
    const match = html.match(/data:image\/svg\+xml;base64,([A-Za-z0-9+/=]+)/);
    expect(match).not.toBeNull();
    const svg = Buffer.from(match![1], 'base64').toString('utf8');
    expect(svg).toContain('<svg');
  });

  it('skips an invalid barcode instead of blocking the label', () => {
    const html = renderLayoutHtml(
      {
        version: 1,
        elements: [
          element({
            kind: 'barcode',
            text: '{{lotCode}}',
            barcodeFormat: 'EAN13',
          }),
        ],
      },
      values,
      75,
      105,
    );
    expect(html).not.toContain('<img');
  });

  it('only renders images backed by an uploaded asset', () => {
    const layout = {
      version: 1 as const,
      elements: [
        element({
          kind: 'image',
          text: '',
          assetId: 'asset-1',
          widthMm: 20,
          imageHeightMm: 12,
        }),
      ],
    };
    expect(renderLayoutHtml(layout, values, 75, 105)).not.toContain('<img');
    const withAsset = renderLayoutHtml(layout, values, 75, 105, {
      'asset-1': 'data:image/png;base64,AAAA',
    });
    expect(withAsset).toContain('src="data:image/png;base64,AAAA"');
    expect(withAsset).toContain('height:12mm');
    expect(withAsset).toContain('object-fit:contain');
  });
});

describe('normalizeLayout extended fields', () => {
  it('keeps barcode settings and clamps their ranges', () => {
    const layout = normalizeLayout({
      elements: [
        element({
          kind: 'barcode',
          text: '{{lotCode}}',
          barcodeFormat: 'QR',
          barcodeHeightMm: 2,
          rotationDeg: 45,
        }),
        element({
          kind: 'image',
          text: '',
          assetId: 'asset-1',
          imageHeightMm: 999,
          imageFit: 'fill',
        }),
      ],
    });
    expect(layout.elements[0]).toMatchObject({
      kind: 'barcode',
      barcodeFormat: 'QR',
      barcodeHeightMm: 5,
      barcodeShowText: true,
      rotationDeg: 45,
    });
    expect(layout.elements[1]).toMatchObject({
      kind: 'image',
      assetId: 'asset-1',
      imageHeightMm: 300,
      imageFit: 'fill',
    });
  });

  it('falls back to CODE128 for an unknown barcode format', () => {
    const layout = normalizeLayout({
      elements: [
        { ...element({ kind: 'barcode' }), barcodeFormat: 'PDF417' },
      ],
    });
    expect(layout.elements[0].barcodeFormat).toBe('CODE128');
  });
});

describe('preset layouts', () => {
  it('ships a millimetre layout for both BarTender models', () => {
    for (const code of ['BEURRE-SALE', 'BURRATA-DATA-200']) {
      const layout = presetLayoutForCode(code);
      expect(layout?.elements.length).toBeGreaterThan(0);
      for (const item of layout!.elements) {
        expect(item.xMm).toBeGreaterThanOrEqual(0);
        expect(item.yMm).toBeGreaterThanOrEqual(0);
      }
    }
  });
});
