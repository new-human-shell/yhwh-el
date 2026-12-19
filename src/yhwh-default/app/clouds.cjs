const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');

// One account-visible WebDAV collection. Never put a password in a URL.
function address(input) {
  const raw = input.trim().replace(/^davs:\/\//i, 'https://');
  const url = new URL(raw.includes('://') ? raw : 'https://' + raw);
  if (url.protocol !== 'https:' || !url.host || url.username || url.password || url.hash || url.search)
    throw new Error('Use an HTTPS WebDAV address without credentials or query parameters.');
  if (url.pathname === '/') url.pathname = '/dav/';
  if (!url.pathname.endsWith('/')) url.pathname += '/';
  if (decodeURIComponent(url.pathname).split('/').some(name => name.startsWith('.') || /[\\\x00-\x1f]/.test(name)))
    throw new Error('Use a visible WebDAV collection.');
  return url.href;
}

async function read(file) {
  try { return await fs.readFile(file, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; return ''; }
}

function createClouds({ directory, root, shell, choose, home = os.homedir(), env = process.env, spawnApp = spawn }) {
  const registry = path.join(directory, 'clouds');
  const fallback = path.join(home, '.config/yhwh-cloud');
  const prefix = env.PREFIX?.replace(/^~(?=\/|$)/, () => home);
  const preferred = prefix && path.isAbsolute(prefix) ? path.join(prefix, 'etc/yhwh-cloud') : null;

  async function desktopFile(name) {
    if (preferred) {
      try { return await fs.readFile(path.join(preferred, name), 'utf8'); }
      catch (error) { if (!['ENOENT','EACCES'].includes(error.code)) throw error; }
    }
    return read(path.join(fallback, name));
  }

  async function saved() {
    const entries = new Map();
    for (const line of (await read(registry)).split('\n').filter(Boolean)) {
      const [url, local = ''] = line.split('\t');
      entries.set(address(url), local);
    }
    return entries;
  }

  async function list() {
    const savedEntries = await saved();
    const links = new Map();
    const folders = new Map((await desktopFile('boxes')).split('\n').map(row => row.split('\t')));
    for (const row of (await desktopFile('clouds')).split('\n').filter(Boolean)) {
      const [id, url] = row.split('\t');
      if (!folders.has(id) || !url?.startsWith('https://')) continue;
      const key = address(url);
      if (!links.has(key)) links.set(key, []);
      links.get(key).push(folders.get(id));
    }
    const rows = [];
    for (const url of new Set([...savedEntries.keys(), ...links.keys()])) {
      const destinations = new Set(links.get(url) || []);
      if (savedEntries.get(url)) destinations.add(savedEntries.get(url));
      if (!destinations.size) destinations.add('');
      for (const local of destinations) {
        rows.push({url, local, saved:savedEntries.get(url) === local, connected:links.get(url)?.includes(local) || false});
      }
    }
    return rows;
  }
  async function remember(url, local) {
    const entries = await saved();
    if (local === null) entries.delete(url);
    else entries.set(url, local);
    await fs.mkdir(directory, {recursive:true, mode:0o700});
    const tmp = registry + '.' + randomUUID();
    try {
      await fs.writeFile(tmp, [...entries].map(item => item.join('\t') + '\n').join(''), {flag:'wx', mode:0o600});
      await fs.rename(tmp, registry);
    } finally { await fs.rm(tmp, {force:true}); }
  }

  async function launch(folder, url) {
    const args = ['--folder', folder];
    if (url) args.push('--connect', url);
    const app = path.resolve(root, '../yhwh-cloud');
    const source = path.join(app, 'desktop/start.cjs');
    let command = env.YHWH_CLOUD_DESKTOP || 'yhwh-cloud-desktop';
    if (!env.YHWH_CLOUD_DESKTOP && await fs.access(source).then(() => true, () => false)) {
      if (!await fs.access(path.join(app, 'dist/box/index.html')).then(() => true, () => false))
        throw new Error('Run make box-ui in yhwh-cloud first.');
      command = env.YHWH_NODE || 'node';
      args.unshift(source);
    }
    const launchEnv = {...env};
    delete launchEnv.ELECTRON_RUN_AS_NODE;
    await new Promise((resolve, reject) => {
      const child = spawnApp(command, args, {env:launchEnv, stdio:'ignore', detached:true});
      child.once('error', () => reject(new Error('Install yhwh-cloud-desktop or set YHWH_CLOUD_DESKTOP to your AppImage.')));
      child.once('spawn', () => { child.unref(); resolve(); });
    });
  }

  return async function clouds(operation, input, folder) {
    if (operation === 'list') return list();
    const url = address(input);
    if (operation === 'save') {
      const entries = await saved();
      if (!entries.has(url)) await remember(url,'');
    } else if (operation === 'forget') await remember(url,null);
    else if (operation === 'browse') {
      await shell.openExternal(url.replace(/^https:/, 'davs:'));
    } else if (operation === 'website') {
      await shell.openExternal(new URL('/home',url).href);
    } else if (operation === 'choose') {
      if (new URL(url).pathname === '/dav/') throw new Error('Add the name of the remote folder after /dav/ before syncing.');
      const local = await choose('/mnt/horeb');
      if (!local) return list();
      const dir = await fs.realpath(local);
      if (/[\x00-\x1f]/.test(dir) || dir === path.parse(dir).root || dir === home)
        throw new Error('Choose a dedicated local folder.');
      if ((await list()).some(item => item.local === dir && item.url !== url))
        throw new Error('This folder is already assigned to another cloud.');
      await launch(dir,url);
      await remember(url,dir);
    } else if (operation === 'sync') {
      const entry = (await list()).find(item => item.url === url && item.local === folder && folder);
      if (!entry) throw new Error('Choose a local folder first.');
      await launch(entry.local, entry.connected ? undefined : url);
    } else throw new Error('Unknown cloud operation.');
    return list();
  };
}

module.exports = {createClouds, address};
