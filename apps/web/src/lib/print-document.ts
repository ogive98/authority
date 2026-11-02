import { localizePrintDocument } from "@/lib/i18n/print";

export type PrintDocument = {
  title: string;
  lines?: string[];
  sections: {
    title?: string;
    lines?: string[];
    columns: { key: string; label: string; align?: "left" | "right" }[];
    rows: Array<Record<string, string | number | null | undefined>>;
    emptyMessage?: string;
  }[];
  orientation?: "portrait" | "landscape";
  lang?: string;
};

function escapeHtml(value: string | number | null | undefined): string {
  return String(value ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

export function buildPrintDocument(doc: PrintDocument): string {
  const landscape =
    doc.orientation === "landscape" ||
    (!doc.orientation && doc.sections.some((section) => section.columns.length > 6));
  const paragraphs = (lines: string[] = []) =>
    lines.map((line) => `<p>${escapeHtml(line)}</p>`).join("");
  const sections = doc.sections.map((section) => {
    const heading = section.title ? `<h2>${escapeHtml(section.title)}</h2>` : "";
    const table = section.rows.length
      ? `<table><thead><tr>${section.columns.map((column) =>
          `<th scope="col" class="${column.align === "right" ? "number" : ""}">${escapeHtml(column.label)}</th>`,
        ).join("")}</tr></thead><tbody>${section.rows.map((row) =>
          `<tr>${section.columns.map((column) =>
            `<td class="${column.align === "right" ? "number" : ""}">${escapeHtml(row[column.key])}</td>`,
          ).join("")}</tr>`,
        ).join("")}</tbody></table>`
      : `<p>${escapeHtml(section.emptyMessage ?? "—")}</p>`;
    return `<section>${heading}${paragraphs(section.lines)}${table}</section>`;
  }).join("");
  return `<!doctype html>
<html lang="${escapeHtml(doc.lang ?? "fr")}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>${escapeHtml(doc.title)}</title>
<style>
  @page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 12mm; }
  * { box-sizing: border-box; }
  html, body { margin: 0; padding: 0; color: #111; background: #fff; }
  body { font: 10pt/1.4 system-ui, sans-serif; }
  h1 { margin: 0 0 4mm; font-size: 17pt; }
  h2 { margin: 7mm 0 3mm; font-size: 12pt; break-after: avoid; }
  p { margin: 1mm 0; white-space: pre-wrap; overflow-wrap: anywhere; }
  table { width: 100%; border-collapse: collapse; table-layout: fixed; font-size: 9pt; margin: 3mm 0; }
  thead { display: table-header-group; }
  th, td { border: 0.25mm solid #aaa; padding: 2mm; text-align: left; vertical-align: top; white-space: pre-wrap; overflow-wrap: anywhere; }
  th { background: #eee; font-weight: 600; }
  tr { break-inside: avoid; }
  .number { text-align: right; font-variant-numeric: tabular-nums; }
</style>
</head><body><h1>${escapeHtml(doc.title)}</h1>${paragraphs(doc.lines)}${sections}</body></html>`;
}

export async function printDocument(doc: PrintDocument): Promise<void> {
  const localized = localizePrintDocument(doc);
  const frame = document.createElement("iframe");
  frame.title = localized.title;
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("sandbox", "allow-same-origin allow-modals");
  frame.tabIndex = -1;
  frame.style.cssText = "position:fixed;width:0;height:0;border:0;bottom:0;left:0";
  await new Promise<void>((resolve, reject) => {
    frame.onload = async () => {
      try {
        const target = frame.contentWindow!;
        await target.document.fonts.ready;
        target.addEventListener("afterprint", () => frame.remove(), { once: true });
        target.focus();
        target.print();
        resolve();
      } catch (error) {
        frame.remove();
        reject(error);
      }
    };
    frame.onerror = () => {
      frame.remove();
      reject(new Error("Impression indisponible."));
    };
    frame.srcdoc = buildPrintDocument(localized);
    document.body.appendChild(frame);
  });
}
