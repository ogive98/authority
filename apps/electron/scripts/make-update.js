'use strict';

/**
 * Empaquette un installeur produit par electron-builder dans un fichier
 * .authupdate signé (voir src/updates-format.js).
 *
 *   npm run build:update -w electron -- --notes-file release-notes.md
 *   npm run build:update -w electron -- --version 1.0.1 --min-version 1.0.0
 *
 * Clé de signature (Ed25519, hors dépôt), par ordre de priorité :
 *   --signing-key-file <chemin> | AUTHUPDATE_SIGNING_KEY_FILE | AUTHUPDATE_SIGNING_KEY (PEM)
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

function loadSigningKey() {
  const keyFile = flag('signing-key-file') || process.env.AUTHUPDATE_SIGNING_KEY_FILE;
  if (keyFile) {
    const resolved = path.resolve(keyFile);
    if (!fs.existsSync(resolved)) {
      throw new UpdateFormatError(`Fichier de clé de signature introuvable : ${resolved}`, 'signing-key');
    }
    return fs.readFileSync(resolved, 'utf8');
  }
  const inline = process.env.AUTHUPDATE_SIGNING_KEY;
  if (inline && inline.trim()) return inline;
  throw new UpdateFormatError(
    'Clé de signature requise : --signing-key-file <chemin>, AUTHUPDATE_SIGNING_KEY_FILE ou AUTHUPDATE_SIGNING_KEY.',
    'signing-key',
  );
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
  const signingKey = loadSigningKey();

  const result = await writeUpdate({
    setupPath,
    outPath,
    version,
    notes,
    minVersion,
    signingKey,
  });

  console.log('Mise à jour AUTHORITY empaquetée et signée.');
  console.log(`  version   : ${result.manifest.version}`);
  console.log(`  installeur: ${result.manifest.installer}`);
  console.log(`  fichier   : ${result.outPath}`);
  console.log(`  taille    : ${mb(result.size)}`);
  console.log(`  sha256    : ${result.sha256}`);
  console.log(`  signature : Ed25519 (clé ${result.manifest.signingKeyId})`);
  if (minVersion) console.log(`  minimum   : ${minVersion}`);
}

main().catch((error) => {
  console.error(error instanceof UpdateFormatError ? error.message : error);
  process.exit(1);
});
