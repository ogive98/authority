const ENTITIES: Record<string, string> = {
  "&apos;": "'",
  "&#39;": "'",
  "&nbsp;": " ",
  "&amp;": "&",
  "&quot;": '"',
  "&lt;": "<",
  "&gt;": ">",
};

/** Aligns JSX source text, DOM text nodes and catalog keys on one form. */
export function normalizeUiText(value: string): string {
  return value
    .replace(/&apos;|&#39;|&nbsp;|&amp;|&quot;|&lt;|&gt;/g, (m) => ENTITIES[m] ?? m)
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
