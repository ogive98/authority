'use strict';

const { app, dialog, ipcMain, Notification } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { Readable, Transform } = require('stream');
const { pipeline } = require('stream/promises');
const {
  UpdateFormatError,
  parseVersion,
  compareVersions,
  validateUpdateFile,
  copyInstaller,
} = require('./updates-format');

const HISTORY_LIMIT = 20;
const HISTORY_RETURNED = 8;
const FEED_TIMEOUT_MS = 15_000;
const DOWNLOAD_TIMEOUT_MS = 10 * 60 * 1000;
const MAX_FEED_BYTES = 256 * 1024;
const MAX_UPDATE_BYTES = 4 * 1024 * 1024 * 1024;
const MAX_NOTES_LENGTH = 4000;
const AUTO_CHECK_DELAY_MS = 8_000;
const AUTO_CHECK_RETRY_MS = 60_000;

let pending = null;
let busy = null;
let lastRemoteCheck = null;
let notifiedVersion = null;
let autoCheckTimer = null;
let autoCheckRetry = 0;
let autoCheckStarted = false;

function updatesDir() {
  const dir = path.join(app.getPath('userData'), 'updates');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function historyPath() {
  return path.join(updatesDir(), 'history.json');
}

function configPath() {
  return path.join(updatesDir(), 'config.json');
}

function readHistory() {
  try {
    const rows = JSON.parse(fs.readFileSync(historyPath(), 'utf8'));
    return Array.isArray(rows) ? rows : [];
  } catch (_) {
    return [];
  }
}

function appendHistory(entry) {
  try {
    const rows = readHistory();
    rows.push({ at: new Date().toISOString(), ...entry });
    const tmp = `${historyPath()}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(rows.slice(-HISTORY_LIMIT), null, 2), 'utf8');
    fs.renameSync(tmp, historyPath());
  } catch (_) {}
}

function isLocalHost(hostname) {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '[::1]' ||
    hostname === '::1'
  );
}

function isSecureUrl(url) {
  return url.protocol === 'https:' || (url.protocol === 'http:' && isLocalHost(url.hostname));
}

function normalizeFeedUrl(value) {
  if (value == null || value === '') return '';
  if (typeof value !== 'string') {
    throw new UpdateFormatError('Adresse du flux de mise à jour invalide.', 'feed-url');
  }
  const raw = value.trim();
  if (raw === '') return '';
  if (raw.length > 2048) {
    throw new UpdateFormatError('Adresse du flux de mise à jour trop longue.', 'feed-url');
  }
  let url;
  try {
    url = new URL(raw);
  } catch (_) {
    throw new UpdateFormatError('Adresse du flux de mise à jour invalide.', 'feed-url');
  }
  if (url.username || url.password) {
    throw new UpdateFormatError('Le flux ne doit pas contenir d’identifiants.', 'feed-url');
  }
  if (!isSecureUrl(url)) {
    throw new UpdateFormatError(
      'Le flux de mise à jour doit utiliser HTTPS (HTTP toléré uniquement en local).',
      'feed-url',
    );
  }
  return url.href;
}

function readConfig() {
  let stored = {};
  try {
    const raw = JSON.parse(fs.readFileSync(configPath(), 'utf8'));
    if (raw && typeof raw === 'object' && !Array.isArray(raw)) stored = raw;
  } catch (_) {}
  let feedUrl = '';
  try {
    feedUrl = normalizeFeedUrl(stored.feedUrl);
  } catch (_) {
    feedUrl = '';
  }
  return { feedUrl, autoCheck: stored.autoCheck !== false };
}

function writeConfig(config) {
  const next = {
    feedUrl: normalizeFeedUrl(config.feedUrl),
    autoCheck: config.autoCheck !== false,
  };
  const tmp = `${configPath()}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf8');
  fs.renameSync(tmp, configPath());
  return next;
}

function sanitizeNotes(value) {
  if (typeof value !== 'string') return '';
  return value.replace(/\r\n/g, '\n').trim().slice(0, MAX_NOTES_LENGTH);
}

async function fetchFeed(feedUrl) {
  if (!feedUrl) {
    throw new UpdateFormatError(
      'Aucune adresse de flux configurée. Renseignez l’adresse du fichier latest.json.',
      'feed-missing',
    );
  }
  let res;
  try {
    res = await fetch(feedUrl, {
      cache: 'no-store',
      redirect: 'follow',
      signal: AbortSignal.timeout(FEED_TIMEOUT_MS),
      headers: {
        accept: 'application/json',
        'user-agent': `AUTHORITY-Updater/${app.getVersion()}`,
      },
    });
  } catch (error) {
    if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
      throw new UpdateFormatError('Le serveur de mise à jour ne répond pas.', 'feed-timeout');
    }
    throw new UpdateFormatError('Flux de mise à jour injoignable.', 'feed-network');
  }
  if (!res.ok) {
    throw new UpdateFormatError(
      `Le serveur de mise à jour a répondu ${res.status}.`,
      'feed-http',
    );
  }
  let finalUrl;
  try {
    finalUrl = new URL(res.url);
  } catch (_) {
    throw new UpdateFormatError('Réponse du flux invalide.', 'feed-url');
  }
  if (!isSecureUrl(finalUrl)) {
    throw new UpdateFormatError('Redirection non sécurisée du flux de mise à jour.', 'feed-url');
  }
  const declared = Number(res.headers.get('content-length') || 0);
  if (declared > MAX_FEED_BYTES) {
    throw new UpdateFormatError('Flux de mise à jour trop volumineux.', 'feed-size');
  }
  const text = await res.text();
  if (Buffer.byteLength(text, 'utf8') > MAX_FEED_BYTES) {
    throw new UpdateFormatError('Flux de mise à jour trop volumineux.', 'feed-size');
  }
  let raw;
  try {
    raw = JSON.parse(text);
  } catch (_) {
    throw new UpdateFormatError('Flux de mise à jour illisible (JSON attendu).', 'feed-format');
  }
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    throw new UpdateFormatError('Flux de mise à jour illisible.', 'feed-format');
  }
  const version = typeof raw.version === 'string' ? raw.version.trim() : '';
  if (!parseVersion(version)) {
    throw new UpdateFormatError('Version invalide dans le flux de mise à jour.', 'version');
  }
  const minVersion =
    raw.minVersion == null || raw.minVersion === ''
      ? null
      : String(raw.minVersion).trim();
  if (minVersion && !parseVersion(minVersion)) {
    throw new UpdateFormatError('Version minimale invalide dans le flux.', 'version');
  }
  if (typeof raw.sha256 !== 'string' || !/^[0-9a-f]{64}$/i.test(raw.sha256)) {
    throw new UpdateFormatError('Empreinte SHA-256 invalide dans le flux.', 'hash');
  }
  let fileUrl;
  try {
    fileUrl = new URL(String(raw.url || ''), finalUrl);
  } catch (_) {
    throw new UpdateFormatError('Adresse de l’installeur invalide dans le flux.', 'feed-url');
  }
  if (fileUrl.username || fileUrl.password || !isSecureUrl(fileUrl)) {
    throw new UpdateFormatError(
      'L’adresse de l’installeur doit utiliser HTTPS (HTTP toléré uniquement en local).',
      'feed-url',
    );
  }
  const releasedAt =
    typeof raw.releasedAt === 'string' && !Number.isNaN(Date.parse(raw.releasedAt))
      ? raw.releasedAt
      : new Date().toISOString();
  return {
    feedUrl: finalUrl.href,
    version,
    url: fileUrl.href,
    sha256: raw.sha256.toLowerCase(),
    size: Number.isSafeInteger(raw.size) && raw.size > 0 ? raw.size : null,
    releasedAt,
    minVersion,
    notes: sanitizeNotes(raw.notes),
  };
}

