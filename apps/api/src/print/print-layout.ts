import { escapeHtml, renderHtmlTemplate, type LabelValues } from './print-label';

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
  | 'text';

export type LayoutAlign = 'left' | 'center' | 'right';

export type LayoutElement = {
  id: string;
  kind: LayoutElementKind;
  /** Literal text with optional {{placeholders}}. */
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
  rotationDeg: 0 | 90 | 180 | 270;
  lineHeight: number;
  font: 'sans' | 'serif';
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
];
const ALIGNS: readonly LayoutAlign[] = ['left', 'center', 'right'];
const ROTATIONS = [0, 90, 180, 270] as const;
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
    const rotation = Number(row.rotationDeg ?? 0);
    const width = Number(row.widthMm);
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
      rotationDeg: (ROTATIONS as readonly number[]).includes(rotation)
        ? (rotation as 0 | 90 | 180 | 270)
        : 0,
      lineHeight: round1(clamp(num(row.lineHeight, 1.2), 1, 3)),
      font: row.font === 'serif' ? 'serif' : 'sans',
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

function renderElement(
  element: LayoutElement,
  values: Partial<LabelValues>,
): string {
  const content = renderText(element.text, values);
  const suffix = element.suffix ? renderText(element.suffix, values) : '';
  const styles = [
    `left:${element.xMm}mm`,
    `top:${element.yMm}mm`,
    element.widthMm
      ? `width:${element.widthMm}mm`
      : 'white-space:nowrap',
    `font-size:${element.fontSizeMm}mm`,
    `line-height:${element.lineHeight}`,
    `text-align:${element.align}`,
    `font-family:${element.font === 'serif' ? FONT_SERIF : FONT_SANS}`,
  ];
  if (element.bold) styles.push('font-weight:700');
  if (element.italic) styles.push('font-style:italic');
  if (element.rotationDeg) {
    styles.push(
      `transform:rotate(${element.rotationDeg}deg)`,
      'transform-origin:0 0',
    );
  }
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
): string {
  const body = normalizeLayout(layout)
    .elements.map((element) => renderElement(element, values))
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
  .le-suf { white-space: nowrap; }
</style>
</head>
<body>
  ${body}
</body>
</html>`;
}
