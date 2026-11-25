'use strict';

/**
 * Format .authupdate — conteneur binaire unique :
 *
 *   [installeur][manifest.json][queue de 60 octets]
 *
 * Queue : "AUTHUPD1" | exeLen (uint64 LE) | manifestLen (uint32 LE)
 *         | sha256 installeur (32 octets) | "AUTHUPDF"
 *
 * Pas de zip : lecture en flux, empreinte SHA-256 sur les seuls octets de
 * l'installeur, aucune extraction d'archive à valider.
 */

const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const { Transform } = require('stream');
const { pipeline } = require('stream/promises');

const FORMAT = 'authority-update';
const FORMAT_VERSION = 1;
const PRODUCT = 'AUTHORITY';
const HEAD_MAGIC = Buffer.from('AUTHUPD1', 'ascii');
const TAIL_MAGIC = Buffer.from('AUTHUPDF', 'ascii');
const TRAILER_SIZE = HEAD_MAGIC.length + 8 + 4 + 32 + TAIL_MAGIC.length;
const MAX_MANIFEST_SIZE = 64 * 1024;
const MAX_NOTES_LENGTH = 4000;
const MIN_INSTALLER_SIZE = 1024 * 1024;

class UpdateFormatError extends Error {
  constructor(message, code = 'invalid') {
    super(message);
    this.name = 'UpdateFormatError';
    this.code = code;
  }
}

