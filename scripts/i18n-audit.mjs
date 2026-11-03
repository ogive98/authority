#!/usr/bin/env node
/**
 * i18n audit — extracts user-visible strings from the React apps and reports
 * how many lack an Italian translation in the web catalogs.
 *
 * Usage:
 *   node scripts/i18n-audit.mjs                 # report only
 *   node scripts/i18n-audit.mjs --strict        # exit 1 when gaps remain
 *   node scripts/i18n-audit.mjs --json out.json
 */
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(ROOT, "apps", "web", "package.json"));

let ts;
try {
  ts = require("typescript");
} catch {
  ts = require(path.join(ROOT, "node_modules", "typescript"));
}

const args = process.argv.slice(2);
const strict = args.includes("--strict");
const jsonOutIdx = args.indexOf("--json");
const jsonOut = jsonOutIdx >= 0 ? args[jsonOutIdx + 1] : null;

const APPS = [
  { key: "web", dir: path.join(ROOT, "apps", "web", "src"), catalog: true },
  { key: "authority-x", dir: path.join(ROOT, "apps", "authority-x", "src"), catalog: false },
  { key: "portal-pwa", dir: path.join(ROOT, "apps", "portal-pwa", "src"), catalog: false },
];

const UI_ATTRS = new Set([
  "placeholder",
  "title",
  "label",
  "alt",
  "aria-label",
  "aria-description",
  "ariaLabel",
  "description",
  "hint",
  "tooltip",
  "emptyText",
  "emptyLabel",
  "confirmLabel",
  "cancelLabel",
  "submitLabel",
  "header",
  "subtitle",
]);

const FR_STOPWORDS =
  /\b(le|la|les|un|une|des|du|de|et|ou|pour|avec|sans|sur|dans|par|au|aux|ce|cette|ces|aucun|aucune|pas|plus|tout|tous|toute|nouvelles?|ajouter|modifier|supprimer|enregistrer|annuler|fermer|ouvrir|rechercher|chargement|erreur|succ[èe]s|facture|commande|livraison|client|fournisseur|stock|paie|sauvegarde|param[èe]tres)\b/i;
