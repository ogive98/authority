import { HttpStatus } from '@nestjs/common';
import { PRINT_ERROR_CODES } from './print.constants';
import {
  addDays,
  applyCalibration,
  buildLabelValues,
  formatFrDate,
  normalizeCalibration,
  parseDateOnly,
  renderHtmlTemplate,
  resolveLabelDates,
  withCertificateDates,
} from './print-label';
import { PrintException } from './print.exception';

function expectPrintError(fn: () => unknown, code: string, status: number) {
  try {
    fn();
    fail('expected PrintException');
  } catch (error) {
    expect(error).toBeInstanceOf(PrintException);
    const ex = error as PrintException;
    expect((ex.getResponse() as { code: string }).code).toBe(code);
    expect(ex.getStatus()).toBe(status);
  }
}

describe('print-label dates', () => {
  it('formats dates as DD/MM/YYYY', () => {
    expect(formatFrDate(new Date(Date.UTC(2026, 9, 31)))).toBe('31/10/2026');
  });

  it('rejects impossible calendar dates', () => {
    expectPrintError(
      () => parseDateOnly('2026-02-30', 'dlc'),
      PRINT_ERROR_CODES.INVALID_DATE,
      HttpStatus.BAD_REQUEST,
    );
  });

  it('derives production and DLC from product rules (fresh)', () => {
    const dates = resolveLabelDates(
      { packDate: '2026-11-07' },
      { shelfLifeDays: 7, productionOffsetDays: 0 },
    );
    expect(formatFrDate(dates.productionDate)).toBe('07/11/2026');
    expect(formatFrDate(dates.dlc)).toBe('14/11/2026');
    expect(dates.dlcFromShelfLife).toBe(true);
  });

  it('moves production date back for aged products', () => {
    const dates = resolveLabelDates(
      { packDate: '2026-11-10' },
      { shelfLifeDays: 30, productionOffsetDays: 20 },
    );
    expect(formatFrDate(dates.productionDate)).toBe('21/10/2026');
    expect(formatFrDate(dates.dlc)).toBe('10/12/2026');
  });

  it('requires a DLC when the product has no shelf life', () => {
    expectPrintError(
      () => resolveLabelDates({ packDate: '2026-11-10' }, null),
      PRINT_ERROR_CODES.MISSING_DATA,
      HttpStatus.BAD_REQUEST,
    );
  });

  it('refuses a DLC earlier than production', () => {
    expectPrintError(
      () =>
        resolveLabelDates(
          { packDate: '2026-11-10', dlc: '2026-11-01' },
          { shelfLifeDays: 5 },
        ),
      PRINT_ERROR_CODES.INVALID_DATE,
      HttpStatus.BAD_REQUEST,
    );
  });

  it('adds days without timezone drift', () => {
    expect(formatFrDate(addDays(new Date(Date.UTC(2026, 11, 31)), 1))).toBe(
      '01/01/2027',
    );
  });

  it('rolls the production day over at Tunis midnight, not UTC midnight', () => {
    // 23:30 UTC on Dec 15 = 00:30 on Dec 16 in Africa/Tunis (UTC+1).
    const justAfterTunisMidnight = new Date(Date.UTC(2026, 11, 15, 23, 30));
    const dates = resolveLabelDates(
      {},
      { shelfLifeDays: 7, productionOffsetDays: 0 },
      justAfterTunisMidnight,
    );
    expect(formatFrDate(dates.packDate)).toBe('16/12/2026');
    expect(formatFrDate(dates.productionDate)).toBe('16/12/2026');
    expect(formatFrDate(dates.dlc)).toBe('23/12/2026');

    const beforeTunisMidnight = new Date(Date.UTC(2026, 11, 15, 22, 30));
    expect(
      formatFrDate(
        resolveLabelDates({}, { shelfLifeDays: 7 }, beforeTunisMidnight)
          .packDate,
      ),
    ).toBe('15/12/2026');
  });

  it('fills missing dates from the salubrité certificate', () => {
    const input = withCertificateDates(
      {},
      {
        packDate: '2026-11-12',
        productionDate: '2026-10-13',
        dlc: '2026-12-12',
        lotCode: 'BRIE-250-20261112',
      },
    );
    expect(input).toEqual({
      packDate: '2026-11-12',
      productionDate: '2026-10-13',
      dlc: '2026-12-12',
    });
  });

  it('keeps operator dates over the certificate', () => {
    const input = withCertificateDates(
      {
        productionDate: '2026-11-10',
        dlc: '2026-11-17',
        packDate: '2026-11-10',
      },
      {
        packDate: '2026-11-12',
        productionDate: '2026-10-13',
        dlc: '2026-12-12',
        lotCode: null,
      },
    );
    expect(input).toEqual({
      packDate: '2026-11-10',
      productionDate: '2026-11-10',
      dlc: '2026-11-17',
    });
  });

  it('leaves dates untouched without a certificate line', () => {
    expect(withCertificateDates({ dlc: '2026-11-17' }, null)).toEqual({
      dlc: '2026-11-17',
    });
  });
});

