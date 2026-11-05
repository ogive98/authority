import { createReadStream } from 'node:fs';
import { lstat, readdir } from 'node:fs/promises';
import { isAbsolute, join, relative, sep } from 'node:path';
import { isWithin, resolveSandboxRelative } from './backup-path-security';

export type ScannedFile = {
  /** Path inside archive / relative to sandbox. */
  archivePath: string;
  absolutePath: string;
  sizeBytes: number;
};

export type FolderScanResult = {
  files: ScannedFile[];
  filesIncluded: number;
  filesExcluded: number;
  totalSizeBytes: number;
  folders: string[];
};

/** One resolved source folder (sandbox or admin-allowed absolute root). */
export type ScanSource = {
  absolutePath: string;
  /** Base used to compute archive-relative paths. */
  scanRoot: string;
  /** Archive prefix ('' for sandbox, root alias otherwise). */
  archivePrefix?: string;
  displayPath: string;
};

export type ScanSourcesInput = {
  sources: ScanSource[];
  includePatterns?: string[];
  excludePatterns?: string[];
  followSymlinks?: boolean;
  maxSize: number;
  /** Directories never scanned (e.g. destination inside a source). */
  excludeAbsoluteRoots?: string[];
};

function matchGlob(name: string, pattern: string): boolean {
  const p = pattern.trim();
  if (!p) return false;
  // Simple glob: *, **, path segments — not full micromatch.
  const escaped = p
    .replace(/[.+^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*/g, '§§')
    .replace(/\*/g, '[^/]*')
    .replace(/§§/g, '.*');
  const re = new RegExp(`^${escaped}$`, 'i');
  return re.test(name.replace(/\\/g, '/'));
}

function isExcluded(
  relPosix: string,
  include: string[],
  exclude: string[],
): boolean {
  const base = relPosix.split('/').pop() ?? relPosix;
  for (const ex of exclude) {
    if (matchGlob(relPosix, ex) || matchGlob(base, ex)) return true;
    // directory name match
    if (relPosix.split('/').some((seg) => matchGlob(seg, ex))) return true;
  }
  if (include.length === 0) return false;
  return !include.some(
    (inc) => matchGlob(relPosix, inc) || matchGlob(base, inc),
  );
}

async function walkDir(
  absDir: string,
  source: ScanSource,
  followSymlinks: boolean,
  include: string[],
  exclude: string[],
  acc: FolderScanResult,
  maxSize: number,
  excludeRoots: string[],
  seen: Set<string>,
): Promise<void> {
  const entries = await readdir(absDir, { withFileTypes: true });
  for (const ent of entries) {
    const abs = join(absDir, ent.name);
    if (excludeRoots.some((root) => isWithin(root, abs))) {
      acc.filesExcluded += 1;
      continue;
    }
    let st;
    try {
      st = await lstat(abs);
    } catch {
      acc.filesExcluded += 1;
      continue;
    }
    if (st.isSymbolicLink() && !followSymlinks) {
      acc.filesExcluded += 1;
      continue;
    }
    const rel = relative(source.scanRoot, abs);
    if (rel.startsWith('..') || isAbsolute(rel)) continue;
    const relPosix = rel.split(sep).join('/');
    const archivePath = source.archivePrefix
      ? `${source.archivePrefix}/${relPosix}`
      : relPosix;

    if (st.isDirectory()) {
      if (isExcluded(relPosix, include, exclude)) {
        acc.filesExcluded += 1;
        continue;
      }
      await walkDir(
        abs,
        source,
        followSymlinks,
        include,
        exclude,
        acc,
        maxSize,
        excludeRoots,
        seen,
      );
      continue;
    }
    if (!st.isFile()) {
      acc.filesExcluded += 1;
      continue;
    }
    if (isExcluded(relPosix, include, exclude)) {
      acc.filesExcluded += 1;
      continue;
    }
    if (seen.has(abs)) continue;
    seen.add(abs);
    acc.totalSizeBytes += st.size;
    if (acc.totalSizeBytes > maxSize) {
      throw Object.assign(new Error('Selection exceeds maxSize'), {
        code: 'MAX_SIZE_EXCEEDED',
        totalSizeBytes: acc.totalSizeBytes,
        maxSize,
      });
    }
    acc.files.push({
      archivePath,
      absolutePath: abs,
      sizeBytes: st.size,
    });
    acc.filesIncluded += 1;
  }
}

export async function scanSources(
  input: ScanSourcesInput,
): Promise<FolderScanResult> {
  const include = (input.includePatterns ?? []).filter(Boolean);
  const exclude = (input.excludePatterns ?? []).filter(Boolean);
  const follow = Boolean(input.followSymlinks);
  const excludeRoots = (input.excludeAbsoluteRoots ?? []).filter(Boolean);
  const acc: FolderScanResult = {
    files: [],
    filesIncluded: 0,
    filesExcluded: 0,
    totalSizeBytes: 0,
    folders: [],
  };
  const seen = new Set<string>();

  for (const source of input.sources) {
    let st;
    try {
      st = await lstat(source.absolutePath);
    } catch {
      throw Object.assign(
        new Error(`Folder not found: ${source.displayPath}`),
        { code: 'PATH_NOT_FOUND' },
      );
    }
    if (st.isSymbolicLink() && !follow) {
      throw Object.assign(
        new Error(`Folder not readable: ${source.displayPath}`),
        { code: 'PATH_FORBIDDEN' },
      );
    }
    if (!st.isDirectory()) {
      throw Object.assign(
        new Error(`Folder not readable: ${source.displayPath}`),
        { code: 'PATH_FORBIDDEN' },
      );
    }
    acc.folders.push(source.displayPath);
    await walkDir(
      source.absolutePath,
      source,
      follow,
      include,
      exclude,
      acc,
      input.maxSize,
      excludeRoots,
      seen,
    );
  }

  return acc;
}

/** Sandbox-only helper kept for existing callers/tests. */
export async function scanSpecificFolders(input: {
  companyId: string;
  folders: string[];
  includePatterns?: string[];
  excludePatterns?: string[];
  followSymlinks?: boolean;
  maxSize: number;
}): Promise<FolderScanResult> {
  const sources: ScanSource[] = input.folders.map((folder) => {
    const resolved = resolveSandboxRelative(input.companyId, folder);
    return {
      absolutePath: resolved.absolutePath,
      scanRoot: resolved.sandboxRoot,
      archivePrefix: '',
      displayPath: resolved.relativePath || '.',
    };
  });
  return scanSources({
    sources,
    includePatterns: input.includePatterns,
    excludePatterns: input.excludePatterns,
    followSymlinks: input.followSymlinks,
    maxSize: input.maxSize,
  });
}

/** Open file streams lazily for zip writer. */
export function openScannedFileStream(file: ScannedFile) {
  return createReadStream(file.absolutePath);
}
