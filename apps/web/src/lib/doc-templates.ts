/** Client helpers for the Document Studio (`/api/v1/doc-templates`). */

export type DocAlign = "left" | "center" | "right";
export type DocPageFormat = "A4" | "A5" | "LETTER";
export type DocFontChoice = "sans" | "serif";

export type DocPageSettings = {
  format: DocPageFormat;
  orientation: "portrait" | "landscape";
  marginTopMm: number;
  marginRightMm: number;
  marginBottomMm: number;
  marginLeftMm: number;
  accent: string;
  font: DocFontChoice;
  baseFontPt: number;
};

export type DocFieldItem = { label: string; value: string; mono?: boolean };

export type DocTableColumn = {
  key: string;
  label: string;
  align: DocAlign;
  widthPct?: number;
};

export type DocBlock =
  | {
      id: string;
      type: "heading";
      text: string;
      level: 1 | 2 | 3;
      align: DocAlign;
      color?: string;
    }
  | {
      id: string;
      type: "paragraph";
      html: string;
      align: DocAlign;
      bold?: boolean;
      italic?: boolean;
      underline?: boolean;
      size?: number;
      color?: string;
    }
  | { id: string; type: "divider" }
  | { id: string; type: "spacer"; heightMm: number }
  | {
      id: string;
      type: "fields";
      columns: 1 | 2 | 3;
      items: DocFieldItem[];
    }
  | {
      id: string;
      type: "table";
      source: "static" | "lines";
      columns: DocTableColumn[];
      rows: string[][];
      showHeader: boolean;
      striped?: boolean;
    }
  | {
      id: string;
      type: "signature";
      leftLabel: string;
      rightLabel: string;
      note?: string;
    };

export type DocLayout = { version: 1; page: DocPageSettings; blocks: DocBlock[] };

export type DocFieldDef = { key: string; label: string; sample: string };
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

export type DocTemplateView = {
  name: string;
  layoutJson: DocLayout;
  active: boolean;
  version: number;
  updatedAt: string | null;
  isDefault: boolean;
};

export type DocTemplateListItem = { meta: DocTypeMeta; template: DocTemplateView };
export type DocTemplateListResult = { domains: string[]; items: DocTemplateListItem[] };
export type DocTemplatePreview = { html: string; docType: string; label: string };

export const DOC_LAYOUT_MAX_BLOCKS = 120;
export const DOC_LAYOUT_MAX_ROWS = 200;
export const DOC_LAYOUT_MAX_COLUMNS = 12;

type ApiResult<T> =
  | { ok: true; data: T }
  | { ok: false; status: number; message: string };

async function api<T>(path: string, init?: RequestInit): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      credentials: "include",
      headers: { Accept: "application/json", ...(init?.headers ?? {}) },
      cache: "no-store",
      ...init,
    });
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: string | string[] };
      const message = Array.isArray(body.message)
        ? body.message.join(" ")
        : body.message;
      return { ok: false, status: res.status, message: message ?? `HTTP ${res.status}` };
    }
    return { ok: true, data: (await res.json()) as T };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export function fetchDocTemplates(): Promise<ApiResult<DocTemplateListResult>> {
  return api<DocTemplateListResult>("/api/v1/doc-templates");
}

export function fetchDocTemplate(docType: string): Promise<ApiResult<DocTemplateListItem>> {
  return api<DocTemplateListItem>(`/api/v1/doc-templates/${encodeURIComponent(docType)}`);
}

export function saveDocTemplate(
  docType: string,
  body: { layoutJson: DocLayout; name?: string; active?: boolean },
): Promise<ApiResult<DocTemplateListItem>> {
  return api<DocTemplateListItem>(`/api/v1/doc-templates/${encodeURIComponent(docType)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

export function resetDocTemplate(docType: string): Promise<ApiResult<DocTemplateListItem>> {
  return api<DocTemplateListItem>(`/api/v1/doc-templates/${encodeURIComponent(docType)}`, {
    method: "DELETE",
  });
}

export function previewDocTemplateHtml(
  docType: string,
  layoutJson: DocLayout,
): Promise<ApiResult<DocTemplatePreview>> {
  return api<DocTemplatePreview>(
    `/api/v1/doc-templates/${encodeURIComponent(docType)}/preview`,
    {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ layoutJson }),
    },
  );
}

export async function previewDocTemplatePdf(
  docType: string,
  layoutJson: DocLayout,
): Promise<{ ok: true; blob: Blob } | { ok: false; status: number; message: string }> {
  try {
    const res = await fetch(
      `/api/v1/doc-templates/${encodeURIComponent(docType)}/preview-pdf`,
      {
        method: "POST",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ layoutJson }),
      },
    );
    if (!res.ok) {
      const body = (await res.json().catch(() => ({}))) as { message?: string };
      return { ok: false, status: res.status, message: body.message ?? `HTTP ${res.status}` };
    }
    return { ok: true, blob: await res.blob() };
  } catch {
    return { ok: false, status: 0, message: "Réseau indisponible." };
  }
}

export const DOC_PAGE_SIZES: Record<DocPageFormat, { widthMm: number; heightMm: number }> = {
  A4: { widthMm: 210, heightMm: 297 },
  A5: { widthMm: 148, heightMm: 210 },
  LETTER: { widthMm: 216, heightMm: 279 },
};

export const BLOCK_TYPE_LABELS: Record<DocBlock["type"], string> = {
  heading: "Titre",
  paragraph: "Texte",
  divider: "Séparateur",
  spacer: "Espace",
  fields: "Champs",
  table: "Tableau",
  signature: "Signature",
};

export function newId(prefix = "b"): string {
  return `${prefix}-${Math.random().toString(36).slice(2, 9)}`;
}
