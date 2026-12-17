'use strict';

const assert = require('node:assert/strict');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const {
  FORMAT_VERSION,
  SIGNATURE_SIZE,
  TRAILER_SIZE,
  keyIdFor,
  parsePinnedKeys,
  validateUpdateFile,
  writeUpdate,
} = require('../src/updates-format');

const EXE_LEN = 1024 * 1024 + 64;

function makeKey() {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ed25519');
  return {
    id: keyIdFor(publicKey),
    publicKey: publicKey.export({ type: 'spki', format: 'der' }).toString('base64'),
    privatePem: privateKey.export({ type: 'pkcs8', format: 'pem' }),
  };
}

function pinned(keys) {
  return { keys: keys.map(({ id, publicKey }) => ({ id, publicKey })) };
}

function tempDir() {
  return fs.mkdtempSync(path.join(os.tmpdir(), 'authority-update-'));
}

function makeInstaller(dir, bodyByte = 0x90) {
  const buf = Buffer.alloc(EXE_LEN, bodyByte);
  buf.write('MZ', 0, 'ascii');
  const file = path.join(dir, 'AUTHORITY-1.1.0-Setup.exe');
  fs.writeFileSync(file, buf);
  return file;
}

async function buildValid(dir) {
  const key = makeKey();
  const setupPath = makeInstaller(dir);
  const outPath = path.join(dir, 'AUTHORITY-1.1.0.authupdate');
  const result = await writeUpdate({
    setupPath,
    outPath,
    version: '1.1.0',
    minVersion: '1.0.0',
    notes: 'Notes de test',
    releasedAt: '2026-12-17T10:00:00.000Z',
    signingKey: key.privatePem,
    pinnedKeys: pinned([key]),
  });
  return { key, setupPath, outPath, result };
}

test('conteneur signé accepté, manifeste v2 avec keyId', async () => {
  const dir = tempDir();
  const { key, outPath, result } = await buildValid(dir);
  assert.equal(result.manifest.formatVersion, FORMAT_VERSION);
  assert.equal(result.manifest.formatVersion, 2);
  assert.equal(result.manifest.signingKeyId, key.id);
  assert.equal(result.size, fs.statSync(outPath).size);
  const checked = await validateUpdateFile(outPath, {
    platform: 'win32',
    currentVersion: '1.0.0',
    pinnedKeys: pinned([key]),
  });
  assert.equal(checked.manifest.version, '1.1.0');
  assert.equal(checked.sameVersion, false);
  assert.equal(checked.sha256, result.sha256);
});

test('writeUpdate refuse une clé non épinglée ou absente', async () => {
  const dir = tempDir();
  const key = makeKey();
  const other = makeKey();
  const setupPath = makeInstaller(dir);
  const outPath = path.join(dir, 'AUTHORITY-1.1.0.authupdate');
  await assert.rejects(
    writeUpdate({
      setupPath,
      outPath,
      version: '1.1.0',
      notes: '',
      signingKey: key.privatePem,
      pinnedKeys: pinned([other]),
    }),
    (error) => error.code === 'signing-key',
  );
  await assert.rejects(
    writeUpdate({
      setupPath,
      outPath,
      version: '1.1.0',
      notes: '',
      pinnedKeys: pinned([key]),
    }),
    (error) => error.code === 'signing-key',
  );
});

test('manifeste altéré après signature refusé', async () => {
  const dir = tempDir();
  const { key, outPath } = await buildValid(dir);
  const buf = fs.readFileSync(outPath);
  const manifestStart = EXE_LEN;
  const manifestEnd = buf.length - SIGNATURE_SIZE - TRAILER_SIZE;
  const needle = Buffer.from('"version":"1.1.0"', 'utf8');
  const at = buf.subarray(manifestStart, manifestEnd).indexOf(needle);
  assert.ok(at >= 0, 'champ version présent dans le manifeste');
  const replacement = Buffer.from('"version":"1.1.1"', 'utf8');
  replacement.copy(buf, manifestStart + at);
  const tampered = path.join(dir, 'tampered.authupdate');
  fs.writeFileSync(tampered, buf);
  await assert.rejects(
    validateUpdateFile(tampered, {
      platform: 'win32',
      currentVersion: '1.0.0',
      pinnedKeys: pinned([key]),
    }),
    (error) => error.code === 'signature',
  );
});

