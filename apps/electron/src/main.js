'use strict';

const {
  app,
  BrowserWindow,
  shell,
  Menu,
  dialog,
  ipcMain,
  screen,
  globalShortcut,
  safeStorage,
  Tray,
  Notification,
} = require('electron');
const path = require('path');
const os = require('os');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const { registerUpdateIpc } = require('./updates');
const { registerRemoteAccessIpc } = require('./remote-access');

const isDev = !app.isPackaged;
if (process.platform === 'win32') {
  // Windows native toast identity (provisional-account reminders).
  app.setAppUserModelId('com.authority.erp');
}
const WEB_PORT = 3000;
const API_PORT = 3001;
const PG_PORT_DEFAULT = 5433;
let PG_PORT = PG_PORT_DEFAULT;
const PG_USER = 'authority';
const PG_DB = 'authority';
const MAX_STARTUP_WAIT = 180000;
const MAX_PG_WAIT = 30000;

let mainWindow = null;
let updateService = null;
let apiProcess = null;
let webProcess = null;
let portalServer = null;
let xServer = null;
let xWindow = null;
let xSummonServer = null;
const X_PALETTE_WIDTH = 560;
const X_PALETTE_HEIGHT = 520;
let PORTAL_PORT = 3002;
let X_PORT = 3003;
let pgStartedByUs = false;
let shuttingDown = false;
let bootFailed = false;
let loadingReady = Promise.resolve();
let xOpeningAuthority = false;
let xShortcut = 'CommandOrControl+Shift+X';
let xShortcutEnabled = true;
let xShortcutConflict = null;
let xTheme = 'dark';
let tray = null;
let provisionalTimer = null;
let provisionalState = null;
let lastNotification = null;
let isQuitting = false;
const expiryNotified = new Set();
const PROVISIONAL_POLL_MS = 60000;
const EXPIRY_THRESHOLDS_MS = [172800000, 86400000, 43200000, 21600000, 3600000];

function resourcesRoot() {
  return path.join(isDev ? path.join(__dirname, '..') : process.resourcesPath, 'resources');
}

function userDataDir() {
  return app.getPath('userData');
}

// Hidden Control Center access: the local SID gate supplements server authentication.
const { createOwnerAccountGuard } = require('./owner-account');
const ownerAccountAllowed = createOwnerAccountGuard({ userDataDir });

function controlCenterEnabled() {
  if (isDev) return true;
  if (!ownerAccountAllowed()) return false;
  if (process.env.AUTHORITY_CC === '1') return true;
  try {
    return fs.existsSync(path.join(userDataDir(), 'console.flag'));
  } catch {
    return false;
  }
}

function openControlCenter() {
  if (!controlCenterEnabled()) return;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow
    .loadURL(`http://127.0.0.1:${WEB_PORT}/super-admin/login`)
    .catch((error) => log('WINDOW', `loadURL: ${error}`));
}

function logsDir() {
  const dir = path.join(userDataDir(), 'logs');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function logFile() {
  return path.join(logsDir(), 'authority.log');
}

function log(tag, message) {
  const line = `[${new Date().toISOString()}] [${tag}] ${message}`;
  try {
    fs.appendFileSync(logFile(), line + '\n');
  } catch (_) {}
  console.log(line);
}

function pgDir() {
  return path.join(resourcesRoot(), 'pgsql');
}

function pgExe(name) {
  const file = process.platform === 'win32' ? `${name}.exe` : name;
  return path.join(pgDir(), 'bin', file);
}

function pgDataDir() {
  return path.join(userDataDir(), 'pgdata');
}

function pgLogFile() {
  return path.join(logsDir(), 'postgres.log');
}

function apiDir() {
  return path.join(resourcesRoot(), 'api');
}

function nodeBinary() {
  const file = process.platform === 'win32' ? 'node.exe' : 'node';
  const bundled = path.join(resourcesRoot(), 'node', file);
  return fs.existsSync(bundled) ? bundled : process.execPath;
}

function apiEntry() {
  return path.join(apiDir(), 'main.js');
}

function prismaSchemaPath() {
  return path.join(apiDir(), 'prisma-schema', 'schema.prisma');
}

function seedScriptPath() {
  return path.join(apiDir(), 'prisma-schema', 'seed.js');
}

function envFilePath() {
  return path.join(userDataDir(), '.env');
}

function seedFlagPath() {
  return path.join(userDataDir(), 'seeded.flag');
}

function databaseUrl() {
  return `postgresql://${PG_USER}@127.0.0.1:${PG_PORT}/${PG_DB}?schema=public`;
}

function readEnvFile() {
  const map = {};
  try {
    const raw = fs.readFileSync(envFilePath(), 'utf8');
    for (const line of raw.split(/\r?\n/)) {
      const trimmed = line.trim();
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eq = trimmed.indexOf('=');
      if (eq <= 0) continue;
      map[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1).trim();
    }
  } catch (_) {}
  return map;
}

function writeEnvFile(map) {
  const body = Object.keys(map)
    .sort()
    .map((key) => `${key}=${map[key]}`)
    .join('\n');
  fs.writeFileSync(envFilePath(), body + '\n', 'utf8');
}

function randomHex(bytes) {
  return crypto.randomBytes(bytes).toString('hex');
}

function ensureEnv() {
  const env = readEnvFile();
  env.NODE_ENV = 'production';
  env.AUTHORITY_ENV = 'production';
  env.DATABASE_URL = databaseUrl();
  env.PORT = String(API_PORT);
  env.WEB_PORT = String(WEB_PORT);
  env.AUTHORITY_API_ORIGIN = `http://127.0.0.1:${API_PORT}`;
  env.AUTHORITY_WEB_ORIGIN = `http://127.0.0.1:${WEB_PORT}`;
  // L'API embarquée reste sur la boucle locale : l'exposition réseau passe
  // uniquement par le web (proxy Next) et Tailscale Serve.
  env.AUTHORITY_API_HOST = '127.0.0.1';

  // Provisionnement du Super Admin au premier démarrage : les valeurs fournies
  // par l'opérateur (variables d'environnement système au moment de
  // l'installation) sont reprises une seule fois dans le .env local, puis
  // consommées par le seed. Aucun identifiant n'est embarqué dans le build.
  for (const key of [
    'AUTHORITY_SUPER_ADMIN_USERNAME',
    'AUTHORITY_SUPER_ADMIN_EMAIL',
    'AUTHORITY_SUPER_ADMIN_PASSWORD',
    'AUTHORITY_SUPER_ADMIN_TOTP_SECRET',
  ]) {
    if (!env[key] && process.env[key]) env[key] = process.env[key];
  }

  if (!env.AUTHORITY_MFA_ENCRYPTION_KEY || env.AUTHORITY_MFA_ENCRYPTION_KEY.length !== 64) {
    env.AUTHORITY_MFA_ENCRYPTION_KEY = randomHex(32);
  }
  if (!env.AUTHORITY_LICENSE_DEV_SIGNING_KEY || env.AUTHORITY_LICENSE_DEV_SIGNING_KEY.length < 16) {
    env.AUTHORITY_LICENSE_DEV_SIGNING_KEY = randomHex(24);
  }

  delete env.REDIS_URL;
  writeEnvFile(env);
  return env;
}
const { buildSplashHtml } = require('./splash-html');

// Graine du ciel (constellations) partagée entre l'écran de démarrage et la
// page d'authentification pour que le volet 70 % reste identique.
const SPLASH_SKY_SEED = Math.floor(Math.random() * 0xffffffff) >>> 0;

function brandWordmarkDataUri() {
  const candidates = [
    path.join(resourcesRoot(), 'web', 'apps', 'web', 'public', 'brand', 'authority-wordmark.svg'),
    path.join(resourcesRoot(), 'web', 'public', 'brand', 'authority-wordmark.svg'),
    path.join(resourcesRoot(), 'web', 'brand', 'authority-wordmark.svg'),
    path.join(__dirname, '..', '..', 'web', 'public', 'brand', 'authority-wordmark.svg'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return 'data:image/svg+xml;base64,' + fs.readFileSync(candidate).toString('base64');
      }
    } catch (_) {}
  }
  return '';
}

