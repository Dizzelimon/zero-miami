const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('zeroDesktop', {
  toggleFullscreen: () => ipcRenderer.invoke('toggle-fullscreen'),
  isFullscreen: () => ipcRenderer.invoke('is-fullscreen'),
  hostLanServer: (opts) => ipcRenderer.invoke('host-lan-server', opts),
  stopLanServer: () => ipcRenderer.invoke('stop-lan-server'),
  getLanHostStatus: () => ipcRenderer.invoke('get-lan-host-status'),
  discoverLanServers: () => ipcRenderer.invoke('discover-lan-servers'),
});
