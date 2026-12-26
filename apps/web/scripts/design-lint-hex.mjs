/**
 * D294 / Constitution design lint — no raw hex in product chrome.
 *
 * Périmètre HEX (UI-D-059, étape 8) : `components/a`, `components/shell`,
 * `src/app`, `src/lib`. Le chrome doit passer par les tokens (`text-a-*`,
 * `bg-a-*`, `var(--a-*)`, `var(--token)`).
 *
 * Exemptions documentées (hex légitime hors chrome) :
 *  - sources de tokens : `src/app/globals.css`, `src/app/constitution.css`,
 *    `src/app/constitution-pilot.css` (définitions de primitives/rôles) ;
 *  - `themeColor:` (métadonnée viewport, teinte l'UI du navigateur, pas le chrome) ;
 *  - fixtures de contraste `src/lib/a11y.ts`, `src/lib/a11y.selftest.ts` ;
 *  - stylesheet d'impression `src/lib/print-document.ts` ;
 *  - aperçu d'étiquettes thermiques `src/app/(shell)/labels/label-editor.tsx` ;
 *  - texte de documentation `src/lib/tips-catalog.ts`.
 * Les entités HTML (`&#123;`…) ne sont pas des couleurs : retirées avant test.
 *
 * Le contrôle des noms de tokens interdits (Soft Glass / multi-accent) reste
 * limité au chrome `a` + `shell` (les pages legacy hors Constitution gardent
 * leurs classes `.a-glass*` tant qu'elles ne sont pas migrées — dette UI-D-059).
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(__dirname, "..");

const HEX_ROOTS = [
  "src/components/a",
  "src/components/shell",
  "src/app",
  "src/lib",
];
const CHROME_ROOTS = ["src/components/a", "src/components/shell"];

// Fichiers dont le hex est légitime (hors chrome produit), avec justification.
const EXEMPT_HEX_FILES = new Map([
  ["src/app/globals.css", "source de tokens --a-* / primitives (hex autorisé)"],
  ["src/app/constitution.css", "tokens Constitution générés (hex autorisé)"],
  ["src/app/constitution-pilot.css", "pont pilote (var() ; exempt par cohérence)"],
  ["src/lib/a11y.ts", "fixtures de contraste (paires fg/bg littérales)"],
  ["src/lib/a11y.selftest.ts", "auto-test de contraste (couleurs littérales)"],
  ["src/lib/print-document.ts", "stylesheet d'impression (noir/blanc papier)"],
  ["src/lib/tips-catalog.ts", "texte de documentation (cite des hex)"],
  ["src/app/(shell)/labels/label-editor.tsx", "aperçu étiquette thermique (noir/blanc)"],
]);

const HEX = /#[0-9a-fA-F]{3,8}\b/g;
const HTML_ENTITY = /&#x?[0-9a-fA-F]+;/g;
const THEME_COLOR = /\bthemeColor\s*:/;
const FORBIDDEN_TOKEN_USE =
  /(?:text|bg|border|ring|from|to|via)-a-(?:violet|sky|orange|spectre|glass)(?:-|\b)/g;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) walk(full, out);
    else if (/\.(ts|tsx|css)$/.test(entry.name)) out.push(full);
  }
  return out;
}

const hits = [];
const seen = new Set();
for (const root of HEX_ROOTS) {
  for (const file of walk(path.join(webRoot, root))) {
    const rel = path.relative(webRoot, file).replace(/\\/g, "/");
    if (EXEMPT_HEX_FILES.has(rel)) continue;
    const text = fs.readFileSync(file, "utf8");
    const lines = text.split(/\r?\n/);
    lines.forEach((raw, i) => {
      const line = raw.replace(HTML_ENTITY, "");
      if (THEME_COLOR.test(line)) return;
      HEX.lastIndex = 0;
      if (HEX.test(line)) {
        HEX.lastIndex = 0;
        for (const m of line.match(HEX) ?? []) {
          hits.push({
            file: rel,
            line: i + 1,
            match: m,
            reason: "raw hex — use text-a-* / bg-a-* / var(--a-*) / var(--token)",
            snippet: raw.trim().slice(0, 120),
          });
        }
      }
      HEX.lastIndex = 0;
    });
  }
}

for (const root of CHROME_ROOTS) {
  for (const file of walk(path.join(webRoot, root))) {
    if (seen.has(file)) continue;
    seen.add(file);
    const rel = path.relative(webRoot, file).replace(/\\/g, "/");
    const text = fs.readFileSync(file, "utf8");
    const lines = text.split(/\r?\n/);
    lines.forEach((line, i) => {
      FORBIDDEN_TOKEN_USE.lastIndex = 0;
      if (FORBIDDEN_TOKEN_USE.test(line)) {
        FORBIDDEN_TOKEN_USE.lastIndex = 0;
        for (const m of line.match(FORBIDDEN_TOKEN_USE) ?? []) {
          hits.push({
            file: rel,
            line: i + 1,
            match: m,
            reason:
              "D294 forbidden chrome accent/material — use text-a-accent / surfaces",
            snippet: line.trim().slice(0, 120),
          });
        }
      }
      FORBIDDEN_TOKEN_USE.lastIndex = 0;
    });
  }
}

if (hits.length) {
  console.error("design-lint-hex: FAIL — chrome violations:\n");
  for (const h of hits) {
    console.error(
      `  ${h.file}:${h.line}  ${h.match}  ·  ${h.reason}  ·  ${h.snippet}`,
    );
  }
  console.error(`\n${hits.length} hit(s).`);
  process.exit(1);
}

console.log(
  "design-lint-hex: OK — no raw hex in chrome (a+shell+app+lib, exemptions documentées) / forbidden tokens (a+shell)",
);