"use client";

import { useEffect } from "react";
import { IT_CATALOG } from "@/lib/i18n/catalog";
import { normalizeUiText } from "@/lib/i18n/normalize";
import { translatePattern } from "@/lib/i18n/patterns";
import { useLocaleStore } from "@/stores/locale-store";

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

const DICTIONARY = new Map(
  Object.entries(IT_CATALOG).map(([fr, it]) => [normalizeUiText(fr), it]),
);

const PATTERN_CACHE_MAX = 5_000;
const PATTERN_CACHE = new Map<string, string | null>();

function translatable(raw: string | null): string | null {
  if (!raw) return null;
  const key = normalizeUiText(raw);
  const exact = DICTIONARY.get(key);
  if (exact) return exact;
  if (PATTERN_CACHE.has(key)) return PATTERN_CACHE.get(key) ?? null;
  const it = translatePattern(raw);
  if (PATTERN_CACHE.size >= PATTERN_CACHE_MAX) PATTERN_CACHE.clear();
  PATTERN_CACHE.set(key, it);
  return it;
}

function skippable(el: Element | null): boolean {
  if (!el) return true;
  if (SKIP_TAGS.has(el.tagName)) return true;
  return el.closest("[data-no-i18n], [contenteditable='true']") !== null;
}

/**
 * Translates rendered chrome text without touching component code.
 * Originals are restored when the locale flips back to French.
 * Starts only once hydration is over, otherwise React would report
 * mismatches against the French server markup.
 */
export function ItalianOverlay() {
  const locale = useLocaleStore((s) => s.locale);

  useEffect(() => {
    if (locale !== "it" || typeof document === "undefined") return;

    let cleanup: (() => void) | undefined;
    let cancelled = false;
    let timer: number | undefined;

    const start = () => {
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

      cleanup = () => {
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
    };

    const begin = () => {
      if (cancelled) return;
      start();
    };

    const schedule = () => {
      // Dev hydration of Suspense route content (useSearchParams) can outlast
      // window.load by several hundred ms; translating earlier makes React
      // report a hydration mismatch on the French SSR text.
      timer = window.setTimeout(begin, 1000);
    };

    // A plain timeout, not rAF: background tabs never paint, so rAF would
    // leave the overlay dormant until the tab becomes visible.
    const afterLoad = () => {
      schedule();
    };

    if (document.readyState === "complete") afterLoad();
    else window.addEventListener("load", afterLoad, { once: true });

    return () => {
      cancelled = true;
      window.removeEventListener("load", afterLoad);
      if (timer !== undefined) window.clearTimeout(timer);
      cleanup?.();
    };
  }, [locale]);

  return null;
}
