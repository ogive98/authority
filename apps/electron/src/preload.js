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
});
