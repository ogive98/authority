import { access, lstat, mkdir, readdir, realpath } from 'node:fs/promises';
import { constants as fsConstants } from 'node:fs';
import {
  basename,
  isAbsolute,
  join,
  normalize,
  parse,
  relative,
  resolve,
  sep,
} from 'node:path';
import {
  BACKUP_COMPANY_FILES_ROOT,
  BACKUP_LOCAL_ROOT,
  BUSINESS_FOLDER_TEMPLATES,
} from './backup.constants';

export type ResolvedSandboxPath = {
  /** Relative path under company sandbox (posix-ish forward slashes). */
  relativePath: string;
  absolutePath: string;
  sandboxRoot: string;
};

export type ResolvedLocalDiskPath = {
  /** Relative under company LOCAL_DISK root (posix). */
  relativePath: string;
  absolutePath: string;
  companyRoot: string;
  /** Path from process.cwd() including BACKUP_LOCAL_ROOT. */
  fromCwd: string;
  /** Path under BACKUP_LOCAL_ROOT (companyId[/subpath][/rel]). */
  underLocalRoot: string;
};

function toPosixRelative(rel: string): string {
  return rel.split(sep).join('/').replace(/^\.\//, '').replace(/\/+$/, '');
}

function assertSafeRelativeSegments(trimmed: string): void {
  if (trimmed.includes('\0')) {
    throw Object.assign(new Error('Null byte in path'), {
      code: 'PATH_TRAVERSAL',
    });
  }
  if (
    isAbsolute(trimmed) ||
    /^[a-zA-Z]:/.test(trimmed) ||
    trimmed.startsWith('/') ||
    trimmed.startsWith('\\') ||
    trimmed.startsWith('//') ||
    trimmed.startsWith('\\\\')
  ) {
    throw Object.assign(new Error('Absolute paths are not allowed'), {
      code: 'PATH_FORBIDDEN',
    });
  }
  if (trimmed.split('/').some((p) => p === '..' || p === '')) {
    throw Object.assign(new Error('Path traversal rejected'), {
      code: 'PATH_TRAVERSAL',
    });
  }
}

/** Normalize slashes but keep leading `/` or drive letter for absolute checks. */
function toForwardSlashes(input: string): string {
  return input.trim().replace(/\\/g, '/');
}

/**
 * Normalize Prefs `backup.destination.localSubpath`.
 * Empty string = company root under data/backups/{companyId}/.
 */
export function normalizeLocalSubpath(input: unknown): string {
  if (input == null || input === '') return '';
  if (typeof input !== 'string') {
    throw Object.assign(new Error('localSubpath must be a string'), {
      code: 'PATH_FORBIDDEN',
    });
  }
  const raw = toForwardSlashes(input);
  assertSafeRelativeSegments(raw);
  const trimmed = raw.replace(/^\/+|\/+$/g, '');
  if (!trimmed || trimmed === '.') return '';
  assertSafeRelativeSegments(trimmed);
  return toPosixRelative(trimmed);
}

/** Suggested empty business folders (not auto-seeded). */
export function businessFolderTemplates(): readonly string[] {
  return BUSINESS_FOLDER_TEMPLATES;
}

/** Absolute sandbox root for a company (created on demand). */
export function companySandboxRoot(companyId: string): string {
  return resolve(process.cwd(), BACKUP_COMPANY_FILES_ROOT, companyId);
}

export async function ensureCompanySandbox(companyId: string): Promise<string> {
  const root = companySandboxRoot(companyId);
  await mkdir(root, { recursive: true });
  return root;
}

/**
 * Resolve a user-supplied relative path under the company sandbox.
 * Blocks absolute paths, traversal, null bytes, and escapes.
 */
export function resolveSandboxRelative(
  companyId: string,
  inputPath: string,
): ResolvedSandboxPath {
  if (!inputPath || typeof inputPath !== 'string') {
    throw Object.assign(new Error('Path required'), { code: 'PATH_FORBIDDEN' });
  }
  const raw = toForwardSlashes(inputPath);
  if (!raw || raw === '.' || raw === './') {
    return {
      relativePath: '',
      absolutePath: companySandboxRoot(companyId),
      sandboxRoot: companySandboxRoot(companyId),
    };
  }
  assertSafeRelativeSegments(raw);
  const trimmed = raw.replace(/^\/+|\/+$/g, '');
  if (!trimmed || trimmed === '.') {
    return {
      relativePath: '',
      absolutePath: companySandboxRoot(companyId),
      sandboxRoot: companySandboxRoot(companyId),
    };
  }
  assertSafeRelativeSegments(trimmed);

  const sandboxRoot = companySandboxRoot(companyId);
  const candidate = resolve(sandboxRoot, normalize(trimmed));
  const rel = relative(sandboxRoot, candidate);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw Object.assign(new Error('Path escapes company sandbox'), {
      code: 'PATH_TRAVERSAL',
    });
  }

  return {
    relativePath: toPosixRelative(rel),
    absolutePath: candidate,
    sandboxRoot,
  };
}

