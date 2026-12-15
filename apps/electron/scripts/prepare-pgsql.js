'use strict';

/**
 * Prépare le PostgreSQL portable du pack depuis une distribution figée.
 * Sans réseau, déposez l'archive dans apps/electron/vendor/ avant le build.
 */

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');
const { execFileSync } = require('node:child_process');

const ARCHIVE = 'postgresql-16.1-1-windows-x64-binaries.zip';
const URL = `https://get.enterprisedb.com/postgresql/${ARCHIVE}`;
const SHA256 = '0179CC6D863139B68D1D1A69BDB58DB766B040C6B6F2976DD1C5ADF83DD0B6DE';

function sha256(filename) {
  const hash = crypto.createHash('sha256');
  const fd = fs.openSync(filename, 'r');
  try {
    const buffer = Buffer.allocUnsafe(8 * 1024 * 1024);
    let read;
    while ((read = fs.readSync(fd, buffer, 0, buffer.length, null)) > 0) {
      hash.update(buffer.subarray(0, read));
    }
  } finally {
    fs.closeSync(fd);
  }
  return hash.digest('hex').toUpperCase();
}

function verifyArchive(archive) {
  if (sha256(archive) !== SHA256) {
    throw new Error(`Archive PostgreSQL altérée ou inattendue : ${archive} (attendu SHA-256 ${SHA256})`);
  }
}

function extract(archive, destination) {
  if (process.platform === 'win32') {
    // tar.exe (bsdtar) ships with Windows and reads ZIP; Expand-Archive
    // fails on some PowerShell 7 runners with a ZipFile overload error.
    fs.mkdirSync(destination, { recursive: true });
    const systemRoot = process.env.SystemRoot || process.env.SYSTEMROOT || 'C:\\Windows';
    const tar = path.join(systemRoot, 'System32', 'tar.exe');
    execFileSync(tar, ['-xf', archive, '-C', destination], { stdio: 'inherit' });
    return;
  }
  execFileSync('unzip', ['-q', '-o', archive, '-d', destination], { stdio: 'inherit' });
}

const RUNTIME_DIRECTORIES = new Set(['bin', 'lib', 'share']);

function prunePgsql(root) {
  for (const entry of fs.readdirSync(root)) {
    if (!RUNTIME_DIRECTORIES.has(entry)) {
      fs.rmSync(path.join(root, entry), { recursive: true, force: true });
    }
  }
}

function preparePgsql({ electronDir } = {}) {
  if (typeof electronDir !== 'string' || !path.isAbsolute(electronDir)) {
    throw new Error('electronDir doit être un chemin absolu');
  }
  const vendor = path.join(electronDir, 'vendor');
  const prebuilt = path.join(vendor, 'pgsql');
  if (fs.existsSync(path.join(prebuilt, 'bin', process.platform === 'win32' ? 'initdb.exe' : 'initdb'))) {
    prunePgsql(prebuilt);
    return prebuilt;
  }
  fs.mkdirSync(vendor, { recursive: true });
  const archive = path.join(vendor, ARCHIVE);
  if (!fs.existsSync(archive)) {
    if (process.platform !== 'win32') {
      throw new Error(`PostgreSQL portable absent. Fournissez ${archive} (${URL}).`);
    }
    console.log(`  ↓ PostgreSQL 16 portable : ${URL}`);
    execFileSync('curl.exe', ['-fL', '--retry', '3', '--output', archive, URL], { stdio: 'inherit' });
  }
  verifyArchive(archive);
  const extracted = path.join(vendor, '.pgsql-extract');
  fs.rmSync(extracted, { recursive: true, force: true });
  extract(archive, extracted);
  const root = fs.readdirSync(extracted).map((name) => path.join(extracted, name))
    .find((candidate) => fs.existsSync(path.join(candidate, 'bin')));
  if (!root) {
    throw new Error(`Distribution PostgreSQL invalide : ${archive}`);
  }
  fs.rmSync(prebuilt, { recursive: true, force: true });
  fs.renameSync(root, prebuilt);
  fs.rmSync(extracted, { recursive: true, force: true });
  prunePgsql(prebuilt);
  return prebuilt;
}

module.exports = { preparePgsql, ARCHIVE, URL, SHA256 };
