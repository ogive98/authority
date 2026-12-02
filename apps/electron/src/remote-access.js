'use strict';

const fs = require('fs');
const path = require('path');
const { execFile } = require('child_process');
const { promisify } = require('util');
const { ipcMain, shell } = require('electron');
const {
  parseTailscaleStatus,
  accessUrl,
  isSafeAccessUrl,
} = require('./remote-access-format');

const execFileAsync = promisify(execFile);
const STATUS_TIMEOUT_MS = 6000;
const PROBE_TIMEOUT_MS = 4000;
const CACHE_MS = 4000;

let cached = null;
let cachedAt = 0;
let inFlight = null;

function cliCandidates() {
  const candidates = [];
  if (process.env.TAILSCALE_PATH) candidates.push(process.env.TAILSCALE_PATH);
  if (process.platform === 'win32') {
    candidates.push(
      path.join(process.env.ProgramFiles || 'C:\\Program Files', 'Tailscale', 'tailscale.exe'),
      path.join(
        process.env['ProgramFiles(x86)'] || 'C:\\Program Files (x86)',
        'Tailscale',
        'tailscale.exe',
      ),
    );
  } else if (process.platform === 'darwin') {
    candidates.push(
      '/Applications/Tailscale.app/Contents/MacOS/Tailscale',
      '/usr/local/bin/tailscale',
      '/opt/homebrew/bin/tailscale',
    );
  } else {
    candidates.push('/usr/bin/tailscale', '/usr/local/bin/tailscale');
  }
  candidates.push('tailscale');
  return [...new Set(candidates)];
}

function absoluteCliCandidates() {
  return cliCandidates().filter(
    (candidate) => candidate === 'tailscale' || fs.existsSync(candidate),
  );
}

async function readTailscaleStatus() {
  for (const cli of absoluteCliCandidates()) {
    try {
      const { stdout } = await execFileAsync(cli, ['status', '--json'], {
        timeout: STATUS_TIMEOUT_MS,
        windowsHide: true,
        maxBuffer: 2 * 1024 * 1024,
      });
      return { cli, raw: stdout };
    } catch (error) {
      if (error && error.code === 'ENOENT') continue;
      if (error && typeof error.stdout === 'string' && error.stdout.trim()) {
        return { cli, raw: error.stdout };
      }
      return { cli, failure: true };
    }
  }
  return null;
}

async function probe(url) {
  try {
    const response = await fetch(url, {
      method: 'GET',
      redirect: 'follow',
      signal: AbortSignal.timeout(PROBE_TIMEOUT_MS),
    });
    return response.status < 500;
  } catch (_) {
    return false;
  }
}

async function collectStatus() {
  const checkedAt = new Date().toISOString();
  const found = await readTailscaleStatus();
  if (!found) {
    return {
      installed: false,
      running: false,
      backendState: 'Absent',
      dnsName: '',
      ips: [],
      url: null,
      reachable: null,
      checkedAt,
    };
  }

  if (found.failure) {
    return {
      installed: true,
      running: false,
      backendState: 'Indisponible',
      dnsName: '',
      ips: [],
      url: null,
      reachable: null,
      checkedAt,
    };
  }

  const parsed = parseTailscaleStatus(found.raw);
  if (parsed.error) {
    return {
      installed: true,
      running: false,
      backendState: 'Illisible',
      dnsName: '',
      ips: [],
      url: null,
      reachable: null,
      checkedAt,
    };
  }

  const url = accessUrl(parsed.dnsName);
  const reachable = parsed.running && url ? await probe(url) : null;
  return {
    installed: true,
    running: parsed.running,
    backendState: parsed.backendState,
    dnsName: parsed.dnsName,
    ips: parsed.ips,
    url,
    reachable,
    checkedAt,
  };
}

async function getStatus(force) {
  if (!force && cached && Date.now() - cachedAt < CACHE_MS) {
    return cached;
  }
  if (inFlight) return inFlight;
  inFlight = collectStatus()
    .then((status) => {
      cached = status;
      cachedAt = Date.now();
      return status;
    })
    .finally(() => {
      inFlight = null;
    });
  return inFlight;
}

function registerRemoteAccessIpc({ log }) {
  ipcMain.handle('remote:status', async (_event, options) => {
    try {
      const data = await getStatus(Boolean(options && options.force));
      return { ok: true, data };
    } catch (error) {
      log(
        'REMOTE',
        `statut: ${error && error.message ? error.message : String(error)}`,
      );
      return { ok: false, message: 'Impossible de lire l\u2019état Tailscale.' };
    }
  });

  ipcMain.handle('remote:open', async () => {
    const status = await getStatus(true);
    if (!status || !status.url || !isSafeAccessUrl(status.url)) {
      return { ok: false, message: 'Adresse Tailscale indisponible.' };
    }
    await shell.openExternal(status.url);
    return { ok: true };
  });
}

module.exports = { registerRemoteAccessIpc };
