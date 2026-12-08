'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { createOwnerAccountGuard, parseWhoamiSid } = require('./owner-account');

const OWNER_SID = 'S-1-5-21-1234567890-2345678901-3456789012-1001';
const OTHER_SID = 'S-1-5-21-1234567890-2345678901-3456789012-1002';
const DATA_DIR = 'C:\\Users\\Account With Spaces\\AppData\\Roaming\\authority-desktop';
const csv = (sid = OWNER_SID, name = 'PC\\owner') => `"${name}","${sid}"\r\n`;

function fixture(options = {}) {
  const state = { record: csv(), output: csv(), reads: [], calls: [] };
  const guard = createOwnerAccountGuard({
    userDataDir: () => DATA_DIR,
    platform: 'win32',
    systemRoot: 'C:\\Windows With Spaces',
    readFileSync(file, encoding) {
      state.reads.push({ file, encoding });
      if (state.readError) throw state.readError;
      return state.record;
    },
    runWhoami(executable, args, settings) {
      state.calls.push({ executable, args, settings });
      if (state.runError) throw state.runError;
      return state.output;
    },
    ...options,
  });
  return { guard, state };
}

// All guard tests inject the process runner: no real whoami or Electron.
test('accepts a matching SID, even after the account name changes', () => {
  const { guard, state } = fixture();
  state.output = csv(OWNER_SID, 'DOMAIN\\renamed');
  assert.equal(guard(), true);
});

test('rejects the same account name with a different SID', () => {
  const { guard, state } = fixture();
  state.output = csv(OTHER_SID);
  assert.equal(guard(), false);
});

test('uses absolute paths with spaces, separate arguments and no shell', () => {
  const { guard, state } = fixture();
  assert.equal(guard(), true);
  assert.deepEqual(state.reads, [{ file: path.join(DATA_DIR, 'owner.sid'), encoding: 'utf8' }]);
  assert.deepEqual(state.calls, [{
    executable: 'C:\\Windows With Spaces\\System32\\whoami.exe',
    args: ['/user', '/fo', 'csv', '/nh'],
    settings: {
      encoding: 'utf8', shell: false, windowsHide: true, timeout: 5000, maxBuffer: 4096,
    },
  }]);
});

for (const code of ['ENOENT', 'EACCES', 'EIO']) {
  test(`denies a missing/unreadable owner.sid (${code}), without username fallback`, () => {
    const { guard, state } = fixture();
    state.readError = Object.assign(new Error(code), { code });
    assert.equal(guard(), false);
    assert.equal(state.calls.length, 0);
    assert.deepEqual(state.reads, [{ file: path.join(DATA_DIR, 'owner.sid'), encoding: 'utf8' }]);
  });
}

for (const record of ['', ' \r\n\t', 'PC\\owner', OWNER_SID, csv('S-1-5-invalid')]) {
  test(`denies empty/legacy/invalid owner data: ${JSON.stringify(record)}`, () => {
    const { guard, state } = fixture();
    state.record = record;
    assert.equal(guard(), false);
    assert.equal(state.calls.length, 0);
  });
}

for (const code of ['ENOENT', 'ETIMEDOUT', 'EACCES', 'nonzero-exit']) {
  test(`denies and caches whoami failure (${code}), even with stdout`, () => {
    const { guard, state } = fixture();
    state.runError = Object.assign(new Error(code), { code, status: 1, stdout: csv() });
    assert.equal(guard(), false);
    state.runError = null;
    assert.equal(guard(), false);
    assert.equal(state.calls.length, 1);
  });
}

for (const output of ['', 'ERROR: unavailable', csv('S-1-5-bad'), csv() + csv()]) {
  test(`denies invalid whoami output: ${JSON.stringify(output)}`, () => {
    const { guard, state } = fixture();
    state.output = output;
    assert.equal(guard(), false);
    state.output = csv();
    assert.equal(guard(), false);
    assert.equal(state.calls.length, 1);
  });
}

test('caches process SID but rechecks the owner file for each authorization', () => {
  const { guard, state } = fixture();
  assert.equal(guard(), true);
  assert.equal(guard(), true);
  state.record = csv(OTHER_SID);
  assert.equal(guard(), false);
  state.record = '';
  assert.equal(guard(), false);
  state.readError = Object.assign(new Error('removed'), { code: 'ENOENT' });
  assert.equal(guard(), false);
  assert.equal(state.calls.length, 1);
  assert.equal(state.reads.length, 5);
});

test('denies failure to resolve the owner directory', () => {
  const { guard, state } = fixture({ userDataDir: () => { throw new Error('unavailable'); } });
  assert.equal(guard(), false);
  assert.equal(state.calls.length, 0);
});

