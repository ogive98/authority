'use strict';

/**
 * Génère la paire Ed25519 de signature des conteneurs .authupdate.
 *
 * La clé privée est écrite dans un fichier hors dépôt et n'est jamais
 * affichée ; seule la clé publique à épingler dans src/updates-keys.json
 * est imprimée.
 *
 *   node apps/electron/scripts/update-keygen.js
 *   node apps/electron/scripts/update-keygen.js --out <chemin-hors-depot>
 */

const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { keyIdFor, UpdateFormatError } = require('../src/updates-format');

function flag(name) {
  const index = process.argv.indexOf(`--${name}`);
  return index > -1 && index + 1 < process.argv.length ? process.argv[index + 1] : null;
}

async function main() {
  const repoRoot = path.resolve(__dirname, '..', '..', '..');
  const out = path.resolve(
    flag('out') || path.join(os.homedir(), '.authority-signing', 'authupdate-signing-key.pem'),
  );
  const relative = path.relative(repoRoot, out);
  if (relative && !relative.startsWith('..') && !path.isAbsolute(relative)) {
    throw new UpdateFormatError(
      'Refus : la clé privée ne doit jamais être écrite dans le dépôt.',
      'key-path',
    );
  }
  if (fs.existsSync(out) && !process.argv.includes('--force')) {
    throw new UpdateFormatError(
      `Une clé existe déjà ici : ${out} (utiliser --force pour la remplacer, ancienne clé irrécupérable).`,
      'key-exists',
    );
  }
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  const privatePem = privateKey.export({ type: 'pkcs8', format: 'pem' });
  const publicB64 = publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
  const keyId = keyIdFor(publicKey);

  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, privatePem, { encoding: 'utf8', mode: 0o600 });

  console.log('Paire de signature .authupdate générée (Ed25519).');
  console.log(`  clé privée : ${out}  (à sauvegarder hors dépôt, ne jamais partager)`);
  console.log(`  keyId      : ${keyId}`);
  console.log('');
  console.log('Entrée publique à épingler dans apps/electron/src/updates-keys.json :');
  console.log(
    JSON.stringify(
      {
        keys: [{ id: keyId, publicKey: publicB64, createdAt: new Date().toISOString().slice(0, 10) }],
      },
      null,
      2,
    ),
  );
  console.log('');
  console.log('Secret GitHub Actions à créer (nom AUTHUPDATE_SIGNING_KEY) : coller le CONTENU');
  console.log(`du fichier ${out}, sans le journaliser ni le coller dans le chat.`);
}

main().catch((error) => {
  console.error(error instanceof UpdateFormatError ? error.message : error);
  process.exit(1);
});