function companyLogoDataUri() {
  const candidates = [
    path.join(resourcesRoot(), 'web', 'apps', 'web', 'public', 'brand', 'company-logo.png'),
    path.join(resourcesRoot(), 'web', 'public', 'brand', 'company-logo.png'),
    path.join(resourcesRoot(), 'web', 'brand', 'company-logo.png'),
    path.join(__dirname, '..', '..', 'web', 'public', 'brand', 'company-logo.png'),
  ];
  for (const candidate of candidates) {
    try {
      if (fs.existsSync(candidate)) {
        return 'data:image/png;base64,' + fs.readFileSync(candidate).toString('base64');
      }
    } catch (_) {}
  }
  return '';
}

function loadingHtml() {
  return buildSplashHtml({
    wordmarkDataUri: brandWordmarkDataUri(),
    companyLogoDataUri: companyLogoDataUri(),
    version: app.getVersion(),
    seed: SPLASH_SKY_SEED,
  });
}

const STAGE_PROGRESS = { db: [6, 24], migrate: [30, 56], api: [62, 86], web: [90, 100] };

function runJs(code) {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  mainWindow.webContents.executeJavaScript(code).catch(() => {});
}

function stage(id, state, text) {
  const box = STAGE_PROGRESS[id];
  if (box && state === 'run') runJs(`__authProgress(${box[0]})`);
  runJs(`__authStage(${JSON.stringify(id)}, ${JSON.stringify(state)}, ${JSON.stringify(text || '')})`);
}

function progress(pct) {
  runJs(`__authProgress(${pct})`);
}

function fileFeed(filePath, state) {
  if (!filePath) return;
  const raw = String(filePath);
  const rel = path.isAbsolute(raw) ? path.relative(resourcesRoot(), raw) : raw;
  const label = rel && !rel.startsWith('..')
    ? rel.split(path.sep).join('/')
    : path.basename(raw);
  runJs(`__authFile(${JSON.stringify(label)}, ${JSON.stringify(state)})`);
}

function fail(message) {
  bootFailed = true;
  log('BOOT', `ECHEC: ${message}`);
  runJs(`__authError(${JSON.stringify(message)})`);
}
function runProcess(command, args, options) {
  const opts = options || {};
  return new Promise((resolve) => {
    let child;
    try {
      child = spawn(command, args, {
        cwd: opts.cwd,
        env: opts.env || process.env,
        windowsHide: true,
        stdio: opts.ignoreOutput ? 'ignore' : ['ignore', 'pipe', 'pipe'],
      });
    } catch (error) {
      resolve({ code: -1, stdout: '', stderr: String(error) });
      return;
    }

    if (opts.ignoreOutput) {
      child.on('error', (error) => resolve({ code: -1, stdout: '', stderr: String(error) }));
      child.on('close', (code) => resolve({ code: code == null ? -1 : code, stdout: '', stderr: '' }));
      return;
    }

    let stdout = '';
    let stderr = '';
    let settled = false;
    const finish = (result) => {
      if (settled) return;
      settled = true;
      resolve(result);
    };

    const timer = opts.timeout
      ? setTimeout(() => {
          try { child.kill(); } catch (_) {}
          finish({ code: -2, stdout, stderr: stderr + '\n(timeout)' });
        }, opts.timeout)
      : null;

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
      if (opts.onLine) chunk.toString().split(/\r?\n/).forEach((line, i, arr) => {
        if (line && i < arr.length - 1) opts.onLine(line);
      });
    });
    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
      if (opts.onLine) chunk.toString().split(/\r?\n/).forEach((line, i, arr) => {
        if (line && i < arr.length - 1) opts.onLine(line);
      });
    });
    child.on('error', (error) => {
      if (timer) clearTimeout(timer);
      finish({ code: -1, stdout, stderr: String(error) });
    });
    child.on('close', (code) => {
      if (timer) clearTimeout(timer);
      finish({ code: code == null ? -1 : code, stdout, stderr });
    });
  });
}

function nodeExec(args, options) {
  const opts = options || {};
  const binary = nodeBinary();
  const env = Object.assign({}, opts.env || process.env);
  if (binary === process.execPath) env.ELECTRON_RUN_AS_NODE = '1';
  return runProcess(binary, args, {
    cwd: opts.cwd,
    timeout: opts.timeout,
    onLine: opts.onLine,
    env,
  });
}

function isPortOpen(port, host) {
  return new Promise((resolve) => {
    const socket = net.connect({ port, host: host || '127.0.0.1' });
    let done = false;
    const end = (value) => {
      if (done) return;
      done = true;
      socket.destroy();
      resolve(value);
    };
    socket.setTimeout(800);
    socket.once('connect', () => end(true));
    socket.once('timeout', () => end(false));
    socket.once('error', () => end(false));
  });
}

async function waitForPort(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await isPortOpen(port)) return true;
    await new Promise((r) => setTimeout(r, 350));
  }
  return false;
}

async function findFreePort(start, tries) {
  for (let index = 0; index < tries; index += 1) {
    const port = start + index;
    if (!(await isPortOpen(port))) return port;
  }
  return 0;
}

function pgClusterReady() {
  return fs.existsSync(path.join(pgDataDir(), 'PG_VERSION'));
}

function pgIsRunning() {
  const result = spawnSync(pgExe('pg_ctl'), ['-D', pgDataDir(), 'status'], {
    windowsHide: true,
    encoding: 'utf8',
  });
  return result.status === 0;
}

async function initCluster() {
  if (pgClusterReady()) return true;

  fs.mkdirSync(pgDataDir(), { recursive: true });
  log('PG', `initialisation du cluster dans ${pgDataDir()}`);
  const result = await runProcess(
    pgExe('initdb'),
    ['-D', pgDataDir(), '-U', PG_USER, '-A', 'trust', '-E', 'UTF8', '--locale=C'],
    { timeout: 120000 },
  );
  if (result.code !== 0) {
    log('PG', `initdb a echoue (${result.code}): ${result.stderr}`);
    return false;
  }
  log('PG', 'cluster initialise');
  return true;
}

async function startCluster() {
  if (pgIsRunning()) {
    log('PG', 'instance locale deja active, redemarrage sur le port choisi');
    await runProcess(
      pgExe('pg_ctl'),
      ['-D', pgDataDir(), '-m', 'fast', '-w', 'stop'],
      { timeout: 30000, ignoreOutput: true },
    );
  }
  log('PG', `demarrage sur 127.0.0.1:${PG_PORT}`);
  pgStartedByUs = true;
  const result = await runProcess(
    pgExe('pg_ctl'),
    [
      '-D', pgDataDir(),
      '-o', `-p ${PG_PORT} -c listen_addresses=127.0.0.1 -c shared_buffers=64MB`,
      '-l', pgLogFile(),
      '-w',
      'start',
    ],
    { timeout: 45000, ignoreOutput: true },
  );
  if (result.code !== 0) {
    log('PG', `pg_ctl start a renvoye ${result.code}, verification du port`);
  }
  if (await waitForPort(PG_PORT, MAX_PG_WAIT)) {
    log('PG', 'moteur pret');
    return true;
  }
  log('PG', 'le port PostgreSQL ne repond pas');
  return false;
}

