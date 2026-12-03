#!/usr/bin/env node

/**
 * Build script for AUTHORITY Desktop pack
 * Builds all apps for production bundling
 */

const { execSync } = require('child_process');
const path = require('path');
const fs = require('fs');

const ROOT = path.join(__dirname, '..', '..', '..');
const APPS = path.join(ROOT, 'apps');

function run(cmd, cwd) {
  console.log(`\n▶ ${cmd}`);
  execSync(cmd, {
    cwd,
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, PATH: process.env.PATH }
  });
}

function ensureDir(dir) {
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
}

console.log(' Building AUTHORITY Desktop Pack\n');

// 1. Build API
console.log('\n📦 [1/4] Building API...');
run('npm run build', path.join(APPS, 'api'));

// 2. Build Web (Next.js standalone)
console.log('\n📦 [2/4] Building Web...');
const webDir = path.join(APPS, 'web');
const webNextConfig = path.join(webDir, 'next.config.ts');
let webConfigModified = false;

// Temporarily add standalone output to next.config.ts
try {
  const config = fs.readFileSync(webNextConfig, 'utf8');
  if (!config.includes('output:')) {
    const modified = config.replace(
      'const nextConfig: NextConfig = {',
      'const nextConfig: NextConfig = {\n  output: \'standalone\','
    );
    fs.writeFileSync(webNextConfig, modified);
    webConfigModified = true;
  }
  run('npm run build', webDir);
} finally {
  // Restore original config
  if (webConfigModified) {
    const config = fs.readFileSync(webNextConfig, 'utf8');
    fs.writeFileSync(
      webNextConfig,
      config.replace("  output: 'standalone',\n", '')
    );
  }
}

// 3. Build Portal
console.log('\n📦 [3/4] Building Portal...');
run('npm run build', path.join(APPS, 'portal-pwa'));

// 4. Build X
console.log('\n📦 [4/4] Building X...');
run('npm run build', path.join(APPS, 'authority-x'));

// 5. Copy builds to electron resources
console.log('\n📦 Copying builds to Electron resources...');
const electronDir = path.join(APPS, 'electron');
const resourcesDir = path.join(electronDir, 'resources');
ensureDir(resourcesDir);

function copyDir(from, to, label) {
  if (!fs.existsSync(from)) {
    throw new Error(`Source introuvable : ${from}`);
  }
  fs.rmSync(to, { recursive: true, force: true });
  fs.cpSync(from, to, { recursive: true });
  console.log(`  ✓ ${label}`);
}

// Copy API dist (main.js at resources/api/main.js) — keep node_modules & prisma-schema
const apiDist = path.join(APPS, 'api', 'dist');
const apiDest = path.join(resourcesDir, 'api');
if (!fs.existsSync(apiDist)) {
  throw new Error(`Build API introuvable : ${apiDist}`);
}
ensureDir(apiDest);
for (const entry of fs.readdirSync(apiDest)) {
  if (entry === 'node_modules' || entry === 'prisma-schema') continue;
  fs.rmSync(path.join(apiDest, entry), { recursive: true, force: true });
}
fs.cpSync(apiDist, apiDest, { recursive: true });
console.log('  ✓ API dist');

// Prisma runtime: client generated at monorepo root
const apiNodeModules = path.join(apiDest, 'node_modules');
if (!fs.existsSync(apiNodeModules)) {
  throw new Error(
    `node_modules API manquant dans ${apiNodeModules}. ` +
    'Copiez-le depuis le monorepo (apps/api/node_modules + node_modules hoistés).'
  );
}
// npm workspace links are dereferenced when node_modules is staged here; they embed
// app sources (and the Electron dist/) and overflow MAX_PATH during installation.
for (const appDir of fs.readdirSync(APPS)) {
  const pkgPath = path.join(APPS, appDir, 'package.json');
  if (!fs.existsSync(pkgPath)) continue;
  const linked = path.join(apiNodeModules, JSON.parse(fs.readFileSync(pkgPath, 'utf8')).name);
  if (fs.existsSync(linked) && fs.statSync(linked).isDirectory()) {
    fs.rmSync(linked, { recursive: true, force: true });
    console.log(`  ✓ Lien workspace retiré : ${path.basename(linked)}`);
  }
}

// npm hoists workspace dependencies to the monorepo root. The installed app has no
// parent node_modules, so every API dependency (and its tree) must exist locally.
const rootNodeModules = path.join(path.dirname(APPS), 'node_modules');
const stagedDeps = new Set();
function findPackageDir(name) {
  const direct = path.join(rootNodeModules, name);
  if (fs.existsSync(path.join(direct, 'package.json'))) return direct;
  try {
    let dir = path.dirname(require.resolve(name, { paths: [rootNodeModules] }));
    while (dir && path.dirname(dir) !== dir) {
      const candidate = path.join(dir, 'package.json');
      if (fs.existsSync(candidate)) {
        try {
          if (JSON.parse(fs.readFileSync(candidate, 'utf8')).name === name) {
            return dir;
          }
        } catch (_) {}
      }
      dir = path.dirname(dir);
    }
  } catch (_) {}
  return null;
}
function stageDependency(name) {
  if (stagedDeps.has(name)) return;
  stagedDeps.add(name);
  let target = path.join(apiNodeModules, name);
  if (!fs.existsSync(target)) {
    const source = findPackageDir(name);
    if (!source) {
      throw new Error(`Dépendance API introuvable : ${name}`);
    }
    fs.cpSync(source, target, { recursive: true, dereference: true });
    console.log(`  ✓ Dépendance hoistée copiée : ${name}`);
  }
  const pkgPath = path.join(target, 'package.json');
  if (!fs.existsSync(pkgPath)) return;
  const deps = JSON.parse(fs.readFileSync(pkgPath, 'utf8')).dependencies || {};
  for (const dep of Object.keys(deps)) stageDependency(dep);
}
const apiPackage = JSON.parse(
  fs.readFileSync(path.join(APPS, 'api', 'package.json'), 'utf8'),
);
for (const dep of Object.keys(apiPackage.dependencies || {})) stageDependency(dep);

