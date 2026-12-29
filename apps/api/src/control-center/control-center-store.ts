import {
  chmodSync,
  closeSync,
  fsyncSync,
  mkdirSync,
  openSync,
  readFileSync,
  renameSync,
  rmSync,
  writeSync,
} from 'node:fs';
import { randomBytes } from 'node:crypto';
import { dirname } from 'node:path';

/** Crée un répertoire privé (0700) et applique les permissions quand l'OS les honore. */
export function ensurePrivateDir(directory: string): void {
  mkdirSync(directory, { recursive: true, mode: 0o700 });
  try {
    chmodSync(directory, 0o700);
  } catch {
    // Windows ignore les modes POSIX ; le contrôle reste best-effort ici.
  }
}

/** Écriture atomique 0600 : fichier temporaire, fsync, renommage. */
export function writePrivateBytesAtomic(
  path: string,
  data: Buffer | string,
): void {
  ensurePrivateDir(dirname(path));
  const temporary = `${path}.${randomBytes(6).toString('hex')}.tmp`;
  try {
    const descriptor = openSync(temporary, 'wx', 0o600);
    try {
      writeSync(
        descriptor,
        typeof data === 'string' ? Buffer.from(data, 'utf8') : data,
      );
      fsyncSync(descriptor);
    } finally {
      closeSync(descriptor);
    }
    renameSync(temporary, path);
    try {
      chmodSync(path, 0o600);
    } catch {
      // Windows ignore les modes POSIX.
    }
  } catch (error) {
    rmSync(temporary, { force: true });
    throw error;
  }
}

export function writePrivateJsonAtomic(path: string, value: unknown): void {
  writePrivateBytesAtomic(path, JSON.stringify(value));
}

export function readJsonFile(path: string): unknown {
  try {
    return JSON.parse(readFileSync(path, 'utf8')) as unknown;
  } catch {
    return null;
  }
}
