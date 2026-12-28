const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('shrineAPI', {
  getState: () => ipcRenderer.invoke('state:get'),
  updateState: (patch) => ipcRenderer.invoke('state:update', patch),
  lightIncense: () => ipcRenderer.invoke('incense:light'),
  clearIncense: () => ipcRenderer.invoke('incense:clear'),
  fastForwardIncense: (fraction) => ipcRenderer.invoke('incense:fast-forward', fraction),
  importCustomDeity: () => ipcRenderer.invoke('deity:import-custom'),
  pickCustomDeityImage: () => ipcRenderer.invoke('deity:pick-image'),
  createCustomDeity: (payload) => ipcRenderer.invoke('deity:create-custom', payload),
  updateDeityMeta: (payload) => ipcRenderer.invoke('deity:update-meta', payload),
  deleteCustomDeity: (deityId) => ipcRenderer.invoke('deity:delete-custom', deityId),
  requestClose: (immediate = false) => ipcRenderer.invoke('shrine:request-close', immediate),
  notifyExitDone: () => ipcRenderer.invoke('shrine:exit-done'),
  forceRestore: () => ipcRenderer.invoke('shrine:force-restore'),
  checkForUpdates: () => ipcRenderer.invoke('app:check-update'),
  applyOnlineUpdate: () => ipcRenderer.invoke('app:apply-update'),
  openExternal: (url) => ipcRenderer.invoke('app:open-external', url),
  onEnter: (cb) => ipcRenderer.on('shrine:enter', (_evt, payload) => cb(payload)),
  onExit: (cb) => ipcRenderer.on('shrine:exit', () => cb()),
  onOpenSettings: (cb) => ipcRenderer.on('shrine:open-settings', () => cb()),
  onCheckUpdate: (cb) => ipcRenderer.on('shrine:check-update', () => cb())
});
