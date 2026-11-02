#!/usr/bin/env node
/**
 * Diagnostic scan: finds French-looking string literals that the JSX audit
 * cannot see (label maps, constant arrays, toast/error helpers) and checks
 * them against the IT catalog.
 *
 * Usage:
 *   node scripts/i18n-scan-strings.mjs             # report
 *   node scripts/i18n-scan-strings.mjs --json f    # report + JSON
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
const jsonOutIdx = args.indexOf("--json");
const jsonOut = jsonOutIdx >= 0 ? args[jsonOutIdx + 1] : null;

const DIRS = [
  path.join(ROOT, "apps", "web", "src"),
  path.join(ROOT, "apps", "authority-x", "src"),
  path.join(ROOT, "apps", "portal-pwa", "src"),
];

const FR_CHARS = /[éèàçùôîêâœëïü]/i;
const FR_SPECIFIC = /[çœêâîôûëïü]/i;
const IT_MARKERS =
  /\b(il|lo|gli|della|delle|degli|nel|nella|nelle|per|con|non|che|una|sono|dal|dai|dei|questo|questa|questi|queste|apre|apri|aprire|scheda|moduli|modulo|ordine|ordini|operativo|tipico|voce|dettagliata|centro|assistenza|salva|salvare|elimina|aggiungi|modifica|cerca|caricamento|errore|fattura|cliente|clienti|fornitore|magazzino|consegna|pagamento|impostazioni|utente|utenti|società|documenti|servizio|servizi|gestione|abilitare|disattivare|nessun|nessuna|senza|solo|tutti|tutte)\b/i;
const FR_STOPWORDS =
  /\b(le|la|les|un|une|des|du|de|et|ou|pour|avec|sans|sur|dans|par|au|aux|ce|cette|ces|aucun|aucune|pas|plus|tout|tous|toute|nouvelles?|ajouter|modifier|supprimer|enregistrer|annuler|fermer|ouvrir|rechercher|chargement|erreur|succ[èe]s|facture|commande|livraison|client|fournisseur|stock|paie|sauvegarde|param[èe]tres)\b/i;

const ENTITIES = {
  "&apos;": "'",
  "&#39;": "'",
  "&nbsp;": " ",
  "&amp;": "&",
  "&quot;": '"',
  "&lt;": "<",
  "&gt;": ">",
};

function normalizeText(value) {
  return value
    .replace(/&apos;|&#39;|&nbsp;|&amp;|&quot;|&lt;|&gt;/g, (m) => ENTITIES[m] ?? m)
    .replace(/[\u2018\u2019\u02bc]/g, "'")
    .replace(/\u00a0/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function loadTranslated() {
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
      if (
        ts.isVariableDeclaration(node) &&
        node.initializer &&
        ts.isObjectLiteralExpression(node.initializer)
      ) {
        const name = node.name.getText(source);
        const isIt = /_IT$|I18N_IT|IT\b/.test(name);
        const isFr = /_FR$/.test(name);
        for (const prop of node.initializer.properties) {
          if (!ts.isPropertyAssignment(prop)) continue;
          if (prop.name && ts.isStringLiteralLike(prop.name)) {
            if (isIt) translated.add(normalizeText(prop.name.text));
            if (isFr) frSources.add(normalizeText(prop.name.text));
          }
          if (isIt && ts.isStringLiteralLike(prop.initializer)) {
            translated.add(normalizeText(prop.initializer.text));
          }
        }
        if (name === "STATUS_I18N") {
          for (const prop of node.initializer.properties) {
            if (!ts.isPropertyAssignment(prop) || prop.name.getText(source) !== "fr") continue;
            if (ts.isObjectLiteralExpression(prop.initializer)) {
              for (const p of prop.initializer.properties) {
                if (ts.isPropertyAssignment(p) && ts.isStringLiteralLike(p.initializer)) {
                  frSources.add(normalizeText(p.initializer.text));
                }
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
    for (const [key, value] of Object.entries(
      JSON.parse(fs.readFileSync(path.join(dir, file), "utf8")),
    )) {
      translated.add(normalizeText(key));
      if (typeof value === "string") translated.add(normalizeText(value));
    }
  }
  return { translated, frSources };
}

function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === "node_modules" || entry.name === ".next") continue;
      walk(full, out);
    } else if (/\.(tsx|ts)$/.test(entry.name) && !/\.(spec|test)\./.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

function looksFrench(value) {
  if (IT_MARKERS.test(value) && !FR_SPECIFIC.test(value)) return false;
  return FR_CHARS.test(value) || FR_STOPWORDS.test(value);
}

function isNoise(text) {
  if (text.length < 3 || text.length > 160) return true;
  if (!/[a-zA-ZÀ-ÿ]/.test(text)) return true;
  if (/^(use client|use server|use strict)$/.test(text)) return true;
  if (/^[A-Z0-9_.-]+$/.test(text)) return true;
  if (/^(https?:|\/|\.\/|\.\.\/|@|#|--|var\(|rgb|hsl|linear-gradient)/.test(text)) return true;
  if (/[<>{};=]$/.test(text)) return true;
  if (/^[\d\s.,:%+\-/()]+$/.test(text)) return true;
  if (/\b(px|rem|rgba?|hsl|cubic-bezier|grid-template|flex|font-size)\b/.test(text)) return true;
  if (/^(fr|it|en)([-_]|$)/.test(text)) return true;
  if (/YYYY|DD\/MM|HH:mm|ss\b/.test(text)) return true;
  if (/^[a-z]{1,4}$/.test(text) && !FR_CHARS.test(text)) return true; // short lowercase tokens
  if (/^[a-z0-9-]+( [a-z0-9-]+)+$/.test(text)) return true; // css class lists
  return false;
}

function insideFrItPair(node) {
  const sides = new Set(["fr", "it"]);
  let p = node.parent;
  while (p) {
    if (
      ts.isPropertyAssignment(p) &&
      p.name &&
      ts.isIdentifier(p.name) &&
      sides.has(p.name.text)
    ) {
      const other = p.name.text === "fr" ? "it" : "fr";
      const obj = p.parent;
      if (
        obj &&
        ts.isObjectLiteralExpression(obj) &&
        obj.properties.some(
          (q) =>
            ts.isPropertyAssignment(q) &&
            q.name &&
            ts.isIdentifier(q.name) &&
            q.name.text === other,
        )
      ) {
        return true;
      }
    }
    p = p.parent;
  }
  return false;
}

const { translated, frSources } = loadTranslated();
const seen = new Map();

for (const dir of DIRS) {
  for (const file of walk(dir)) {
    const source = ts.createSourceFile(
      file,
      fs.readFileSync(file, "utf8"),
      ts.ScriptTarget.Latest,
      true,
      file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
    );
    const visit = (node) => {
      if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
        const parent = node.parent;
        // Skip import paths, object keys, enum members and JSX attrs already audited.
        if (parent && (ts.isImportDeclaration(parent) || ts.isExportDeclaration(parent))) return;
        if (parent && ts.isPropertyAssignment(parent) && parent.name === node) return;
        if (parent && ts.isJsxAttribute(parent)) return;
        if (parent && ts.isElementAccessExpression(parent)) return;

        const raw = normalizeText(node.text);
        if (insideFrItPair(node)) return;
        if (!looksFrench(raw) || isNoise(raw) || translated.has(raw) || frSources.has(raw)) return;

        const entry = seen.get(raw) ?? { text: raw, occurrences: 0, files: new Set() };
        entry.occurrences += 1;
        entry.files.add(path.relative(ROOT, file));
        seen.set(raw, entry);
      }
      ts.forEachChild(node, visit);
    };
    visit(source);
  }
}

const rows = [...seen.values()].sort(
  (a, b) => b.occurrences - a.occurrences || a.text.localeCompare(b.text),
);

console.log(`${rows.length} chaînes françaises hors catalogue (hors JSX déjà audité) :\n`);
for (const row of rows) {
  console.log(`  • ${row.text}`);
  console.log(`    ×${row.occurrences} · ${[...row.files].slice(0, 2).join(", ")}`);
}

if (jsonOut) {
  const target = path.resolve(ROOT, jsonOut);
  fs.writeFileSync(
    target,
    JSON.stringify(
      rows.map((r) => ({ text: r.text, occurrences: r.occurrences, files: [...r.files] })),
      null,
      2,
    ),
  );
  console.log(`\nJSON : ${target}`);
}
