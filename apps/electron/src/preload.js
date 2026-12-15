const { contextBridge, ipcRenderer } = require('electron');

// Expose protected methods that allow the renderer process to use
// ipcRenderer without directly exposing the entire ipcRenderer object
contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  version: process.versions.electron,
  shield: {
    readVaultFile: (filePath) => ipcRenderer.invoke('shield:read-vault', filePath),
    saveTemp: (name, data) => ipcRenderer.invoke('shield:save-temp', { name, data }),
    openTemp: (file) => ipcRenderer.invoke('shield:open-temp', file),
    printTemp: (file) => ipcRenderer.invoke('shield:print-temp', file),
  },
  system: {
    openLogs: () => ipcRenderer.invoke('system:open-logs'),
  },
  authorityX: {
    open: () => ipcRenderer.invoke('authority-x:open'),
    hide: () => ipcRenderer.invoke('authority-x:hide'),
    isVisible: () => ipcRenderer.invoke('authority-x:is-visible'),
    getShortcutState: () =>
      ipcRenderer.invoke('authority-x:get-shortcut-state'),
    setShortcutEnabled: (enabled) =>
      ipcRenderer.invoke('authority-x:set-shortcut-enabled', enabled),
    setShortcut: (accelerator) =>
      ipcRenderer.invoke('authority-x:set-shortcut', accelerator),
    setTheme: (theme) => ipcRenderer.send('authority-x:set-theme', theme),
    getTheme: () => ipcRenderer.invoke('authority-x:get-theme'),
  },
  remote: {
    status: (options) => ipcRenderer.invoke('remote:status', options),
    open: () => ipcRenderer.invoke('remote:open'),
  },
  updates: {
    info: () => ipcRenderer.invoke('updates:info'),
    pick: () => ipcRenderer.invoke('updates:pick'),
    remoteGet: () => ipcRenderer.invoke('updates:remote-get'),
    remoteSet: (patch) => ipcRenderer.invoke('updates:remote-set', patch),
    remoteCheck: () => ipcRenderer.invoke('updates:remote-check'),
    remoteDownload: () => ipcRenderer.invoke('updates:remote-download'),
    apply: (token) => ipcRenderer.invoke('updates:apply', token),
    cancel: () => ipcRenderer.invoke('updates:cancel'),
    history: () => ipcRenderer.invoke('updates:history'),
    onRequestPicker: (callback) => {
      const handler = () => callback();
      ipcRenderer.on('updates:request-picker', handler);
      return () => ipcRenderer.removeListener('updates:request-picker', handler);
    },
  },
});
