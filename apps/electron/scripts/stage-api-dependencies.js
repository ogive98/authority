'use strict';

const fs = require('node:fs');
const path = require('node:path');

function contains(parent, child) {
  const relative = path.relative(parent, child);
  return relative === '' || (
    relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative)
  );
}

function statIfPresent(filename) {
  try {
    return fs.lstatSync(filename);
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return null;
    throw error;
  }
}

function readManifest(directory) {
  const filename = path.join(directory, 'package.json');
  if (!fs.lstatSync(filename).isFile()) {
    throw new Error(`Package manifest must be a regular file: ${filename}`);
  }
  return JSON.parse(fs.readFileSync(filename, 'utf8'));
}

function runtimeDependencies(manifest) {
  const dependencies = new Map();
  for (const name of Object.keys(manifest.dependencies || {})) dependencies.set(name, false);
  // npm's optionalDependencies override entries in dependencies.
  for (const name of Object.keys(manifest.optionalDependencies || {})) dependencies.set(name, true);
  for (const name of Object.keys(manifest.peerDependencies || {})) {
    const optional = manifest.peerDependenciesMeta?.[name]?.optional === true;
    dependencies.set(name, dependencies.has(name) ? dependencies.get(name) && optional : optional);
  }
  return dependencies;
}