test('denies packaged non-Windows execution without querying identity', () => {
  const { guard, state } = fixture({ platform: 'linux' });
  assert.equal(guard(), false);
  assert.equal(state.reads.length, 0);
  assert.equal(state.calls.length, 0);
});

for (const systemRoot of ['', null, 'Windows', '\\Windows', 'C:Windows']) {
  test(`denies a missing/non-absolute Windows system root: ${JSON.stringify(systemRoot)}`, () => {
    const { guard, state } = fixture({ systemRoot });
    assert.equal(guard(), false);
    assert.equal(guard(), false);
    assert.equal(state.calls.length, 0);
  });
}

test('strict CSV parser accepts valid local/domain and cloud account SIDs', () => {
  assert.equal(parseWhoamiSid(csv()), OWNER_SID);
  assert.equal(parseWhoamiSid(csv(OWNER_SID, 'PC\\name, with ""quote""')), OWNER_SID);
  const cloudSid = 'S-1-12-1-1234567890-2345678901-3456789012-4294967295';
  assert.equal(parseWhoamiSid(csv(cloudSid)), cloudSid);
  const maxSid = `S-1-281474976710655${'-4294967295'.repeat(15)}`;
  assert.equal(parseWhoamiSid(csv(maxSid)), maxSid);
});

test('strict CSV parser rejects malformed, overflowing and ambiguous SID data', () => {
  const invalid = [
    null, Buffer.from(csv()), csv('', ''), csv(OWNER_SID, ''),
    csv('S-2-5-21-1'), csv('s-1-5-21-1'), csv('S-1-5'),
    csv('S-1-05-21-1'), csv('S-1-5-021-1'), csv('S-1-5--1'),
    csv('S-1-281474976710656-1'), csv('S-1-5-4294967296'),
    csv(`S-1-5${'-1'.repeat(16)}`), csv(`S-1-5-${'9'.repeat(100)}`),
    csv() + csv(), `prefix${csv()}`, `${csv().trim()},"extra"`,
    `"User Name","SID"\r\n${csv()}`, csv(OWNER_SID, 'PC\\bad\nname'),
    csv(OWNER_SID, 'PC\\bad\x00name'), 'x'.repeat(4097),
  ];
  for (const value of invalid) assert.equal(parseWhoamiSid(value), null, String(value));
});

// Exercise only the edited UI gate, never load Electron or start the main app.
const mainSource = fs.readFileSync(path.join(__dirname, 'main.js'), 'utf8');
const gateSource = mainSource.slice(
  mainSource.indexOf('// Hidden Control Center access:'),
  mainSource.indexOf('\nfunction logsDir()'),
);

function uiGate({ isDev = false, ownerAllowed = false, flag = false, env = {} } = {}) {
  const state = { ownerChecks: 0, opened: 0 };
  const context = vm.createContext({
    isDev, path, process: { env }, userDataDir: () => DATA_DIR,
    require(name) {
      assert.equal(name, './owner-account');
      return { createOwnerAccountGuard: () => () => {
        state.ownerChecks += 1;
        return ownerAllowed;
      } };
    },
    fs: { existsSync: () => flag },
    mainWindow: {
      isDestroyed: () => false,
      loadURL(url) {
        assert.equal(url, 'http://127.0.0.1:3000/super-admin/login');
        state.opened += 1;
        return Promise.resolve();
      },
    },
    WEB_PORT: 3000,
  });
  vm.runInContext(gateSource, context);
  return { state, context };
}

test('preserves the development exception without querying the owner', () => {
  const { state, context } = uiGate({ isDev: true });
  assert.equal(context.controlCenterEnabled(), true);
  context.openControlCenter();
  assert.equal(state.ownerChecks, 0);
  assert.equal(state.opened, 1);
});

test('neither console.flag nor AUTHORITY_CC bypasses the SID gate or direct opening', () => {
  const { state, context } = uiGate({ flag: true, env: { AUTHORITY_CC: '1' } });
  assert.equal(context.controlCenterEnabled(), false);
  context.openControlCenter();
  assert.equal(state.opened, 0);
});

test('packaged matching owner still requires flag or explicit environment activation', () => {
  for (const activation of [{}, { flag: true }, { env: { AUTHORITY_CC: '1' } }]) {
    const { state, context } = uiGate({ ownerAllowed: true, ...activation });
    const enabled = Boolean(activation.flag || activation.env);
    assert.equal(context.controlCenterEnabled(), enabled);
    context.openControlCenter();
    assert.equal(state.opened, enabled ? 1 : 0);
  }
});
