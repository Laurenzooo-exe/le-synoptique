// Application de bureau Synoptique (macOS) : fenêtre Electron qui charge le build Vite.
const { app, BrowserWindow, Menu, ipcMain, shell } = require('electron');
const { startBridge } = require('./bridge.cjs');
const { registerUpdater } = require('./updater.cjs');
const path = require('node:path');

const DEV_URL = process.env.SYNOPTIQUE_DEV_URL; // ex. http://localhost:5173 pour le développement

let mainWindow = null;

function createWindow() {
  const win = new BrowserWindow({
    width: 1500,
    height: 950,
    minWidth: 1000,
    minHeight: 650,
    title: 'Synoptique',
    backgroundColor: '#0f172a',
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });

  // Les liens externes (page de téléchargement d'une mise à jour…) s'ouvrent dans le navigateur.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:/.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (DEV_URL && url.startsWith(DEV_URL)) return;
    if (/^https?:/.test(url)) {
      e.preventDefault();
      shell.openExternal(url);
    }
  });

  mainWindow = win;
  win.on('closed', () => {
    if (mainWindow === win) mainWindow = null;
  });
  if (DEV_URL) win.loadURL(DEV_URL);
  else win.loadFile(path.join(__dirname, '..', 'dist', 'index.html'));
}

app.setName('Synoptique');
// Profil séparé (tests, démonstrations) : SYNOPTIQUE_USER_DATA=/chemin
if (process.env.SYNOPTIQUE_USER_DATA) app.setPath('userData', process.env.SYNOPTIQUE_USER_DATA);
app.whenReady().then(() => {
  if (process.platform === 'darwin') Menu.setApplicationMenu(Menu.buildFromTemplate([
    { role: 'appMenu' },
    { role: 'fileMenu' },
    { role: 'editMenu' },
    { role: 'viewMenu' },
    { role: 'windowMenu' },
  ]));
  registerUpdater(ipcMain);
  createWindow();
  // Passerelle pour le plugin Claude (outils « Synoptique »)
  startBridge({ app, ipcMain, getWindow: () => mainWindow ?? (createWindow(), mainWindow) });
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
