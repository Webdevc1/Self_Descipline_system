// Desktop shell. Serves the built game from an app:// origin so models load and saves persist.
const { app, BrowserWindow, protocol, net, shell, ipcMain } = require('electron');
const path = require('path');
const fs = require('fs');
const { pathToFileURL } = require('url');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } }]);
const DIST = path.join(__dirname, '..', 'dist');

// Two setups: yours ('personal') and the family one. The family setup keeps its own name and save folder,
// so both can be installed on the same PC without touching each other's progress.
const EDITION = process.env.ABYSSAL_EDITION || require('../package.json').edition || 'personal';
const NAME = EDITION === 'family' ? 'Abyssal System Family' : 'Abyssal System';
if (EDITION === 'family') { app.setName(NAME); app.setPath('userData', path.join(app.getPath('appData'), NAME)); }

function createWindow() {
  const win = new BrowserWindow({
    width: 1440, height: 900, minWidth: 1024, minHeight: 640,
    backgroundColor: '#020a10', title: NAME, autoHideMenuBar: true,
    webPreferences: { contextIsolation: true, sandbox: true, preload: path.join(__dirname, 'preload.cjs') },
  });
  win.webContents.setWindowOpenHandler(({ url }) => { shell.openExternal(url); return { action: 'deny' }; });
  const dev = process.env.ABYSSAL_DEV_URL;
  win.loadURL(dev || 'app://game/index.html');
}

if (process.platform === 'win32') app.setAppUserModelId(EDITION === 'family' ? 'com.the5seas.abyssal.family' : 'com.the5seas.abyssal'); // lets Windows show the game's notifications

// The game hands over a summary on every save; the Alcom desktop mate reads it from here.
ipcMain.on('abyssal-export', (_e, json) => {
  if (typeof json !== 'string' || json.length > 1e6) return;
  const f = path.join(app.getPath('userData'), 'abyssal-export.json');
  fs.writeFile(f + '.tmp', json, err => { if (!err) fs.rename(f + '.tmp', f, () => {}); });
});

// The quests hub (C:\The_5_Seas\quests) keeps the phone in step. The game asks through here, so the key never enters the page.
function questsKey() {
  try {
    const f = path.join(process.env.QUESTS_HOME || path.join(process.env.LOCALAPPDATA || app.getPath('home'), 'The5Seas', 'quests'), 'this-laptop.json');
    const k = JSON.parse(fs.readFileSync(f, 'utf8')); return EDITION === 'family' ? null : { url: k.url, ...k.game };
  } catch { return null; }
}
ipcMain.handle('quests-device', () => questsKey()?.device || null);
ipcMain.handle('quests-sync', async (_e, body) => {
  const k = questsKey(); if (!k) throw new Error('no hub');
  const r = await fetch(k.url + '/sync', { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + k.key }, body: JSON.stringify(body), signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('hub: ' + r.status);
  return r.json();
});

app.whenReady().then(() => {
  protocol.handle('app', req => {
    const rel = decodeURIComponent(new URL(req.url).pathname).replace(/^\/+/, '');
    const file = path.normalize(path.join(DIST, rel));
    if (!file.startsWith(DIST)) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
  createWindow();
  app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
});
app.on('window-all-closed', () => { if (process.platform !== 'darwin') app.quit(); });
