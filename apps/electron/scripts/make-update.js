'use strict';

/**
 * Empaquette un installeur produit par electron-builder dans un fichier
 * .authupdate (voir src/updates-format.js).
 *
 *   npm run build:update -w electron
 *   npm run build:update -w electron -- --notes-file release-notes.md
 *   npm run build:update -w electron -- --version 1.0.1 --min-version 1.0.0
 */

const fs = require('fs');
const path = require('path');
const { writeUpdate, UpdateFormatError } = require('../src/updates-format');

function flag(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && index + 1 < process.argv.length ? process.argv[index + 1] : null;
}

function mb(bytes) {
  return `${(bytes / (1024 * 1024)).toFixed(1)} Mo`;
}

async function main() {
  const root = path.join(__dirname, '..');
  const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
  const version = flag('version') || pkg.version;
  const setupPath = path.resolve(
    flag('setup') || path.join(root, 'dist', `AUTHORITY-${version}-Setup.exe`),
  );
  if (!fs.existsSync(setupPath)) {
    console.error(`Installeur introuvable : ${setupPath}`);
    console.error('Lancez d’abord : npm run build:win -w electron');
    process.exit(1);
  }
  const outDir = path.resolve(flag('out') || path.join(root, 'dist', 'updates'));
  const outPath = path.join(outDir, `AUTHORITY-${version}.authupdate`);
  const notesFile = flag('notes-file');
  const notes = notesFile
    ? fs.readFileSync(path.resolve(notesFile), 'utf8')
    : flag('notes') || '';
  const minVersion = flag('min-version') || undefined;

  const result = await writeUpdate({
    setupPath,
    outPath,
    version,
    notes,
    minVersion,
  });

  console.log('Mise à jour AUTHORITY empaquetée.');
  console.log(`  version   : ${result.manifest.version}`);
  console.log(`  installeur: ${result.manifest.installer}`);
  console.log(`  fichier   : ${result.outPath}`);
  console.log(`  taille    : ${mb(result.size)}`);
  console.log(`  sha256    : ${result.sha256}`);
  if (minVersion) console.log(`  minimum   : ${minVersion}`);
}

main().catch((error) => {
  console.error(error instanceof UpdateFormatError ? error.message : error);
  process.exit(1);
});
