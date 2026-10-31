const { contextBridge } = require('electron');

// Expose protected methods that allow the renderer process to use
// ipcRenderer without directly exposing the entire ipcRenderer object
contextBridge.exposeInMainWorld('electronAPI', {
  platform: process.platform,
  version: process.versions.electron,
});
