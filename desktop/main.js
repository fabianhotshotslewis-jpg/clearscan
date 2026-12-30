// CLEARSCAN — Windows app. Serves the web app from a private app:// address (so saved projects stay in
// this app's own storage) and checks GitHub for a newer version each time it starts.
const { app, BrowserWindow, protocol, net, shell, Menu, dialog } = require('electron');
const path = require('path'), { pathToFileURL } = require('url');
const updater = require('./updater.js');

protocol.registerSchemesAsPrivileged([{ scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);
const bundledDir = path.join(__dirname, 'app');
let root = null, win = null;

if (!app.requestSingleInstanceLock()) app.quit();
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus() } });

function serve() {
  protocol.handle('app', req => {
    const u = new URL(req.url); let p = decodeURIComponent(u.pathname); if (p === '/' || !p) p = '/index.html';
    const file = path.normalize(path.join(root.dir, p));
    if (!file.startsWith(path.normalize(root.dir))) return new Response('Not found', { status: 404 });
    return net.fetch(pathToFileURL(file).toString());
  });
}

function createWindow() {
  win = new BrowserWindow({ width: 1440, height: 900, minWidth: 900, minHeight: 600, title: 'CLEARSCAN', backgroundColor: '#1d2bd8', icon: path.join(bundledDir, 'icons', 'icon.ico'), show: false, webPreferences: { contextIsolation: true, sandbox: true } });
  win.maximize(); win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(({ url }) => { if (/^https?:/.test(url)) shell.openExternal(url); return { action: 'deny' } });
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith('app://')) { e.preventDefault(); if (/^https?:/.test(url)) shell.openExternal(url) } });
  win.loadURL('app://clearscan/index.html');
}

function menu() {
  Menu.setApplicationMenu(Menu.buildFromTemplate([
    { label: 'File', submenu: [{ role: 'reload', label: 'Reload' }, { type: 'separator' }, { role: 'quit', label: 'Exit' }] },
    { label: 'View', submenu: [{ role: 'zoomIn' }, { role: 'zoomOut' }, { role: 'resetZoom' }, { type: 'separator' }, { role: 'togglefullscreen' }, { role: 'toggleDevTools', label: 'Developer tools' }] },
    { label: 'Help', submenu: [
      { label: 'Check for updates now', click: () => check(true) },
      { label: 'Go back to the built-in version', click: async () => { const r = await dialog.showMessageBox(win, { type: 'question', buttons: ['Go back', 'Cancel'], message: 'Remove the downloaded update and use the version that came with the installer? Your saved pages are not affected.' }); if (r.response === 0) { updater.clearCache(app.getPath('userData')); app.relaunch(); app.exit(0) } } },
      { label: 'About CLEARSCAN', click: () => dialog.showMessageBox(win, { message: 'CLEARSCAN', detail: 'App ' + app.getVersion() + (root.meta ? '\nVersion ' + root.meta.commit.slice(0, 7) + ' (downloaded ' + new Date(root.meta.at).toLocaleString() + ')' : '\nBuilt-in version') }) }] }
  ]));
}

let checking = false;
async function check(manual) {
  if (checking) return; checking = true;
  const r = await updater.checkForUpdate((u, o) => net.fetch(u, o), app.getPath('userData'), bundledDir, app.getVersion(), root);
  checking = false;
  if (r.updated) {
    const a = await dialog.showMessageBox(win, { type: 'info', buttons: ['Restart now', 'Later'], defaultId: 0, message: 'CLEARSCAN has been updated', detail: 'Restart to use the new version. Your saved pages are kept.' });
    if (a.response === 0) { app.relaunch(); app.exit(0) }
  } else if (manual) dialog.showMessageBox(win, { type: r.error ? 'warning' : 'info', message: r.error ? 'Could not check for updates' : 'CLEARSCAN is up to date', detail: r.error || '' });
}

app.whenReady().then(() => {
  root = updater.pickRoot(app.getPath('userData'), bundledDir, app.getVersion());
  serve(); menu(); createWindow();
  setTimeout(() => check(false), 4000);
});
app.on('window-all-closed', () => app.quit());
