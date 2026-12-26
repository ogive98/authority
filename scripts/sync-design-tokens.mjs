// Synchronise apps/web/src/app/constitution.css depuis design/tokens.css (UI-D-051).
// Usage : node scripts/sync-design-tokens.mjs [--check]
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const src = join(root, "design", "tokens.css");
const dst = join(root, "apps", "web", "src", "app", "constitution.css");
const header =
  "/* GÉNÉRÉ depuis design/tokens.css (UI-D-051) — ne pas éditer. Lancer : node scripts/sync-design-tokens.mjs */\n";
const expected = header + readFileSync(src, "utf8").replace(/\r\n/g, "\n");

let current = "";
try {
  current = readFileSync(dst, "utf8").replace(/\r\n/g, "\n");
} catch {
  current = "";
}

if (process.argv.includes("--check")) {
  if (current !== expected) {
    console.error(
      "constitution.css désynchronisé — lancer : node scripts/sync-design-tokens.mjs",
    );
    process.exit(1);
  }
  console.log("tokens synchronisés");
} else {
  mkdirSync(dirname(dst), { recursive: true });
  writeFileSync(dst, expected, "utf8");
  console.log("écrit", dst);
}
