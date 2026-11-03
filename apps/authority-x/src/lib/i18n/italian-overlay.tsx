import { useEffect } from "react";
import { IT_CATALOG } from "../../../../web/src/lib/i18n/catalog";
import { translatePattern } from "../../../../web/src/lib/i18n/patterns";
import type { XLocale } from "./locale";

const ATTRS = [
  "placeholder",
  "title",
  "aria-label",
  "aria-description",
  "alt",
] as const;

const SKIP_TAGS = new Set([
  "SCRIPT",
  "STYLE",
  "NOSCRIPT",
  "TEXTAREA",
  "CODE",
  "PRE",
  "KBD",
  "SAMP",
]);

const ENTITIES: Record<string, string> = {
  "&apos;": "'",
  "&#39;": "'",
  "&nbsp;": " ",
  "&amp;": "&",
  "&quot;": '"',
  "&lt;": "<",
  "&gt;": ">",
};

function normalize(value: string): string {
  return value
    .replace(/&apos;|&#39;|&nbsp;|&amp;|&quot;|&lt;|&gt;/g, (m) => ENTITIES[m] ?? m)
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const DICTIONARY = new Map(
  Object.entries(IT_CATALOG).map(([fr, it]) => [normalize(fr), it]),
);

function translatable(raw: string | null): string | null {
  if (!raw) return null;
  return DICTIONARY.get(normalize(raw)) ?? translatePattern(raw);
}

function skippable(el: Element | null): boolean {
  if (!el) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;
  return el.closest("[data-no-i18n], [contenteditable='true']") !== null;
}

/**
 * AUTHORITY X has no SSR: translating on mount cannot mismatch React.
 * Original French text is restored when the locale flips back.
 */
export function ItalianOverlay({ locale }: { locale: XLocale }) {
  useEffect(() => {
    if (locale !== "it" || typeof document === "undefined") return;

    const root = document.body;
    const textOriginals = new Map<Text, string>();
    const attrOriginals = new Map<Element, Map<string, string>>();
    const lastText = new WeakMap<Text, string>();
    const lastAttr = new WeakMap<Element, Map<string, string>>();
    const titleOriginal = document.title;

    const translateText = (node: Text) => {
      if (skippable(node.parentElement)) return;
      const raw = node.nodeValue ?? "";
      const previous = lastText.get(node);
      if (previous === raw) return;
      const it = translatable(raw);
      if (!it || it === raw) {
        if (previous !== undefined) textOriginals.set(node, raw);
        return;
      }
      textOriginals.set(node, raw);
      const lead = raw.match(/^\s*/)?.[0] ?? "";
      const trail = raw.match(/\s*$/)?.[0] ?? "";
      const next = `${lead}${it}${trail}`;
      lastText.set(node, next);
      node.nodeValue = next;
    };

    const translateAttributes = (el: Element) => {
      if (skippable(el)) return;
      for (const attr of ATTRS) {
        const raw = el.getAttribute(attr);
        if (!raw) continue;
        let written = lastAttr.get(el);
        if (written?.get(attr) === raw) continue;
        const it = translatable(raw);
        if (!it || it === raw) {
          if (written?.has(attr)) attrOriginals.get(el)?.set(attr, raw);
          continue;
        }
        let store = attrOriginals.get(el);
        if (!store) {
          store = new Map();
          attrOriginals.set(el, store);
        }
        store.set(attr, raw);
        if (!written) {
          written = new Map();
          lastAttr.set(el, written);
        }
        written.set(attr, it);
        el.setAttribute(attr, it);
      }
    };

    const walk = (node: Node) => {
      if (node.nodeType === Node.TEXT_NODE) {
        translateText(node as Text);
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) return;
      translateAttributes(node as Element);
      node.childNodes.forEach(walk);
    };

    walk(root);
    const titleIt = translatable(document.title);
    if (titleIt) document.title = titleIt;

    const observer = new MutationObserver((records) => {
      for (const record of records) {
        if (record.type === "characterData") {
          translateText(record.target as Text);
          continue;
        }
        if (record.type === "attributes") {
          translateAttributes(record.target as Element);
          continue;
        }
        record.addedNodes.forEach(walk);
      }
    });

    observer.observe(root, {
      subtree: true,
      childList: true,
      characterData: true,
      attributes: true,
      attributeFilter: [...ATTRS],
    });

    return () => {
      observer.disconnect();
      textOriginals.forEach((raw, node) => {
        if (node.isConnected) node.nodeValue = raw;
      });
      attrOriginals.forEach((store, el) => {
        if (!el.isConnected) return;
        store.forEach((raw, attr) => el.setAttribute(attr, raw));
      });
      document.title = titleOriginal;
    };
  }, [locale]);

  return null;
}