test('manifeste signé par une autre clé (keyId usurpé) refusé', async () => {
  const dir = tempDir();
  const { key, outPath } = await buildValid(dir);
  const rogue = makeKey();
  const buf = fs.readFileSync(outPath);
  const manifestStart = EXE_LEN;
  const manifestEnd = buf.length - SIGNATURE_SIZE - TRAILER_SIZE;
  const at = buf.subarray(manifestStart, manifestEnd).indexOf(Buffer.from(key.id, 'utf8'));
  assert.ok(at >= 0, 'keyId présent dans le manifeste');
  Buffer.from(rogue.id, 'utf8').copy(buf, manifestStart + at);
  const forged = path.join(dir, 'forged.authupdate');
  fs.writeFileSync(forged, buf);
  await assert.rejects(
    validateUpdateFile(forged, {
      platform: 'win32',
      currentVersion: '1.0.0',
      pinnedKeys: pinned([rogue]),
    }),
    (error) => error.code === 'signature',
  );
});

test('clé de signature inconnue refusée', async () => {
  const dir = tempDir();
  const { key, outPath } = await buildValid(dir);
  const stranger = makeKey();
  await assert.rejects(
    validateUpdateFile(outPath, {
      platform: 'win32',
      currentVersion: '1.0.0',
      pinnedKeys: pinned([stranger]),
    }),
    (error) => error.code === 'signature',
  );
  await assert.rejects(
    validateUpdateFile(outPath, {
      platform: 'win32',
      currentVersion: '1.0.0',
      pinnedKeys: { keys: [] },
    }),
    (error) => error.code === 'signature',
  );
});

test('installeur altéré (manifeste intact) refusé par le SHA-256', async () => {
  const dir = tempDir();
  const { key, outPath } = await buildValid(dir);
  const buf = fs.readFileSync(outPath);
  buf[16] = 0xcc;
  const tampered = path.join(dir, 'installer-tampered.authupdate');
  fs.writeFileSync(tampered, buf);
  await assert.rejects(
    validateUpdateFile(tampered, {
      platform: 'win32',
      currentVersion: '1.0.0',
      pinnedKeys: pinned([key]),
    }),
    (error) => error.code === 'hash',
  );
});

test('ancien conteneur v1 non signé refusé', async () => {
  const dir = tempDir();
  const setupPath = makeInstaller(dir);
  const sha256 = crypto.createHash('sha256').update(fs.readFileSync(setupPath)).digest('hex');
  const manifest = Buffer.from(
    JSON.stringify({
      format: 'authority-update',
      formatVersion: 1,
      product: 'AUTHORITY',
      version: '1.1.0',
      releasedAt: '2026-12-17T10:00:00.000Z',
      installer: 'AUTHORITY-1.1.0-Setup.exe',
      sha256,
      notes: '',
    }),
    'utf8',
  );
  const trailer = Buffer.alloc(TRAILER_SIZE);
  trailer.write('AUTHUPD1', 0, 'ascii');
  trailer.writeBigUInt64LE(BigInt(EXE_LEN), 8);
  trailer.writeUInt32LE(manifest.length, 16);
  Buffer.from(sha256, 'hex').copy(trailer, 20);
  trailer.write('AUTHUPDF', TRAILER_SIZE - 8, 'ascii');
  const legacy = path.join(dir, 'legacy.authupdate');
  fs.writeFileSync(legacy, Buffer.concat([fs.readFileSync(setupPath), manifest, trailer]));
  await assert.rejects(
    validateUpdateFile(legacy, {
      platform: 'win32',
      currentVersion: '1.0.0',
      pinnedKeys: pinned([makeKey()]),
    }),
    (error) => error.code === 'unsigned',
  );
});

test('clé épinglée incohérente refusée au chargement', () => {
  const key = makeKey();
  const other = makeKey();
  assert.throws(
    () => parsePinnedKeys({ keys: [{ id: other.id, publicKey: key.publicKey }] }),
    (error) => error.code === 'signing-key',
  );
  assert.throws(
    () => parsePinnedKeys({ keys: [{ id: 'zz', publicKey: key.publicKey }] }),
    (error) => error.code === 'signing-key',
  );
  assert.equal(parsePinnedKeys(pinned([key])).get(key.id).asymmetricKeyType, 'ed25519');
});
