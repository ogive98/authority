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
} = require('electron');
const path = require('path');
const { spawn, spawnSync } = require('child_process');
const fs = require('fs');
const http = require('http');
const net = require('net');
const crypto = require('crypto');
const { registerUpdateIpc } = require('./updates');
const { registerRemoteAccessIpc } = require('./remote-access');

const isDev = !app.isPackaged;
const WEB_PORT = 3000;
const API_PORT = 3001;
const PG_PORT_DEFAULT = 5433;
let PG_PORT = PG_PORT_DEFAULT;
const PG_USER = 'authority';
const PG_DB = 'authority';
const MAX_STARTUP_WAIT = 90000;
const MAX_PG_WAIT = 30000;

let mainWindow = null;
let updateService = null;
let apiProcess = null;
let webProcess = null;
let portalServer = null;
let xServer = null;
let xWindow = null;
let xSummonServer = null;
let xLastHeight = 128;
let PORTAL_PORT = 3002;
let X_PORT = 3003;
let pgStartedByUs = false;
let shuttingDown = false;
let bootFailed = false;
let loadingReady = Promise.resolve();
let xOpeningAuthority = false;
let xShortcut = 'CommandOrControl+Alt+X';
let xShortcutEnabled = true;
let xShortcutConflict = null;

function resourcesRoot() {
  return path.join(isDev ? path.join(__dirname, '..') : process.resourcesPath, 'resources');
}

function userDataDir() {
  return app.getPath('userData');
}

// Hidden Control Center access: no menu entry, no link in the ERP UI.
// Dev builds always allow it; packaged builds require either the
// AUTHORITY_CC=1 environment variable or an empty `console.flag` file
// inside the user data directory.
function controlCenterEnabled() {
  if (isDev) return true;
  if (process.env.AUTHORITY_CC === '1') return true;
  try {
    return fs.existsSync(path.join(userDataDir(), 'console.flag'));
  } catch {
    return false;
  }
}

