import { LABEL_PLACEHOLDERS } from './print.constants';
import { PRINT_PRESETS } from './print-presets';
import { copiesForLine } from './print.service';
import { createZip } from './zip-store';

describe('print presets', () => {
  it('keeps the two BarTender models with their physical sizes', () => {
    const beurre = PRINT_PRESETS.find((p) => p.code === 'BEURRE-SALE');
    const burrata = PRINT_PRESETS.find((p) => p.code === 'BURRATA-DATA-200');
    expect(beurre).toMatchObject({ widthMm: 99, heightMm: 99 });
    expect(burrata).toMatchObject({ widthMm: 75, heightMm: 105 });
  });

  it('only uses allowed placeholders', () => {
    for (const preset of PRINT_PRESETS) {
      const used = [
        ...preset.html.matchAll(/\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g),
      ].map((match) => match[1]);
      expect(used.length).toBeGreaterThan(0);
      for (const key of used) {
        expect(LABEL_PLACEHOLDERS).toContain(key);
      }
    }
  });

  it('embeds the production date and DLC on both labels', () => {
    for (const preset of PRINT_PRESETS) {
      expect(preset.html).toContain('{{productionDate}}');
      expect(preset.html).toContain('{{dlc}}');
    }
  });
});

describe('copiesForLine', () => {
  it('prints one label per countable unit', () => {
    expect(copiesForLine('12', { uom: 'pcs' })).toBe(12);
    expect(copiesForLine('2.2', { uom: 'box' })).toBe(3);
  });

  it('prints one label per whole kg / litre', () => {
    expect(copiesForLine('10', { uom: 'kg' })).toBe(10);
    expect(copiesForLine('15', { uom: 'kg', weighAtInvoicing: true })).toBe(15);
    expect(copiesForLine('12.5', { uom: 'kg' })).toBe(13);
    expect(copiesForLine('4', { uom: 'L' })).toBe(4);
  });

  it('keeps a single label for non-countable units', () => {
    expect(copiesForLine('4', { uom: 'lot', weighAtInvoicing: true })).toBe(1);
  });

  it('divides a weighed quantity by the net package weight', () => {
    expect(
      copiesForLine('15', {
        uom: 'kg',
        labelRule: 'PER_PACKAGE',
        netWeightG: 200,
      }),
    ).toBe(75);
    expect(
      copiesForLine('0.2', {
        uom: 'kg',
        labelRule: 'PER_PACKAGE',
        netWeightG: 200,
      }),
    ).toBe(1);
    expect(copiesForLine('10', { uom: 'kg', labelRule: 'PER_KG' })).toBe(10);
  });

  it('returns zero for empty quantities', () => {
    expect(copiesForLine('0', { uom: 'pcs' })).toBe(0);
  });
});

describe('createZip', () => {
  it('writes a readable store archive', () => {
    const zip = createZip([
      { name: 'lot-1/beurre.pdf', data: Buffer.from('PDF-A') },
      { name: 'lot-1/burrata.pdf', data: Buffer.from('PDF-B') },
    ]);
    expect(zip.readUInt32LE(0)).toBe(0x04034b50);
    expect(zip.includes(Buffer.from('lot-1/beurre.pdf'))).toBe(true);
    expect(zip.includes(Buffer.from('PDF-B'))).toBe(true);
    expect(zip.readUInt32LE(zip.length - 22)).toBe(0x06054b50);
    expect(zip.readUInt16LE(zip.length - 22 + 10)).toBe(2);
  });
});