function stopCluster() {
  if (!pgStartedByUs) return;
  try {
    log('PG', 'arret du cluster');
    spawnSync(pgExe('pg_ctl'), ['-D', pgDataDir(), '-m', 'fast', '-w', 'stop'], {
      windowsHide: true,
      stdio: 'ignore',
      timeout: 20000,
    });
  } catch (error) {
    log('PG', `arret force impossible: ${error}`);
  }
  pgStartedByUs = false;
}

async function ensureDatabase() {
  const check = await runProcess(
    pgExe('psql'),
    [
      '-h', '127.0.0.1', '-p', String(PG_PORT), '-U', PG_USER, '-d', 'postgres',
      '-tAc', `SELECT 1 FROM pg_database WHERE datname='${PG_DB}'`,
    ],
    { timeout: 20000 },
  );
  if (check.code !== 0) {
    log('PG', `verification base impossible: ${check.stderr}`);
    return false;
  }
  if (check.stdout.trim() === '1') return true;

  log('PG', `creation de la base ${PG_DB}`);
  const created = await runProcess(
    pgExe('createdb'),
    ['-h', '127.0.0.1', '-p', String(PG_PORT), '-U', PG_USER, '-E', 'UTF8', PG_DB],
    { timeout: 20000 },
  );
  if (created.code !== 0) {
    log('PG', `createdb a echoue: ${created.stderr}`);
    return false;
  }
  return true;
}
function prismaCliPath() {
  return path.join(apiDir(), 'node_modules', 'prisma', 'build', 'index.js');
}

async function runMigrations(env) {
  log('PRISMA', 'migrate deploy');
  const result = await nodeExec(
    [prismaCliPath(), 'migrate', 'deploy', '--schema', prismaSchemaPath()],
    { cwd: apiDir(), env, timeout: 600000, onLine: (line) => log('PRISMA', line) },
  );
  if (result.code !== 0) {
    const detail = (result.stderr || result.stdout || '').trim().split(/\r?\n/).slice(-6).join(' ');
    log('PRISMA', `echec (${result.code}): ${detail}`);
    return { ok: false, detail };
  }
  return { ok: true };
}

function migrationFolders() {
  const directory = path.join(apiDir(), 'prisma-schema', 'migrations');
  let entries;
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch (_) {
    return [];
  }
  return entries
    .filter((entry) => entry.isDirectory())
    .map((entry) => ({
      name: entry.name,
      file: path.join(directory, entry.name, 'migration.sql'),
    }));
}

// The Prisma CLI costs several seconds per launch. Check that every bundled
// migration is already finished with the same SQL checksum; run the CLI only
// when a migration is missing, pending or modified.
async function migrationsUpToDate() {
  const folders = migrationFolders();
  if (!folders.length) return false;
  const result = await runProcess(
    pgExe('psql'),
    [
      '-h', '127.0.0.1', '-p', String(PG_PORT), '-U', PG_USER, '-d', PG_DB,
      '-tA', '-F', '|', '-c',
      `SELECT migration_name || '|' || COALESCE(checksum, '') || '|' || ` +
        `CASE WHEN finished_at IS NOT NULL THEN 'done' ` +
        `WHEN rolled_back_at IS NOT NULL THEN 'rolled_back' ELSE 'pending' END ` +
        `FROM "_prisma_migrations"`,
    ],
    { timeout: 60000 },
  );
  if (result.code !== 0) return false;
  const applied = new Map();
  for (const line of result.stdout.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const [name, checksum = '', state = ''] = trimmed.split('|');
    if (!name) return false;
    if (state === 'pending') return false;
    if (state === 'done') {
      const checksums = applied.get(name) || [];
      checksums.push(checksum);
      applied.set(name, checksums);
    }
  }
  // Older databases may retain legacy applied rows that are no longer shipped.
  // Only the shipped migrations must be present, finished and unchanged.
  for (const folder of folders) {
    const checksums = applied.get(folder.name);
    if (!checksums || !checksums.length) return false;
    let candidates;
    try {
      const buffer = fs.readFileSync(folder.file);
      const text = buffer.toString('utf8').replace(/\r\n?/g, '\n');
      candidates = [
        crypto.createHash('sha256').update(buffer).digest('hex'),
        crypto.createHash('sha256').update(text).digest('hex'),
        crypto.createHash('sha256').update(text.replace(/\n/g, '\r\n')).digest('hex'),
      ];
    } catch (_) {
      return false;
    }
    if (!candidates.some((checksum) => checksums.includes(checksum))) return false;
  }
  return true;
}

async function runSeed(env) {
  if (fs.existsSync(seedFlagPath())) {
    log('SEED', 'deja effectue');
    return { ok: true, skipped: true };
  }
  if (!fs.existsSync(seedScriptPath())) {
    log('SEED', 'script absent, ignore');
    return { ok: true, skipped: true };
  }
  log('SEED', 'initialisation des donnees de reference');
  const result = await nodeExec([seedScriptPath()], {
    cwd: apiDir(),
    env: Object.assign({}, env, { AUTHORITY_ALLOW_SEED: '1' }),
    timeout: 900000,
    onLine: (line) => log('SEED', line),
  });
  if (result.code !== 0) {
    const detail = (result.stderr || result.stdout || '').trim().split(/\r?\n/).slice(-6).join(' ');
    log('SEED', `echec (${result.code}): ${detail}`);
    return { ok: false, detail };
  }
  fs.writeFileSync(seedFlagPath(), new Date().toISOString(), 'utf8');
  return { ok: true };
}

function childEnv(base) {
  const env = Object.assign({}, process.env, base);
  if (nodeBinary() === process.execPath) env.ELECTRON_RUN_AS_NODE = '1';
  return env;
}

function startApi(env) {
  const entry = apiEntry();
  if (!fs.existsSync(entry)) {
    fail('Moteur API introuvable dans le pack. Reinstallez AUTHORITY.');
    return false;
  }
  log('API', `demarrage ${entry}`);
  const apiEnv = childEnv(env);
  if (app.isPackaged) apiEnv.AUTHORITY_LICENSE_ENFORCE = '1';
  apiProcess = spawn(nodeBinary(), [entry], {
    cwd: apiDir(),
    env: apiEnv,
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  apiProcess.stdout.on('data', (chunk) => log('API', chunk.toString().trimEnd()));
  apiProcess.stderr.on('data', (chunk) => log('API', chunk.toString().trimEnd()));
  apiProcess.on('error', (error) => fail(`Service metier: ${error.message}`));
  apiProcess.on('close', (code) => {
    log('API', `arret (code ${code})`);
    if (!shuttingDown && code !== 0) fail(`Le service metier s'est arrete (code ${code}). Consultez les journaux.`);
  });
  return true;
}

function findWebServer() {
  const candidates = [
    path.join(resourcesRoot(), 'web', 'apps', 'web', 'server.js'),
    path.join(resourcesRoot(), 'web', 'server.js'),
  ];
  return candidates.find((file) => fs.existsSync(file)) || null;
}

function startWeb(env) {
  const server = findWebServer();
  if (!server) {
    fail('Interface web introuvable dans le pack. Reinstallez AUTHORITY.');
    return false;
  }
  const cwd = path.dirname(server);
  log('WEB', `demarrage ${server}`);
  webProcess = spawn(nodeBinary(), [server], {
    cwd,
    env: childEnv(Object.assign({}, env, {
      PORT: String(WEB_PORT),
      HOSTNAME: '127.0.0.1',
      NODE_ENV: 'production',
    })),
    windowsHide: true,
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  webProcess.stdout.on('data', (chunk) => log('WEB', chunk.toString().trimEnd()));
  webProcess.stderr.on('data', (chunk) => log('WEB', chunk.toString().trimEnd()));
  webProcess.on('error', (error) => fail(`Interface web: ${error.message}`));
  webProcess.on('close', (code) => {
    log('WEB', `arret (code ${code})`);
    if (!shuttingDown && code !== 0) fail(`L'interface web s'est arretee (code ${code}).`);
  });
  return true;
}

function httpProbe(port, pathname, timeoutMs) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port, path: pathname || '/', timeout: timeoutMs || 3000 },
      (res) => {
        res.resume();
        resolve(res.statusCode < 500);
      },
    );
    req.on('timeout', () => { req.destroy(); resolve(false); });
    req.on('error', () => resolve(false));
  });
}