const rootPrismaClient = path.join(path.dirname(APPS), 'node_modules', '.prisma');
if (fs.existsSync(rootPrismaClient)) {
  copyDir(rootPrismaClient, path.join(apiNodeModules, '.prisma'), 'Prisma client généré');
}
if (!fs.existsSync(path.join(apiNodeModules, 'prisma', 'build', 'index.js'))) {
  throw new Error('Prisma CLI absent de resources/api/node_modules.');
}

// Prisma schema + migrations
const prismaDir = path.join(APPS, 'api', 'prisma');
const prismaDest = path.join(apiDest, 'prisma-schema');
fs.rmSync(prismaDest, { recursive: true, force: true });
ensureDir(prismaDest);
fs.copyFileSync(path.join(prismaDir, 'schema.prisma'), path.join(prismaDest, 'schema.prisma'));
fs.cpSync(path.join(prismaDir, 'migrations'), path.join(prismaDest, 'migrations'), { recursive: true });
console.log('  ✓ Prisma schema + migrations');

// Seed compile (esbuild bundles local TS imports, node_modules stay external)
console.log('\n🌱 Compiling seed...');
const esbuild = require(path.join(path.dirname(APPS), 'node_modules', 'esbuild'));
esbuild.buildSync({
  entryPoints: [path.join(prismaDir, 'seed.ts')],
  bundle: true,
  platform: 'node',
  format: 'cjs',
  packages: 'external',
  absWorkingDir: path.join(APPS, 'api'),
  outfile: path.join(prismaDest, 'seed.js'),
});
console.log('  ✓ Seed compilé');

// Copy Web standalone + static + public
const webStandalone = path.join(webDir, '.next', 'standalone');
const webDest = path.join(resourcesDir, 'web');
copyDir(webStandalone, webDest, 'Web standalone');

const webServerDir = path.join(webDest, 'apps', 'web');
if (!fs.existsSync(path.join(webServerDir, 'server.js'))) {
  throw new Error('server.js introuvable dans le build standalone (attendu: web/apps/web/server.js).');
}
const webStatic = path.join(webDir, '.next', 'static');
copyDir(webStatic, path.join(webServerDir, '.next', 'static'), 'Web static assets');

const webPublic = path.join(webDir, 'public');
if (fs.existsSync(webPublic)) {
  copyDir(webPublic, path.join(webServerDir, 'public'), 'Web public assets');
}

// Embedded PostgreSQL (portable 16.x)
const pgsqlDir = path.join(resourcesDir, 'pgsql');
const vendorPgsql = path.join(electronDir, 'vendor', 'pgsql');
if (!fs.existsSync(path.join(pgsqlDir, 'bin', process.platform === 'win32' ? 'initdb.exe' : 'initdb'))) {
  if (fs.existsSync(vendorPgsql)) {
    copyDir(vendorPgsql, pgsqlDir, 'PostgreSQL portable');
  } else {
    throw new Error(
      'PostgreSQL portable absent de resources/pgsql. ' +
      'Placez une distribution PostgreSQL 16 dans apps/electron/vendor/pgsql (bin, lib, share).'
    );
  }
} else {
  console.log('  ✓ PostgreSQL portable déjà présent');
}

// Node runtime (les modules natifs de l'API exigent un vrai node, pas Electron)
const nodeDir = path.join(resourcesDir, 'node');
ensureDir(nodeDir);
const nodeFile = process.platform === 'win32' ? 'node.exe' : 'node';
if (path.basename(process.execPath).toLowerCase().startsWith('node')) {
  fs.copyFileSync(process.execPath, path.join(nodeDir, nodeFile));
  console.log('  ✓ Node runtime embarqué');
} else {
  throw new Error('Build lancé hors de Node : runtime requis pour l’API.');
}

// Copy Portal out
const portalOut = path.join(APPS, 'portal-pwa', 'out');
const portalDest = path.join(resourcesDir, 'portal');
if (fs.existsSync(portalOut)) {
  fs.cpSync(portalOut, portalDest, { recursive: true });
  console.log('  ✓ Portal out copied');
}

// Copy X dist
const xDist = path.join(APPS, 'authority-x', 'dist');
const xDest = path.join(resourcesDir, 'x');
if (fs.existsSync(xDist)) {
  fs.cpSync(xDist, xDest, { recursive: true });
  console.log('  ✓ X dist copied');
}

console.log('\n✅ Build complete!');
console.log(`Resources in: ${resourcesDir}`);
