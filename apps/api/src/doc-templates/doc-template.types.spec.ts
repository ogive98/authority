import {
  buildDefaultLayout,
  docTypeMeta,
  sampleDocPayload,
} from './doc-template.metadata';
import {
  normalizeDocLayout,
  renderDocLayoutHtml,
  sanitizeInlineHtml,
} from './doc-template.types';

describe('Document Studio renderer', () => {
  it('builds a default layout for every sealed document type', () => {
    for (const docType of [
      'INVOICE',
      'CREDIT_NOTE',
      'STATEMENT',
      'QUOTE',
      'PREPARATION_SHEET',
      'TRANSFER_ORDER',
      'BULLETIN',
      'CONTRACT',
      'ATTESTATION',
      'PPE_DISCHARGE',
      'CASH_RECEIPT',
      'CASH_DISBURSEMENT',
      'DELIVERY_NOTE',
      'SALUBRITY_CERT',
    ]) {
      const meta = docTypeMeta(docType);
      expect(meta).toBeTruthy();
      const layout = buildDefaultLayout(meta!);
      expect(layout.blocks.length).toBeGreaterThan(0);
      const html = renderDocLayoutHtml(layout, sampleDocPayload(meta!));
      expect(html).toContain('doc-page');
      expect(html).not.toContain('{{');
      expect(html).not.toMatch(/<script/i);
    }
  });

  it('sanitizes inline HTML and escapes token values', () => {
    expect(
      sanitizeInlineHtml('<b onclick="x()">ok</b><script>bad()</script>'),
    ).toBe('<b>ok</b>');
    const meta = docTypeMeta('INVOICE')!;
    const layout = normalizeDocLayout(buildDefaultLayout(meta), '#1d4ed8');
    layout.blocks = [
      {
        id: 'p1',
        type: 'paragraph',
        html: '<strong>{{customerName}}</strong>',
        align: 'left',
      },
    ];
    const html = renderDocLayoutHtml(layout, {
      fields: { customerName: '<img src=x onerror=alert(1)>' },
      lines: [],
    });
    expect(html).toContain('&lt;img src=x onerror=alert(1)&gt;');
    expect(html).not.toContain('<img');
  });

  it('normalizes malformed layouts to safe limits', () => {
    const layout = normalizeDocLayout(
      {
        page: {
          format: 'A4',
          orientation: 'portrait',
          marginTopMm: 999,
          baseFontPt: 1,
        },
        blocks: [
          { id: 'a', type: 'table', columns: [], rows: [['x']] },
          { id: 'b', type: 'unknown' },
          { id: 'c', type: 'spacer', heightMm: 500 },
        ],
      },
      '#1d4ed8',
    );
    expect(layout.page.marginTopMm).toBeLessThanOrEqual(40);
    expect(layout.page.baseFontPt).toBeGreaterThanOrEqual(7);
    expect(layout.blocks.map((block) => block.type)).toEqual([
      'table',
      'spacer',
    ]);
    expect(
      layout.blocks[1] &&
        layout.blocks[1].type === 'spacer' &&
        layout.blocks[1].heightMm,
    ).toBeLessThanOrEqual(60);
  });
});
