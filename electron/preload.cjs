const { contextBridge, shell } = require('electron');

// Narrow, read-only surface. No Node APIs, no secrets, no arbitrary IPC.
contextBridge.exposeInMainWorld('farmtikDesktop', {
  isElectron: true,
  platform: process.platform,
  openExternal(url) {
    if (typeof url === 'string' && /^https?:\/\//.test(url)) {
      void shell.openExternal(url);
    }
  }
});
