// The Cloud reconciler and desktop file/DAV adapters are copied by make cloud-sync.
// El owns the browser session, local folder choices, and lifetime of each pairing.
const fs = require('node:fs/promises');
const { rmSync } = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { createHash, randomUUID } = require('node:crypto');
const { DOMParser } = require('@xmldom/xmldom');
const { files, atomic, parts, plain, text } = require('./cloud/files.cjs');
const { endpoint, dav } = require('./cloud/dav.cjs');
const { sync, decode, parseListing, safe } = require('./cloud/sync.mjs');

function address(input) {
  const raw = input.trim().replace(/^davs:\/\//i, 'https://');
  if (!raw || /[\\\x00-\x1f]|%2f|%5c/i.test(raw)) throw Error('Invalid WebDAV address.');
  const url = new URL(raw.includes('://') ? raw : 'https://' + raw);
  if (url.pathname === '/') url.pathname = '/dav/';
  return endpoint(url.href);
}

function listing(xml, url) {
  // Malformed or partial listings must never be interpreted as deletions.
  if (/<!DOCTYPE/i.test(xml)) throw Error('Invalid WebDAV listing.');
  const parser = new DOMParser({onError() { throw Error('Incomplete WebDAV listing.'); }});
  return parseListing(xml, url, {
    parseFromString(xml, type) {
      const doc = parser.parseFromString(xml, type);
      for (const status of doc.getElementsByTagNameNS('DAV:', 'status')) {
        if (!/^HTTP\/\S+ 2\d\d\b/.test(status.textContent.trim())) throw Error('Incomplete WebDAV listing.');
      }
      return doc;
    },
  });
}

function descendant(url, relative = '') {
  return relative ? url + parts(relative).map(encodeURIComponent).join('/') + '/' : url;
}

function checkResponse(result, expected) {
  if (result.status === 401) throw Error('Check your cloud username and password.');
  if (result.status !== expected) throw Error('WebDAV request failed (' + result.status + ').');
}

async function inspect(url, login, relative = '') {
  const folder = descendant(url, relative);
  const result = await dav({url:folder, user:login.user}, login.password, null,
    {method:'PROPFIND', path:'', headers:{Depth:'1'}});
  checkResponse(result, 207);
  const base = decodeURIComponent(new URL(folder).pathname);
  const entries = [];
  let self = false;
  for (const item of listing(decode(result.data), folder)) {
    if (item.directory && item.path.replace(/\/$/, '') === base.slice(0, -1)) {
      self = true;
      continue;
    }
    const name = item.path.slice(base.length).replace(/\/$/, '');
    if (!item.path.startsWith(base) || name.includes('/') || !name) throw Error('Unexpected WebDAV path.');
    if (!safe(name)) continue;
    entries.push({
      name, directory:item.directory, path:relative ? relative + '/' + name : name,
      url:folder + encodeURIComponent(name) + (item.directory ? '/' : ''),
    });
  }
  if (!self) throw Error('Incomplete WebDAV listing.');
  entries.sort((a,b) => Number(b.directory) - Number(a.directory) || a.name.localeCompare(b.name));
  return {url:folder, entries};
}

function createSync({directory, storage, interval = 8000}) {
  const stateDir = path.join(directory, 'cloud-sync');
  const pairs = new Map(), sessions = new Map();
  let previews, stopped = false;
  const available = () => storage?.isEncryptionAvailable() &&
    !['basic_text', 'unknown'].includes(storage.getSelectedStorageBackend?.());
  const filename = id => path.join(stateDir, id + '.json');
  const marker = pair => path.join(pair.local, '.yhwh', 'el-' + pair.id);
  const find = (url, local) => [...pairs.values()].find(p => p.url === url && p.local === local);

  async function persist(pair) {
    const {id, url, local, username, secret, state} = pair;
    const data = JSON.stringify({id, url, local, username, secret, state});
    const digest = createHash('sha256').update(data).digest('hex');
    if (pair.digest === digest) return; // Don't rewrite an idle folder's state every poll.
    await atomic(filename(id), data);
    pair.digest = digest;
  }

  async function checkFolder(pair) {
    if (await fs.realpath(pair.local) !== pair.local ||
        !(await fs.lstat(path.dirname(marker(pair)))).isDirectory() ||
        await text(marker(pair)) !== pair.id)
      throw Error('Folder unavailable. Check that the original drive is mounted.');
  }

  function run(pair, approved) {
    if (pair.running) return pair.running;
    if (!pair.password || stopped || pair.controller.signal.aborted) return;
    pair.status = 'Syncing';
    pair.error = '';
    pair.running = reconcile(pair, approved).catch(error => {
      pair.error = error.message;
      pair.status = /401|username and password/.test(pair.error) ? 'Sign in' : 'Retrying';
    }).finally(() => { pair.running = null; });
    return pair.running;
  }

  async function reconcile(pair, approved) {
    const {url, username:user, password, controller:{signal}} = pair;
    const local = files(pair.local);
    async function request(operation, args) {
      signal.throwIfAborted();
      if (operation === 'list') {
        await checkFolder(pair);
        return local.list();
      }
      if (operation === 'read') return fs.readFile((await local.readable(args.path)).file, 'base64');
      if (operation === 'remove') return local.remove(args.path, args.expected);
      if (args.method === 'DELETE') {
        await checkFolder(pair);
        // A new local edit during a pass cancels propagation of its old deletion.
        if (await plain(path.join(pair.local, ...parts(args.path)))) throw Error('File reappeared during sync.');
      }
      const result = await dav({url, user}, password, local, args, signal);
      if (args.method === 'PROPFIND') checkResponse(result, 207);
      if (args.method === 'GET') checkResponse(result, 200);
      return result;
    }
    function reviewDeletes(items) {
      const batch = items.map(({path, file, etag}) => ({
        path, side:file ? 'Local' : 'Remote', version:etag || [file.size, file.mtime],
      })).sort((a,b) => a.path.localeCompare(b.path));
      if (approved ? JSON.stringify(approved) !== JSON.stringify(batch) : items.length > 10) {
        pair.review = batch;
        return false;
      }
      return true;
    }
    pair.review = null;
    try {
      await sync(request, pair.state, {url, parse:listing, compare:true, reviewDeletes});
    } finally {
      if (!signal.aborted) await persist(pair);
    }
    pair.status = 'Up to date';
    pair.lastSync = Date.now();
  }

  function publicRows() {
    return [...pairs.values()].map(({url, local, username, secret, status, error, review, lastSync}) => ({
      url, local, username, paired:true, persistent:!!secret, status, error, lastSync,
      pendingDeletes:review?.map(x => x.side + ' · ' + x.path) || [],
    }));
  }

  async function restore() {
    let names;
    try { names = await fs.readdir(stateDir); }
    catch (error) { if (error.code === 'ENOENT') return; throw error; }
    for (const name of names) {
      if (!/^[a-f0-9-]{36}\.json$/.test(name)) continue;
      const {id, url, local, username, secret, state} = JSON.parse(await text(path.join(stateDir, name)));
      if (name !== id + '.json' || address(url) !== url || !path.isAbsolute(local)) continue;
      const pair = {id, url, local, username, secret, state};
      if (pair.secret && available()) {
        try {
          const login = JSON.parse(storage.decryptString(Buffer.from(pair.secret, 'base64')));
          if (login.url === pair.url && login.username === pair.username && login.local === pair.local)
            pair.password = login.password;
        } catch { /* The keyring can be unavailable on this machine. */ }
      }
      pair.controller = new AbortController();
      pair.status = 'Sign in';
      pairs.set(pair.id, pair);
      run(pair);
    }
  }

  const ready = restore();
  const timer = setInterval(() => {
    for (const pair of pairs.values()) {
      if (pair.status !== 'Sign in' && !pair.review) run(pair);
    }
  }, interval);
  timer.unref();

  function credentials(url, {local, username, password}) {
    if (password) {
      if (!username || /[:\x00-\x1f]/.test(username)) throw Error('Enter your WebDAV username.');
      return {user:username, password};
    }
    const pair = find(url, local);
    if (pair?.password && (!username || username === pair.username))
      return {user:pair.username, password:pair.password};
    const cached = sessions.get(url);
    if (cached && (!username || username === cached.user)) return cached;
    throw Error('Enter your cloud username and password.');
  }

  async function browse(operation, url, args) {
    if (operation === 'leave') return sessions.delete(url);
    const login = credentials(url, args);
    if (operation === 'inspect') {
      const result = await inspect(url, login, args.path);
      sessions.set(url, login);
      return result;
    }
    if (operation === 'preview') {
      const name = parts(args.path).at(-1);
      if (!previews) previews = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-cloud-'));
      const folder = await fs.mkdtemp(path.join(previews, 'view-'));
      const result = await dav({url, user:login.user}, login.password, files(folder),
        {method:'GET', path:args.path, download:name, expected:null});
      checkResponse(result, 200);
      return path.join(folder, name);
    }
  }

  async function connect(url, args) {
    const {local} = args;
    const login = credentials(url, args);
    const target = descendant(url, args.path);
    if (new URL(target).pathname === '/dav/') throw Error('Choose a cloud folder inside /dav/ first.');
    await inspect(target, login);
    const previous = find(target, local);
    if (previous && previous.username !== login.user) throw Error('Disconnect the previous account first.');
    const id = previous?.id || randomUUID();
    const pair = {id, url:target, local, username:login.user, password:login.password,
      state:previous?.state || {}, controller:new AbortController()};
    if (previous) await checkFolder(previous);
    else {
      await files(local).settings(); // Check the hidden metadata directory without following symlinks.
      await atomic(marker(pair), id, null);
    }
    if (available()) {
      const secret = JSON.stringify({url:target, local, username:login.user, password:login.password});
      pair.secret = storage.encryptString(secret).toString('base64');
    }
    await fs.mkdir(stateDir, {recursive:true, mode:0o700});
    if (previous) { previous.controller.abort(); await previous.running; }
    await persist(pair);
    pairs.set(id, pair);
    run(pair);
  }

  async function action(operation, url, local) {
    const pair = find(url, local);
    if (!pair) throw Error('Choose a paired folder.');
    if (operation === 'disconnect') {
      pair.controller.abort();
      await pair.running;
      await fs.unlink(filename(pair.id));
      pairs.delete(pair.id);
      sessions.delete(url);
      if (await checkFolder(pair).then(() => true, () => false)) await fs.unlink(marker(pair));
    } else {
      if (pair.review && operation !== 'confirmDeletes') throw Error('Review the pending deletions first.');
      if (operation === 'confirmDeletes' && !pair.review) throw Error('No pending deletions.');
      await run(pair, pair.review);
    }
  }
  function stop() {
    stopped = true;
    clearInterval(timer);
    sessions.clear();
    for (const pair of pairs.values()) pair.controller.abort();
    if (previews) rmSync(previews, {recursive:true, force:true});
    return Promise.all([...pairs.values()].map(pair => pair.running));
  }
  return {ready, browse, connect, action, find, publicRows, stop};
}

module.exports = {address, descendant, createSync};
