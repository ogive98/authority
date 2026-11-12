import bwipjs from 'bwip-js';
import {
  LABEL_PLACEHOLDERS,
  PRINT_ERROR_CODES,
  type LabelPlaceholder,
} from './print.constants';
import { PrintException } from './print.exception';
import { escapeHtml, renderHtmlTemplate, type LabelValues } from './print-label';
import { HttpStatus } from '@nestjs/common';

/**
 * Visual label layout: every element is placed in absolute millimetres on the
 * paper, so what the operator drags in the editor is exactly what prints.
 * The preprinted artwork is a guide only and never part of the render.
 */
export type LayoutElementKind =
  | 'productionDate'
  | 'dlc'
  | 'netWeight'
  | 'lotCode'
  | 'text'
  | 'barcode'
  | 'image';

export type LayoutAlign = 'left' | 'center' | 'right';
export type LayoutBarcodeFormat = 'CODE128' | 'EAN13' | 'QR';
export type LayoutImageFit = 'contain' | 'fill';

export type LayoutElement = {
  id: string;
  kind: LayoutElementKind;
  /** Literal text with optional {{placeholders}}. Also the barcode value. */
  text: string;
  /** Trailing text (Arabic mentions are right-to-left). */
  suffix: string | null;
  suffixRtl: boolean;
  suffixGapMm: number;
  xMm: number;
  yMm: number;
  /** Fixed box width in mm; null = shrink to text. */
  widthMm: number | null;
  fontSizeMm: number;
  bold: boolean;
  italic: boolean;
  align: LayoutAlign;
  /** Free rotation 0–359°. */
  rotationDeg: number;
  lineHeight: number;
  font: 'sans' | 'serif';
  underline?: boolean;
  /** Black band with white text (thermal inverse). */
  invert?: boolean;
  letterSpacingMm?: number;
  /** Editor-only: element cannot be dragged or resized. */
  locked?: boolean;
  barcodeFormat?: LayoutBarcodeFormat;
  barcodeHeightMm?: number;
  barcodeShowText?: boolean;
  /** Image element: uploaded template asset (binaries live in lbl_template_asset). */
  assetId?: string | null;
  imageHeightMm?: number;
  imageFit?: LayoutImageFit;
};

export type LabelLayout = {
  version: 1;
  elements: LayoutElement[];
};

const KINDS: readonly LayoutElementKind[] = [
  'productionDate',
  'dlc',
  'netWeight',
  'lotCode',
  'text',
  'barcode',
  'image',
];
const ALIGNS: readonly LayoutAlign[] = ['left', 'center', 'right'];
const BARCODE_FORMATS: readonly LayoutBarcodeFormat[] = ['CODE128', 'EAN13', 'QR'];
const MAX_ELEMENTS = 40;
const MAX_TEXT = 400;