async function waitForHttp(port, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await httpProbe(port, '/')) return true;
    await new Promise((r) => setTimeout(r, 700));
  }
  return false;
}

function httpJsonGet(port, pathname, timeoutMs) {
  return new Promise((resolve) => {
    const req = http.get(
      { host: '127.0.0.1', port, path: pathname, timeout: timeoutMs || 3000 },
      (res) => {
        let body = '';
        res.setEncoding('utf8');
        res.on('data', (chunk) => { body += chunk; });
        res.on('end', () => {
          try { resolve(JSON.parse(body)); } catch (_) { resolve(null); }
        });
      },
    );
    req.on('timeout', () => { req.destroy(); resolve(null); });
    req.on('error', () => resolve(null));
  });
}

async function licenseBootstrapRoute() {
  const state = await httpJsonGet(API_PORT, '/api/v1/license/bootstrap/state', 5000);
  if (state && state.required) return '/setup/license';
  const setup = await httpJsonGet(API_PORT, '/api/v1/setup/status', 3000);
  if (setup && setup.needsSetup) return '/setup';
  return '/login';
}

/* ---------- Tray permanent + compte provisoire (minuterie AUTHORITY) ---------- */

function uiItalian() {
  return (app.getLocale() || 'fr').toLowerCase().startsWith('it');
}

function uiText(fr, it) {
  return uiItalian() ? it : fr;
}

function trayIconPath() {
  const candidate = path.join(__dirname, '..', 'build', 'icon.png');
  return fs.existsSync(candidate) ? candidate : null;
}

function formatRemaining(ms) {
  const totalMinutes = Math.max(0, Math.floor(ms / 60000));
  const days = Math.floor(totalMinutes / 1440);
  const hours = Math.floor((totalMinutes % 1440) / 60);
  const minutes = totalMinutes % 60;
  if (days > 0) return `${days} ${uiText('j', 'g')} ${hours} h`;
  if (hours > 0) return `${hours} h ${minutes} min`;
  return `${minutes} min`;
}

function provisionalStatusLabel() {
  if (!provisionalState) {
    return uiText('Aucun compte provisoire', 'Nessun account provvisorio');
  }
  if (provisionalState.started === false && provisionalState.remainingMs != null) {
    return uiText(
      'Compte provisoire — démarre à la première connexion',
      'Account provvisorio — parte al primo accesso',
    );
  }
  if (!provisionalState.expiresAt && provisionalState.remainingMs == null) {
    return uiText('Aucun compte provisoire', 'Nessun account provvisorio');
  }
  if (provisionalState.remainingMs === 0) {
    return uiText('Compte provisoire expiré', 'Account provvisorio scaduto');
  }
  return uiText(
    `Compte provisoire — ${formatRemaining(provisionalState.remainingMs)} restantes`,
    `Account provvisorio — ${formatRemaining(provisionalState.remainingMs)} rimanenti`,
  );
}

function showAuthority(targetPath) {
  if (!mainWindow || mainWindow.isDestroyed()) {
    createWindow();
    if (isDev) loadApp('web');
    else if (!bootFailed) loadApp('web');
  }
  if (!mainWindow) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  if (targetPath) {
    mainWindow
      .loadURL(`http://127.0.0.1:${WEB_PORT}${targetPath}`)
      .catch((error) => log('WINDOW', `loadURL: ${error}`));
  }
}

function updateTrayUi() {
  if (!tray) return;
  const status = provisionalStatusLabel();
  tray.setToolTip(`AUTHORITY — ${status}`);
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: uiText('Ouvrir AUTHORITY', 'Apri AUTHORITY'), click: () => showAuthority() },
      {
        label: uiText('Créer le premier compte ERP', 'Crea il primo account ERP'),
        click: () => showAuthority('/identity/users'),
      },
      {
        label: uiText('Clé et enregistrement', 'Chiave e registrazione'),
        click: () => showAuthority('/settings#registration'),
      },
      { type: 'separator' },
      { label: status, enabled: false },
      { type: 'separator' },
      {
        label: uiText('Quitter AUTHORITY', 'Esci da AUTHORITY'),
        click: () => {
          isQuitting = true;
          app.quit();
        },
      },
    ]),
  );
}

function notifyProvisional(body) {
  if (!Notification.isSupported()) return;
  lastNotification = new Notification({
    title: uiText('AUTHORITY — Compte provisoire', 'AUTHORITY — Account provvisorio'),
    body,
    icon: trayIconPath() || undefined,
  });
  lastNotification.on('click', () => showAuthority('/identity/users'));
  lastNotification.show();
}

function handleProvisionalNotifications(state, firstPoll) {
  if (state.started === false) return;
  if (state.remainingMs === 0) {
    if (!expiryNotified.has('expired')) {
      expiryNotified.add('expired');
      notifyProvisional(
        uiText(
          'Le compte provisoire a expiré. Créez un compte ERP permanent pour continuer.',
          "L'account provvisorio è scaduto. Crea un account ERP permanente per continuare.",
        ),
      );
    }
    return;
  }
  if (!state.active || state.remainingMs == null) return;
  const passed = EXPIRY_THRESHOLDS_MS.filter((t) => state.remainingMs <= t);
  const remainingLabel = formatRemaining(state.remainingMs);
  const reminder = uiText(
    `Il reste ${remainingLabel} avant l'expiration du compte provisoire. Cliquez pour créer le premier compte ERP.`,
    `Mancano ${remainingLabel} prima della scadenza dell'account provvisorio. Clicca per creare il primo account ERP.`,
  );
  if (firstPoll) {
    passed.forEach((t) => expiryNotified.add(t));
    notifyProvisional(reminder);
    return;
  }
  const fresh = passed.filter((t) => !expiryNotified.has(t));
  if (fresh.length === 0) return;
  passed.forEach((t) => expiryNotified.add(t));
  notifyProvisional(reminder);
}

async function refreshProvisional() {
  const state = await httpJsonGet(
    API_PORT,
    '/api/v1/identity/bootstrap/provisional',
    3000,
  );
  if (!state) return;
  const firstPoll = provisionalState === null;
  provisionalState = state;
  updateTrayUi();
  handleProvisionalNotifications(state, firstPoll);
}