const FR_CHARS = /[éèàçùôîêâœëïü]/i;

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      walk(full, out);
    } else if (/\.(tsx|ts|jsx|js)$/.test(entry.name) && !/\.(spec|test)\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

const ENTITIES = {
  "&apos;": "'",
  "&#39;": "'",
  "&nbsp;": " ",
  "&amp;": "&",
  "&quot;": '"',
  "&lt;": "<",
  "&gt;": ">",
};

/** Same normalization as the runtime overlay (entities, apostrophes, spaces). */
function normalizeText(value) {
  return value
    .replace(/&apos;|&#39;|&nbsp;|&amp;|&quot;|&lt;|&gt;/g, (m) => ENTITIES[m] ?? m)
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

/** Reads the FR→IT maps from apps/web/src/lib/i18n via the TS AST. */
function loadCatalog() {
  const dir = path.join(ROOT, "apps", "web", "src", "lib", "i18n");
  const translated = new Set();
  const frSources = new Set();

  if (!fs.existsSync(dir)) return { translated, frSources };

  for (const file of fs.readdirSync(dir)) {
    if (!file.endsWith(".ts")) continue;
    const source = ts.createSourceFile(
      path.join(dir, file),
      fs.readFileSync(path.join(dir, file), "utf8"),
      ts.ScriptTarget.Latest,
      true,
      ts.ScriptKind.TS,
    );

    const visit = (node) => {
      if (ts.isVariableDeclaration(node) && node.initializer && ts.isObjectLiteralExpression(node.initializer)) {
        const name = node.name.getText(source);
        const isIt = /_IT$|I18N_IT|\.\.\./.test(name) || /IT\b/.test(name);
        const isFr = /_FR$/.test(name);
        for (const prop of node.initializer.properties) {
          if (!ts.isPropertyAssignment(prop)) continue;
          const key = prop.name && ts.isStringLiteralLike(prop.name) ? prop.name.text : null;
          if (key && isIt) translated.add(normalizeText(key));
          if (key && isFr) frSources.add(normalizeText(key));
        }
        if (name === "STATUS_I18N") {
          for (const prop of node.initializer.properties) {
            if (!ts.isPropertyAssignment(prop) || prop.name.getText(source) !== "fr") continue;
            if (ts.isObjectLiteralExpression(prop.initializer)) {
              for (const p of prop.initializer.properties) {
                if (ts.isPropertyAssignment(p)) frSources.add(normalizeText(p.initializer.text ?? ""));
              }
            }
          }
        }
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
  for (const file of fs.readdirSync(dir)) {
    if (!/^it-.*\.json$/.test(file)) continue;
    for (const key of Object.keys(JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")))) {
      translated.add(normalizeText(key));
    }
  }

  // Dynamic templates live in it-patterns.json as FR keys with {x} placeholders.
  const patternsFile = path.join(dir, "it-patterns.json");
  if (fs.existsSync(patternsFile)) {
    for (const key of Object.keys(JSON.parse(fs.readFileSync(patternsFile, "utf8")))) {
      translated.add(normalizeText(key));
    }
  }

  return { translated, frSources };
}

function looksFrench(value) {
  return FR_CHARS.test(value) || FR_STOPWORDS.test(value);
}

function collectStrings(file) {
  const source = ts.createSourceFile(
    file,
    fs.readFileSync(file, "utf8"),
    ts.ScriptTarget.Latest,
    true,
    file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );
  const found = [];

  const push = (value) => {
    const text = normalizeText(value);
    if (text.length < 2) return;
    if (!/[a-zA-ZÀ-ÿ]/.test(text)) return;
    if (/^[a-z0-9_.:/@#-]+$/.test(text)) return;
    if (/^[A-Z0-9_.-]+$/.test(text)) return;
    if (text.startsWith("http") || text.startsWith("/api") || text.includes("${")) return;
    found.push(text);
  };

  const visit = (node) => {
    if (ts.isTemplateExpression(node)) {
      // Dynamic strings are translated by it-patterns.json: `${expr}` becomes {x}.
      let shape = node.head.text;
      for (const span of node.templateSpans) shape += "{x}" + span.literal.text;
      if (/<[a-zA-Z!/]/.test(shape) && shape.includes(">")) {
        // Print HTML is localized text-node by text-node at runtime.
        const stripped = shape
          .replace(/<style[\s\S]*?<\/style>/gi, " ")
          .replace(/<script[\s\S]*?<\/script>/gi, " ");
        for (const match of stripped.matchAll(/>([^<>]+)</g)) push(match[1]);
      } else if (!/^[a-z0-9_.{}-]+$/.test(shape)) {
        // Slug/filename templates are not user-visible text.
        push(shape);
      }
    } else if (ts.isJsxText(node)) {
      push(node.getText(source));
    } else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      const parent = node.parent;
      if (ts.isJsxAttribute(parent) && parent.name && UI_ATTRS.has(parent.name.getText(source))) {
        push(node.text);
      } else if (ts.isBindingElement(parent) && parent.initializer === node) {
        push(node.text);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(source);
  return found;
}

const { translated, frSources } = loadCatalog();
const report = { generatedAt: new Date().toISOString(), apps: {} };
let totalMissing = 0;

for (const app of APPS) {
  const files = walk(app.dir);
  const seen = new Map();
  for (const file of files) {
    for (const text of collectStrings(file)) {
      if (!looksFrench(text)) continue;
      if (translated.has(text) || frSources.has(text)) continue;
      const key = text;
      if (!seen.has(key)) {
        seen.set(key, {
          text,
          occurrences: 0,
          files: new Set(),
        });
      }
      const entry = seen.get(key);
      entry.occurrences += 1;
      entry.files.add(path.relative(ROOT, file));
    }
  }
  const missing = [...seen.values()].sort((a, b) => b.occurrences - a.occurrences);
  totalMissing += missing.length;
  report.apps[app.key] = {
    files: files.length,
    missing: missing.length,
    sample: missing.slice(0, 25).map((m) => ({
      text: m.text,
      occurrences: m.occurrences,
      file: [...m.files][0],
    })),
    all: missing.map((m) => ({ text: m.text, occurrences: m.occurrences, files: [...m.files] })),
  };
  console.log(
    `\n${app.key.padEnd(12)} ${files.length} fichiers · ${missing.length} chaînes sans traduction IT`,
  );
  for (const m of missing.slice(0, 12)) {
    console.log(`  • ${m.text.slice(0, 90)}${m.text.length > 90 ? "…" : ""}`);
  }
  if (missing.length > 12) console.log(`  … et ${missing.length - 12} autres`);
}

if (jsonOut) {
  const target = path.resolve(ROOT, jsonOut);
  fs.writeFileSync(target, JSON.stringify(report, null, 2));
  console.log(`\nRapport écrit : ${target}`);
}

console.log(`\nTotal : ${totalMissing} chaînes visibles sans traduction italienne.`);
if (strict && totalMissing > 0) {
  console.error("\nGarde-fou i18n : échec (--strict).");
  process.exit(1);
}
