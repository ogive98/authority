'use strict';

const { app, dialog, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { spawn } = require('child_process');
const {
  UpdateFormatError,
  validateUpdateFile,
  copyInstaller,
} = require('./updates-format');

const HISTORY_LIMIT = 20;
const HISTORY_RETURNED = 8;

let pending = null;
let busy = false;

function updatesDir() {
  const dir = path.join(app.getPath('userData'), 'updates');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function historyPath() {
  return path.join(updatesDir(), 'history.json');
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

function registerUpdateIpc({ shutdown, getWindow, log }) {
  const logger = typeof log === 'function' ? log : () => {};

  ipcMain.handle('updates:info', () => ({
    ok: true,
    data: {
      version: app.getVersion(),
      packaged: app.isPackaged,
      platform: process.platform,
      history: readHistory().slice(-HISTORY_RETURNED).reverse(),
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
    busy = true;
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
        },
      };
    } catch (error) {
      const message =
        error instanceof UpdateFormatError
          ? error.message
          : 'Fichier de mise à jour illisible ou corrompu.';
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
      busy = false;
    }
  });

  ipcMain.handle('updates:apply', async (_event, token) => {
    if (!pending || pending.token !== token) {
      return { ok: false, message: 'Sélection expirée — choisissez à nouveau le fichier.' };
    }
    if (busy) return { ok: false, message: 'Opération déjà en cours.' };
    busy = true;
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
      busy = false;
      const message =
        error instanceof UpdateFormatError
          ? error.message
          : 'Préparation de l’installeur impossible.';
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
}

module.exports = { registerUpdateIpc };
