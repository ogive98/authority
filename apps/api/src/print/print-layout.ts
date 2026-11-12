import bwipjs from 'bwip-js';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  LABEL_PLACEHOLDERS,
  PRINT_ERROR_CODES,
  type LabelPlaceholder,
} from './print.constants';
import { PrintException } from './print.exception';
import {
  escapeHtml,
  renderHtmlTemplate,
  type LabelValues,
} from './print-label';
import { HttpStatus } from '@nestjs/common';
import { LAYOUT_FONTS, layoutFontStack, type LayoutFontId } from './fonts';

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
  | 'image'
  | 'shape';

export type LayoutAlign = 'left' | 'center' | 'right';
export type LayoutBarcodeFormat = 'CODE128' | 'EAN13' | 'QR';
export type LayoutImageFit = 'contain' | 'fill';
/**
 * Legacy elements rotate around their top-left corner (kept so old labels do
 * not move). Everything drawn in the editor rotates around its centre.
 */
export type LayoutRotationOrigin = 'tl' | 'center';
export type LayoutShapeType = 'rect' | 'ellipse' | 'line';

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
  /** Box height in mm — shapes only, other kinds size themselves. */
  heightMm?: number;
  fontSizeMm: number;
  bold: boolean;
  italic: boolean;
  align: LayoutAlign;
  /** Free rotation 0–359°. */
  rotationDeg: number;
  rotationOrigin?: LayoutRotationOrigin;
  lineHeight: number;
  font: LayoutFontId;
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
  /** Shape element: outline, disc or rule. */
  shapeType?: LayoutShapeType;
  strokeMm?: number;
  filled?: boolean;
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
  'shape',
];
const ALIGNS: readonly LayoutAlign[] = ['left', 'center', 'right'];
const BARCODE_FORMATS: readonly LayoutBarcodeFormat[] = [
  'CODE128',
  'EAN13',
  'QR',
];
const SHAPE_TYPES: readonly LayoutShapeType[] = ['rect', 'ellipse', 'line'];
const FONT_IDS = ['sans', 'serif', ...Object.keys(LAYOUT_FONTS)] as const;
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
    ? (raw as { elements: unknown[] }).elements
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
    const shapeType = SHAPE_TYPES.includes(row.shapeType as LayoutShapeType)
      ? (row.shapeType as LayoutShapeType)
      : 'rect';
    const font = FONT_IDS.includes(row.font as (typeof FONT_IDS)[number])
      ? (row.font as LayoutFontId)
      : 'sans';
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
      heightMm: round1(clamp(num(row.heightMm, 10), 1, 300)),
      fontSizeMm: round1(clamp(num(row.fontSizeMm, 3), 1, 30)),
      bold: row.bold === true,
      italic: row.italic === true,
      align,
      rotationDeg: Math.round(clamp(num(row.rotationDeg, 0), 0, 359)),
      rotationOrigin: row.rotationOrigin === 'center' ? 'center' : 'tl',
      lineHeight: round1(clamp(num(row.lineHeight, 1.2), 1, 3)),
      font,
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
      shapeType,
      strokeMm: round1(clamp(num(row.strokeMm, 0.4), 0.1, 10)),
      filled: row.filled === true,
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

const FONT_SANS = layoutFontStack('sans');
const TOKEN = /(\{\{\s*[a-zA-Z0-9_]+\s*\}\})/;
const TOKEN_ANY = /\{\{\s*([a-zA-Z0-9_]+)\s*\}\}/g;

const fontDataCache = new Map<string, string>();

/** Base64 @font-face rules for the fonts actually used by the layout. */
function fontFaceCss(fontIds: Iterable<LayoutFontId>): string {
  const rules: string[] = [];
  for (const id of new Set(fontIds)) {
    if (id === 'sans' || id === 'serif') continue;
    const definition = LAYOUT_FONTS[id];
    if (!definition) continue;
    for (const face of definition.faces) {
      let data = fontDataCache.get(face.file);
      if (!data) {
        try {
          data = readFileSync(join(__dirname, 'fonts', face.file)).toString(
            'base64',
          );
        } catch {
          // A missing font file must never block printing — fall back to the stack.
          continue;
        }
        fontDataCache.set(face.file, data);
      }
      rules.push(
        `@font-face{font-family:"Authority ${definition.label}";` +
          `font-style:${face.style};font-weight:${face.weight};` +
          `src:url(data:font/woff2;base64,${data}) format("woff2");` +
          (face.unicodeRange ? `unicode-range:${face.unicodeRange};` : '') +
          '}',
      );
    }
  }
  return rules.join('\n');
}

/** Escapes the author's literal text and validates/replaces placeholders. */
function renderText(source: string, values: Partial<LabelValues>): string {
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
      includetext:
        element.barcodeFormat !== 'QR' && element.barcodeShowText !== false,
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
    `transform-origin:${element.rotationOrigin === 'center' ? '50% 50%' : '0 0'}`,
  ];
}

function renderShape(element: LayoutElement): string {
  const shape = element.shapeType ?? 'rect';
  const width = element.widthMm ?? 20;
  const height = element.heightMm ?? 10;
  const stroke = element.strokeMm ?? 0.4;
  const styles = [`left:${element.xMm}mm`];
  if (shape === 'line') {
    styles.push(
      `top:${round1(element.yMm + height / 2 - stroke / 2)}mm`,
      `width:${width}mm`,
      `height:${stroke}mm`,
      'background:#000',
    );
  } else {
    styles.push(
      `top:${element.yMm}mm`,
      `width:${width}mm`,
      `height:${height}mm`,
      `border:${stroke}mm solid #000`,
      `border-radius:${shape === 'ellipse' ? '50%' : '0'}`,
      `background:${element.filled ? '#000' : 'transparent'}`,
    );
  }
  styles.push(...rotationStyle(element));
  return `<div class="le" style="${styles.join(';')}"></div>`;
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

  if (element.kind === 'shape') {
    return renderShape(element);
  }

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
    `font-family:${layoutFontStack(element.font)}`,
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
  const normalized = normalizeLayout(layout);
  const body = normalized.elements
    .map((element) => renderElement(element, values, assets))
    .filter(Boolean)
    .join('\n  ');
  const fontCss = fontFaceCss(
    normalized.elements
      .filter(
        (element) => element.kind !== 'barcode' && element.kind !== 'image',
      )
      .map((element) => element.font),
  );
  return `<!doctype html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<style>
${fontCss}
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
