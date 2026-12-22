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

const HYDRATION_GRACE_MS = 12_000;
const RETRY_MS = 250;

type FiberLike = {
  alternate: FiberLike | null;
  child: FiberLike | null;
  sibling: FiberLike | null;
  return: FiberLike | null;
  stateNode: { current?: FiberLike | null } | null;
};

const MAX_FIBER_DEPTH = 600;

function fiberOf(el: Element): FiberLike | null {
  for (const name of Object.getOwnPropertyNames(el)) {
    if (name.startsWith("__reactFiber$")) {
      return (el as unknown as Record<string, FiberLike | null>)[name] ?? null;
    }
  }
  return null;
}

/**
 * React attaches `__reactFiber$…` while it renders the hydration pass, before
 * the text of that node has been compared to the DOM. A node is safe to edit
 * only once its fiber is reachable from the committed root
 * (`fiberRoot.current`): walking up to the HostRoot and checking equality
 * would also accept fibers left behind by an aborted/suspended hydration
 * attempt, whose HostRoot later becomes `root.current` at the next generation.
 */
function isCommitted(el: Element | null, cache: WeakSet<Element>): boolean {
  if (!el) return false;
  if (cache.has(el)) return true;
  const fiber = fiberOf(el);
  if (!fiber) return false;

  const chain: FiberLike[] = [];
  let top: FiberLike | null = fiber;
  let depth = 0;
  while (top) {
    chain.push(top);
    if (!top.return || depth++ >= MAX_FIBER_DEPTH) break;
    top = top.return;
  }
  if (!top || top.return) return false;
  const current = top.stateNode?.current;
  if (!current) return false;

  let parent: FiberLike | null = current;
  for (let i = chain.length - 2; i >= 0 && parent; i--) {
    const target = chain[i];
    let child: FiberLike | null = parent.child;
    let found: FiberLike | null = null;
    while (child) {
      if (child === target || child.alternate === target) {
        found = child;
        break;
      }
      child = child.sibling;
    }
    if (!found) return false;
    parent = found;
  }
  cache.add(el);
  return true;
}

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
      const hydrated = new WeakSet<Element>();
      const pendingText = new Set<Text>();
      const pendingAttr = new Set<Element>();
      const startedAt = Date.now();
      const titleOriginal = document.title;
      let titleDone = false;

      const win = window as Window & { __authorityI18nSettled?: boolean };
      win.__authorityI18nSettled = false;

      const ready = (el: Element | null) =>
        Date.now() - startedAt >= HYDRATION_GRACE_MS ||
        isCommitted(el, hydrated);

      const translateText = (node: Text) => {
        const parent = node.parentElement;
        if (skippable(parent)) return;
        const raw = node.nodeValue ?? "";
        const previous = lastText.get(node);
        if (previous === raw) return;
        const it = translatable(raw);
        if (!it || it === raw) {
          if (previous !== undefined) textOriginals.set(node, raw);
          return;
        }
        if (!ready(parent)) {
          pendingText.add(node);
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
        let deferred = false;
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
          if (!ready(el)) {
            deferred = true;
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
        if (deferred) pendingAttr.add(el);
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

      const flushTitle = () => {
        if (titleDone) return;
        if (!ready(document.querySelector("title"))) return;
        const titleIt = translatable(document.title);
        if (titleIt) document.title = titleIt;
        titleDone = true;
      };

      const flush = () => {
        for (const node of [...pendingText]) {
          pendingText.delete(node);
          if (!node.isConnected) continue;
          translateText(node);
        }
        for (const el of [...pendingAttr]) {
          pendingAttr.delete(el);
          if (!el.isConnected) continue;
          translateAttributes(el);
        }
        flushTitle();
        if (pendingText.size === 0 && pendingAttr.size === 0 && titleDone) {
          win.__authorityI18nSettled = true;
        }
      };

      walk(root);
      flush();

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

      const retry = window.setInterval(flush, RETRY_MS);

      cleanup = () => {
        observer.disconnect();
        window.clearInterval(retry);
        // Only undo what the overlay itself wrote: if React already replaced
        // the text (locale flip, fresh render), restoring the stale original
        // would overwrite live UI text with the wrong language.
        textOriginals.forEach((raw, node) => {
          if (!node.isConnected) return;
          if (node.nodeValue !== lastText.get(node)) return;
          node.nodeValue = raw;
        });
        attrOriginals.forEach((store, el) => {
          if (!el.isConnected) return;
          const written = lastAttr.get(el);
          store.forEach((raw, attr) => {
            if (el.getAttribute(attr) !== written?.get(attr)) return;
            el.setAttribute(attr, raw);
          });
        });
        if (titleDone) document.title = titleOriginal;
        win.__authorityI18nSettled = true;
      };
    };

    const begin = () => {
      if (cancelled) return;
      start();
    };

    const schedule = () => {
      // The overlay only touches committed React trees (isCommitted), so it
      // can start as soon as the page has loaded without racing hydration.
      timer = window.setTimeout(begin, 300);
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