export async function assertReadableDirectory(
  resolved: ResolvedSandboxPath,
  opts?: { followSymlinks?: boolean },
): Promise<{ exists: boolean; isDirectory: boolean; readable: boolean }> {
  try {
    const st = await lstat(resolved.absolutePath);
    if (st.isSymbolicLink() && !opts?.followSymlinks) {
      return { exists: true, isDirectory: false, readable: false };
    }
    if (!st.isDirectory()) {
      return { exists: true, isDirectory: false, readable: false };
    }
    await access(resolved.absolutePath, fsConstants.R_OK);
    return { exists: true, isDirectory: true, readable: true };
  } catch {
    return { exists: false, isDirectory: false, readable: false };
  }
}

/** List immediate child directories under a relative sandbox path (default root). */
export async function listSandboxDirectories(
  companyId: string,
  relativeParent = '',
): Promise<
  Array<{
    relativePath: string;
    name: string;
    accessible: boolean;
  }>
> {
  await ensureCompanySandbox(companyId);
  const parent = resolveSandboxRelative(companyId, relativeParent || '.');
  const entries = await readdir(parent.absolutePath, { withFileTypes: true });
  const out: Array<{
    relativePath: string;
    name: string;
    accessible: boolean;
  }> = [];
  for (const ent of entries) {
    if (!ent.isDirectory() || ent.isSymbolicLink()) continue;
    const childRel = parent.relativePath
      ? `${parent.relativePath}/${ent.name}`
      : ent.name;
    const resolved = resolveSandboxRelative(companyId, childRel);
    const accessInfo = await assertReadableDirectory(resolved, {
      followSymlinks: false,
    });
    out.push({
      relativePath: resolved.relativePath,
      name: ent.name,
      accessible: accessInfo.readable,
    });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

const FOLDER_NAME_RE = /^[A-Za-z0-9][A-Za-z0-9._-]{0,63}$/;

function assertFolderName(name: string): string {
  const trimmed = name.trim();
  if (!FOLDER_NAME_RE.test(trimmed) || trimmed.includes('..')) {
    throw Object.assign(new Error('Invalid folder name'), {
      code: 'PATH_FORBIDDEN',
    });
  }
  return trimmed;
}

/** Create a directory under the company sandbox (relative parent + name). */
export async function createSandboxDirectory(
  companyId: string,
  parentRel: string,
  name: string,
): Promise<ResolvedSandboxPath> {
  await ensureCompanySandbox(companyId);
  const folderName = assertFolderName(name);
  const parent = resolveSandboxRelative(companyId, parentRel || '.');
  const childRel = parent.relativePath
    ? `${parent.relativePath}/${folderName}`
    : folderName;
  const resolved = resolveSandboxRelative(companyId, childRel);
  await mkdir(resolved.absolutePath, { recursive: false });
  return resolved;
}

/** Absolute LOCAL_DISK root for a company (+ optional Prefs subpath). */
export function companyLocalDiskRoot(
  companyId: string,
  localSubpath = '',
): string {
  const sub = normalizeLocalSubpath(localSubpath);
  if (!sub) {
    return resolve(process.cwd(), BACKUP_LOCAL_ROOT, companyId);
  }
  return resolve(
    process.cwd(),
    BACKUP_LOCAL_ROOT,
    companyId,
    ...sub.split('/'),
  );
}

export async function ensureCompanyLocalDisk(
  companyId: string,
  localSubpath = '',
): Promise<string> {
  const root = companyLocalDiskRoot(companyId, localSubpath);
  await mkdir(root, { recursive: true });
  return root;
}

/**
 * Resolve a relative path under company LOCAL_DISK root
 * (`data/backups/{companyId}/{localSubpath}/…`).
 */
export function resolveLocalDiskRelative(
  companyId: string,
  inputPath: string,
  localSubpath = '',
): ResolvedLocalDiskPath {
  const companyRoot = companyLocalDiskRoot(companyId, localSubpath);
  const sub = normalizeLocalSubpath(localSubpath);
  const underCompanyPrefix = sub ? `${companyId}/${sub}` : companyId;

  if (!inputPath || typeof inputPath !== 'string') {
    throw Object.assign(new Error('Path required'), { code: 'PATH_FORBIDDEN' });
  }
  const raw = toForwardSlashes(inputPath);
  if (!raw || raw === '.' || raw === './') {
    return {
      relativePath: '',
      absolutePath: companyRoot,
      companyRoot,
      fromCwd: toPosixRelative(join(BACKUP_LOCAL_ROOT, underCompanyPrefix)),
      underLocalRoot: underCompanyPrefix,
    };
  }
  assertSafeRelativeSegments(raw);
  const trimmed = raw.replace(/^\/+|\/+$/g, '');
  if (!trimmed || trimmed === '.') {
    return {
      relativePath: '',
      absolutePath: companyRoot,
      companyRoot,
      fromCwd: toPosixRelative(join(BACKUP_LOCAL_ROOT, underCompanyPrefix)),
      underLocalRoot: underCompanyPrefix,
    };
  }
  assertSafeRelativeSegments(trimmed);

  const candidate = resolve(companyRoot, normalize(trimmed));
  const rel = relative(companyRoot, candidate);
  if (rel.startsWith('..') || isAbsolute(rel)) {
    throw Object.assign(new Error('Path escapes LOCAL_DISK root'), {
      code: 'PATH_TRAVERSAL',
    });
  }
  const relativePath = toPosixRelative(rel);
  const underLocalRoot = relativePath
    ? `${underCompanyPrefix}/${relativePath}`
    : underCompanyPrefix;
  return {
    relativePath,
    absolutePath: candidate,
    companyRoot,
    fromCwd: toPosixRelative(join(BACKUP_LOCAL_ROOT, underLocalRoot)),
    underLocalRoot,
  };
}

/** Create a directory under company LOCAL_DISK (+ Prefs subpath). */
export async function createLocalDiskDirectory(
  companyId: string,
  parentRel: string,
  name: string,
  localSubpath = '',
): Promise<ResolvedLocalDiskPath> {
  await ensureCompanyLocalDisk(companyId, localSubpath);
  const folderName = assertFolderName(name);
  const parent = resolveLocalDiskRelative(
    companyId,
    parentRel || '.',
    localSubpath,
  );
  const childRel = parent.relativePath
    ? `${parent.relativePath}/${folderName}`
    : folderName;
  const resolved = resolveLocalDiskRelative(companyId, childRel, localSubpath);
  await mkdir(resolved.absolutePath, { recursive: false });
  return resolved;
}

/**
 * Artifact path under BACKUP_LOCAL_ROOT:
 * `{companyId}/{localSubpath}/{fileName}`.
 */
export function localDiskArtifactUnderRoot(
  companyId: string,
  fileName: string,
  localSubpath = '',
): string {
  const base = fileName.trim().replace(/\\/g, '/');
  if (
    !base ||
    base.includes('..') ||
    base.includes('/') ||
    base.includes('\0')
  ) {
    throw Object.assign(new Error('Invalid artifact file name'), {
      code: 'PATH_FORBIDDEN',
    });
  }
  const sub = normalizeLocalSubpath(localSubpath);
  return sub
    ? toPosixRelative(join(companyId, sub, base))
    : toPosixRelative(join(companyId, base));
}

/** Full from-cwd path for streaming artifacts (SPECIFIC_FOLDERS style). */
export function localDiskArtifactFromCwd(
  companyId: string,
  fileName: string,
  localSubpath = '',
): string {
  return toPosixRelative(
    join(
      BACKUP_LOCAL_ROOT,
      localDiskArtifactUnderRoot(companyId, fileName, localSubpath),
    ),
  );
}

// —— Admin allowlisted absolute sources (D315) ——

const ABS_SELECTION_PREFIX = 'abs:';
const MAX_ALLOWED_ROOTS = 20;

function pathError(code: string, message: string): Error {
  return Object.assign(new Error(message), { code });
}

function samePathKey(value: string): string {
  return process.platform === 'win32' ? value.toLowerCase() : value;
}

/** True when `candidate` equals `root` or lives underneath it. */
export function isWithin(root: string, candidate: string): boolean {
  const rel = relative(root, candidate);
  return rel === '' || (!rel.startsWith('..') && !isAbsolute(rel));
}

/**
 * Normalize an admin-declared absolute source root.
 * Rejects relative paths, filesystem roots, null bytes.
 */
export function normalizeAllowedRoot(input: string): string {
  if (typeof input !== 'string') {
    throw pathError('PATH_FORBIDDEN', 'Allowed root must be a string');
  }
  const raw = input.trim();
  if (!raw || raw.includes('\0')) {
    throw pathError('PATH_FORBIDDEN', 'Allowed root is empty');
  }
  if (!isAbsolute(raw) && !/^[a-zA-Z]:[\\/]/.test(raw)) {
    throw pathError('PATH_FORBIDDEN', 'Allowed root must be absolute');
  }
  const abs = resolve(raw);
  if (abs === parse(abs).root) {
    throw pathError(
      'PATH_FORBIDDEN',
      'Filesystem root cannot be an allowed root',
    );
  }
  return abs;
}

/** Normalize a configured absolute destination directory (no drive roots). */
export function normalizeDestinationRoot(input: string): string {
  const raw = (input ?? '').trim();
  if (!raw || raw.includes('\0')) {
    throw pathError('PATH_FORBIDDEN', 'Destination path is empty');
  }
  if (!isAbsolute(raw) && !/^[a-zA-Z]:[\\/]/.test(raw)) {
    throw pathError('PATH_FORBIDDEN', 'Destination path must be absolute');
  }
  const abs = resolve(raw);
  if (abs === parse(abs).root) {
    throw pathError(
      'PATH_FORBIDDEN',
      'Filesystem root cannot be a backup destination',
    );
  }
  return abs;
}

/** Read `backup.sources.allowedRoots` JSON: invalid entries are dropped. */
export function readAllowedRoots(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const out: string[] = [];
  const seen = new Set<string>();
  for (const item of raw) {
    if (typeof item !== 'string') continue;
    let normalized: string;
    try {
      normalized = normalizeAllowedRoot(item);
    } catch {
      continue;
    }
    const key = samePathKey(normalized);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(normalized);
    if (out.length >= MAX_ALLOWED_ROOTS) break;
  }
  return out;
}

/** Stable archive-safe alias per allowed root, avoiding reserved prefixes. */
export function allowedRootAliases(
  roots: string[],
  reserved: string[] = [],
): Array<{ path: string; alias: string }> {
  const used = new Set(reserved.map((value) => value.trim().toLowerCase()));
  return roots.map((root) => {
    const base = basename(root) || 'root';
    const safe =
      base.replace(/[^A-Za-z0-9._-]+/g, '-').replace(/^[-.]+|[-.]+$/g, '') ||
      'root';
    let alias = safe;
    let counter = 2;
    while (used.has(alias.toLowerCase())) {
      alias = `${safe}-${counter}`;
      counter += 1;
    }
    used.add(alias.toLowerCase());
    return { path: root, alias };
  });
}

export function matchAllowedRoot(
  absolutePath: string,
  roots: string[],
  reserved: string[] = [],
): { path: string; alias: string } | null {
  const candidate = resolve(absolutePath);
  return (
    allowedRootAliases(roots, reserved).find((root) =>
      isWithin(root.path, candidate),
    ) ?? null
  );
}

/** `abs:` prefix or a raw absolute path; null when the value is sandbox-relative. */
export function parseAbsoluteSelection(input: string): string | null {
  const raw = input.trim();
  if (!raw) return null;
  if (raw.toLowerCase().startsWith(ABS_SELECTION_PREFIX)) {
    const rest = raw.slice(ABS_SELECTION_PREFIX.length).trim();
    return rest || null;
  }
  return isAbsolute(raw) || /^[a-zA-Z]:[\\/]/.test(raw) ? raw : null;
}

export type ResolvedSourceFolder = {
  kind: 'SANDBOX' | 'ALLOWED_ROOT';
  /** Original selection (kept in the manifest for replay). */
  input: string;
  displayPath: string;
  absolutePath: string;
  /** Base used to compute archive-relative paths. */
  scanRoot: string;
  /** Archive prefix ('' for sandbox, root alias otherwise). */
  archivePrefix: string;
  rootPath?: string;
};

export function resolveSourceFolder(
  companyId: string,
  input: string,
  allowedRoots: string[],
  reservedAliases: string[] = [],
): ResolvedSourceFolder {
  const raw = input.trim();
  if (!raw || raw.includes('\0')) {
    throw pathError('PATH_FORBIDDEN', 'Path required');
  }

  const absolute = parseAbsoluteSelection(raw);
  if (absolute == null) {
    const resolved = resolveSandboxRelative(companyId, raw);
    return {
      kind: 'SANDBOX',
      input: raw,
      displayPath: resolved.relativePath || '.',
      absolutePath: resolved.absolutePath,
      scanRoot: resolved.sandboxRoot,
      archivePrefix: '',
    };
  }

  if (!isAbsolute(absolute) && !/^[a-zA-Z]:[\\/]/.test(absolute)) {
    throw pathError('PATH_FORBIDDEN', 'Absolute path required');
  }
  const abs = resolve(absolute);
  const match = matchAllowedRoot(abs, allowedRoots, reservedAliases);
  if (!match) {
    throw pathError(
      'PATH_FORBIDDEN',
      `Path outside admin-allowed roots: ${absolute}`,
    );
  }
  const rel = relative(match.path, abs);
  return {
    kind: 'ALLOWED_ROOT',
    input: raw,
    displayPath: rel ? `${match.alias}/${toPosixRelative(rel)}` : match.alias,
    absolutePath: abs,
    scanRoot: match.path,
    archivePrefix: match.alias,
    rootPath: match.path,
  };
}

/** lstat + realpath containment check (blocks symlink escapes). */
export async function assertSourceDirectory(
  source: ResolvedSourceFolder,
  opts?: { followSymlinks?: boolean },
): Promise<{ exists: boolean; isDirectory: boolean; readable: boolean }> {
  try {
    const st = await lstat(source.absolutePath);
    if (st.isSymbolicLink() && !opts?.followSymlinks) {
      return { exists: true, isDirectory: false, readable: false };
    }
    if (!st.isDirectory()) {
      return { exists: true, isDirectory: false, readable: false };
    }
    if (source.kind === 'ALLOWED_ROOT') {
      if (!source.rootPath) {
        return { exists: true, isDirectory: false, readable: false };
      }
      const [rootReal, targetReal] = await Promise.all([
        realpath(source.rootPath),
        realpath(source.absolutePath),
      ]);
      if (!isWithin(rootReal, targetReal)) {
        return { exists: true, isDirectory: false, readable: false };
      }
    }
    await access(source.absolutePath, fsConstants.R_OK);
    return { exists: true, isDirectory: true, readable: true };
  } catch {
    return { exists: false, isDirectory: false, readable: false };
  }
}

/** Immediate child directories of an arbitrary absolute path. */
export async function listChildDirectories(
  absolutePath: string,
): Promise<Array<{ absolutePath: string; name: string; accessible: boolean }>> {
  const entries = await readdir(absolutePath, { withFileTypes: true });
  const out: Array<{
    absolutePath: string;
    name: string;
    accessible: boolean;
  }> = [];
  for (const ent of entries) {
    if (!ent.isDirectory() || ent.isSymbolicLink()) continue;
    const child = join(absolutePath, ent.name);
    let accessible = false;
    try {
      await access(child, fsConstants.R_OK);
      accessible = true;
    } catch {
      accessible = false;
    }
    out.push({ absolutePath: child, name: ent.name, accessible });
  }
  return out.sort((a, b) => a.name.localeCompare(b.name));
}

/** Top-level entries for the admin allowlist (accessible flag only). */
export async function listAllowedRootEntries(
  roots: string[],
): Promise<Array<{ path: string; alias: string; accessible: boolean }>> {
  const out: Array<{ path: string; alias: string; accessible: boolean }> = [];
  for (const root of allowedRootAliases(roots)) {
    let accessible = false;
    try {
      const st = await lstat(root.path);
      if (st.isDirectory()) {
        await access(root.path, fsConstants.R_OK);
        accessible = true;
      }
    } catch {
      accessible = false;
    }
    out.push({ path: root.path, alias: root.alias, accessible });
  }
  return out;
}
