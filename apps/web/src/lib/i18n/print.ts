import type { PrintDocument } from "@/lib/print-document";
import { useLocaleStore } from "@/stores/locale-store";
import { IT_CATALOG } from "./catalog";
import { normalizeUiText } from "./normalize";
import { translatePattern } from "./patterns";

const DICTIONARY = new Map(
  Object.entries(IT_CATALOG).map(([fr, it]) => [normalizeUiText(fr), it]),
);

/** Print windows bypass the DOM overlay, so documents are translated here. */
export function localizePrintValue(value: string): string {
  if (useLocaleStore.getState().locale !== "it") return value;
  const direct = DICTIONARY.get(normalizeUiText(value));
  if (direct) return direct;
  return translatePattern(value) ?? value;
}

export function localizePrintDocument(doc: PrintDocument): PrintDocument {
  return {
    ...doc,
    lang: useLocaleStore.getState().locale,
    title: localizePrintValue(doc.title),
    lines: doc.lines?.map(localizePrintValue),
    sections: doc.sections.map((section) => ({
      ...section,
      title: section.title ? localizePrintValue(section.title) : section.title,
      lines: section.lines?.map(localizePrintValue),
      columns: section.columns.map((column) => ({
        ...column,
        label: localizePrintValue(column.label),
      })),
      emptyMessage: section.emptyMessage
        ? localizePrintValue(section.emptyMessage)
        : section.emptyMessage,
    })),
  };
}

/** Translates the text nodes of a raw print HTML sheet. */
export function localizePrintHtml(html: string): string {
  if (useLocaleStore.getState().locale !== "it") return html;
  return html
    .replace('<html lang="fr"', '<html lang="it"')
    .replace(/>([^<>]+)</g, (match, text: string) => {
      const translated = localizePrintValue(text);
      return translated === text ? match : `>${translated}<`;
    });
}
