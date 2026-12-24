export type DocAlign = 'left' | 'center' | 'right';
export type DocPageFormat = 'A4' | 'A5' | 'LETTER';
export type DocFontChoice = 'sans' | 'serif';

export const DOC_PAGE_SIZES: Record<
  DocPageFormat,
  { widthMm: number; heightMm: number }
> = {
  A4: { widthMm: 210, heightMm: 297 },
  A5: { widthMm: 148, heightMm: 210 },
  LETTER: { widthMm: 216, heightMm: 279 },
};

export type DocPageSettings = {
  format: DocPageFormat;
  orientation: 'portrait' | 'landscape';
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  accent: string;
  font: DocFontChoice;
  baseFontPt: number;
};

export type DocFieldItem = {
  label: string;
  value: string;
  mono?: boolean;
};

export type DocTableColumn = {
  key: string;
  label: string;
  align: DocAlign;
  widthPct?: number;
};

export type DocBlock =
  | {
      id: string;
      type: 'heading';
      text: string;
      level: 1 | 2 | 3;
      align: DocAlign;
      color?: string;
    }
  | {
      id: string;
      type: 'paragraph';
      html: string;
      align: DocAlign;
      bold?: boolean;
      italic?: boolean;
      underline?: boolean;
      size?: number;
      color?: string;
    }
  | { id: string; type: 'divider' }
  | { id: string; type: 'spacer'; heightMm: number }
  | {
      id: string;
      type: 'fields';
      columns: 1 | 2 | 3;
      items: DocFieldItem[];
    }
  | {
      id: string;
      type: 'table';
      source: 'static' | 'lines';
      columns: DocTableColumn[];
      rows?: string[][];
      showHeader: boolean;
      striped?: boolean;
    }
  | {
      id: string;
      type: 'signature';
      leftLabel: string;
      rightLabel: string;
      note?: string;
    };

export type DocLayout = {
  version: 1;
  page: DocPageSettings;
  blocks: DocBlock[];
};

export type DocPayload = {
  fields: Record<string, string>;
  lines: Array<Record<string, string>>;
};

export type DocFieldDef = {
  key: string;
  label: string;
  sample: string;
};

export type DocLineColumnDef = {
  key: string;
  label: string;
  sample: string;
  align: DocAlign;
  widthPct?: number;
};

export type DocTypeMeta = {
  docType: string;
  label: string;
  description: string;
  domain: string;
  accent: string;
  partyKey: string;
  summaryKeys: string[];
  fields: DocFieldDef[];
  lineColumns: DocLineColumnDef[];
  sampleLines: Array<Record<string, string>>;
  signatureLeft: string;
  signatureRight: string;
};

export const DOC_LAYOUT_MAX_BLOCKS = 120;
export const DOC_LAYOUT_MAX_ROWS = 200;
export const DOC_LAYOUT_MAX_COLUMNS = 12;
export const DOC_LAYOUT_MAX_HTML = 20_000;

const ACCENT_RE = /^#[0-9a-fA-F]{6}$/;

export function defaultDocPage(accent = '#1d4ed8'): DocPageSettings {
  return {
    format: 'A4',
    orientation: 'portrait',
    marginTopMm: 14,
    marginRightMm: 14,
    marginBottomMm: 16,
    marginLeftMm: 14,
    accent: ACCENT_RE.test(accent) ? accent : '#1d4ed8',
    font: 'sans',
    baseFontPt: 10,
  };
}

function clampNumber(
  value: unknown,
  min: number,
  max: number,
  fallback: number,
): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return fallback;
  return Math.min(max, Math.max(min, n));
}

function scalarText(value: unknown): string {
  if (typeof value === 'string') return value;
  if (
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return String(value);
  }
  return '';
}

function str(value: unknown, max = 2000): string {
  if (value === null || value === undefined) return '';
  return scalarText(value).slice(0, max);
}

function alignOf(value: unknown): DocAlign {
  return value === 'center' || value === 'right' ? value : 'left';
}