describe('renderHtmlTemplate', () => {
  it('substitutes every placeholder and escapes values', () => {
    const html = renderHtmlTemplate('<b>{{productName}}</b> {{dlc}}', {
      productName: 'Burrata <200>',
      dlc: '14/11/2026',
    });
    expect(html).toBe('<b>Burrata &lt;200&gt;</b> 14/11/2026');
  });

  it('rejects unknown placeholders', () => {
    expectPrintError(
      () => renderHtmlTemplate('{{nope}}', { dlc: '14/11/2026' }),
      PRINT_ERROR_CODES.TEMPLATE_PLACEHOLDER,
      HttpStatus.BAD_REQUEST,
    );
  });

  it('rejects a template placeholder without a value', () => {
    expectPrintError(
      () => renderHtmlTemplate('{{lotCode}}', { dlc: '14/11/2026' }),
      PRINT_ERROR_CODES.MISSING_DATA,
      HttpStatus.BAD_REQUEST,
    );
  });
});

describe('buildLabelValues', () => {
  it('omits optional values instead of inventing a dash', () => {
    const values = buildLabelValues({
      dates: {
        packDate: new Date(Date.UTC(2026, 10, 7)),
        productionDate: new Date(Date.UTC(2026, 10, 7)),
        dlc: new Date(Date.UTC(2026, 10, 14)),
        dlcFromShelfLife: true,
      },
    });
    expect(values.productionDate).toBe('07/11/2026');
    expect(values.lotCode).toBeUndefined();
  });

  it('prints the package net weight when the product has one', () => {
    const values = buildLabelValues({
      dates: {
        packDate: new Date(Date.UTC(2026, 10, 7)),
        productionDate: new Date(Date.UTC(2026, 10, 7)),
        dlc: new Date(Date.UTC(2026, 10, 14)),
        dlcFromShelfLife: true,
      },
      netWeightG: 200,
    });
    expect(values.netWeight).toBe('200');
  });
});

describe('TSC calibration', () => {
  it('leaves an identity calibration untouched', () => {
    const html = '<html><head></head><body><p>x</p></body></html>';
    expect(applyCalibration(html, normalizeCalibration({}), 75, 105)).toBe(
      html,
    );
  });

  it('wraps the body with rotation, offsets and scale', () => {
    const calibration = normalizeCalibration({
      rotationDeg: 90,
      offsetXmm: 1.5,
      offsetYmm: -2,
      scalePercent: 98,
    });
    const out = applyCalibration(
      '<html><head></head><body><p>x</p></body></html>',
      calibration,
      75,
      105,
    );
    expect(out).toContain('class="pri-calib"');
    expect(out).toContain('rotate(90deg)');
    expect(out).toContain('scale(0.98)');
    expect(out).toContain('left: 1.5mm');
    expect(out).toContain('top: -2mm');
  });

  it('clamps calibration values to the driver-safe range', () => {
    const calibration = normalizeCalibration({
      rotationDeg: 45,
      offsetXmm: 99,
      offsetYmm: -99,
      scalePercent: 10,
    });
    expect(calibration.rotationDeg).toBe(0);
    expect(calibration.offsetXmm).toBe(20);
    expect(calibration.offsetYmm).toBe(-20);
    expect(calibration.scalePercent).toBe(50);
  });
});