function stageApiDependencies({ repoRoot, destination } = {}) {
  if (typeof repoRoot !== 'string' || !path.isAbsolute(repoRoot) ||
      typeof destination !== 'string' || !path.isAbsolute(destination)) {
    throw new Error('repoRoot and destination must be explicit absolute paths');
  }
  repoRoot = fs.realpathSync(repoRoot);
  const apiDirectory = fs.realpathSync(path.join(repoRoot, 'apps', 'api'));
  if (!contains(repoRoot, apiDirectory)) throw new Error('API source is outside the repository');
  destination = path.resolve(destination);

  const sources = new Map();
  function resolvePackage(from, name, optional) {
    if (!/^(?:@[a-z0-9_~-][a-z0-9._~-]*\/)?[a-z0-9_~-][a-z0-9._~-]*$/i.test(name)) {
      throw new Error(`Invalid dependency name: ${name}`);
    }
    for (let directory = from; contains(repoRoot, directory); directory = path.dirname(directory)) {
      // Node skips node_modules/node_modules, but searches every other ancestor.
      if (path.basename(directory) !== 'node_modules') {
        const candidate = path.join(directory, 'node_modules', name);
        const stat = statIfPresent(candidate);
        if (stat) {
          const real = fs.realpathSync(candidate);
          if (!contains(repoRoot, real)) {
            throw new Error(`Dependency "${name}" is outside the repository: ${real}`);
          }
          // npm ci registry packages are directories; links can embed entire workspaces.
          if (stat.isSymbolicLink() || path.relative(candidate, real) !== '') {
            throw new Error(`Workspace/package link refused: ${candidate}`);
          }
          if (!stat.isDirectory()) throw new Error(`Dependency is not a directory: ${candidate}`);
          let source = sources.get(real);
          if (!source) {
            source = { directory: real, manifest: readManifest(real), dependencies: new Map(), id: sources.size };
            sources.set(real, source);
          }
          if (source.manifest.name !== name) {
            throw new Error(`Package name mismatch at ${candidate}: expected "${name}", found "${source.manifest.name}"`);
          }
          return source;
        }
      }
      if (directory === repoRoot) break;
    }
    if (!optional) throw new Error(`Missing required dependency "${name}" from ${from}`);
    return null;
  }

  const rootRequirements = runtimeDependencies(readManifest(apiDirectory));
  rootRequirements.set('prisma', false);
  const rootSources = new Map();
  for (const [name, optional] of rootRequirements) {
    const source = resolvePackage(apiDirectory, name, optional);
    if (source) rootSources.set(name, source);
  }
  // The iterator also visits newly discovered sources; real paths break source cycles.
  for (const source of sources.values()) {
    for (const [name, optional] of runtimeDependencies(source.manifest)) {
      const dependency = resolvePackage(source.directory, name, optional);
      if (dependency) source.dependencies.set(name, dependency);
    }
  }

  const roots = new Map();
  const packages = [];
  function place(name, source, parent = null) {
    const target = path.join(parent ? path.join(parent.target, 'node_modules') : destination, name);
    const instance = { source, parent, target, nested: new Map(), context: null };
    (parent ? parent.nested : roots).set(name, instance);
    packages.push(instance);
    return instance;
  }
  function visible(requester, name) {
    for (let ancestor = requester; ancestor; ancestor = ancestor.parent) {
      if (ancestor.nested.has(name)) return ancestor.nested.get(name);
    }
    return roots.get(name);
  }

  // Reserve API/CLI names before a transitive package can claim their top-level slots.
  for (const [name, source] of rootSources) place(name, source);
  const names = [...new Set([...sources.values()].map(source => source.manifest.name))].sort();
  for (const instance of packages) {
    instance.context = names.map(name => visible(instance, name)?.source.id ?? -1).join(',');
    for (let ancestor = instance.parent; ancestor; ancestor = ancestor.parent) {
      // A repeated binding context cannot converge by adding more nested copies.
      if (ancestor.source === instance.source && ancestor.context === instance.context) {
        throw new Error(`Conflicting dependency cycle cannot be staged: ${instance.source.directory}`);
      }
    }
    // Finish all sibling placements before processing children, which may see those siblings.
    for (const [name, source] of instance.source.dependencies) {
      if (visible(instance, name)?.source === source) continue;
      place(name, source, roots.has(name) ? instance : null);
    }
  }

  function checkDestination(target) {
    if (target === path.parse(target).root || contains(target, repoRoot) ||
        contains(target, apiDirectory) || contains(apiDirectory, target)) {
      throw new Error(`Destination overlaps repository sources: ${target}`);
    }
    for (const source of sources.values()) {
      if (contains(target, source.directory) || contains(source.directory, target)) {
        throw new Error(`Destination overlaps dependency source: ${source.directory}`);
      }
    }
    const stat = statIfPresent(target);
    if (stat && (!stat.isDirectory() || stat.isSymbolicLink())) {
      throw new Error(`Destination must be a directory, not a file or link: ${target}`);
    }
  }
  checkDestination(destination);
  const parent = path.dirname(destination);
  // Check existing ancestors before creating anything through a possible directory link.
  let existingParent = parent;
  while (!statIfPresent(existingParent)) existingParent = path.dirname(existingParent);
  const canonicalDestination = path.join(
    fs.realpathSync(existingParent), path.relative(existingParent, destination),
  );
  if (path.relative(canonicalDestination, destination) !== '') {
    throw new Error(`Destination ancestor is a link: ${destination}`);
  }
  fs.mkdirSync(parent, { recursive: true });
  const temporary = fs.mkdtempSync(path.join(parent, `.${path.basename(destination)}.stage-`));
  const staged = path.join(temporary, 'packages');
  const previous = path.join(temporary, 'previous');
  let backedUp = false;
  let installed = false;
  try {
    fs.mkdirSync(staged);
    for (const instance of packages) {
      const target = path.join(staged, path.relative(destination, instance.target));
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.cpSync(instance.source.directory, target, {
        recursive: true,
        filter(filename) {
          const relative = path.relative(instance.source.directory, filename);
          if (relative.split(path.sep).includes('node_modules')) return false;
          const stat = fs.lstatSync(filename);
          if (stat.isSymbolicLink()) {
            throw new Error(`Package content link refused: ${filename}`);
          }
          if (stat.isFile() && /\.(?:map|md|ts|mts|cts)$/i.test(path.basename(filename))) {
            return false;
          }
          return true;
        },
      });
    }
    if (statIfPresent(destination)) {
      fs.renameSync(destination, previous);
      backedUp = true;
    }
    try {
      fs.renameSync(staged, destination);
      installed = true;
    } catch (error) {
      if (backedUp) {
        try {
          fs.renameSync(previous, destination);
          backedUp = false;
        } catch (rollbackError) {
          throw new AggregateError([error, rollbackError], `Could not restore destination; previous files retained at ${previous}`);
        }
      }
      throw error;
    }
  } finally {
    // Never remove the backup if restoring it failed.
    if (!backedUp || installed) fs.rmSync(temporary, { recursive: true, force: true });
  }
  return { packages: packages.length };
}

module.exports = { stageApiDependencies };