async function checkRemoteFeed() {
  const config = readConfig();
  const feed = await fetchFeed(config.feedUrl);
  const cmp = compareVersions(feed.version, app.getVersion());
  const result = {
    checkedAt: new Date().toISOString(),
    currentVersion: app.getVersion(),
    available: cmp > 0,
    upToDate: cmp === 0,
    olderFeed: cmp < 0,
    feed,
  };
  lastRemoteCheck = result;
  return result;
}

async function downloadUpdate(feed) {
  let part = null;
  try {
    const dir = path.join(updatesDir(), 'downloads');
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, `AUTHORITY-${feed.version}.authupdate`);
    part = `${dest}.part`;
    let res;
    try {
      res = await fetch(feed.url, {
        cache: 'no-store',
        redirect: 'follow',
        signal: AbortSignal.timeout(DOWNLOAD_TIMEOUT_MS),
        headers: {
          accept: 'application/octet-stream',
          'user-agent': `AUTHORITY-Updater/${app.getVersion()}`,
        },
      });
    } catch (error) {
      if (error && (error.name === 'TimeoutError' || error.name === 'AbortError')) {
        throw new UpdateFormatError('Le téléchargement a dépassé le temps imparti.', 'download-timeout');
      }
      throw new UpdateFormatError('Téléchargement de la mise à jour impossible.', 'download-network');
    }
    if (!res.ok || !res.body) {
      throw new UpdateFormatError(
        `Le serveur a refusé le téléchargement (${res.status}).`,
        'download-http',
      );
    }
    let finalUrl;
    try {
      finalUrl = new URL(res.url);
    } catch (_) {
      throw new UpdateFormatError('Réponse de téléchargement invalide.', 'download-url');
    }
    if (finalUrl.username || finalUrl.password || !isSecureUrl(finalUrl)) {
      throw new UpdateFormatError('Redirection non sécurisée du téléchargement.', 'download-url');
    }
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > MAX_UPDATE_BYTES) {
      throw new UpdateFormatError('Fichier de mise à jour trop volumineux.', 'size');
    }
    const hash = crypto.createHash('sha256');
    let total = 0;
    const tap = new Transform({
      transform(chunk, _encoding, callback) {
        total += chunk.length;
        if (total > MAX_UPDATE_BYTES) {
          callback(new UpdateFormatError('Fichier de mise à jour trop volumineux.', 'size'));
          return;
        }
        hash.update(chunk);
        callback(null, chunk);
      },
    });
    await pipeline(Readable.fromWeb(res.body), tap, fs.createWriteStream(part));
    const digest = hash.digest('hex');
    if (digest !== feed.sha256) {
      throw new UpdateFormatError(
        'Empreinte SHA-256 du téléchargement incorrecte : fichier corrompu.',
        'hash',
      );
    }
    const checked = await validateUpdateFile(part, {
      platform: process.platform,
      currentVersion: app.getVersion(),
    });
    if (checked.manifest.version !== feed.version) {
      throw new UpdateFormatError(
        'Incohérence entre le flux et le fichier : version différente. Téléchargement refusé.',
        'version',
      );
    }
    fs.renameSync(part, dest);
    checked.file = dest;
    return { dest, checked };
  } catch (error) {
    if (part) {
      try { fs.unlinkSync(part); } catch (_) {}
    }
    throw error;
  }
}

