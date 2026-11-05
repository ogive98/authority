import assert from 'node:assert/strict';
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { join, parse, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import {
  allowedRootAliases,
  assertSourceDirectory,
  companyLocalDiskRoot,
  companySandboxRoot,
  createLocalDiskDirectory,
  createSandboxDirectory,
  localDiskArtifactFromCwd,
  normalizeAllowedRoot,
  normalizeDestinationRoot,
  normalizeLocalSubpath,
  readAllowedRoots,
  resolveLocalDiskRelative,
  resolveSandboxRelative,
  resolveSourceFolder,
} from './backup-path-security';
import { scanSources, scanSpecificFolders } from './backup-folder-scan';
import { writeStreamingTarGz, sha256File } from './backup-zip.util';

describe('backup-path-security (D313/D314)', () => {
  const companyId = '11111111-1111-1111-1111-111111111111';

  it('rejects absolute and traversal paths', () => {
    assert.throws(() => resolveSandboxRelative(companyId, 'C:\\Windows'));
    assert.throws(() => resolveSandboxRelative(companyId, '/etc/passwd'));
    assert.throws(() => resolveSandboxRelative(companyId, '../outside'));
    assert.throws(() => resolveSandboxRelative(companyId, 'a/../../b'));
  });

  it('resolves relative path under sandbox', () => {
    const r = resolveSandboxRelative(companyId, 'docs/exports');
    assert.equal(r.relativePath, 'docs/exports');
    assert.ok(r.absolutePath.startsWith(companySandboxRoot(companyId)));
  });

  it('normalizes localSubpath and rejects escape', () => {
    assert.equal(normalizeLocalSubpath(''), '');
    assert.equal(normalizeLocalSubpath('archives/2026'), 'archives/2026');
    assert.throws(() => normalizeLocalSubpath('../x'));
    assert.throws(() => normalizeLocalSubpath('/abs'));
  });

  it('creates sandbox directory and rejects traversal name', async () => {
    const cid = `mkdir-sb-${Date.now()}`;
    await mkdir(companySandboxRoot(cid), { recursive: true });
    const created = await createSandboxDirectory(cid, '', 'comptabilite');
    assert.equal(created.relativePath, 'comptabilite');
    await assert.rejects(() => createSandboxDirectory(cid, '', '..'));
    await rm(companySandboxRoot(cid), { recursive: true, force: true });
  });

  it('resolves LOCAL_DISK under company + subpath', () => {
    const r = resolveLocalDiskRelative(companyId, 'nightly', 'archives');
    assert.equal(r.relativePath, 'nightly');
    assert.ok(r.underLocalRoot.includes('archives'));
    assert.ok(r.fromCwd.startsWith('data/backups/'));
    assert.ok(companyLocalDiskRoot(companyId, 'archives').includes(companyId));
  });

  it('creates LOCAL_DISK directory under subpath', async () => {
    const cid = `mkdir-ld-${Date.now()}`;
    const created = await createLocalDiskDirectory(cid, '', 'batch1', 'out');
    assert.equal(created.relativePath, 'batch1');
    assert.ok(created.fromCwd.includes('out'));
    await rm(companyLocalDiskRoot(cid, 'out'), {
      recursive: true,
      force: true,
    });
  });

  it('builds artifact paths with subpath', () => {
    const p = localDiskArtifactFromCwd(companyId, 'b1.tar.gz', 'archives');
    assert.equal(p, `data/backups/${companyId}/archives/b1.tar.gz`);
  });
});

describe('allowed absolute roots (D315)', () => {
  const companyId = '22222222-2222-2222-2222-222222222222';

  it('normalizes roots and rejects relative or drive roots', () => {
    const dir = join(tmpdir(), `bck-root-norm-${Date.now()}`);
    assert.equal(normalizeAllowedRoot(dir), resolve(dir));
    assert.throws(() => normalizeAllowedRoot('relative/dir'));
    assert.throws(() => normalizeAllowedRoot(parse(dir).root));
    assert.deepEqual(readAllowedRoots([dir, dir, 'relative', 42, '']), [
      resolve(dir),
    ]);
  });

  it('resolves abs: selections only inside allowed roots', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bck-root-in-'));
    const outside = await mkdtemp(join(tmpdir(), 'bck-root-out-'));
    const sub = join(root, 'compta');
    await mkdir(sub, { recursive: true });
    const roots = [normalizeAllowedRoot(root)];

    const resolved = resolveSourceFolder(companyId, `abs:${sub}`, roots);
    assert.equal(resolved.kind, 'ALLOWED_ROOT');
    assert.equal(resolved.absolutePath, resolve(sub));
    assert.equal(resolved.scanRoot, resolve(root));
    assert.equal(resolved.archivePrefix, allowedRootAliases(roots)[0].alias);

    assert.throws(() =>
      resolveSourceFolder(companyId, `abs:${outside}`, roots),
    );
    assert.throws(() =>
      resolveSourceFolder(companyId, `abs:${join(root, '..')}`, roots),
    );

    await rm(root, { recursive: true, force: true });
    await rm(outside, { recursive: true, force: true });
  });

  it('rejects a sibling directory sharing the root name prefix', async () => {
    const base = await mkdtemp(join(tmpdir(), 'bck-root-sib-'));
    const root = join(base, 'compta');
    const sibling = join(base, 'compta2');
    await mkdir(root, { recursive: true });
    await mkdir(sibling, { recursive: true });
    const roots = [normalizeAllowedRoot(root)];

    assert.throws(() =>
      resolveSourceFolder(companyId, `abs:${sibling}`, roots),
    );

    await rm(base, { recursive: true, force: true });
  });

  it('normalizes destination roots and rejects unsafe values', () => {
    const dir = join(tmpdir(), `bck-dest-${Date.now()}`);
    assert.equal(normalizeDestinationRoot(dir), resolve(dir));
    assert.throws(() => normalizeDestinationRoot('relative/dest'));
    assert.throws(() => normalizeDestinationRoot(parse(dir).root));
  });

  it('asserts existence and directory type', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bck-root-stat-'));
    const file = join(root, 'file.txt');
    await writeFile(file, 'x', 'utf8');
    const roots = [normalizeAllowedRoot(root)];

    const dirSource = resolveSourceFolder(companyId, `abs:${root}`, roots);
    assert.deepEqual(await assertSourceDirectory(dirSource), {
      exists: true,
      isDirectory: true,
      readable: true,
    });

    const fileSource = resolveSourceFolder(companyId, `abs:${file}`, roots);
    const fileAccess = await assertSourceDirectory(fileSource);
    assert.equal(fileAccess.isDirectory, false);

    await rm(root, { recursive: true, force: true });
  });

  it('scans allowed roots with an alias prefix and skips destination roots', async () => {
    const root = await mkdtemp(join(tmpdir(), 'bck-root-scan-'));
    const sub = join(root, 'compta');
    const dest = join(root, 'backups');
    await mkdir(sub, { recursive: true });
    await mkdir(dest, { recursive: true });
    await writeFile(join(sub, 'a.txt'), 'a', 'utf8');
    await writeFile(join(dest, 'old.tar.gz'), 'old', 'utf8');
    const roots = [normalizeAllowedRoot(root)];
    const resolved = resolveSourceFolder(companyId, `abs:${root}`, roots);

    const scan = await scanSources({
      sources: [
        {
          absolutePath: resolved.absolutePath,
          scanRoot: resolved.scanRoot,
          archivePrefix: resolved.archivePrefix,
          displayPath: resolved.displayPath,
        },
      ],
      maxSize: 1_000_000,
      excludeAbsoluteRoots: [resolve(dest)],
    });

    assert.equal(scan.filesIncluded, 1);
    assert.equal(
      scan.files[0].archivePath,
      `${resolved.archivePrefix}/compta/a.txt`,
    );

    await rm(root, { recursive: true, force: true });
  });
});

describe('backup-folder-scan + zip (D313)', () => {
  it('scans include/exclude and streams tar.gz checksum', async () => {
    const companyId = `c-${Date.now()}`;
    const root = companySandboxRoot(companyId);
    const docs = join(root, 'docs');
    await mkdir(docs, { recursive: true });
    await writeFile(join(docs, 'a.txt'), 'hello-authority', 'utf8');
    await writeFile(join(docs, 'skip.tmp'), 'tmp', 'utf8');

    const scan = await scanSpecificFolders({
      companyId,
      folders: ['docs'],
      excludePatterns: ['*.tmp'],
      maxSize: 10_000_000,
    });
    assert.equal(scan.filesIncluded, 1);
    assert.ok(scan.filesExcluded >= 1);

    const out = join(tmpdir(), `bck-sf-${Date.now()}.tar.gz`);
    const written = await writeStreamingTarGz({
      files: scan.files,
      outputPath: out,
    });
    assert.ok(written.sizeBytes > 0);
    const rehash = await sha256File(out);
    assert.equal(rehash, written.checksumSha256);
  });
});
