// Expose à l'interface un canal minimal pour répondre aux demandes du plugin Claude.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('synoptiqueBridge', {
  onRequest(handler) {
    ipcRenderer.removeAllListeners('bridge:req');
    ipcRenderer.on('bridge:req', async (_e, msg) => {
      try {
        const result = await handler(msg.method, msg.params);
        ipcRenderer.send('bridge:res', { id: msg.id, result });
      } catch (err) {
        ipcRenderer.send('bridge:res', { id: msg.id, error: String(err && err.message ? err.message : err) });
      }
    });
  },
});

// Mise à jour automatique (voir electron/updater.cjs)
contextBridge.exposeInMainWorld('synoptiqueUpdater', {
  check: () => ipcRenderer.invoke('update:check'),
  install(onProgress) {
    ipcRenderer.removeAllListeners('update:progress');
    ipcRenderer.on('update:progress', (_e, p) => onProgress && onProgress(p));
    return ipcRenderer.invoke('update:install');
  },
  openPage: (url) => ipcRenderer.invoke('update:open-page', url),
});