function createTray() {
  if (tray) return;
  const iconPath = trayIconPath();
  if (!iconPath) {
    log('TRAY', 'icone build/icon.png introuvable — tray desactive');
    return;
  }
  try {
    tray = new Tray(iconPath);
  } catch (error) {
    tray = null;
    log('TRAY', `creation impossible: ${error.message}`);
    return;
  }
  tray.on('click', () => showAuthority());
  tray.on('double-click', () => showAuthority());
  updateTrayUi();
  refreshProvisional();
  provisionalTimer = setInterval(() => {
    void refreshProvisional();
  }, PROVISIONAL_POLL_MS);
}


const MIME_TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json',
  '.map': 'application/json',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.txt': 'text/plain; charset=utf-8',
  '.wasm': 'application/wasm',
};

function createStaticServer(root) {
  return http.createServer((req, res) => {
    const raw = decodeURIComponent((req.url || '/').split('?')[0]);
    const safePath = path.normalize(raw).replace(/^(\.\.[/\\])+/, '');
    let file = path.join(root, safePath === '/' ? 'index.html' : safePath);
    if (!file.startsWith(root)) {
      res.writeHead(403);
      res.end('Forbidden');
      return;
    }
    fs.stat(file, (error, stat) => {
      if (error || !stat.isFile()) {
        file = path.join(root, 'index.html');
      }
      fs.readFile(file, (readError, data) => {
        if (readError) {
          res.writeHead(404);
          res.end('Not found');
          return;
        }
        res.writeHead(200, {
          'Content-Type': MIME_TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
          'Cache-Control': 'no-cache',
        });
        res.end(data);
      });
    });
  });
}

async function ensureStaticServer(kind) {
  const root = path.join(resourcesRoot(), kind);
  if (!fs.existsSync(path.join(root, 'index.html'))) return null;
  let server = kind === 'portal' ? portalServer : xServer;
  let port = kind === 'portal' ? PORTAL_PORT : X_PORT;
  if (!server) {
    port = await findFreePort(kind === 'portal' ? PORTAL_PORT : X_PORT, 20);
    if (!port) return null;
    server = createStaticServer(root);
    await new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, '127.0.0.1', resolve);
    });
    if (kind === 'portal') { portalServer = server; PORTAL_PORT = port; }
    else { xServer = server; X_PORT = port; }
    log('STATIC', `${kind} servi sur 127.0.0.1:${port}`);
  }
  return port;
}

async function openPortal() {
  if (!mainWindow) return;
  const port = await ensureStaticServer('portal');
  if (!port) {
    fail('Portal client introuvable dans le pack.');
    return;
  }
  mainWindow.loadURL(`http://127.0.0.1:${port}/`).catch((error) => log('WINDOW', `loadURL: ${error}`));
  mainWindow.setTitle('AUTHORITY — Portal client');
}

function xBounds() {
  const display = screen.getDisplayNearestPoint(screen.getCursorScreenPoint());
  const { width, height, x, y } = display.workArea;
  const w = Math.min(X_PALETTE_WIDTH, Math.max(360, width - 16));
  const h = Math.min(X_PALETTE_HEIGHT, Math.max(280, height - 16));
  return {
    width: w,
    height: h,
    x: Math.round(x + (width - w) / 2),
    y: Math.round(y + (height - h) / 2),
  };
}

function xPrefsPath() {
  return path.join(userDataDir(), 'authority-x-prefs.json');
}

function loadXPrefs() {
  try {
    const parsed = JSON.parse(fs.readFileSync(xPrefsPath(), 'utf8'));
    if (typeof parsed.shortcut === 'string' && parsed.shortcut.trim()) {
      xShortcut = parsed.shortcut.trim();
    }
    if (typeof parsed.enabled === 'boolean') {
      xShortcutEnabled = parsed.enabled;
    }
    if (parsed.theme === 'light' || parsed.theme === 'dark') {
      xTheme = parsed.theme;
    }
  } catch (_) {
    // No stored preferences yet — defaults apply.
  }
}

function saveXPrefs() {
  try {
    fs.mkdirSync(userDataDir(), { recursive: true });
    fs.writeFileSync(
      xPrefsPath(),
      JSON.stringify(
        {
          shortcut: xShortcut,
          enabled: xShortcutEnabled,
          theme: xTheme,
        },
        null,
        2,
      ),
      'utf8',
    );
  } catch (error) {
    log('X', `prefs: ${String(error)}`);
  }
}

function applyXTheme(theme) {
  if (theme !== 'light' && theme !== 'dark') return;
  if (theme === xTheme) return;
  xTheme = theme;
  saveXPrefs();
  if (xWindow && !xWindow.isDestroyed()) {
    xWindow.webContents.send('authority-x:theme', xTheme);
  }
}

function xDeviceAuthPath() {
  return path.join(userDataDir(), 'authority-x-device.bin');
}

function readXDeviceAuth() {
  try {
    const buf = fs.readFileSync(xDeviceAuthPath());
    const raw = safeStorage.isEncryptionAvailable()
      ? safeStorage.decryptString(buf)
      : buf.toString('utf8');
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed.token !== 'string') return null;
    return parsed;
  } catch (_) {
    return null;
  }
}

function writeXDeviceAuth(auth) {
  const json = JSON.stringify({
    token: auth.token,
    deviceId: auth.deviceId,
    companyId: auth.companyId,
    displayName: auth.displayName,
    expiresAt: auth.expiresAt,
  });
  const payload = safeStorage.isEncryptionAvailable()
    ? safeStorage.encryptString(json)
    : Buffer.from(json, 'utf8');
  fs.writeFileSync(xDeviceAuthPath(), payload);
}

async function createXWindow() {
  if (xWindow && !xWindow.isDestroyed()) return xWindow;
  const port = await ensureStaticServer('x');
  if (!port) {
    fail('Authority X est absent du pack.');
    return null;
  }
  xWindow = new BrowserWindow({
    ...xBounds(),
    show: false,
    frame: false,
    transparent: true,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    hasShadow: true,
    backgroundColor: '#00000000',
    title: 'AUTHORITY X',
    icon: path.join(__dirname, '../build/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'x-preload.cjs'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
    },
  });
  xWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  xWindow.on('blur', () => {
    if (xOpeningAuthority) return;
    if (xWindow && !xWindow.webContents.isDevToolsOpened()) hideX();
  });
  xWindow.on('closed', () => {
    xWindow = null;
  });
  await xWindow.loadURL(`http://127.0.0.1:${port}/`);
  if (xWindow && !xWindow.isDestroyed()) {
    xWindow.webContents.send('authority-x:theme', xTheme);
  }
  log('X', `fenetre prete sur 127.0.0.1:${port}`);
  return xWindow;
}

function hideX() {
  if (!xWindow || xWindow.isDestroyed()) return;
  if (xWindow.isVisible()) {
    xWindow.hide();
    xWindow.webContents.send('authority-x:closed');
  }
}

async function showX() {
  const win = await createXWindow();
  if (!win || win.isDestroyed()) return;
  win.setBounds(xBounds());
  // Top-most panel rank: a plain alwaysOnTop window never wins activation.
  win.setAlwaysOnTop(true, 'screen-saver');
  app.focus({ steal: true });
  win.show();
  win.moveTop();
  win.focus();
  win.webContents.focus();
  win.webContents.send('authority-x:opened');
}

async function toggleX() {
  if (xWindow && !xWindow.isDestroyed() && xWindow.isVisible()) {
    hideX();
    return;
  }
  try {
    await showX();
  } catch (error) {
    log('X', String(error));
  }
}

