import { HttpStatus } from '@nestjs/common';
import {
  LABEL_PLACEHOLDERS,
  PRINT_ERROR_CODES,
  type LabelPlaceholder,
} from './print.constants';
import { PrintException } from './print.exception';
import { tunisClock } from '../inventory/inventory.shelf';

export type LabelValues = Record<LabelPlaceholder, string>;

export type LabelDateInput = {
  productionDate?: string;
  packDate?: string;
  dlc?: string;
};

export type LabelDateRules = {
  shelfLifeDays?: number | null;
  productionOffsetDays?: number | null;
} | null;

/** Per-product line of the salubrité certificate for the label pack date. */
export type LabelCertificateDates = {
  packDate: string;
  productionDate: string;
  dlc: string;
  lotCode: string | null;
};

/**
 * Operator input wins over the salubrité certificate, which wins over the
 * product shelf-life rules.
 */
export function withCertificateDates(
  input: LabelDateInput,
  certificate: LabelCertificateDates | null,
): LabelDateInput {
  if (!certificate) return input;
  return {
    packDate: input.packDate ?? certificate.packDate,
    productionDate: input.productionDate ?? certificate.productionDate,
    dlc: input.dlc ?? certificate.dlc,
  };
}

const DATE_ONLY = /^(\d{4})-(\d{2})-(\d{2})$/;

/** `YYYY-MM-DD` → UTC date (no timezone drift). */
export function parseDateOnly(value: string, field: string): Date {
  const match = DATE_ONLY.exec(value.trim());
  if (!match) {
    throw new PrintException(
      PRINT_ERROR_CODES.INVALID_DATE,
      `${field} must use YYYY-MM-DD.`,
      HttpStatus.BAD_REQUEST,
      { field },
    );
  }
  const date = new Date(
    Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3])),
  );
  if (
    date.getUTCFullYear() !== Number(match[1]) ||
    date.getUTCMonth() !== Number(match[2]) - 1 ||
    date.getUTCDate() !== Number(match[3])
  ) {
    throw new PrintException(
      PRINT_ERROR_CODES.INVALID_DATE,
      `${field} is not a calendar date.`,
      HttpStatus.BAD_REQUEST,
      { field },
    );
  }
  return date;
}

