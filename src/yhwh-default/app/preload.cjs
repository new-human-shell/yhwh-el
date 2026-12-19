const { contextBridge, ipcRenderer, webFrame } = require('electron');
const { callChannels, eventChannels } = require('../../lib/bridge-contract.cjs');
const channels = new Set(callChannels);
contextBridge.exposeInMainWorld('yhwh', {
  call(channel, ...args) { if (!channels.has(channel)) throw new Error('Unknown operation.'); return ipcRenderer.invoke(channel, ...args); },
  cloud(operation, input) {
    if (!['list', 'add', 'login', 'forget', 'listFiles', 'preview', 'suggest', 'sync', 'pause', 'resume'].includes(operation))
      throw new Error('Unknown cloud operation.');
    return ipcRenderer.invoke('cloud', operation, input);
  },
  db(operation, ...args) {
    if (!['list', 'open', 'save', 'annotate', 'pdf', 'external', 'run', 'status', 'choose', 'release'].includes(operation)) throw new Error('Unknown db operation.');
    return ipcRenderer.invoke(`db:${operation}`, ...args);
  },
  ask(operation, ...args) {
    if (!['peek', 'next', 'review'].includes(operation)) throw new Error('Unknown Ask operation.');
    return ipcRenderer.invoke(`ask:${operation}`, ...args);
  },
  desktopWindow(action, ...args) { return ipcRenderer.invoke('window:desktop', action, ...args); },
  onWindowMaximized(callback) {
    const listener = (_event, maximized) => callback(maximized);
    ipcRenderer.on('window:maximized', listener);
    return () => ipcRenderer.removeListener('window:maximized', listener);
  },
  getInterfaceZoom: () => webFrame.getZoomFactor(),
  setInterfaceZoom(factor) {
    if (typeof factor === 'number' && factor >= 0.5 && factor <= 2) webFrame.setZoomFactor(factor);
  },
  terminal(type, message) { if (['write', 'resize', 'glass'].includes(type)) ipcRenderer.send(`terminal:${type}`, message); },
  on(channel, callback) {
    if (!eventChannels.includes(channel)) throw new Error('Unknown event.');
    const listener = (_event, value) => callback(value);
    ipcRenderer.on(channel, listener);
    return () => ipcRenderer.removeListener(channel, listener);
  },
});
