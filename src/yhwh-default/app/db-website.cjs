const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { isIP } = require('node:net');
const { session } = require('electron');

const partition = 'yhwh-db-website';

function previewSession(origin, isPreview) {
  const name = partition + '-' + randomUUID();
  const isolated = session.fromPartition(name);
  isolated.setPermissionCheckHandler(() => false);
  isolated.setPermissionRequestHandler((_guest, _permission, decide) => decide(false));
  isolated.on('will-download', event => event.preventDefault());
  isolated.webRequest.onBeforeRequest((request, respond) => {
    const url = new URL(request.url);
    const local = url.origin === origin && isPreview(request.url);
    const host = url.hostname.replace(/\.$/, '');
    const publicHTTPS = url.protocol === 'https:' && host.includes('.')
      && !isIP(host) && !/\.(?:localhost|local)$/.test(host);
    const embedded = (url.protocol === 'data:' || url.protocol === 'blob:') && request.resourceType !== 'mainFrame';
    respond({ cancel: !local && !(request.resourceType !== 'mainFrame' && publicHTTPS) && !embedded });
  });
  return { name, isolated };
}

function installDbWebsiteGuests(contents, isWebsiteURL) {
  const isPreview = url => typeof url === 'string' && url.startsWith('http://127.0.0.1:') && isWebsiteURL(url);
  const sessions = new Map();

  contents.on('will-attach-webview', (event, preferences, params) => {
    if (!isPreview(params.src) || params.partition !== partition) {
      event.preventDefault();
      return;
    }
    const { origin } = new URL(params.src);
    if (!sessions.has(origin)) sessions.set(origin, previewSession(origin, isPreview));
    const { name, isolated } = sessions.get(origin);
    delete params.preload;
    delete params.allowpopups;
    params.partition = name;
    Object.assign(preferences, {
      partition: name,
      session: isolated,
      preload: path.join(__dirname, 'db-website-preload.cjs'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      nodeIntegrationInSubFrames: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      allowRunningInsecureContent: false,
      navigateOnDragDrop: false,
      webviewTag: false,
      plugins: false,
    });
  });

  contents.on('did-attach-webview', (_event, guest) => {
    function staysLocal(url) {
      const current = guest.getURL();
      return isPreview(url) && (!current || new URL(current).origin === new URL(url).origin);
    }
    guest.setWindowOpenHandler(({ url }) => {
      if (staysLocal(url)) void guest.loadURL(url).catch(() => {});
      return { action: 'deny' };
    });
    function keepLocal(event) {
      if (!staysLocal(event.url)) event.preventDefault();
    }
    guest.on('will-navigate', keepLocal);
    guest.on('will-redirect', event => { if (event.isMainFrame) keepLocal(event); });
  });
}

module.exports = { installDbWebsiteGuests };
