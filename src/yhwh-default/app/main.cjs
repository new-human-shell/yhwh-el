const { app, BrowserWindow, ipcMain, dialog, Menu, shell, clipboard, safeStorage } = require('electron');
const { existsSync, mkdirSync } = require('node:fs');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const paths = require('../../lib/paths.cjs');
const ui = require('../../lib/text.cjs').text(require('../../../etc/default/text-main.json'));
const { userDirectory } = require('./config.cjs');
const createSession = require('./session.cjs');
const { createMerchBrowser } = require('./merch-browser.cjs');
const { createHouseCredentials } = require('./house-credentials.cjs');
const { createDb } = require('./db.cjs');
const { createClouds } = require('./clouds.cjs');
const { createAsk } = require('./ask.cjs');
const { installDbWebsiteGuests } = require('./db-website.cjs');
const dbTabs = new Map();
const dbActions = new Map(), dbWrites = new Map();
const { createScreenRecorder } = require('./screen-recorder.cjs');
const { binnamonWindowShape } = require('../../lib/binnamon-shape.mjs');

const three = process.env.YHWH_INTERFACE === 'three';
const development = process.env.YHWH_DESKTOP_FLAVOR === 'development';
const desktopName = development ? 'yhwh-development.desktop' : 'yhwh.desktop';
const binnamon = !three && process.env.BINNAMON_SESSION === '1';
const qde = !three && process.env.QDE_MINIMAL === '1';
const customFrame = !three && !binnamon && !qde;
const canReload = !binnamon && !qde;
const dataDirectory = three ? process.env.YHWH_THREE_DATA_DIR : process.env.YHWH_DATA_DIR;
const profile = dataDirectory || path.join(userDirectory(), three ? 'state-three' : development ? 'state-development' : 'state');
const entry = pathToFileURL(paths.etc('default', 'index.html')).href;
let window, recorder, shuttingDown = false;
const merch = createMerchBrowser({ window: () => window, profile });

function restoreWindow() {
  if (!window || window.isDestroyed()) return;
  if (window.isMinimized()) window.restore();
  window.show();
  window.focus();
}

function handle(name, callback) {
  ipcMain.handle(name, (event, ...args) => {
    if (event.sender !== window?.webContents || event.senderFrame?.url !== entry || event.senderFrame !== window.webContents.mainFrame) throw new Error(ui("untrusted-window-"));
    return callback(...args);
  });
}

const session = createSession({
  handle,
  send(channel, message) { if (window && !window.isDestroyed()) window.webContents.send(channel, message); },
  shell, clipboard, merch: merch.call,
  houseCredentials: createHouseCredentials(profile, safeStorage),
  record: () => recorder.toggle(),
  async choose(kind, directory, title) {
    const result = await dialog.showOpenDialog(window, { title, defaultPath: directory, properties: [kind === 'directory' ? 'openDirectory' : 'openFile'] });
    return result.canceled ? null : result.filePaths[0];
  },
  async chooseSave(directory, name) {
    const result = await dialog.showSaveDialog(window, { defaultPath: path.join(directory, name) });
    return result.canceled ? null : result.filePath;
  },
  async confirmQuit() {
    restoreWindow();
    const { response } = await dialog.showMessageBox(window, {
      type: 'warning',
      message: ui("quit-yhwh"),
      detail: ui("quit-running-terminal"),
      buttons: [ui("cancel"), ui("quit-yhwh-button")],
      defaultId: 0, cancelId: 0,
    });
    return response === 1;
  },
  async prepareClose() {
    try { await recorder.finish(); }
    catch (error) { dialog.showErrorBox('Screen recording', error.message); }
  },
  close: () => app.quit(),
  setFocusShape(layout) {
    const [width, height] = window.getContentSize();
    window.setShape(binnamonWindowShape(layout, width, height));
  },
}, { profile, interfaceName: three ? 'three' : 'default' });

// Chromium locks its data directory to a display. Keep Binnamon's lock separate
// while the app continues to read and write the existing YHWH profile.
const userData = binnamon && !dataDirectory ? path.join(userDirectory(), 'state-binnamon') : profile;
mkdirSync(userData, { mode: 0o700, recursive: true });
app.setPath(ui("userdata"), userData);
app.setName(ui("yhwh"));
if (process.platform === 'linux') {
  app.setDesktopName(desktopName);
  app.commandLine.appendSwitch('class', development ? 'yhwh-development' : 'yhwh');
}

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', (_event, argv, cwd) => {
    session.request(argv, cwd).then(opening => {
      if (!opening.externalTerminal) restoreWindow();
      session.open(opening);
    }).catch(error => window?.webContents.send('error', error.message));
  });
  app.on('activate', restoreWindow);
  app.on('open-file', (event, filename) => { event.preventDefault(); restoreWindow(); session.open({ path: filename }); });
  app.on('before-quit', event => {
    if (session.quit()) { shuttingDown = true; return; }
    event.preventDefault();
    restoreWindow();
  });
  app.whenReady().then(launch).catch(error => { dialog.showErrorBox(ui("yhwh-could-not-start"), error.stack || error.message); app.quit(); });
}
app.on('will-quit', session.stop);
app.on('will-quit', closeDebuggers);

