'use strict';

const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { stageApiDependencies } = require('./stage-api-dependencies');

function writePackage(directory, manifest, files = {}) {
  fs.mkdirSync(directory, { recursive: true });
  fs.writeFileSync(path.join(directory, 'package.json'), JSON.stringify(manifest, null, 2));
  for (const [name, content] of Object.entries(files)) {
    const filename = path.join(directory, name);
    fs.mkdirSync(path.dirname(filename), { recursive: true });
    fs.writeFileSync(filename, content);
  }
}

function fixture() {
  const base = fs.mkdtempSync(path.join(os.tmpdir(), 'authority-stage-'));
  const repo = path.join(base, 'repo');
  const api = path.join(repo, 'apps', 'api');
  writePackage(api, {
    name: 'api',
    dependencies: { hoisted: '1.0.0', '@scope/pkg': '2.0.0', 'local-only': '7.0.0' },
    devDependencies: { 'dev-only': '1.0.0' },
  }, { 'node_modules/local-only/package.json': JSON.stringify({ name: 'local-only', version: '7.0.0' }) });
  writePackage(path.join(repo, 'node_modules', 'hoisted'), { name: 'hoisted', version: '1.0.0' },
    { 'node_modules/nested/package.json': JSON.stringify({ name: 'nested', version: '1.0.0' }) });
  fs.writeFileSync(path.join(repo, 'node_modules', 'hoisted', 'node_modules', 'nested', 'index.js'), '');
  writePackage(path.join(repo, 'node_modules', 'nested'), { name: 'nested', version: '2.0.0' });
  writePackage(path.join(repo, 'node_modules', '@scope', 'pkg'), { name: '@scope/pkg', version: '2.0.0' },
    { 'package.json': JSON.stringify({ name: '@scope/pkg', version: '2.0.0', dependencies: { shared: '1.0.0' } }) });
  writePackage(path.join(repo, 'node_modules', 'shared'), { name: 'shared', version: '1.0.0' },
    {
      'index.js': 'module.exports = 1;',
      'index.js.map': '{}',
      'index.d.ts': 'export {};',
      'types.ts': 'export type X = 1;',
      'README.md': '# shared',
    });
  writePackage(path.join(repo, 'node_modules', 'prisma'), { name: 'prisma', version: '6.0.0' },
    { 'build/index.js': '' });
  return { base, repo, api, destination: path.join(base, 'out', 'node_modules') };
}

test('stages hoisted, scoped, prisma and local packages without recursive copies', () => {
  const { base, repo, destination } = fixture();
  try {
    const result = stageApiDependencies({ repoRoot: repo, destination });
    assert.equal(result.packages, 5);
    for (const name of ['hoisted', '@scope/pkg', 'shared', 'prisma']) {
      assert.ok(fs.existsSync(path.join(destination, name, 'package.json')), name);
    }
    assert.equal(fs.existsSync(path.join(destination, 'hoisted', 'node_modules')), false);
    assert.equal(fs.existsSync(path.join(destination, 'dev-only')), false);
    assert.ok(fs.readFileSync(path.join(destination, '@scope/pkg/package.json'), 'utf8').includes('shared'));
    assert.ok(fs.existsSync(path.join(destination, 'shared', 'index.js')));
    for (const pruned of ['index.js.map', 'index.d.ts', 'types.ts', 'README.md']) {
      assert.equal(fs.existsSync(path.join(destination, 'shared', pruned)), false, pruned);
    }
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});

test('refuses workspace links and missing required dependencies, keeping the previous output', () => {
  const { base, repo, destination } = fixture();
  try {
    fs.mkdirSync(destination, { recursive: true });
    fs.writeFileSync(path.join(destination, 'keep.txt'), 'previous');
    writePackage(path.join(repo, 'node_modules', 'linked'), { name: 'linked', version: '1.0.0' });
    fs.symlinkSync(path.join(repo, 'node_modules', 'linked'), path.join(repo, 'node_modules', 'alias'), 'junction');
    const api = path.join(repo, 'apps', 'api', 'package.json');
    fs.writeFileSync(api, JSON.stringify({ name: 'api', dependencies: { alias: '1.0.0' } }));
    assert.throws(() => stageApiDependencies({ repoRoot: repo, destination }), /link refused/);
    assert.equal(fs.readFileSync(path.join(destination, 'keep.txt'), 'utf8'), 'previous');

    fs.writeFileSync(api, JSON.stringify({ name: 'api', dependencies: { absent: '1.0.0' } }));
    assert.throws(() => stageApiDependencies({ repoRoot: repo, destination }), /Missing required dependency "absent"/);
    assert.equal(fs.readFileSync(path.join(destination, 'keep.txt'), 'utf8'), 'previous');
  } finally {
    fs.rmSync(base, { recursive: true, force: true });
  }
});