function startXSummonServer() {
  if (xSummonServer) return;
  xSummonServer = http.createServer((req, res) => {
    const origin = req.headers.origin || '*';
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    // The shell patches window.fetch to add X-Authority-Locale on every request,
    // which triggers a preflight — reflect the requested headers.
    const requestedHeaders = req.headers['access-control-request-headers'];
    res.setHeader(
      'Access-Control-Allow-Headers',
      typeof requestedHeaders === 'string' && requestedHeaders.trim()
        ? requestedHeaders
        : 'Content-Type, Accept, X-Authority-Locale',
    );
    res.setHeader('Vary', 'Origin');

    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }

    const url = req.url || '/';
    if (
      (req.method === 'GET' || req.method === 'POST') &&
      (url === '/open' || url.startsWith('/open?'))
    ) {
      void showX().catch((error) => log('X', String(error)));
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true, app: 'authority-x' }));
      return;
    }
    if (url === '/resolve' || url.startsWith('/resolve?')) {
      // Start the loopback static server without opening a native window.
      void ensureStaticServer('x')
        .then((port) => {
          if (!port) {
            res.writeHead(404, { 'Content-Type': 'application/json' });
            res.end(JSON.stringify({ ok: false }));
            return;
          }
          res.writeHead(200, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: true, url: `http://127.0.0.1:${port}/` }));
        })
        .catch((error) => {
          log('X', `resolve: ${String(error)}`);
          res.writeHead(500, { 'Content-Type': 'application/json' });
          res.end(JSON.stringify({ ok: false }));
        });
      return;
    }
    if (url === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ ok: true }));
      return;
    }
    res.writeHead(404, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ ok: false }));
  });
  xSummonServer.on('error', (error) => log('X', `summon: ${error.message}`));
  xSummonServer.listen(17898, '127.0.0.1', () => log('X', 'summon http://127.0.0.1:17898/open'));
  xSummonServer.unref?.();
}

function shortcutState() {
  return {
    shortcut: xShortcut,
    enabled: xShortcutEnabled,
    conflict: Boolean(xShortcutConflict),
    lastConflict: xShortcutConflict,
  };
}

function registerXShortcut() {
  try { globalShortcut.unregister(xShortcut); } catch (_) {}
  if (!xShortcutEnabled) {
    xShortcutConflict = null;
    return { ...shortcutState(), ok: true };
  }
  let ok = false;
  try {
    ok = globalShortcut.register(xShortcut, () => toggleX());
  } catch (_) {
    ok = false;
  }
  xShortcutConflict = ok ? null : xShortcut;
  return {
    ...shortcutState(),
    ok,
    ...(ok ? {} : { message: 'Raccourci global indisponible (conflit OS ou autre application).' }),
  };
}

function openUpdatesFromMenu() {
  if (!mainWindow || mainWindow.isDestroyed() || shuttingDown) return;
  const current = mainWindow.webContents.getURL();
  if (!current.startsWith(`http://127.0.0.1:${WEB_PORT}`)) {
    dialog.showMessageBox(mainWindow, {
      type: 'info',
      title: 'Mise à jour',
      message: 'AUTHORITY est encore en cours de démarrage.',
      detail: 'Réessayez dans quelques secondes.',
    });
    return;
  }
  mainWindow.webContents.once('did-finish-load', () => {
    if (mainWindow && !mainWindow.isDestroyed()) {
      mainWindow.webContents.send('updates:request-picker');
    }
  });
  mainWindow
    .loadURL(`http://127.0.0.1:${WEB_PORT}/settings?update=1#updates`)
    .catch((error) => log('WINDOW', `loadURL: ${error}`));
}

function createMenu() {
  const template = [
    {
      label: 'AUTHORITY',
      submenu: [
        { label: uiText('Tableau de bord', 'Dashboard'), accelerator: 'CmdOrCtrl+1', click: () => loadApp('web') },
        { label: uiText('Portal client', 'Portale client'), accelerator: 'CmdOrCtrl+2', click: () => { openPortal().catch((e) => log('STATIC', String(e))); } },
        { label: 'Authority X', accelerator: 'CmdOrCtrl+3', click: () => toggleX() },
        { type: 'separator' },
        { label: uiText('Ouvrir les journaux', 'Apri i log'), click: () => shell.openPath(logsDir()) },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: uiText('Edition', 'Modifica'),
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' },
      ],
    },
    {
      label: uiText('Affichage', 'Visualizza'),
      submenu: [
        { role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' },
        { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' }, { role: 'togglefullscreen' },
      ],
    },
    { label: uiText('Fenetre', 'Finestra'), submenu: [{ role: 'minimize' }, { role: 'close' }] },
    {
      label: uiText('Aide', 'Aiuto'),
      submenu: [
        { label: uiText('Installer une mise à jour…', 'Installa un aggiornamento…'), click: () => openUpdatesFromMenu() },
        { type: 'separator' },
        { label: `AUTHORITY ${app.getVersion()}`, enabled: false },
      ],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1440,
    height: 900,
    minWidth: 1080,
    minHeight: 720,
    show: false,
    backgroundColor: '#14161a',
    title: 'AUTHORITY',
    icon: path.join(__dirname, '../build/icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      nodeIntegration: false,
      contextIsolation: true,
    },
  });

  loadingReady = new Promise((resolve) => {
    mainWindow.webContents.once('did-finish-load', resolve);
  });

  mainWindow.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(loadingHtml()));
  mainWindow.once('ready-to-show', () => mainWindow.show());
  mainWindow.on('close', (event) => {
    if (isQuitting || shuttingDown || !tray) return;
    event.preventDefault();
    mainWindow.hide();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
  });
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url).catch(() => {});
    return { action: 'deny' };
  });
  mainWindow.webContents.on('did-fail-load', (_event, code, description) => {
    if (code === -3) return;
    log('WINDOW', `did-fail-load ${code} ${description}`);
  });
  // Undocumented shortcut: Ctrl+Alt+Shift+C opens the Control Center login.
  mainWindow.webContents.on('before-input-event', (event, input) => {
    if (input.type !== 'keyDown' || !controlCenterEnabled()) return;
    const key = (input.key || '').toLowerCase();
    if (input.control && input.alt && input.shift && key === 'c') {
      event.preventDefault();
      openControlCenter();
    }
  });
}

function loadApp(appName, initial, initialPath) {
  if (!mainWindow) return;
  if (appName === 'portal') {
    openPortal().catch((error) => log('STATIC', String(error)));
    return;
  }
  if (appName === 'x') {
    toggleX();
    return;
  }
  const useVault = !initial && pendingVaultPath;
  const target = `http://127.0.0.1:${WEB_PORT}${initial ? (initialPath || '/login') : '/'}`;
  const query = `boot=${SPLASH_SKY_SEED}&ver=${encodeURIComponent(app.getVersion())}`;
  const url = useVault
    ? openVaultUrl(pendingVaultPath)
    : initial
      ? `${target}${target.includes('?') ? '&' : '?'}${query}`
      : target;
  if (useVault) pendingVaultPath = null;
  mainWindow.loadURL(url).catch((error) => log('WINDOW', `loadURL: ${error}`));
  if (!useVault && updateService) updateService.startAutoCheck();
}