function closeDebuggers() {
  for (const db of dbTabs.values()) db.close();
  dbTabs.clear();
}

async function launch() {
  recorder = createScreenRecorder(message => {
    if (window && !window.isDestroyed()) window.webContents.send('screen-recording:status', message);
  });
  await session.start(process.argv, process.cwd());
  for (const operation of ['list', 'open', 'save', 'annotate', 'pdf', 'external', 'run', 'status', 'release']) {
    handle(`db:${operation}`, (tab, ...args) => {
      if (typeof tab !== 'string' || !/^[a-f0-9-]{36}$/i.test(tab)) throw new Error('Invalid debugger tab.');
      let db = dbTabs.get(tab);
      if (operation === 'release') {
        db?.close();
        dbTabs.delete(tab);
        return;
      }
      if (!db && operation === 'list') {
        db = createDb({ appRoot: paths.root, shell, actions: dbActions, writes: dbWrites });
        dbTabs.set(tab, db);
      }
      if (!db) throw new Error('Open the debugger in this tab first.');
      return db[operation](...args);
    });
  }
  for (const operation of ['peek', 'next', 'review']) {
    handle(`ask:${operation}`, async (cwd, output, ...args) => {
      const ask = await createAsk({ cwd, output, fallback: process.env.YHWH_DB_ROOT || process.env.YHWH_ED_ROOT || paths.root });
      return ask[operation](...args);
    });
  }
  const clouds = createClouds({
    directory: userDirectory(), root: paths.root, shell, profile, storage: safeStorage,
    choose: async defaultPath => {
      const result = await dialog.showOpenDialog(window, {
        title: 'Keep a local copy of this cloud',
        defaultPath: existsSync(defaultPath) ? defaultPath : app.getPath('home'),
        properties: ['openDirectory', 'createDirectory'],
      });
      return result.filePaths[0];
    },
  });
  clouds.ready.catch(error => console.error('Cloud sync:', error.message));
  app.on('will-quit', clouds.stop);
  handle('clouds', clouds);
  handle('db:choose', async () => {
    const result = await dialog.showOpenDialog(window, { title: 'Open Root checkout', properties: ['openDirectory'] });
    return result.canceled ? null : result.filePaths[0];
  });
  handle('window:desktop', async (action, tab, filename) => {
    if (action === 'state') return { controls: customFrame, reload: canReload, maximized: window.isMaximized() };
    if (action === 'reload' && canReload) {
      await session.prepareReload(tab, filename);
      window.webContents.reloadIgnoringCache();
      return;
    }
    if (customFrame && action === 'minimize') return window.minimize();
    if (customFrame && action === 'maximize') {
      if (window.isMaximized()) window.unmaximize();
      else window.maximize();
      return;
    }
    throw new Error('Window action is unavailable.');
  });
  for (const type of ['write', 'resize', 'glass']) {
    ipcMain.on(`terminal:${type}`, (event, message) => { if (event.senderFrame.url === entry) session.terminal(type, message); });
  }
  Menu.setApplicationMenu(process.platform === 'darwin'
    ? Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }]) : null);
  const icon = paths.share('assets', development ? 'icon-development.png' : 'icon.png');
  app.dock?.setIcon(icon);
  const { maximized, ...geometry } = require('../../../etc/default/window.json');
  window = new BrowserWindow({
    ...geometry,
    ...((customFrame || qde) && { frame: false }),
    title: ui("window-title"), icon, autoHideMenuBar: true,
    webPreferences: { preload: paths.output('default/ui/preload.cjs'), contextIsolation: true, nodeIntegration: false, sandbox: true, webviewTag: true },
  });
  if (customFrame) {
    const sendMaximized = () => window.webContents.send('window:maximized', window.isMaximized());
    window.on('maximize', sendMaximized);
    window.on('unmaximize', sendMaximized);
  }
  if (maximized) window.maximize();
  installDbWebsiteGuests(window.webContents, url => [...dbTabs.values()].some(db => db.isWebsiteURL(url)));
  const { webContents } = window;
  // The local HTML has no web referrer. Identify this app to the embedded player.
  webContents.session.webRequest.onBeforeSendHeaders({ urls: ['https://www.youtube.com/embed/*'] }, (request, done) => {
    const { requestHeaders } = request;
    if (request.webContentsId === webContents.id && request.resourceType === 'subFrame'
        && !Object.keys(requestHeaders).some(name => name.toLowerCase() === 'referer')) {
      requestHeaders.Referer = `https://${desktopName}/`;
    }
    done({ requestHeaders });
  });
  window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  window.webContents.on('will-navigate', event => event.preventDefault());
  window.webContents.on('did-start-navigation', event => {
    if (event.isMainFrame && !event.isSameDocument) {
      merch.close();
      closeDebuggers();
      session.resetBinnamon();
    }
  });
  window.webContents.on('render-process-gone', () => { closeDebuggers(); session.resetBinnamon(); });
  window.on('close', event => {
    if (shuttingDown) return;
    if (qde) {
      // Closing the desktop shell ends the QDE login session.
      event.preventDefault();
      window.minimize();
    } else if (!session.quit(binnamon)) event.preventDefault();
  });
  window.on('closed', () => { merch.close(); window = null; });
  await window.loadURL(entry);
}