export function addDays(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

/** Labels print dates as DD/MM/YYYY. */
export function formatFrDate(date: Date): string {
  const day = String(date.getUTCDate()).padStart(2, '0');
  const month = String(date.getUTCMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${date.getUTCFullYear()}`;
}

/**
 * Calendar day in Africa/Tunis as UTC midnight, so the production day rolls
 * over at Tunis midnight like the salubrité certificate — never at the
 * server's own timezone.
 */
export function todayUtc(now = new Date()): Date {
  return parseDateOnly(tunisClock(now).date, 'today');
}

export type ResolvedLabelDates = {
  packDate: Date;
  productionDate: Date;
  dlc: Date;
  /** DLC came from the product shelf life instead of an operator input. */
  dlcFromShelfLife: boolean;
};

/**
 * Production date = pack date − productionOffsetDays (frais: offset 0).
 * DLC = pack date + shelfLifeDays. Both rules come from PrdProduct.
 */
export function resolveLabelDates(
  input: LabelDateInput,
  product: LabelDateRules,
  now = new Date(),
): ResolvedLabelDates {
  const packDate = input.packDate
    ? parseDateOnly(input.packDate, 'packDate')
    : todayUtc(now);

  const offset = product?.productionOffsetDays ?? 0;
  const productionDate = input.productionDate
    ? parseDateOnly(input.productionDate, 'productionDate')
    : addDays(packDate, -offset);

  let dlc: Date;
  let dlcFromShelfLife = false;
  if (input.dlc) {
    dlc = parseDateOnly(input.dlc, 'dlc');
  } else if (product?.shelfLifeDays != null && product.shelfLifeDays > 0) {
    dlc = addDays(packDate, product.shelfLifeDays);
    dlcFromShelfLife = true;
  } else {
    throw new PrintException(
      PRINT_ERROR_CODES.MISSING_DATA,
      'DLC is required: provide dlc or set shelfLifeDays on the product.',
      HttpStatus.BAD_REQUEST,
      { missing: ['dlc'] },
    );
  }

  if (dlc < productionDate) {
    throw new PrintException(
      PRINT_ERROR_CODES.INVALID_DATE,
      'DLC cannot be earlier than the production date.',
      HttpStatus.BAD_REQUEST,
      { field: 'dlc' },
    );
  }

  return { packDate, productionDate, dlc, dlcFromShelfLife };
}

export function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

const PLACEHOLDER = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

/** Fills `{{placeholder}}` and refuses unknown or empty ones. */
export function renderHtmlTemplate(
  templateHtml: string,
  values: Partial<LabelValues>,
): string {
  const missing = new Set<string>();
  const unknown = new Set<string>();

  const filled = templateHtml.replace(PLACEHOLDER, (_match, key: string) => {
    if (!(LABEL_PLACEHOLDERS as readonly string[]).includes(key)) {
      unknown.add(key);
      return '';
    }
    const value = values[key as LabelPlaceholder];
    if (value === undefined || value === null || String(value).trim() === '') {
      missing.add(key);
      return '';
    }
    return escapeHtml(String(value));
  });

  if (unknown.size > 0) {
    throw new PrintException(
      PRINT_ERROR_CODES.TEMPLATE_PLACEHOLDER,
      `Unknown placeholder(s): ${[...unknown].join(', ')}`,
      HttpStatus.BAD_REQUEST,
      { unknown: [...unknown] },
    );
  }
  if (missing.size > 0) {
    throw new PrintException(
      PRINT_ERROR_CODES.MISSING_DATA,
      `Missing label value(s): ${[...missing].join(', ')}`,
      HttpStatus.BAD_REQUEST,
      { missing: [...missing] },
    );
  }
  return filled;
}

export function buildLabelValues(params: {
  dates: ResolvedLabelDates;
  lotCode?: string | null;
  productName?: string | null;
  productSku?: string | null;
  netWeightG?: number | null;
  customerName?: string | null;
  now?: Date;
}): Partial<LabelValues> {
  const values: Partial<LabelValues> = {
    today: formatFrDate(todayUtc(params.now)),
    productionDate: formatFrDate(params.dates.productionDate),
    packDate: formatFrDate(params.dates.packDate),
    dlc: formatFrDate(params.dates.dlc),
  };
  if (params.lotCode?.trim()) values.lotCode = params.lotCode.trim();
  if (params.productName?.trim())
    values.productName = params.productName.trim();
  if (params.productSku?.trim()) values.productSku = params.productSku.trim();
  if (params.netWeightG != null && params.netWeightG > 0) {
    values.netWeight = String(Math.round(params.netWeightG));
  }
  if (params.customerName?.trim())
    values.customerName = params.customerName.trim();
  return values;
}

// ─── TSC calibration ────────────────────────────────────────────────────────

export type LabelCalibration = {
  rotationDeg?: number | null;
  offsetXmm?: number | null;
  offsetYmm?: number | null;
  scalePercent?: number | null;
};

export type NormalizedCalibration = {
  rotationDeg: 0 | 90 | 180 | 270;
  offsetXmm: number;
  offsetYmm: number;
  scalePercent: number;
};

const ROTATIONS = [0, 90, 180, 270] as const;

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round2(value: number): number {
  return Math.round(value * 100) / 100;
}

/** Keeps every calibration value inside what the TSC driver can absorb. */
export function normalizeCalibration(
  calibration: LabelCalibration | null | undefined,
): NormalizedCalibration {
  const rotation = Number(calibration?.rotationDeg ?? 0);
  const offsetX = Number(calibration?.offsetXmm ?? 0);
  const offsetY = Number(calibration?.offsetYmm ?? 0);
  const scale = Number(calibration?.scalePercent ?? 100);
  return {
    rotationDeg: (ROTATIONS as readonly number[]).includes(rotation)
      ? (rotation as 0 | 90 | 180 | 270)
      : 0,
    offsetXmm: Number.isFinite(offsetX) ? round2(clamp(offsetX, -20, 20)) : 0,
    offsetYmm: Number.isFinite(offsetY) ? round2(clamp(offsetY, -20, 20)) : 0,
    scalePercent: Number.isFinite(scale)
      ? Math.round(clamp(scale, 50, 150))
      : 100,
  };
}

export function isIdentityCalibration(
  calibration: NormalizedCalibration,
): boolean {
  return (
    calibration.rotationDeg === 0 &&
    calibration.offsetXmm === 0 &&
    calibration.offsetYmm === 0 &&
    calibration.scalePercent === 100
  );
}

/**
 * Wraps the label body in a calibrated box. Offsets are applied in page
 * space, rotation maps the label onto the swapped page, scale is applied
 * first (innermost transform).
 */
export function applyCalibration(
  html: string,
  calibration: NormalizedCalibration,
  widthMm: number,
  heightMm: number,
): string {
  if (isIdentityCalibration(calibration)) return html;

  const transforms: string[] = [];
  if (calibration.rotationDeg === 90) {
    transforms.push(`translate(${heightMm}mm, 0)`, 'rotate(90deg)');
  } else if (calibration.rotationDeg === 180) {
    transforms.push(`translate(${widthMm}mm, ${heightMm}mm)`, 'rotate(180deg)');
  } else if (calibration.rotationDeg === 270) {
    transforms.push(`translate(0, ${widthMm}mm)`, 'rotate(-90deg)');
  }
  if (calibration.scalePercent !== 100) {
    transforms.push(`scale(${calibration.scalePercent / 100})`);
  }

  const css = `<style>
  .pri-calib {
    position: absolute;
    left: ${calibration.offsetXmm}mm;
    top: ${calibration.offsetYmm}mm;
    width: ${widthMm}mm;
    height: ${heightMm}mm;
    transform-origin: 0 0;
    ${transforms.length ? `transform: ${transforms.join(' ')};` : ''}
  }
</style>`;

  const withCss = html.includes('</head>')
    ? html.replace('</head>', `${css}</head>`)
    : `${css}${html}`;

  return withCss.replace(
    /<body([^>]*)>([\s\S]*)<\/body>/i,
    (_match, attributes: string, inner: string) =>
      `<body${attributes}><div class="pri-calib">${inner}</div></body>`,
  );
}