function openControlCenter() {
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
function brandLogoDataUri() {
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

function loadingHtml() {
  const covelliLogo = brandLogoDataUri();
  const authorityWordmark = brandWordmarkDataUri();
  const version = app.getVersion();
  return `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="UTF-8">
<meta name="viewport" content="width=device-width, initial-scale=1.0">
<title>AUTHORITY</title>
<style>
  :root {
    --bg: #070b0a;
    --fg: #eef4f1;
    --muted: #8fa39c;
    --subtle: #64756f;
    --accent: #4ed8c3;
    --danger: #e2696a;
    --line: rgba(190, 255, 232, 0.08);
    --line-strong: rgba(190, 255, 232, 0.16);
  }
  * { margin: 0; padding: 0; box-sizing: border-box; }
  html, body { height: 100%; }
  body {
    font-family: "Segoe UI", -apple-system, BlinkMacSystemFont, Roboto, Arial, sans-serif;
    background-color: var(--bg);
    background-image: radial-gradient(900px 620px at 50% -12%, rgba(78, 216, 195, 0.10), transparent 62%);
    color: var(--fg);
    display: flex;
    align-items: center;
    justify-content: center;
    overflow: hidden;
    user-select: none;
    -webkit-font-smoothing: antialiased;
  }
  body::before {
    content: "";
    position: fixed;
    inset: 0;
    pointer-events: none;
    background-image: radial-gradient(circle, rgba(190, 255, 232, 0.10) 1px, transparent 1.3px);
    background-size: 11px 11px;
    background-position: -1px -1px;
    opacity: 0.55;
    -webkit-mask-image: radial-gradient(ellipse 75% 70% at 50% 45%, #000 25%, transparent 80%);
    mask-image: radial-gradient(ellipse 75% 70% at 50% 45%, #000 25%, transparent 80%);
  }
  .frame { position: relative; width: 340px; max-width: calc(100vw - 56px); z-index: 1; }

  /* Boule de verre — apparition différée, position aléatoire, déformation au curseur */
  .orb {
    position: fixed;
    left: 0;
    top: 0;
    width: 220px;
    height: 220px;
    border-radius: 50%;
    pointer-events: none;
    z-index: 0;
    transform: translate3d(-999px, -999px, 0);
    opacity: 0;
    background:
      radial-gradient(circle at 34% 28%, rgba(255, 255, 255, 0.1), rgba(255, 255, 255, 0.02) 52%, transparent 72%),
      radial-gradient(circle at 68% 76%, rgba(78, 216, 195, 0.07), transparent 64%);
    -webkit-backdrop-filter: blur(18px) saturate(125%);
    backdrop-filter: blur(18px) saturate(125%);
    -webkit-mask-image: radial-gradient(circle at 50% 50%, #000 42%, transparent 74%);
    mask-image: radial-gradient(circle at 50% 50%, #000 42%, transparent 74%);
    will-change: transform, opacity;
  }

  .brand {
    position: relative;
    display: flex;
    flex-direction: column;
    align-items: center;
    gap: 12px;
    padding: 4px 0 6px;
    margin-bottom: 42px;
  }
  .brand-row {
    position: relative;
    display: flex;
    align-items: center;
    justify-content: center;
    width: 100%;
    gap: 18px;
  }
  .reveal-bar {
    position: absolute;
    left: 50%;
    top: -10px;
    bottom: -10px;
    width: 1px;
    z-index: 2;
    background: linear-gradient(to top, transparent, var(--accent) 30%, var(--accent));
    transform: translateX(-50%) scaleY(0);
    transform-origin: bottom;
    opacity: 0;
    animation: barRise 1.15s cubic-bezier(0.22, 0.61, 0.36, 1) 0.08s both;
  }
  .side {
    position: relative;
    z-index: 1;
    display: flex;
    flex: 1 1 0;
    align-items: center;
    opacity: 0;
    will-change: transform, opacity, filter;
  }
  .side.left { justify-content: flex-end; animation: emergeLeft 0.95s cubic-bezier(0.16, 0.84, 0.3, 1) 0.86s both; }
  .side.right { justify-content: flex-start; animation: emergeRight 0.95s cubic-bezier(0.16, 0.84, 0.3, 1) 0.62s both; }
  .inner { display: inline-flex; align-items: center; animation: drift 7s ease-in-out 2s infinite alternate; }
  .side.left .inner { animation-duration: 8s; animation-delay: 2.2s; }
  .wordmark { font-size: 10px; font-weight: 600; letter-spacing: 0.24em; line-height: 1; white-space: nowrap; }
  .wordmark-img { display: block; height: 15px; width: auto; max-width: 150px; object-fit: contain; }
  .wordmark sup {
    font-size: 6px;
    letter-spacing: 0;
    vertical-align: super;
    color: var(--subtle);
    margin-left: 1px;
  }
  .covelli { height: 26px; width: auto; max-width: 150px; object-fit: contain; opacity: 0.8; filter: invert(1) saturate(0.85); }
  .signature {
    font-size: 7.5px;
    font-weight: 500;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--subtle);
    opacity: 0;
    animation: fadeIn 0.6s cubic-bezier(0.22, 0.61, 0.36, 1) 1.15s both;
  }

  .steps { position: relative; padding-left: 16px; }
  .track { position: absolute; left: 0; top: 0; bottom: 0; width: 1px; background: var(--line); }
  .fill {
    position: absolute;
    left: 0;
    bottom: 0;
    width: 1px;
    height: 0;
    background: linear-gradient(to top, var(--accent), rgba(78, 216, 195, 0.25));
    box-shadow: 0 0 12px rgba(78, 216, 195, 0.45);
    transition: height 0.5s cubic-bezier(0.22, 0.61, 0.36, 1);
  }
  .stage {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 14px;
    height: 28px;
    opacity: 0;
    transform: translateY(9px);
    animation: rise 0.55s cubic-bezier(0.22, 0.61, 0.36, 1) both;
  }
  #st-web { animation-delay: 0.18s; }
  #st-api { animation-delay: 0.30s; }
  #st-migrate { animation-delay: 0.42s; }
  #st-db { animation-delay: 0.54s; }
  .stage-left { display: flex; align-items: center; gap: 9px; min-width: 0; }
  .dot {
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: var(--line-strong);
    flex: 0 0 auto;
    transition: background 0.2s ease, opacity 0.2s ease;
  }
  .label {
    font-size: 9.5px;
    font-weight: 400;
    letter-spacing: 0.02em;
    color: var(--muted);
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .state { font-size: 8px; letter-spacing: 0.03em; color: var(--subtle); white-space: nowrap; }
  .stage[data-state="run"] .dot { background: var(--accent); animation: pulse 1.3s ease-in-out infinite; }
  .stage[data-state="run"] .label { color: var(--fg); }
  .stage[data-state="ok"] .dot { background: var(--accent); opacity: 0.45; }
  .stage[data-state="ok"] .state { color: var(--accent); }
  .stage[data-state="err"] .dot { background: var(--danger); }
  .stage[data-state="err"] .state { color: var(--danger); }

  .error {
    display: none;
    margin-top: 16px;
    padding: 10px 0 10px 12px;
    border-left: 1px solid var(--danger);
    font-size: 10px;
    line-height: 1.6;
    color: var(--muted);
    word-break: break-word;
  }
  .error.visible { display: block; }
  .error b { color: var(--danger); font-weight: 600; }

  /* Flux des fichiers charges — au centre de l'ecran de demarrage */
  .files {
    margin-top: 18px;
    padding-top: 12px;
    border-top: 1px solid var(--line);
    opacity: 0;
    animation: fadeIn 0.6s cubic-bezier(0.22, 0.61, 0.36, 1) 1.25s both;
  }
  .files-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-bottom: 8px;
    font-size: 7.5px;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--subtle);
  }
  .files-count { letter-spacing: 0.08em; }
  .file-list {
    display: flex;
    flex-direction: column;
    justify-content: flex-end;
    gap: 3px;
    height: 116px;
    overflow: hidden;
    font-family: "Cascadia Mono", Consolas, "Courier New", monospace;
  }
  .file {
    display: flex;
    align-items: center;
    gap: 8px;
    font-size: 8.5px;
    line-height: 1.25;
    color: var(--muted);
    opacity: 0;
    transform: translateY(4px);
    animation: rise 0.32s cubic-bezier(0.22, 0.61, 0.36, 1) both;
  }
  .file-dot {
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: var(--line-strong);
    flex: 0 0 auto;
  }
  .file-name {
    flex: 1;
    min-width: 0;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
  }
  .file-state {
    font-size: 7px;
    letter-spacing: 0.08em;
    text-transform: uppercase;
    color: var(--subtle);
  }
  .file[data-state="run"] .file-dot { background: var(--accent); animation: pulse 1.3s ease-in-out infinite; }
  .file[data-state="run"] .file-state { color: var(--muted); }
  .file[data-state="ok"] .file-dot { background: var(--accent); opacity: 0.45; }
  .file[data-state="ok"] .file-state { color: var(--accent); }
  .file[data-state="err"] .file-dot { background: var(--danger); }
  .file[data-state="err"] .file-state { color: var(--danger); }

  /* Version du logiciel — au centre, canal beta */
  .version {
    display: flex;
    align-items: center;
    justify-content: center;
    gap: 8px;
    margin-top: 18px;
    opacity: 0;
    animation: fadeIn 0.6s cubic-bezier(0.22, 0.61, 0.36, 1) 1.45s both;
  }
  .version-label {
    font-size: 7.5px;
    letter-spacing: 0.16em;
    text-transform: uppercase;
    color: var(--subtle);
  }
  .version-num {
    font-size: 9.5px;
    letter-spacing: 0.1em;
    color: var(--fg);
  }
  .version-tag {
    padding: 2px 7px;
    border: 1px solid var(--line-strong);
    border-radius: 999px;
    font-size: 7px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--accent);
  }

  .footer {
    display: flex;
    align-items: center;
    justify-content: space-between;
    margin-top: 30px;
    font-size: 7.5px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: var(--subtle);
  }
  .footer .dash { flex: 1; height: 1px; background: var(--line); margin: 0 12px; }

  @keyframes barRise {
    0% { transform: translateX(-50%) scaleY(0); opacity: 0; }
    15% { opacity: 0.85; }
    65% { transform: translateX(-50%) scaleY(1); opacity: 0.85; }
    100% { transform: translateX(-50%) scaleY(1); opacity: 0; }
  }
  @keyframes emergeLeft {
    from { opacity: 0; transform: translateX(46%) scale(0.92); filter: blur(8px); clip-path: inset(0 0 0 100%); }
    60% { opacity: 1; }
    to { opacity: 1; transform: none; filter: blur(0); clip-path: inset(0 0 0 0); }
  }
  @keyframes emergeRight {
    from { opacity: 0; transform: translateX(-46%) scale(0.92); filter: blur(8px); clip-path: inset(0 100% 0 0); }
    60% { opacity: 1; }
    to { opacity: 1; transform: none; filter: blur(0); clip-path: inset(0 0 0 0); }
  }
  @keyframes drift { from { transform: translateY(0); } to { transform: translateY(-2px); } }
  @keyframes fadeIn { to { opacity: 1; } }
  @keyframes rise { to { opacity: 1; transform: none; } }
  @keyframes pulse { 0%, 100% { opacity: 1; } 50% { opacity: 0.25; } }

  @media (prefers-reduced-motion: reduce) {
    .reveal-bar, .side, .inner, .signature, .stage,
    .files, .file, .version { animation: none; opacity: 1; transform: none; filter: none; clip-path: none; }
    .reveal-bar { opacity: 0; }
    .dot, .file-dot { animation: none; }
    .fill { transition: none; }
    .orb { opacity: 0.45; }
  }
</style>
</head>
<body>
  <div class="orb" id="orb" aria-hidden="true"></div>
  <div class="frame">
    <div class="brand">
      <div class="brand-row">
        <span class="reveal-bar"></span>
        <div class="side left">
          <span class="inner">${covelliLogo ? '<img class="covelli" src="' + covelliLogo + '" alt="Fattorie Covelli" />' : ''}</span>
        </div>
        <div class="side right">
          <span class="inner">${authorityWordmark ? '<img class="wordmark-img" src="' + authorityWordmark + '" alt="AUTHORITY" />' : '<span class="wordmark">AUTHORITY<sup>&#174;</sup></span>'}</span>
        </div>
      </div>
      <div class="signature">Powered by Haithem Hammami</div>
    </div>

    <div class="steps">
      <div class="track"><div class="fill" id="fill"></div></div>
      <div class="stage" id="st-db" data-state="wait">
        <span class="stage-left"><span class="dot"></span><span class="label">Base de donn&#233;es locale</span></span>
        <span class="state">En attente</span>
      </div>
      <div class="stage" id="st-migrate" data-state="wait">
        <span class="stage-left"><span class="dot"></span><span class="label">Sch&#233;ma &amp; donn&#233;es</span></span>
        <span class="state">En attente</span>
      </div>
      <div class="stage" id="st-api" data-state="wait">
        <span class="stage-left"><span class="dot"></span><span class="label">Services m&#233;tier</span></span>
        <span class="state">En attente</span>
      </div>
      <div class="stage" id="st-web" data-state="wait">
        <span class="stage-left"><span class="dot"></span><span class="label">Interface AUTHORITY</span></span>
        <span class="state">En attente</span>
      </div>
    </div>

    <div class="files">
      <div class="files-head">
        <span>Fichiers charg&#233;s</span>
        <span class="files-count" id="files-count">0</span>
      </div>
      <div class="file-list" id="file-list" role="log" aria-live="polite"></div>
    </div>

    <div class="version">
      <span class="version-label">Version</span>
      <span class="version-num">v${version}</span>
      <span class="version-tag">(beta)</span>
    </div>

    <div class="error" id="error"></div>

    <div class="footer">
      <span>&#169; 2026 AUTHORITY ERP</span>
      <span class="dash"></span>
      <span>v${version} (beta) &#183; Desktop</span>
    </div>
  </div>

<script>
  (function () {
    var els = {
      db: document.getElementById('st-db'),
      migrate: document.getElementById('st-migrate'),
      api: document.getElementById('st-api'),
      web: document.getElementById('st-web')
    };
    window.__authStage = function (id, state, text) {
      var el = els[id];
      if (!el) return;
      el.setAttribute('data-state', state);
      var label = el.querySelector('.state');
      if (label && text) label.textContent = text;
    };
    window.__authProgress = function (pct) {
      var fill = document.getElementById('fill');
      if (fill) fill.style.height = Math.max(0, Math.min(100, pct)) + '%';
    };
    window.__authError = function (message) {
      var box = document.getElementById('error');
      if (!box) return;
      box.innerHTML = '<b>D&#233;marrage interrompu.</b> ' + message;
      box.classList.add('visible');
      var track = document.querySelector('.track');
      if (track) track.style.display = 'none';
    };
    var fileRows = {};
    var fileOrder = [];
    window.__authFile = function (name, state) {
      var list = document.getElementById('file-list');
      if (!list || !name) return;
      var row = fileRows[name];
      if (!row) {
        row = document.createElement('div');
        row.className = 'file';
        var dot = document.createElement('span');
        dot.className = 'file-dot';
        var label = document.createElement('span');
        label.className = 'file-name';
        label.textContent = name;
        var value = document.createElement('span');
        value.className = 'file-state';
        row.appendChild(dot);
        row.appendChild(label);
        row.appendChild(value);
        list.appendChild(row);
        fileRows[name] = row;
        fileOrder.push(name);
        while (fileOrder.length > 8) {
          var old = fileOrder.shift();
          if (fileRows[old]) {
            list.removeChild(fileRows[old]);
            delete fileRows[old];
          }
        }
        var count = document.getElementById('files-count');
        if (count) count.textContent = String(fileOrder.length);
      }
      row.setAttribute('data-state', state);
      var st = row.querySelector('.file-state');
      if (st) st.textContent = state === 'ok' ? 'ok' : state === 'err' ? 'err' : '...';
    };
  })();

  (function () {
    var orb = document.getElementById('orb');
    if (!orb) return;
    var reduce = window.matchMedia
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false;
    var SIZE = 220;
    var APPEAR_MS = 2500;
    var FADE_MS = 2400;
    var OPACITY = 0.62;
    var w = window.innerWidth || 1440;
    var h = window.innerHeight || 900;
    var anchorX = w * (0.2 + Math.random() * 0.6);
    var anchorY = h * (0.22 + Math.random() * 0.56);
    var cx = anchorX;
    var cy = anchorY;
    var startedAt = 0;
    var visibleMs = 0;
    var reveal = 0;
    var frame = 0;
    var last = -Infinity;
    var pointer = { x: 0, y: 0, at: -Infinity };
    var velocity = { x: 0, y: 0 };
    var deform = { energy: 0, angle: 0, rot: 0, sx: 1, sy: 1, phase: Math.random() * Math.PI * 2 };

    function apply() {
      orb.style.transform =
        'translate3d(' + (cx - SIZE / 2) + 'px,' + (cy - SIZE / 2) + 'px,0) ' +
        'rotate(' + deform.rot.toFixed(4) + 'rad) ' +
        'scale(' + deform.sx.toFixed(4) + ',' + deform.sy.toFixed(4) + ')';
      orb.style.opacity = String(Math.max(0, Math.min(1, OPACITY * reveal)));
    }

    function tick(now) {
      frame = window.requestAnimationFrame(tick);
      if (now - last < 33) return;
      var dt = last === -Infinity ? 0.016 : Math.min(0.1, (now - last) / 1000);
      last = now;
      if (!startedAt) startedAt = now;
      var t = now - startedAt + 1400;

      visibleMs += dt * 1000;
      var raw = Math.min(1, Math.max(0, (visibleMs - APPEAR_MS) / FADE_MS));
      reveal = raw * raw * (3 - 2 * raw);

      var driftX = anchorX + w * (0.035 * Math.sin(t * 0.00016) + 0.014 * Math.sin(t * 0.00053));
      var driftY = anchorY + h * (0.028 * Math.cos(t * 0.00013) + 0.011 * Math.cos(t * 0.00047));
      var follow = now - pointer.at < 2600 && reveal > 0.05;
      var targetX = follow ? pointer.x : driftX;
      var targetY = follow ? pointer.y : driftY;
      var tau = follow ? 0.32 : 1.1;
      var ease = 1 - Math.exp(-dt / tau);
      cx += (targetX - cx) * ease;
      cy += (targetY - cy) * ease;

      deform.energy *= Math.exp(-dt / 0.5);
      var energy = deform.energy;
      deform.phase += dt * (1.6 + 7 * energy);
      var wob = Math.sin(deform.phase) * 0.6 + Math.sin(deform.phase * 1.73 + 1.3) * 0.4;
      var damp = 1 - Math.exp(-dt / 0.14);
      deform.sx += (1 + energy * (0.17 + 0.05 * wob) - deform.sx) * damp;
      deform.sy += (1 - energy * (0.12 + 0.035 * wob) - deform.sy) * damp;
      var delta = Math.atan2(Math.sin(deform.angle - deform.rot), Math.cos(deform.angle - deform.rot));
      deform.rot += delta * damp * 0.9;

      apply();
    }

    window.addEventListener(
      'pointermove',
      function (event) {
        var now = performance.now();
        var prevX = pointer.x;
        var prevY = pointer.y;
        var prevAt = pointer.at;
        pointer.x = event.clientX;
        pointer.y = event.clientY;
        pointer.at = now;
        if (prevAt === -Infinity || reveal <= 0) return;

        var gap = Math.max(16, now - prevAt);
        var vx = ((event.clientX - prevX) / gap) * 1000;
        var vy = ((event.clientY - prevY) / gap) * 1000;
        velocity.x += (vx - velocity.x) * 0.35;
        velocity.y += (vy - velocity.y) * 0.35;
        var speed = Math.hypot(velocity.x, velocity.y);
        var energy = Math.min(1, speed / 1500);
        if (energy > deform.energy) deform.energy = energy;
        if (speed > 50) deform.angle = Math.atan2(velocity.y, velocity.x);
      },
      { passive: true },
    );

    if (reduce) {
      reveal = 1;
      apply();
      orb.style.opacity = '0.45';
    } else {
      frame = window.requestAnimationFrame(tick);
    }

    document.addEventListener('visibilitychange', function () {
      if (document.hidden) {
        cancelAnimationFrame(frame);
      } else if (!reduce) {
        last = -Infinity;
        frame = window.requestAnimationFrame(tick);
      }
    });
  })();
</script>
</body>
</html>`;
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
      '-o', `-p ${PG_PORT} -c listen_addresses=127.0.0.1`,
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
  return '/login';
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
  const w = 480;
  const h = Math.min(xLastHeight, height - 16);
  return {
    width: w,
    height: h,
    x: Math.round(x + (width - w) / 2),
    y: Math.round(y + Math.round(height * 0.14)),
  };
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
  win.focus();
  win.webContents.send('authority-x:opened');
}

/** Open X as the in-page centered overlay — the shell owns the dim/blur. */
async function openXInApp() {
  if (!mainWindow || mainWindow.isDestroyed()) return false;
  try {
    if (mainWindow.webContents.isLoading()) {
      await new Promise((resolve) => {
        const done = () => {
          mainWindow.webContents.removeListener('did-finish-load', done);
          mainWindow.webContents.removeListener('did-fail-load', done);
          resolve();
        };
        mainWindow.webContents.once('did-finish-load', done);
        mainWindow.webContents.once('did-fail-load', done);
      });
    }
    if (mainWindow.isMinimized()) mainWindow.restore();
    mainWindow.show();
    mainWindow.focus();
    // Idempotent event: retried while the shell finishes hydrating its listener.
    const opened = await mainWindow.webContents.executeJavaScript(
      `(() => {
        if (!document.querySelector('.a-authority-x')) return false;
        const fire = () => window.dispatchEvent(new Event('authority:open-x'));
        fire();
        setTimeout(fire, 400);
        setTimeout(fire, 1200);
        return true;
      })();`,
      true,
    );
    return Boolean(opened);
  } catch (error) {
    log('X', `overlay: ${String(error)}`);
    return false;
  }
}

async function toggleX() {
  if (await openXInApp()) return;
  if (xWindow && !xWindow.isDestroyed() && xWindow.isVisible()) hideX();
  else showX().catch((error) => log('X', String(error)));
}

function startXSummonServer() {
  if (xSummonServer) return;
  xSummonServer = http.createServer((req, res) => {
    const origin = req.headers.origin || '*';
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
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
      void openXInApp().then((ok) => {
        if (!ok) showX().catch((error) => log('X', String(error)));
      });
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
        { label: 'Tableau de bord', accelerator: 'CmdOrCtrl+1', click: () => loadApp('web') },
        { label: 'Portal client', accelerator: 'CmdOrCtrl+2', click: () => { openPortal().catch((e) => log('STATIC', String(e))); } },
        { label: 'Authority X', accelerator: 'CmdOrCtrl+3', click: () => toggleX() },
        { type: 'separator' },
        { label: 'Ouvrir les journaux', click: () => shell.openPath(logsDir()) },
        { type: 'separator' },
        { role: 'quit' },
      ],
    },
    {
      label: 'Edition',
      submenu: [
        { role: 'undo' }, { role: 'redo' }, { type: 'separator' },
        { role: 'cut' }, { role: 'copy' }, { role: 'paste' },
      ],
    },
    {
      label: 'Affichage',
      submenu: [
        { role: 'reload' }, { role: 'forceReload' }, { role: 'toggleDevTools' },
        { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' }, { role: 'togglefullscreen' },
      ],
    },
    { label: 'Fenetre', submenu: [{ role: 'minimize' }, { role: 'close' }] },
    {
      label: 'Aide',
      submenu: [
        { label: 'Installer une mise à jour…', click: () => openUpdatesFromMenu() },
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
  mainWindow.on('closed', () => {
    mainWindow = null;
    // X is auxiliary: closing AUTHORITY must end the pack, not leave it in tray-less limbo.
    app.quit();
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
  const url = useVault
    ? openVaultUrl(pendingVaultPath)
    : `http://127.0.0.1:${WEB_PORT}${initial ? (initialPath || '/login') : '/'}`;
  if (useVault) pendingVaultPath = null;
  mainWindow.loadURL(url).catch((error) => log('WINDOW', `loadURL: ${error}`));
  if (!useVault && updateService) updateService.startAutoCheck();
}

async function boot() {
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
  const migrated = await runMigrations(env);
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
  const apiOk = await waitForHttp(API_PORT, MAX_STARTUP_WAIT);
  if (!apiOk) {
    fileFeed(apiEntry(), 'err');
    fail('Le service metier ne repond pas sur le port ' + API_PORT + '.');
    return;
  }
  fileFeed(apiEntry(), 'ok');
  stage('api', 'ok', 'Operationnel');
  progress(86);

  stage('web', 'run', 'Chargement...');
  const webEntry = findWebServer() || path.join('web', 'server.js');
  fileFeed(webEntry, 'run');
  if (!startWeb(env)) {
    fileFeed(webEntry, 'err');
    return;
  }
  progress(90);
  const webOk = await waitForHttp(WEB_PORT, MAX_STARTUP_WAIT);
  if (!webOk) {
    fileFeed(webEntry, 'err');
    fail('L\'interface AUTHORITY ne repond pas sur le port ' + WEB_PORT + '.');
    return;
  }
  fileFeed(webEntry, 'ok');
  stage('web', 'ok', 'Prete');
  progress(100);

  await new Promise((r) => setTimeout(r, 400));
  if (!bootFailed) {
    const initialPath = await licenseBootstrapRoute();
    loadApp('web', true, initialPath);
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
  wipeVaultTempFiles();
  stopCluster();
}

function registerXIpc() {
  ipcMain.handle('authority-x:get-shortcut-state', () => shortcutState());

  ipcMain.on('authority-x:resize', (event, height) => {
    if (!xWindow || xWindow.isDestroyed()) return;
    if (event.sender !== xWindow.webContents) return;
    const next = Math.round(Number(height));
    if (!Number.isFinite(next)) return;
    xLastHeight = Math.max(84, Math.min(900, next));
    const b = xWindow.getBounds();
    if (b.height === xLastHeight) return;
    xWindow.setBounds({ x: b.x, y: b.y, width: b.width, height: xLastHeight });
  });

  ipcMain.handle('authority-x:set-shortcut-enabled', (_event, enabled) => {
    xShortcutEnabled = Boolean(enabled);
    return registerXShortcut();
  });

  ipcMain.handle('authority-x:set-shortcut', (_event, accelerator) => {
    if (typeof accelerator === 'string' && accelerator.trim()) {
      xShortcut = accelerator.trim();
    }
    return registerXShortcut();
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
  createMenu();
  createWindow();
  registerXIpc();
  const shortcut = registerXShortcut();
  log('X', `raccourci ${shortcut.shortcut} actif=${shortcut.enabled} conflit=${shortcut.conflict}`);
  startXSummonServer();

  if (isDev) {
    loadApp('web');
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
  if (!shuttingDown) {
    event.preventDefault();
    shutdown();
    setTimeout(() => app.exit(0), 300);
  }
});

app.on('window-all-closed', () => app.quit());