async function boot() {
  const bootStartedAt = Date.now();
  const resources = resourcesRoot();
  if (!fs.existsSync(pgExe('initdb')) || !fs.existsSync(pgExe('pg_ctl'))) {
    fail('Le moteur de base de donnees embarque est absent du pack. Reinstallez AUTHORITY.');
    return;
  }

  stage('db', 'run', 'Initialisation...');
  progress(8);
  const freePort = await findFreePort(PG_PORT_DEFAULT, 25);
  if (!freePort) {
    fail('Aucun port local disponible pour la base de donnees.');
    return;
  }
  PG_PORT = freePort;
  log('PG', `port local retenu: ${PG_PORT}`);
  fileFeed(pgExe('initdb'), 'run');
  if (!(await initCluster())) {
    fileFeed(pgExe('initdb'), 'err');
    fail('Impossible d\'initialiser la base de donnees locale.');
    return;
  }
  fileFeed(pgExe('initdb'), 'ok');
  progress(14);
  stage('db', 'run', 'Demarrage du moteur...');
  fileFeed(pgExe('pg_ctl'), 'run');
  if (!(await startCluster())) {
    fileFeed(pgExe('pg_ctl'), 'err');
    fail('La base de donnees locale n\'a pas demarre. Verifiez journal postgres.log.');
    return;
  }
  fileFeed(pgExe('pg_ctl'), 'ok');
  stage('db', 'run', 'Preparation du schema...');
  fileFeed(pgExe('psql'), 'run');
  if (!(await ensureDatabase())) {
    fileFeed(pgExe('psql'), 'err');
    fail('La base de donnees AUTHORITY est inaccessible.');
    return;
  }
  fileFeed(pgExe('psql'), 'ok');
  stage('db', 'ok', 'Prete');
  progress(26);

  const env = ensureEnv();
  stage('migrate', 'run', 'Application des migrations...');
  progress(32);
  fileFeed(prismaSchemaPath(), 'run');
  let migrated = { ok: true, skipped: true };
  if (await migrationsUpToDate()) {
    log('PRISMA', 'schema deja a jour');
  } else {
    migrated = await runMigrations(env);
  }
  if (!migrated.ok) {
    fileFeed(prismaSchemaPath(), 'err');
    fail('Migration du schema impossible. ' + (migrated.detail || ''));
    return;
  }
  fileFeed(prismaSchemaPath(), 'ok');
  progress(48);
  stage('migrate', 'run', 'Donnees de reference...');
  fileFeed(seedScriptPath(), 'run');
  const seeded = await runSeed(env);
  if (!seeded.ok) {
    fileFeed(seedScriptPath(), 'err');
    log('SEED', 'poursuite malgre l echec du seed');
    stage('migrate', 'ok', 'Schema pret');
  } else {
    fileFeed(seedScriptPath(), 'ok');
    stage('migrate', 'ok', seeded.skipped ? 'Deja pretes' : 'Pretes');
  }
  progress(58);

  stage('api', 'run', 'Demarrage...');
  fileFeed(nodeBinary(), 'ok');
  fileFeed(apiEntry(), 'run');
  if (!startApi(env)) {
    fileFeed(apiEntry(), 'err');
    return;
  }
  progress(64);

  stage('web', 'run', 'Chargement...');
  const webEntry = findWebServer() || path.join('web', 'server.js');
  fileFeed(webEntry, 'run');
  if (!startWeb(env)) {
    fileFeed(webEntry, 'err');
    return;
  }
  progress(74);
  const [apiOk, webOk] = await Promise.all([
    waitForHttp(API_PORT, MAX_STARTUP_WAIT),
    waitForHttp(WEB_PORT, MAX_STARTUP_WAIT),
  ]);
  if (!apiOk) {
    fileFeed(apiEntry(), 'err');
    fail('Le service metier ne repond pas sur le port ' + API_PORT + '.');
    return;
  }
  fileFeed(apiEntry(), 'ok');
  stage('api', 'ok', 'Operationnel');
  progress(86);
  if (!webOk) {
    fileFeed(webEntry, 'err');
    fail('L\'interface AUTHORITY ne repond pas sur le port ' + WEB_PORT + '.');
    return;
  }
  fileFeed(webEntry, 'ok');
  stage('web', 'ok', 'Prete');
  progress(100);
  log('BOOT', `services prets en ${((Date.now() - bootStartedAt) / 1000).toFixed(1)}s`);

  await new Promise((r) => setTimeout(r, 400));
  if (!bootFailed) {
    const initialPath = await licenseBootstrapRoute();
    loadApp('web', true, initialPath);
    refreshProvisional();
  }
}

/* ---------- SHIELD .authvault (Phase 3 — Windows integration) ---------- */
const VAULT_TEMP_PREFIX = 'authority-shield-';
const VAULT_TEMP_TTL_MS = 10 * 60 * 1000;
let pendingVaultPath = null;
const vaultTempFiles = new Set();
let vaultTempDirPath = null;

function vaultTempDir() {
  if (!vaultTempDirPath) {
    vaultTempDirPath = path.join(app.getPath('temp'), 'authority-shield');
    fs.mkdirSync(vaultTempDirPath, { recursive: true });
  }
  return vaultTempDirPath;
}

function wipeVaultTempFiles() {
  for (const file of vaultTempFiles) {
    try { fs.unlinkSync(file); } catch (_) {}
  }
  vaultTempFiles.clear();
}

function isVaultFileArg(value) {
  return typeof value === 'string' && /\.authvault$/i.test(value);
}

function vaultArgFrom(argv) {
  return (argv || []).find(isVaultFileArg) || null;
}

function openVaultUrl(filePath) {
  return `http://127.0.0.1:${WEB_PORT}/shield/open?authvault=${encodeURIComponent(filePath)}`;
}

function openVaultFromOs(filePath) {
  if (!isVaultFileArg(filePath)) return;
  pendingVaultPath = filePath;
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.show();
  mainWindow.focus();
  const current = mainWindow.webContents.getURL();
  if (current.startsWith(`http://127.0.0.1:${WEB_PORT}`)) {
    const url = openVaultUrl(filePath);
    pendingVaultPath = null;
    mainWindow.loadURL(url).catch((error) => log('WINDOW', `loadURL: ${error}`));
  }
}

function registerShieldIpc() {
  ipcMain.handle('shield:read-vault', async (_event, filePath) => {
    if (!isVaultFileArg(filePath)) {
      throw new Error('Fichier .authvault attendu.');
    }
    const data = await fs.promises.readFile(filePath);
    return {
      name: path.basename(filePath),
      data: data.buffer.slice(data.byteOffset, data.byteOffset + data.byteLength),
    };
  });

  ipcMain.handle('shield:save-temp', async (_event, payload) => {
    const name = String((payload && payload.name) || 'document')
      .replace(/[^\w.\- ]+/g, '_')
      .slice(0, 120) || 'document';
    const buffer = Buffer.from(payload && payload.data ? payload.data : []);
    const file = path.join(
      vaultTempDir(),
      `${VAULT_TEMP_PREFIX}${Date.now()}-${name}`,
    );
    await fs.promises.writeFile(file, buffer);
    buffer.fill(0);
    vaultTempFiles.add(file);
    const timer = setTimeout(() => {
      try { fs.unlinkSync(file); } catch (_) {}
      vaultTempFiles.delete(file);
    }, VAULT_TEMP_TTL_MS);
    if (typeof timer.unref === 'function') timer.unref();
    return file;
  });

  ipcMain.handle('shield:open-temp', async (_event, file) => {
    if (typeof file !== 'string') return { ok: false };
    const error = await shell.openPath(file);
    return { ok: !error, error: error || null };
  });

  // Impression : ouvre la copie dans la visionneuse Windows, qui gère l'imprimante.
  ipcMain.handle('shield:print-temp', async (_event, file) => {
    if (typeof file !== 'string') return { ok: false };
    const error = await shell.openPath(file);
    return { ok: !error, error: error || null };
  });
}

