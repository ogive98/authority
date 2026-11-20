import { normalizeUiText } from "./normalize";
import { IT_CATALOG } from "./catalog";
import RAW_PATTERNS from "./it-patterns.json";

const PLACEHOLDER = "{x}";

const INLINE_CATALOG = new Map(
  Object.entries(IT_CATALOG).map(([fr, it]) => [normalizeUiText(fr), it]),
);

type CompiledPattern = {
  regex: RegExp;
  parts: string[];
  weight: number;
};

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/**
 * Templates with dynamic values cannot be matched exactly, so they are
 * compiled into anchored regexes. Heavier (more literal) templates win
 * over generic ones such as "{x} pièces".
 */
const PATTERNS: CompiledPattern[] = Object.entries(
  RAW_PATTERNS as Record<string, string>,
)
  .map(([fr, it]) => {
    const segments = fr.split(PLACEHOLDER).map(escapeRegExp);
    return {
      regex: new RegExp(`^${segments.join("([\\s\\S]*?)")}$`),
      parts: it.split(PLACEHOLDER),
      weight: fr.replace(/\{x\}/g, "").length,
    };
  })
  .sort((a, b) => b.weight - a.weight);

/** Exact catalog hit for an interpolated fragment (no nested patterns). */
function localizeSegment(value: string): string {
  return INLINE_CATALOG.get(normalizeUiText(value)) ?? value;
}

/** Translates a French dynamic string, keeping interpolated values as-is. */
export function translatePattern(raw: string): string | null {
  const value = normalizeUiText(raw);
  if (!value) return null;
  for (const { regex, parts } of PATTERNS) {
    const match = regex.exec(value);
    if (!match) continue;
    let out = parts[0];
    for (let index = 1; index < parts.length; index += 1) {
      out += localizeSegment(match[index] ?? "") + parts[index];
    }
    return out;
  }
  return null;
}
