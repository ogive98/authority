'use strict';

const { contextBridge, ipcRenderer } = require('electron');

let initialTheme = 'dark';
try {
  const value = ipcRenderer.sendSync('authority-x:get-theme-sync');
  if (value === 'light' || value === 'dark') initialTheme = value;
} catch (_) {}
contextBridge.exposeInMainWorld('authorityXTheme', initialTheme);

contextBridge.exposeInMainWorld('authorityX', {
  pack: true,
  getTheme: () => ipcRenderer.invoke('authority-x:get-theme'),
  onTheme: (cb) => {
    const handler = (_e, theme) => cb(theme);
    ipcRenderer.on('authority-x:theme', handler);
    return () => ipcRenderer.removeListener('authority-x:theme', handler);
  },
  getShortcutState: () => ipcRenderer.invoke('authority-x:get-shortcut-state'),
  setShortcutEnabled: (enabled) =>
    ipcRenderer.invoke('authority-x:set-shortcut-enabled', enabled),
  setShortcut: (accelerator) =>
    ipcRenderer.invoke('authority-x:set-shortcut', accelerator),
  hide: () => ipcRenderer.invoke('authority-x:hide'),
  show: () => ipcRenderer.invoke('authority-x:show'),
  setInteractive: (interactive) =>
    ipcRenderer.invoke('authority-x:set-interactive', interactive),
  isVisible: () => ipcRenderer.invoke('authority-x:is-visible'),
  connectionStub: () => ipcRenderer.invoke('authority-x:connection-stub'),
  getDeviceAuth: () => ipcRenderer.invoke('authority-x:get-device-auth'),
  setDeviceAuth: (auth) => ipcRenderer.invoke('authority-x:set-device-auth', auth),
  clearDeviceAuth: () => ipcRenderer.invoke('authority-x:clear-device-auth'),
  openAuthority: (url) => ipcRenderer.invoke('authority-x:open-authority', url),
  resize: (height) => ipcRenderer.send('authority-x:resize', height),
  onOpened: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('authority-x:opened', handler);
    return () => ipcRenderer.removeListener('authority-x:opened', handler);
  },
  onClosed: (cb) => {
    const handler = () => cb();
    ipcRenderer.on('authority-x:closed', handler);
    return () => ipcRenderer.removeListener('authority-x:closed', handler);
  },
  onShortcutState: (cb) => {
    const handler = (_e, state) => cb(state);
    ipcRenderer.on('authority-x:shortcut-state', handler);
    return () =>
      ipcRenderer.removeListener('authority-x:shortcut-state', handler);
  },
});