function normalizeColumn(raw: unknown, index: number): DocTableColumn {
  const c = (raw ?? {}) as Record<string, unknown>;
  return {
    key: str(c.key, 80) || `col${index + 1}`,
    label: str(c.label, 160) || `Colonne ${index + 1}`,
    align: alignOf(c.align),
    widthPct:
      c.widthPct == null ? undefined : clampNumber(c.widthPct, 2, 100, 10),
  };
}

export function normalizeDocBlock(
  raw: unknown,
  fallbackId: string,
): DocBlock | null {
  if (!raw || typeof raw !== 'object') return null;
  const b = raw as Record<string, unknown>;
  const id = str(b.id, 80) || fallbackId;
  const type = str(b.type, 30);
  switch (type) {
    case 'heading': {
      const level = Number(b.level);
      return {
        id,
        type: 'heading',
        text: str(b.text, 500),
        level: level === 2 || level === 3 ? level : 1,
        align: alignOf(b.align),
        color: ACCENT_RE.test(str(b.color, 7)) ? str(b.color, 7) : undefined,
      };
    }
    case 'paragraph':
      return {
        id,
        type: 'paragraph',
        html: str(b.html, DOC_LAYOUT_MAX_HTML),
        align: alignOf(b.align),
        bold: b.bold === true || undefined,
        italic: b.italic === true || undefined,
        underline: b.underline === true || undefined,
        size: b.size == null ? undefined : clampNumber(b.size, 7, 36, 10),
        color: ACCENT_RE.test(str(b.color, 7)) ? str(b.color, 7) : undefined,
      };
    case 'divider':
      return { id, type: 'divider' };
    case 'spacer':
      return {
        id,
        type: 'spacer',
        heightMm: clampNumber(b.heightMm, 1, 60, 6),
      };
    case 'fields': {
      const itemsRaw = Array.isArray(b.items) ? b.items.slice(0, 60) : [];
      const items: DocFieldItem[] = itemsRaw.map((entry) => {
        const it = (entry ?? {}) as Record<string, unknown>;
        return {
          label: str(it.label, 200),
          value: str(it.value, 1000),
          mono: it.mono === true || undefined,
        };
      });
      const cols = Number(b.columns);
      return {
        id,
        type: 'fields',
        columns: cols === 1 || cols === 3 ? cols : 2,
        items: items.length ? items : [{ label: '', value: '' }],
      };
    }
    case 'table': {
      const colsRaw = Array.isArray(b.columns)
        ? b.columns.slice(0, DOC_LAYOUT_MAX_COLUMNS)
        : [];
      const columns = colsRaw.length
        ? colsRaw.map((c, i) => normalizeColumn(c, i))
        : [
            { key: 'label', label: 'Libellé', align: 'left' as DocAlign },
            { key: 'value', label: 'Valeur', align: 'left' as DocAlign },
          ];
      const rowsRaw = Array.isArray(b.rows)
        ? b.rows.slice(0, DOC_LAYOUT_MAX_ROWS)
        : [];
      const rows = rowsRaw.map((row) =>
        (Array.isArray(row) ? row : [])
          .slice(0, columns.length)
          .map((cell) => str(cell, 600)),
      );
      return {
        id,
        type: 'table',
        source: b.source === 'lines' ? 'lines' : 'static',
        columns,
        rows,
        showHeader: b.showHeader !== false,
        striped: b.striped === true || undefined,
      };
    }
    case 'signature':
      return {
        id,
        type: 'signature',
        leftLabel: str(b.leftLabel, 200),
        rightLabel: str(b.rightLabel, 200),
        note: str(b.note, 400) || undefined,
      };
    default:
      return null;
  }
}