function parseVersion(value) {
  if (typeof value !== 'string') return null;
  const match = value.trim().match(/^(\d{1,5})\.(\d{1,5})\.(\d{1,5})(?:[-+][0-9A-Za-z.+-]{1,40})?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function compareVersions(a, b) {
  const pa = parseVersion(a);
  const pb = parseVersion(b);
  if (!pa || !pb) return null;
  for (const key of ['major', 'minor', 'patch']) {
    if (pa[key] !== pb[key]) return pa[key] < pb[key] ? -1 : 1;
  }
  return 0;
}

function installerExtensions(platform) {
  if (platform === 'win32') return ['.exe'];
  if (platform === 'darwin') return ['.dmg'];
  return ['.appimage'];
}

function sanitizeNotes(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').trim().slice(0, MAX_NOTES_LENGTH);
}

function isPlainInstallerName(name, platform) {
  if (typeof name !== 'string' || name.length === 0 || name.length > 120) return false;
  if (name !== path.basename(name)) return false;
  if (/[\\/:*?"<>|\r\n]/.test(name)) return false;
  const lower = name.toLowerCase();
  return installerExtensions(platform).some((ext) => lower.endsWith(ext));
}

function readTrailer(file) {
  const fd = fs.openSync(file, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    if (size < TRAILER_SIZE + MIN_INSTALLER_SIZE) {
      throw new UpdateFormatError('Ce fichier est trop petit pour être une mise à jour AUTHORITY.', 'size');
    }
    const trailer = Buffer.alloc(TRAILER_SIZE);
    fs.readSync(fd, trailer, 0, TRAILER_SIZE, size - TRAILER_SIZE);
    if (!trailer.subarray(0, HEAD_MAGIC.length).equals(HEAD_MAGIC)) {
      throw new UpdateFormatError('En-tête de mise à jour absent : ce fichier n’est pas un .authupdate AUTHORITY.', 'trailer');
    }
    if (!trailer.subarray(TRAILER_SIZE - TAIL_MAGIC.length).equals(TAIL_MAGIC)) {
      throw new UpdateFormatError('Fin de conteneur illisible : le fichier est incomplet ou altéré.', 'trailer');
    }
    const exeLen = Number(trailer.readBigUInt64LE(HEAD_MAGIC.length));
    const manifestLen = trailer.readUInt32LE(HEAD_MAGIC.length + 8);
    if (!Number.isSafeInteger(exeLen) || exeLen < MIN_INSTALLER_SIZE) {
      throw new UpdateFormatError('Taille d’installeur invalide dans le conteneur.', 'size');
    }
    if (manifestLen <= 0 || manifestLen > MAX_MANIFEST_SIZE) {
      throw new UpdateFormatError('Manifeste de mise à jour invalide.', 'manifest');
    }
    if (exeLen + manifestLen + TRAILER_SIZE !== size) {
      throw new UpdateFormatError('Conteneur incohérent : les tailles internes ne correspondent pas au fichier.', 'size');
    }
    return {
      size,
      exeLen,
      manifestLen,
      sha256: trailer.subarray(HEAD_MAGIC.length + 12, HEAD_MAGIC.length + 44),
    };
  } finally {
    fs.closeSync(fd);
  }
}

function validateManifest(raw, { platform, currentVersion }) {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new UpdateFormatError('Manifeste de mise à jour illisible.', 'manifest');
  }
  if (raw.format !== FORMAT || raw.formatVersion !== FORMAT_VERSION || raw.product !== PRODUCT) {
    throw new UpdateFormatError('Ce fichier n’est pas une mise à jour AUTHORITY compatible.', 'manifest');
  }
  const version = parseVersion(raw.version);
  if (!version) {
    throw new UpdateFormatError('Version de mise à jour invalide dans le manifeste.', 'version');
  }
  if (!parseVersion(currentVersion)) {
    throw new UpdateFormatError('Version installée illisible — mise à jour impossible.', 'version');
  }
  const cmp = compareVersions(raw.version, currentVersion);
  if (cmp < 0) {
    throw new UpdateFormatError(
      `Cette mise à jour (${raw.version}) est antérieure à la version installée (${currentVersion}). ` +
        'Retour arrière refusé : les migrations de données ne sont pas réversibles.',
      'downgrade',
    );
  }
  if (raw.minVersion != null) {
    if (!parseVersion(raw.minVersion)) {
      throw new UpdateFormatError('Version minimale invalide dans le manifeste.', 'version');
    }
    if (compareVersions(currentVersion, raw.minVersion) < 0) {
      throw new UpdateFormatError(
        `Cette mise à jour exige au moins AUTHORITY ${raw.minVersion} (poste actuel : ${currentVersion}).`,
        'min-version',
      );
    }
  }
  if (!isPlainInstallerName(raw.installer, platform)) {
    throw new UpdateFormatError('Nom d’installeur invalide dans le manifeste.', 'installer');
  }
  if (typeof raw.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(raw.sha256)) {
    throw new UpdateFormatError('Empreinte SHA-256 invalide dans le manifeste.', 'hash');
  }
  if (typeof raw.releasedAt !== 'string' || Number.isNaN(Date.parse(raw.releasedAt))) {
    throw new UpdateFormatError('Date de publication invalide dans le manifeste.', 'manifest');
  }
  return {
    sameVersion: cmp === 0,
    manifest: {
      format: FORMAT,
      formatVersion: FORMAT_VERSION,
      product: PRODUCT,
      version: raw.version.trim(),
      releasedAt: raw.releasedAt.trim().slice(0, 40),
      minVersion: raw.minVersion == null ? null : String(raw.minVersion).trim(),
      installer: raw.installer,
      sha256: raw.sha256.toLowerCase(),
      notes: sanitizeNotes(raw.notes),
    },
  };
}

function hashFileRange(file, endExclusive) {
  return new Promise((resolve, reject) => {
    const hash = crypto.createHash('sha256');
    const stream = fs.createReadStream(file, { start: 0, end: endExclusive - 1 });
    stream.on('data', (chunk) => hash.update(chunk));
    stream.on('error', reject);
    stream.on('end', () => resolve(hash.digest('hex')));
  });
}

async function validateUpdateFile(file, { platform, currentVersion }) {
  const stat = await fs.promises.stat(file).catch(() => null);
  if (!stat || !stat.isFile()) {
    throw new UpdateFormatError('Fichier de mise à jour introuvable.', 'missing');
  }
  const trailer = readTrailer(file);
  const fd = fs.openSync(file, 'r');
  try {
    const manifestBuf = Buffer.alloc(trailer.manifestLen);
    fs.readSync(fd, manifestBuf, 0, trailer.manifestLen, trailer.exeLen);
    let raw;
    try {
      raw = JSON.parse(manifestBuf.toString('utf8'));
    } catch (_) {
      throw new UpdateFormatError('Manifeste de mise à jour illisible.', 'manifest');
    }
    if (platform === 'win32') {
      const magic = Buffer.alloc(2);
      fs.readSync(fd, magic, 0, 2, 0);
      if (magic.toString('ascii') !== 'MZ') {
        throw new UpdateFormatError('L’installeur intégré n’est pas un exécutable Windows valide.', 'installer');
      }
    }
    const checked = validateManifest(raw, { platform, currentVersion });
    const digest = await hashFileRange(file, trailer.exeLen);
    if (digest !== trailer.sha256.toString('hex') || digest !== checked.manifest.sha256) {
      throw new UpdateFormatError(
        'Empreinte SHA-256 incorrecte : le fichier est corrompu ou a été modifié.',
        'hash',
      );
    }
    return {
      file,
      exeLen: trailer.exeLen,
      size: stat.size,
      sha256: digest,
      sameVersion: checked.sameVersion,
      manifest: checked.manifest,
    };
  } finally {
    fs.closeSync(fd);
  }
}

async function copyInstaller(file, dest, exeLen, expectedSha) {
  const hash = crypto.createHash('sha256');
  const tap = new Transform({
    transform(chunk, _encoding, callback) {
      hash.update(chunk);
      callback(null, chunk);
    },
  });
  try {
    await pipeline(
      fs.createReadStream(file, { start: 0, end: exeLen - 1 }),
      tap,
      fs.createWriteStream(dest),
    );
  } catch (error) {
    try { fs.unlinkSync(dest); } catch (_) {}
    throw error;
  }
  const got = hash.digest('hex');
  const size = (await fs.promises.stat(dest)).size;
  if (got !== expectedSha || size !== exeLen) {
    try { fs.unlinkSync(dest); } catch (_) {}
    throw new UpdateFormatError(
      'Le fichier a changé pendant la préparation. Sélectionnez-le à nouveau.',
      'copy',
    );
  }
  return dest;
}

async function writeUpdate({ setupPath, outPath, version, notes, minVersion, releasedAt }) {
  const stat = await fs.promises.stat(setupPath).catch(() => null);
  if (!stat || !stat.isFile() || stat.size < MIN_INSTALLER_SIZE) {
    throw new UpdateFormatError('Installeur introuvable ou trop petit.', 'installer');
  }
  if (!parseVersion(version)) {
    throw new UpdateFormatError(`Version de publication invalide : ${version}`, 'version');
  }
  if (minVersion && !parseVersion(minVersion)) {
    throw new UpdateFormatError(`Version minimale invalide : ${minVersion}`, 'version');
  }
  const installer = path.basename(setupPath);
  const platform = installer.toLowerCase().endsWith('.exe')
    ? 'win32'
    : installer.toLowerCase().endsWith('.dmg')
      ? 'darwin'
      : 'linux';
  if (!isPlainInstallerName(installer, platform)) {
    throw new UpdateFormatError(`Installeur non supporté : ${installer}`, 'installer');
  }

  const sha256 = await hashFileRange(setupPath, stat.size);
  const manifest = {
    format: FORMAT,
    formatVersion: FORMAT_VERSION,
    product: PRODUCT,
    version: String(version).trim(),
    releasedAt: releasedAt || new Date().toISOString(),
    ...(minVersion ? { minVersion: String(minVersion).trim() } : {}),
    installer,
    sha256,
    notes: sanitizeNotes(notes),
  };
  const manifestBuf = Buffer.from(JSON.stringify(manifest), 'utf8');
  if (manifestBuf.length > MAX_MANIFEST_SIZE) {
    throw new UpdateFormatError('Notes trop volumineuses pour le manifeste.', 'manifest');
  }
  const trailer = Buffer.alloc(TRAILER_SIZE);
  HEAD_MAGIC.copy(trailer, 0);
  trailer.writeBigUInt64LE(BigInt(stat.size), HEAD_MAGIC.length);
  trailer.writeUInt32LE(manifestBuf.length, HEAD_MAGIC.length + 8);
  Buffer.from(sha256, 'hex').copy(trailer, HEAD_MAGIC.length + 12);
  TAIL_MAGIC.copy(trailer, TRAILER_SIZE - TAIL_MAGIC.length);

  await fs.promises.mkdir(path.dirname(outPath), { recursive: true });
  await pipeline(fs.createReadStream(setupPath), fs.createWriteStream(outPath));
  await fs.promises.appendFile(outPath, Buffer.concat([manifestBuf, trailer]));

  const checked = await validateUpdateFile(outPath, {
    platform,
    currentVersion: version,
  });
  return {
    outPath,
    sha256,
    size: stat.size + manifestBuf.length + TRAILER_SIZE,
    manifest: checked.manifest,
  };
}

module.exports = {
  FORMAT,
  FORMAT_VERSION,
  PRODUCT,
  TRAILER_SIZE,
  UpdateFormatError,
  parseVersion,
  compareVersions,
  validateManifest,
  validateUpdateFile,
  copyInstaller,
  writeUpdate,
};