function shutdown() {
  if (shuttingDown) return;
  shuttingDown = true;
  log('APP', 'arret en cours');
  for (const child of [apiProcess, webProcess]) {
    if (child && !child.killed) {
      try { child.kill(); } catch (_) {}
    }
  }
  apiProcess = null;
  webProcess = null;
  for (const server of [portalServer, xServer]) {
    if (server) {
      try { server.close(); } catch (_) {}
    }
  }
  portalServer = null;
  xServer = null;
  if (xWindow && !xWindow.isDestroyed()) {
    try { xWindow.destroy(); } catch (_) {}
  }
  xWindow = null;
  if (xSummonServer) {
    try { xSummonServer.close(); } catch (_) {}
  }
  xSummonServer = null;
  try { globalShortcut.unregisterAll(); } catch (_) {}
  if (provisionalTimer) {
    clearInterval(provisionalTimer);
    provisionalTimer = null;
  }
  if (tray) {
    try { tray.destroy(); } catch (_) {}
    tray = null;
  }
  wipeVaultTempFiles();
  stopCluster();
}

function registerXIpc() {
  ipcMain.handle('authority-x:get-shortcut-state', () => shortcutState());
  ipcMain.handle('authority-x:get-theme', () => xTheme);
  ipcMain.on('authority-x:get-theme-sync', (event) => {
    event.returnValue = xTheme;
  });
  ipcMain.on('authority-x:set-theme', (_event, theme) => {
    applyXTheme(theme);
  });

  // Fixed palette: the renderer does not resize the window anymore.
  ipcMain.on('authority-x:resize', () => {});

  ipcMain.handle('authority-x:set-shortcut-enabled', (_event, enabled) => {
    xShortcutEnabled = Boolean(enabled);
    const state = registerXShortcut();
    saveXPrefs();
    return state;
  });

  ipcMain.handle('authority-x:set-shortcut', (_event, accelerator) => {
    if (typeof accelerator === 'string' && accelerator.trim()) {
      xShortcut = accelerator.trim();
    }
    const state = registerXShortcut();
    saveXPrefs();
    return state;
  });

  ipcMain.handle('authority-x:open', async () => {
    try {
      await showX();
      return { ok: true };
    } catch (error) {
      log('X', String(error));
      return { ok: false, message: String(error) };
    }
  });

  ipcMain.handle('authority-x:hide', () => {
    hideX();
    return { ok: true };
  });

  ipcMain.handle('authority-x:show', () => {
    showX().catch((error) => log('X', String(error)));
    return { ok: true };
  });

  // Pack window is only ever shown interactive — nothing to toggle.
  ipcMain.handle('authority-x:set-interactive', () => ({ ok: true }));

  ipcMain.handle('authority-x:is-visible', () => ({
    visible: Boolean(xWindow && !xWindow.isDestroyed() && xWindow.isVisible()),
  }));

  ipcMain.handle('authority-x:connection-stub', () => {
    const auth = readXDeviceAuth();
    return {
      state: auth ? 'Paired' : 'Local',
      paired: Boolean(auth),
      note: auth
        ? 'Device token in OS keyring — Thunder prepare uses Bearer.'
        : 'Unpaired — paste AUTHORITY Poste code (D274).',
    };
  });

  ipcMain.handle('authority-x:get-device-auth', () => readXDeviceAuth());

  ipcMain.handle('authority-x:set-device-auth', (_event, auth) => {
    if (!auth || typeof auth.token !== 'string') return { ok: false };
    writeXDeviceAuth(auth);
    return { ok: true };
  });

  ipcMain.handle('authority-x:clear-device-auth', () => {
    try { fs.unlinkSync(xDeviceAuthPath()); } catch (_) {}
    return { ok: true };
  });

  ipcMain.handle('authority-x:open-authority', async (_event, url) => {
    const target =
      typeof url === 'string' && url.trim()
        ? url.trim()
        : `http://127.0.0.1:${WEB_PORT}/`;
    xOpeningAuthority = true;
    try {
      hideX();
      let pathAndQuery = '/';
      try {
        const parsed = new URL(target);
        pathAndQuery = `${parsed.pathname}${parsed.search}${parsed.hash}`;
      } catch (_) {}
      if (mainWindow) {
        if (mainWindow.isMinimized()) mainWindow.restore();
        mainWindow.show();
        mainWindow.focus();
        await mainWindow
          .loadURL(`http://127.0.0.1:${WEB_PORT}${pathAndQuery.startsWith('/') ? pathAndQuery : `/${pathAndQuery}`}`)
          .catch((error) => log('WINDOW', `loadURL: ${error}`));
      }
      return { ok: true, url: target };
    } catch (error) {
      return {
        ok: false,
        url: target,
        error: error instanceof Error ? error.message : String(error),
      };
    } finally {
      setTimeout(() => { xOpeningAuthority = false; }, 600);
    }
  });
}

const gotSingleInstanceLock = app.requestSingleInstanceLock();

app.on('second-instance', (_event, argv) => {
  const vaultPath = vaultArgFrom(argv);
  if (vaultPath) {
    openVaultFromOs(vaultPath);
    return;
  }
  if (mainWindow) {
    if (mainWindow.isMinimized()) mainWindow.restore();
    if (!mainWindow.isVisible()) mainWindow.show();
    mainWindow.focus();
  }
});

app.on('open-file', (event, filePath) => {
  event.preventDefault();
  if (app.isReady()) openVaultFromOs(filePath);
  else app.once('ready', () => openVaultFromOs(filePath));
});

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) {
    app.quit();
    return;
  }
  log('APP', `demarrage (${isDev ? 'dev' : 'pack'})`);
  registerShieldIpc();
  ipcMain.handle('system:open-logs', async () => {
    const error = await shell.openPath(logsDir());
    return { ok: !error, error: error || null };
  });
  updateService = registerUpdateIpc({
    shutdown,
    getWindow: () => mainWindow,
    log,
    openUpdates: () => {
      if (!mainWindow || mainWindow.isDestroyed()) return;
      mainWindow
        .loadURL(`http://127.0.0.1:${WEB_PORT}/settings#updates`)
        .catch((error) => log('WINDOW', `loadURL: ${error}`));
    },
  });
  registerRemoteAccessIpc({ log });
  const initialVault = vaultArgFrom(process.argv);
  if (initialVault) pendingVaultPath = initialVault;
  loadXPrefs();
  createMenu();
  createWindow();
  createTray();
  registerXIpc();
  const shortcut = registerXShortcut();
  log('X', `raccourci ${shortcut.shortcut} actif=${shortcut.enabled} conflit=${shortcut.conflict}`);
  startXSummonServer();

  if (isDev) {
    loadApp('web');
    refreshProvisional();
  } else {
    loadingReady
      .then(() => boot())
      .catch((error) => fail(String(error && error.message ? error.message : error)));
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      createWindow();
      if (isDev) loadApp('web');
      else if (!bootFailed) loadApp('web');
    }
  });
});

app.on('before-quit', (event) => {
  isQuitting = true;
  if (!shuttingDown) {
    event.preventDefault();
    shutdown();
    setTimeout(() => app.exit(0), 300);
  }
});

app.on('window-all-closed', () => {
  if (!tray) app.quit();
});