export function normalizeDocLayout(
  raw: unknown,
  fallbackAccent = '#1d4ed8',
): DocLayout {
  const root = (raw && typeof raw === 'object' ? raw : {}) as Record<
    string,
    unknown
  >;
  const pageRaw = (
    root.page && typeof root.page === 'object' ? root.page : {}
  ) as Record<string, unknown>;
  const base = defaultDocPage(fallbackAccent);
  const format: DocPageFormat =
    pageRaw.format === 'A5' || pageRaw.format === 'LETTER'
      ? pageRaw.format
      : 'A4';
  const orientation =
    pageRaw.orientation === 'landscape' ? 'landscape' : 'portrait';
  const accent = ACCENT_RE.test(str(pageRaw.accent, 7))
    ? str(pageRaw.accent, 7)
    : base.accent;
  const page: DocPageSettings = {
    format,
    orientation,
    marginTopMm: clampNumber(pageRaw.marginTopMm, 4, 40, base.marginTopMm),
    marginRightMm: clampNumber(
      pageRaw.marginRightMm,
      4,
      40,
      base.marginRightMm,
    ),
    marginBottomMm: clampNumber(
      pageRaw.marginBottomMm,
      4,
      40,
      base.marginBottomMm,
    ),
    marginLeftMm: clampNumber(pageRaw.marginLeftMm, 4, 40, base.marginLeftMm),
    accent,
    font: pageRaw.font === 'serif' ? 'serif' : 'sans',
    baseFontPt: clampNumber(pageRaw.baseFontPt, 7, 16, base.baseFontPt),
  };
  const blocksRaw = Array.isArray(root.blocks) ? root.blocks : [];
  const blocks: DocBlock[] = [];
  blocksRaw.slice(0, DOC_LAYOUT_MAX_BLOCKS).forEach((entry, i) => {
    const block = normalizeDocBlock(entry, `blk-${i + 1}`);
    if (block) blocks.push(block);
  });
  return { version: 1, page, blocks };
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Whitelist inline tags and strip every attribute — templates never carry scripts. */
export function sanitizeInlineHtml(html: string): string {
  let out = String(html ?? '').slice(0, DOC_LAYOUT_MAX_HTML);
  const allowed = new Set([
    'b',
    'strong',
    'i',
    'em',
    'u',
    's',
    'br',
    'span',
    'div',
    'p',
    'ul',
    'ol',
    'li',
  ]);
  out = out
    .replace(
      /<(script|style|iframe|object|embed|svg|math|link|meta)[\s\S]*?<\/\1\s*>/gi,
      '',
    )
    .replace(
      /<(script|style|iframe|object|embed|svg|math|link|meta)\b[^>]*\/?>/gi,
      '',
    );
  out = out.replace(/<\/?([a-zA-Z0-9]+)([^>]*)>/g, (match, tag: string) => {
    const name = tag.toLowerCase();
    if (!allowed.has(name)) return '';
    if (name === 'br') return '<br>';
    return match.startsWith('</') ? `</${name}>` : `<${name}>`;
  });
  return out;
}

export function escapeDocText(value: unknown): string {
  if (value === null || value === undefined) return '';
  return escapeHtml(scalarText(value));
}

export function replaceDocTokens(
  input: string,
  fields: Record<string, string>,
): string {
  return String(input ?? '').replace(
    /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g,
    (_, key: string) => {
      const value = fields[key];
      return escapeHtml(value == null ? '' : String(value));
    },
  );
}

function replaceTokensPlain(
  input: string,
  fields: Record<string, string>,
): string {
  return String(input ?? '').replace(
    /\{\{\s*([A-Za-z0-9_.-]+)\s*\}\}/g,
    (_, key: string) => {
      const value = fields[key];
      return value == null ? '' : String(value);
    },
  );
}

const FONT_STACKS: Record<DocFontChoice, string> = {
  sans: "'Segoe UI', 'Helvetica Neue', Arial, sans-serif",
  serif: "Georgia, 'Times New Roman', serif",
};

function renderBlock(
  block: DocBlock,
  payload: DocPayload,
  page: DocPageSettings,
): string {
  const fields = payload.fields;
  const accent = page.accent;
  switch (block.type) {
    case 'heading': {
      const tag = `h${block.level}`;
      const color = block.color ?? accent;
      const align = block.align;
      return `<${tag} class="doc-heading doc-h${block.level}" style="text-align:${align};color:${color}">${escapeHtml(replaceTokensPlain(block.text, fields))}</${tag}>`;
    }
    case 'paragraph': {
      const html = replaceDocTokens(sanitizeInlineHtml(block.html), fields);
      const style = [
        `text-align:${block.align}`,
        block.bold ? 'font-weight:700' : '',
        block.italic ? 'font-style:italic' : '',
        block.underline ? 'text-decoration:underline' : '',
        block.size ? `font-size:${block.size}pt` : '',
        block.color ? `color:${block.color}` : '',
      ]
        .filter(Boolean)
        .join(';');
      return `<div class="doc-paragraph" style="${style}">${html || '<br>'}</div>`;
    }
    case 'divider':
      return `<hr class="doc-divider" style="border-color:${accent}33" />`;
    case 'spacer':
      return `<div class="doc-spacer" style="height:${block.heightMm}mm"></div>`;
    case 'fields': {
      const items = block.items
        .map((item) => {
          const label = escapeHtml(replaceTokensPlain(item.label, fields));
          const value =
            replaceDocTokens(escapeHtml(item.value), fields) ||
            replaceDocTokens(item.value, fields);
          const safeValue = replaceDocTokens(escapeHtml(item.value), fields);
          return `<div class="doc-field">
  <span class="doc-field-label">${label}</span>
  <span class="doc-field-value${item.mono ? ' doc-mono' : ''}">${safeValue || value}</span>
</div>`;
        })
        .join('\n');
      return `<div class="doc-fields doc-cols-${block.columns}">${items}</div>`;
    }
    case 'table': {
      const cols = block.columns;
      const colgroup = `<colgroup>${cols
        .map(
          (c) => `<col${c.widthPct ? ` style="width:${c.widthPct}%"` : ''} />`,
        )
        .join('')}</colgroup>`;
      const thead = block.showHeader
        ? `<thead><tr>${cols
            .map(
              (c) =>
                `<th style="text-align:${c.align};background:${accent};color:#fff">${escapeHtml(
                  replaceTokensPlain(c.label, fields),
                )}</th>`,
            )
            .join('')}</tr></thead>`
        : '';
      let rows: string[][];
      if (block.source === 'lines') {
        rows = (payload.lines ?? []).map((line) =>
          cols.map((c) => String(line[c.key] ?? '')),
        );
      } else {
        rows = (block.rows ?? []).map((row) =>
          cols.map((_, i) => String(row[i] ?? '')),
        );
      }
      const tbody = rows.length
        ? rows
            .map((row, rowIndex) => {
              const stripe =
                block.striped && rowIndex % 2 === 1
                  ? ' class="doc-striped"'
                  : '';
              return `<tr${stripe}>${cols
                .map((c, i) => {
                  const cell = row[i] ?? '';
                  const rendered =
                    block.source === 'static'
                      ? replaceDocTokens(escapeHtml(cell), fields)
                      : replaceDocTokens(escapeHtml(cell), fields);
                  return `<td style="text-align:${c.align}"${c.key === 'sku' || c.key === 'lot' || c.key === 'lineNo' ? ' class="doc-mono"' : ''}>${rendered}</td>`;
                })
                .join('')}</tr>`;
            })
            .join('\n')
        : `<tr><td colspan="${cols.length}" class="doc-empty">Aucune ligne</td></tr>`;
      return `<table class="doc-table">${colgroup}${thead}<tbody>${tbody}</tbody></table>`;
    }
    case 'signature': {
      const note = block.note
        ? `<p class="doc-sign-note">${escapeHtml(replaceTokensPlain(block.note, fields))}</p>`
        : '';
      return `<div class="doc-sign">${note}<div class="doc-sign-row">
  <div class="doc-sign-cell"><div class="doc-sign-line"></div><span>${escapeHtml(
    replaceTokensPlain(block.leftLabel, fields),
  )}</span></div>
  <div class="doc-sign-cell"><div class="doc-sign-line"></div><span>${escapeHtml(
    replaceTokensPlain(block.rightLabel, fields),
  )}</span></div>
</div></div>`;
    }
    default:
      return '';
  }
}

export function renderDocLayoutHtml(
  layout: DocLayout,
  payload: DocPayload,
): string {
  const page = layout.page;
  const size = DOC_PAGE_SIZES[page.format] ?? DOC_PAGE_SIZES.A4;
  const widthMm =
    page.orientation === 'landscape' ? size.heightMm : size.widthMm;
  const heightMm =
    page.orientation === 'landscape' ? size.widthMm : size.heightMm;
  const body = layout.blocks
    .map((block) => renderBlock(block, payload, page))
    .join('\n');
  const font = FONT_STACKS[page.font];
  const css = `
@page {
  size: ${page.format} ${page.orientation};
  margin: ${page.marginTopMm}mm ${page.marginRightMm}mm ${page.marginBottomMm}mm ${page.marginLeftMm}mm;
}
* { box-sizing: border-box; }
html, body { margin: 0; padding: 0; }
body {
  font-family: ${font};
  font-size: ${page.baseFontPt}pt;
  line-height: 1.45;
  color: #14181f;
  background: #eef2f7;
}
.doc-page {
  width: ${widthMm}mm;
  min-height: ${heightMm}mm;
  margin: 10mm auto;
  padding: ${page.marginTopMm}mm ${page.marginRightMm}mm ${page.marginBottomMm}mm ${page.marginLeftMm}mm;
  background: #fff;
  box-shadow: 0 10px 40px rgb(15 23 42 / 0.14);
}
.doc-heading { margin: 0 0 3mm; line-height: 1.15; letter-spacing: -0.02em; }
.doc-h1 { font-size: 2.1em; font-weight: 700; }
.doc-h2 { font-size: 1.45em; font-weight: 650; }
.doc-h3 { font-size: 1.15em; font-weight: 600; }
.doc-paragraph { margin: 0 0 3mm; white-space: normal; }
.doc-paragraph p { margin: 0 0 2mm; }
.doc-divider { border: 0; border-top: 1px solid #d7dde6; margin: 3mm 0 4mm; }
.doc-fields { display: grid; gap: 3mm 6mm; margin: 0 0 4mm; }
.doc-cols-1 { grid-template-columns: 1fr; }
.doc-cols-2 { grid-template-columns: 1fr 1fr; }
.doc-cols-3 { grid-template-columns: 1fr 1fr 1fr; }
.doc-field { display: flex; flex-direction: column; gap: 0.6mm; min-width: 0; }
.doc-field-label {
  font-size: 7.5pt;
  text-transform: uppercase;
  letter-spacing: 0.06em;
  color: #64748b;
  font-weight: 600;
}
.doc-field-value { font-size: 10pt; color: #14181f; font-weight: 500; overflow-wrap: anywhere; }
.doc-mono { font-family: 'Cascadia Mono', Consolas, 'Courier New', monospace; }
.doc-table { width: 100%; border-collapse: collapse; margin: 0 0 4mm; font-size: 8.6pt; page-break-inside: auto; }
.doc-table th { padding: 2mm 2mm; font-weight: 600; font-size: 7.8pt; letter-spacing: 0.03em; text-transform: uppercase; }
.doc-table td { padding: 1.8mm 2mm; border-bottom: 1px solid #e2e8f0; vertical-align: top; overflow-wrap: anywhere; }
.doc-table tr { page-break-inside: avoid; }
.doc-table tr.doc-striped td { background: #f8fafc; }
.doc-empty { text-align: center; color: #64748b; padding: 5mm 2mm; }
.doc-sign { margin-top: 8mm; page-break-inside: avoid; }
.doc-sign-note { margin: 0 0 3mm; font-size: 8.5pt; color: #475569; }
.doc-sign-row { display: flex; gap: 14mm; }
.doc-sign-cell { flex: 1; display: flex; flex-direction: column; gap: 1.5mm; font-size: 8.5pt; color: #475569; }
.doc-sign-line { border-top: 1px solid #94a3b8; height: 14mm; }
@media print {
  body { background: #fff; }
  .doc-page {
    width: auto;
    min-height: 0;
    margin: 0;
    padding: 0;
    box-shadow: none;
  }
}
`;
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>${escapeHtml(replaceTokensPlain('{{docTitle}}', payload.fields) || 'Document')}</title>
<style>${css}</style>
</head>
<body>
<div class="doc-page">
${body}
</div>
</body>
</html>`;
}