function stagingDir() {
  const dir = path.join(app.getPath('temp'), 'authority-update');
  try { fs.rmSync(dir, { recursive: true, force: true }); } catch (_) {}
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function launchInstaller(file) {
  if (process.platform === 'win32') {
    const child = spawn(file, [], { detached: true, stdio: 'ignore' });
    child.unref();
    return;
  }
  if (process.platform === 'darwin') {
    const child = spawn('open', [file], { detached: true, stdio: 'ignore' });
    child.unref();
    return;
  }
  fs.chmodSync(file, 0o755);
  const child = spawn(file, [], { detached: true, stdio: 'ignore' });
  child.unref();
}

function errorMessage(error, fallback) {
  return error instanceof UpdateFormatError ? error.message : fallback;
}

function registerUpdateIpc({ shutdown, getWindow, log, openUpdates }) {
  const logger = typeof log === 'function' ? log : () => {};

  function scheduleAutoCheck(delay = AUTO_CHECK_DELAY_MS) {
    if (autoCheckTimer) {
      clearTimeout(autoCheckTimer);
      autoCheckTimer = null;
    }
    autoCheckTimer = setTimeout(() => {
      autoCheckTimer = null;
      void runAutoCheck();
    }, delay);
    if (autoCheckTimer.unref) autoCheckTimer.unref();
  }

  async function runAutoCheck() {
    const config = readConfig();
    if (!config.autoCheck || !config.feedUrl) return;
    try {
      const result = await checkRemoteFeed();
      if (!result.available || notifiedVersion === result.feed.version) return;
      notifiedVersion = result.feed.version;
      logger('UPD', `mise a jour disponible ${result.feed.version}`);
      if (!Notification.isSupported()) return;
      const notification = new Notification({
        title: 'AUTHORITY',
        body: `Mise à jour ${result.feed.version} disponible.`,
      });
      notification.on('click', () => {
        const win = getWindow();
        if (!win || win.isDestroyed()) return;
        if (win.isMinimized()) win.restore();
        win.show();
        win.focus();
        if (typeof openUpdates === 'function') openUpdates();
      });
      notification.show();
    } catch (error) {
      logger('UPD', `verification auto: ${errorMessage(error, 'echec')}`);
      if (autoCheckRetry < 3) {
        autoCheckRetry += 1;
        scheduleAutoCheck(AUTO_CHECK_RETRY_MS * autoCheckRetry);
      }
    }
  }

  ipcMain.handle('updates:info', () => ({
    ok: true,
    data: {
      version: app.getVersion(),
      packaged: app.isPackaged,
      platform: process.platform,
      history: readHistory().slice(-HISTORY_RETURNED).reverse(),
      remote: lastRemoteCheck,
    },
  }));

  ipcMain.handle('updates:pick', async () => {
    if (busy) return { ok: false, message: 'Une vérification est déjà en cours.' };
    const win = typeof getWindow === 'function' ? getWindow() : null;
    const options = {
      title: 'Installer une mise à jour AUTHORITY',
      buttonLabel: 'Vérifier le fichier',
      filters: [{ name: 'Mise à jour AUTHORITY', extensions: ['authupdate'] }],
      properties: ['openFile'],
    };
    let file = null;
    busy = 'pick';
    try {
      const result = win
        ? await dialog.showOpenDialog(win, options)
        : await dialog.showOpenDialog(options);
      if (result.canceled || !result.filePaths[0]) return { ok: false, canceled: true };
      file = result.filePaths[0];
      if (!/\.authupdate$/i.test(file)) {
        throw new UpdateFormatError('Fichier .authupdate attendu.', 'name');
      }
      const checked = await validateUpdateFile(file, {
        platform: process.platform,
        currentVersion: app.getVersion(),
      });
      const token = crypto.randomBytes(18).toString('hex');
      pending = { token, ...checked };
      appendHistory({
        from: app.getVersion(),
        to: checked.manifest.version,
        file: path.basename(file),
        sha256: checked.sha256,
        status: 'validated',
      });
      logger('UPD', `fichier valide ${checked.manifest.version} (${path.basename(file)})`);
      return {
        ok: true,
        data: {
          token,
          currentVersion: app.getVersion(),
          devMode: !app.isPackaged,
          sameVersion: checked.sameVersion,
          sizeBytes: checked.size,
          manifest: checked.manifest,
          source: 'file',
        },
      };
    } catch (error) {
      const message = errorMessage(error, 'Fichier de mise à jour illisible ou corrompu.');
      if (file) {
        appendHistory({
          from: app.getVersion(),
          to: null,
          file: path.basename(file),
          status: 'rejected',
          reason: message,
        });
        logger('UPD', `refuse (${error && error.code ? error.code : 'unknown'}): ${message}`);
      }
      return { ok: false, message };
    } finally {
      busy = null;
    }
  });

  ipcMain.handle('updates:remote-get', () => ({ ok: true, data: readConfig() }));

  ipcMain.handle('updates:remote-set', (_event, patch) => {
    try {
      const current = readConfig();
      const next = {
        feedUrl:
          patch && Object.prototype.hasOwnProperty.call(patch, 'feedUrl')
            ? patch.feedUrl
            : current.feedUrl,
        autoCheck:
          patch && Object.prototype.hasOwnProperty.call(patch, 'autoCheck')
            ? patch.autoCheck === true
            : current.autoCheck,
      };
      const saved = writeConfig(next);
      logger(
        'UPD',
        `flux ${saved.feedUrl ? 'configure' : 'efface'} (auto=${saved.autoCheck ? 'oui' : 'non'})`,
      );
      const wasEnabled = Boolean(current.feedUrl && current.autoCheck);
      const nowEnabled = Boolean(saved.feedUrl && saved.autoCheck);
      if (nowEnabled && !wasEnabled) {
        autoCheckRetry = 0;
        scheduleAutoCheck();
      }
      return { ok: true, data: saved };
    } catch (error) {
      return {
        ok: false,
        message: errorMessage(error, 'Configuration du flux impossible.'),
      };
    }
  });

  ipcMain.handle('updates:remote-check', async () => {
    if (busy) return { ok: false, message: 'Une opération est déjà en cours.' };
    busy = 'remote-check';
    try {
      const result = await checkRemoteFeed();
      logger(
        'UPD',
        `flux ${result.available ? `maj ${result.feed.version}` : result.upToDate ? 'a jour' : 'version anterieure'}`,
      );
      return { ok: true, data: result };
    } catch (error) {
      const message = errorMessage(error, 'Vérification en ligne impossible.');
      logger('UPD', `flux refuse (${error && error.code ? error.code : 'unknown'}): ${message}`);
      return { ok: false, message };
    } finally {
      busy = null;
    }
  });

  ipcMain.handle('updates:remote-download', async () => {
    if (busy) return { ok: false, message: 'Une opération est déjà en cours.' };
    busy = 'remote-download';
    let feed = null;
    try {
      const config = readConfig();
      feed = await fetchFeed(config.feedUrl);
      const cmp = compareVersions(feed.version, app.getVersion());
      if (cmp <= 0) {
        throw new UpdateFormatError(
          cmp === 0
            ? 'Cette version est déjà installée.'
            : 'Le flux propose une version antérieure : téléchargement refusé.',
          'version',
        );
      }
      const { dest, checked } = await downloadUpdate(feed);
      const token = crypto.randomBytes(18).toString('hex');
      pending = { token, ...checked };
      appendHistory({
        from: app.getVersion(),
        to: checked.manifest.version,
        file: path.basename(dest),
        sha256: checked.sha256,
        status: 'validated',
      });
      logger('UPD', `telechargement valide ${checked.manifest.version} (${path.basename(dest)})`);
      return {
        ok: true,
        data: {
          token,
          currentVersion: app.getVersion(),
          devMode: !app.isPackaged,
          sameVersion: checked.sameVersion,
          sizeBytes: checked.size,
          manifest: checked.manifest,
          source: 'remote',
        },
      };
    } catch (error) {
      const message = errorMessage(error, 'Téléchargement de la mise à jour impossible.');
      appendHistory({
        from: app.getVersion(),
        to: feed ? feed.version : null,
        file: 'flux en ligne',
        status: 'rejected',
        reason: message,
      });
      logger('UPD', `telechargement refuse (${error && error.code ? error.code : 'unknown'}): ${message}`);
      return { ok: false, message };
    } finally {
      busy = null;
    }
  });

  ipcMain.handle('updates:apply', async (_event, token) => {
    if (!pending || pending.token !== token) {
      return { ok: false, message: 'Sélection expirée — choisissez à nouveau le fichier.' };
    }
    if (busy) return { ok: false, message: 'Opération déjà en cours.' };
    busy = 'apply';
    const chosen = pending;
    pending = null;
    try {
      const dest = path.join(stagingDir(), chosen.manifest.installer);
      await copyInstaller(chosen.file, dest, chosen.exeLen, chosen.sha256);
      appendHistory({
        from: app.getVersion(),
        to: chosen.manifest.version,
        file: path.basename(chosen.file),
        sha256: chosen.sha256,
        status: 'applied',
      });
      logger('UPD', `installation ${app.getVersion()} -> ${chosen.manifest.version}`);
      if (typeof shutdown === 'function') shutdown();
      launchInstaller(dest);
      setTimeout(() => app.exit(0), 500);
      return { ok: true };
    } catch (error) {
      busy = null;
      const message = errorMessage(error, 'Préparation de l’installeur impossible.');
      logger('UPD', `echec preparation: ${message}`);
      return { ok: false, message };
    }
  });

  ipcMain.handle('updates:cancel', () => {
    pending = null;
    try {
      fs.rmSync(path.join(app.getPath('temp'), 'authority-update'), {
        recursive: true,
        force: true,
      });
    } catch (_) {}
    return { ok: true };
  });

  ipcMain.handle('updates:history', () => ({
    ok: true,
    data: readHistory().slice(-HISTORY_LIMIT).reverse(),
  }));

  return {
    startAutoCheck() {
      if (autoCheckStarted) return;
      autoCheckStarted = true;
      autoCheckRetry = 0;
      scheduleAutoCheck();
    },
  };
}

module.exports = { registerUpdateIpc };