function num(value: unknown, fallback: number): number {
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function round1(value: number): number {
  return Math.round(value * 10) / 10;
}

function text(value: unknown, max = MAX_TEXT): string {
  return typeof value === 'string' ? value.slice(0, max) : '';
}

/** Tolerant parse: the editor may send partially filled elements. */
export function normalizeLayout(input: unknown): LabelLayout {
  const raw = typeof input === 'object' && input !== null ? input : {};
  const list = Array.isArray((raw as { elements?: unknown }).elements)
    ? ((raw as { elements: unknown[] }).elements as unknown[])
    : [];
  const elements: LayoutElement[] = [];
  for (const item of list.slice(0, MAX_ELEMENTS)) {
    if (typeof item !== 'object' || item === null) continue;
    const row = item as Record<string, unknown>;
    if (!KINDS.includes(row.kind as LayoutElementKind)) continue;
    const kind = row.kind as LayoutElementKind;
    const align = ALIGNS.includes(row.align as LayoutAlign)
      ? (row.align as LayoutAlign)
      : 'left';
    const width = Number(row.widthMm);
    const barcodeFormat = BARCODE_FORMATS.includes(
      row.barcodeFormat as LayoutBarcodeFormat,
    )
      ? (row.barcodeFormat as LayoutBarcodeFormat)
      : 'CODE128';
    const assetId = text(row.assetId, 60) || null;
    elements.push({
      id: text(row.id, 40) || `el${elements.length}`,
      kind,
      text: text(row.text),
      suffix: text(row.suffix) || null,
      suffixRtl: row.suffixRtl === true,
      suffixGapMm: round1(clamp(num(row.suffixGapMm, 1.2), 0, 10)),
      xMm: round1(clamp(num(row.xMm, 0), -20, 300)),
      yMm: round1(clamp(num(row.yMm, 0), -20, 400)),
      widthMm:
        Number.isFinite(width) && width > 0
          ? round1(clamp(width, 1, 300))
          : null,
      fontSizeMm: round1(clamp(num(row.fontSizeMm, 3), 1, 30)),
      bold: row.bold === true,
      italic: row.italic === true,
      align,
      rotationDeg: Math.round(clamp(num(row.rotationDeg, 0), 0, 359)),
      lineHeight: round1(clamp(num(row.lineHeight, 1.2), 1, 3)),
      font: row.font === 'serif' ? 'serif' : 'sans',
      underline: row.underline === true,
      invert: row.invert === true,
      letterSpacingMm: round1(clamp(num(row.letterSpacingMm, 0), 0, 3)),
      locked: row.locked === true,
      barcodeFormat,
      barcodeHeightMm: round1(clamp(num(row.barcodeHeightMm, 15), 5, 80)),
      barcodeShowText: row.barcodeShowText !== false,
      assetId,
      imageHeightMm: round1(clamp(num(row.imageHeightMm, 20), 2, 300)),
      imageFit: row.imageFit === 'fill' ? 'fill' : 'contain',
    });
  }
  return { version: 1, elements };
}

export function emptyLayout(): LabelLayout {
  return { version: 1, elements: [] };
}

export function layoutHasContent(layout: LabelLayout): boolean {
  return layout.elements.length > 0;
}

const FONT_SANS = 'Tahoma, Arial, sans-serif';
const FONT_SERIF = "Georgia, 'Times New Roman', serif";
const TOKEN = /(\{\{\s*[a-zA-Z0-9_]+\s*\}\})/;
const TOKEN_ANY = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

/** Escapes the author's literal text and validates/replaces placeholders. */
function renderText(
  source: string,
  values: Partial<LabelValues>,
): string {
  return source
    .split(TOKEN)
    .map((part) =>
      TOKEN.test(part) ? renderHtmlTemplate(part, values) : escapeHtml(part),
    )
    .join('');
}

/** Raw placeholder value for machine-readable content (barcodes). */
function renderRaw(source: string, values: Partial<LabelValues>): string {
  const missing = new Set<string>();
  const unknown = new Set<string>();
  const filled = source.replace(TOKEN_ANY, (_match, key: string) => {
    if (!(LABEL_PLACEHOLDERS as readonly string[]).includes(key)) {
      unknown.add(key);
      return '';
    }
    const value = values[key as LabelPlaceholder];
    if (value === undefined || value === null || String(value).trim() === '') {
      missing.add(key);
      return '';
    }
    return String(value);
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

function barcodeDataUrl(
  element: LayoutElement,
  values: Partial<LabelValues>,
): string | null {
  const value = renderRaw(element.text, values).trim();
  if (!value) return null;
  try {
    const svg = bwipjs.toSVG({
      bcid:
        element.barcodeFormat === 'QR'
          ? 'qrcode'
          : element.barcodeFormat === 'EAN13'
            ? 'ean13'
            : 'code128',
      text: value,
      scale: 3,
      height: element.barcodeHeightMm ?? 15,
      includetext: element.barcodeFormat !== 'QR' && element.barcodeShowText !== false,
      textxalign: 'center',
    });
    return `data:image/svg+xml;base64,${Buffer.from(svg).toString('base64')}`;
  } catch {
    // Invalid barcode content must never block the whole label.
    return null;
  }
}

function rotationStyle(element: LayoutElement): string[] {
  if (!element.rotationDeg) return [];
  return [
    `transform:rotate(${element.rotationDeg}deg)`,
    'transform-origin:0 0',
  ];
}

function renderElement(
  element: LayoutElement,
  values: Partial<LabelValues>,
  assets?: Record<string, string>,
): string {
  const box = [
    `left:${element.xMm}mm`,
    `top:${element.yMm}mm`,
    element.widthMm ? `width:${element.widthMm}mm` : '',
  ].filter(Boolean);

  if (element.kind === 'image') {
    const src = element.assetId ? assets?.[element.assetId] : undefined;
    if (!src) return '';
    const styles = [
      `left:${element.xMm}mm`,
      `top:${element.yMm}mm`,
      element.widthMm ? `width:${element.widthMm}mm` : 'width:auto',
      `height:${element.imageHeightMm ?? 20}mm`,
      `object-fit:${element.imageFit === 'fill' ? 'fill' : 'contain'}`,
      ...rotationStyle(element),
    ];
    return `<img class="le" alt="" src="${src}" style="${styles.join(';')}" />`;
  }

  if (element.kind === 'barcode') {
    const src = barcodeDataUrl(element, values);
    if (!src) return '';
    const styles = [
      `left:${element.xMm}mm`,
      `top:${element.yMm}mm`,
      element.widthMm
        ? `width:${element.widthMm}mm`
        : `height:${element.barcodeHeightMm ?? 15}mm`,
      ...rotationStyle(element),
    ];
    return `<img class="le le-bc" alt="" src="${src}" style="${styles.join(';')}" />`;
  }

  const content = renderText(element.text, values);
  const suffix = element.suffix ? renderText(element.suffix, values) : '';
  const styles = [
    ...box,
    element.widthMm ? '' : 'white-space:nowrap',
    `font-size:${element.fontSizeMm}mm`,
    `line-height:${element.lineHeight}`,
    `text-align:${element.align}`,
    `font-family:${element.font === 'serif' ? FONT_SERIF : FONT_SANS}`,
  ].filter(Boolean);
  if (element.bold) styles.push('font-weight:700');
  if (element.italic) styles.push('font-style:italic');
  if (element.underline) styles.push('text-decoration:underline');
  if (element.letterSpacingMm) {
    styles.push(`letter-spacing:${element.letterSpacingMm}mm`);
  }
  if (element.invert) {
    styles.push('background:#000', 'color:#fff', 'padding:0.4mm');
  }
  styles.push(...rotationStyle(element));
  const suffixStyle = [
    `margin-left:${element.suffixGapMm}mm`,
    element.suffixRtl ? 'direction:rtl;unicode-bidi:isolate' : '',
  ]
    .filter(Boolean)
    .join(';');
  return `<div class="le" style="${styles.join(';')}">${content}${
    suffix ? `<span class="le-suf" style="${suffixStyle}">${suffix}</span>` : ''
  }</div>`;
}

/** Renders the stored layout to a transparent, millimetre-accurate page. */
export function renderLayoutHtml(
  layout: LabelLayout,
  values: Partial<LabelValues>,
  widthMm: number,
  heightMm: number,
  assets?: Record<string, string>,
): string {
  const body = normalizeLayout(layout)
    .elements.map((element) => renderElement(element, values, assets))
    .filter(Boolean)
    .join('\n  ');
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<style>
  @page { size: ${widthMm}mm ${heightMm}mm; margin: 0; }
  * { box-sizing: border-box; margin: 0; padding: 0; }
  html, body { width: ${widthMm}mm; height: ${heightMm}mm; background: transparent; }
  body { color: #000; font-family: ${FONT_SANS}; }
  .le { position: absolute; }
  .le-bc { image-rendering: pixelated; }
  .le-suf { white-space: nowrap; }
</style>
</head>
<body>
  ${body}
</body>
</html>`;
}
