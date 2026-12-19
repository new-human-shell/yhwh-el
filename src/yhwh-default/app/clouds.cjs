const { spawn } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createInterface } = require('node:readline');
const dav = require('./cloud-dav.cjs');

const fields = ['id', 'label', 'url', 'username', 'remote', 'local', 'identity', 'mode', 'sealed'];
const inside = (a, b) => {
  const rel = path.relative(a, b);
  return rel !== '..' && !rel.startsWith('..' + path.sep) && !path.isAbsolute(rel);
};

function field(value) {
  if (!value || typeof value !== 'string' || /[\x00-\x1f\x7f]/.test(value)) throw new Error('Check the connection fields.');
  return value;
}

async function folderIdentity(directory) {
  const info = await fs.lstat(directory, { bigint: true });
  if (!info.isDirectory() || await fs.realpath(directory) !== directory)
    throw new Error('Choose the actual folder instead of a shortcut.');
  return String(info.dev) + ':' + info.ino;
}

function createClouds(profile, safeStorage, {
  fetch = globalThis.fetch, home = os.homedir(), horeb = '/mnt/horeb',
  executable = process.env.YHWH_CLOUD_SYNC || 'yhwh-cloud-sync',
} = {}) {
  const filename = path.join(profile, 'clouds');
  const clouds = new Map(), workers = new Map(), statuses = new Map();
  const secure = () => safeStorage.isEncryptionAvailable()
    && !['basic_text', 'unknown'].includes(safeStorage.getSelectedStorageBackend?.());
  let stopped = false;

  async function save(next, remove = false) {
    const records = new Map(clouds);
    if (remove) records.delete(next.id);
    else records.set(next.id, next);
    const lines = ['# ' + fields.join('\t')];
    for (const entry of records.values()) lines.push(fields.map(k => entry[k] || '').join('\t'));
    const draft = filename + '.' + randomUUID() + '.tmp';
    await fs.mkdir(profile, { recursive: true, mode: 0o700 });
    try {
      await fs.writeFile(draft, lines.join('\n') + '\n', { flag: 'wx', mode: 0o600 });
      await fs.rename(draft, filename);
      if (remove) clouds.delete(next.id);
      else clouds.set(next.id, next);
    } finally { await fs.rm(draft, { force: true }); }
  }

  function stop(id) {
    const child = workers.get(id);
    workers.delete(id);
    statuses.delete(id);
    child?.kill();
  }

  async function watch(entry) {
    if (!entry.local || !entry.password || entry.mode !== 'watch' || stopped) return;
    const { id } = entry;
    try {
      if (await folderIdentity(entry.local) !== entry.identity) throw new Error('Changed directory');
    } catch {
      statuses.set(id, 'Local folder missing or replaced. Select it again.');
      return;
    }
    if (stopped || workers.has(id) || clouds.get(id) !== entry) return;
    const child = spawn(executable, ['--url', entry.remote, '--local', entry.local, '--username', entry.username,
      '--password-stdin', '--watch'], { windowsHide: true, stdio: 'pipe' });
    workers.set(id, child);
    statuses.set(id, 'Watching');
    const finish = message => {
      if (workers.get(id) !== child) return;
      workers.delete(id);
      statuses.set(id, message);
    };
    child.on('error', () => finish('Cannot start yhwh-cloud-sync. Install it on PATH or set YHWH_CLOUD_SYNC.'));
    child.on('close', () => finish('Sync stopped. Choose Resume to retry.'));
    child.stdin.on('error', () => child.kill());
    child.stdin.end(entry.password + '\n');
    for (const input of [child.stdout, child.stderr]) {
      createInterface({ input }).on('line', line => {
        if (!line || workers.get(id) !== child) return;
        try {
          const { state, message } = JSON.parse(line);
          if (!['syncing', 'synced', 'error'].includes(state)) return;
          statuses.set(id, String(message || state).replaceAll(entry.password, '•••').slice(0, 180));
        } catch { /* Keep runtime diagnostics out of the renderer. */ }
      });
    }
    await once(child, 'spawn').catch(() => {}); // Startup failures are visible alongside Resume.
  }

  async function load() {
    let contents;
    try { contents = await fs.readFile(filename, 'utf8'); }
    catch (error) { if (error.code === 'ENOENT') return; throw error; }
    for (const line of contents.split('\n')) {
      if (!line || line.startsWith('#')) continue;
      const values = line.split('\t');
      if (values.length !== fields.length) throw new Error('Malformed cloud entry in ' + filename);
      const entry = Object.fromEntries(fields.map((k, i) => [k, values[i]]));
      if (!/^[a-f0-9-]{36}$/.test(entry.id) || clouds.has(entry.id) || dav.rootAddress(entry.url) !== entry.url ||
          (entry.remote && (!entry.remote.startsWith(entry.url) || dav.rootAddress(entry.remote) !== entry.remote))) throw new Error('Check the cloud address in ' + filename);
      if (entry.sealed && secure()) {
        try {
          const [url, user, password] = JSON.parse(safeStorage.decryptString(Buffer.from(entry.sealed, 'base64')));
          if (entry.url === url && entry.username === user) entry.password = field(password);
        } catch { /* Prompt again when a keyring entry can no longer be read. */ }
      }
      clouds.set(entry.id, entry);
    }
    await Promise.all(Array.from(clouds.values(), watch));
  }

  async function suggest(entry, remote) {
    let base = path.join(home, 'Horeb');
    try { await fs.access(horeb, fs.constants.W_OK); base = horeb; } catch { /* No writable mount. */ }
    const label = decodeURIComponent(new URL(remote).pathname.split('/').at(-2))
      .replace(/[^\p{L}\p{N} ._-]/gu, '-').slice(0, 80);
    // A/Notes and B/Notes must never share a suggested destination.
    const suffix = createHash('sha256').update(entry.id).update(remote).digest('hex').slice(0, 10);
    return path.join(base, label + '-' + suffix);
  }

  async function handle(action, input = {}) {
    const entry = action === 'add' ? null : clouds.get(input.id);
    if (action === 'list') return {
      secure: secure(),
      entries: Array.from(clouds.values(), ({ id, label, url, username, remote, local, password, mode }) => ({
        id, label, url, username, remote, local, locked: !password, watching: workers.has(id),
        status: statuses.get(id) || (mode === 'paused' ? 'Paused' : !password ? 'Sign in' : 'Remote only'),
      })),
    };
    if (action !== 'add' && !entry) throw new Error('Choose a saved cloud.');
    if (action === 'forget') {
      await save(entry, true);
      stop(entry.id);
      return;
    }
    if (action === 'add' || action === 'login') {
      const url = entry?.url || dav.rootAddress(input.url);
      const next = { ...(entry || {
        id: randomUUID(), url, label: field(input.label?.trim() || new URL(url).host),
        username: field(input.username?.trim()),
      }), password: field(input.password), sealed: '' };
      if (next.username.includes(':')) throw new Error('A WebDAV username cannot contain a colon.');
      const items = await dav.request(fetch, next, []);
      if (input.remember) {
        if (!secure()) throw new Error('Unlock your system keyring or uncheck Remember.');
        next.sealed = safeStorage.encryptString(JSON.stringify([next.url, next.username, next.password])).toString('base64');
      }
      await save(next);
      stop(next.id);
      await watch(next);
      return { id: next.id, items };
    }
    if (action === 'pause' && entry.local) {
      await save({ ...entry, mode: 'paused' });
      stop(entry.id);
      return;
    }
    if (!entry.password) throw new Error('Sign in to this cloud first.');
    if (action === 'listFiles' || action === 'preview') return dav.request(fetch, entry, input.parts, action === 'preview');
    if (action === 'resume' && entry.local) {
      const next = { ...entry, mode: 'watch' };
      await save(next);
      await watch(next);
      return;
    }
    if (action === 'suggest' || action === 'sync') {
      const remote = dav.address(entry.url, input.parts);
      if (new URL(remote).pathname === '/dav/') throw new Error('Choose a folder inside this cloud.');
      const suggested = await suggest(entry, remote);
      if (action === 'suggest') return { suggested, remote };
      const local = field(input.local);
      if (!path.isAbsolute(local) || path.parse(local).root === local || inside(local, home) || inside(local, profile) || inside(profile, local))
        throw new Error('Choose a folder outside the app profile and below the filesystem root.');
      for (const other of clouds.values()) {
        if (other.id !== entry.id && other.local && (inside(other.local, local) || inside(local, other.local)))
          throw new Error('This overlaps a folder paired with another cloud.');
      }
      await dav.request(fetch, entry, input.parts);
      if (local === suggested) await fs.mkdir(local, { recursive: true, mode: 0o700 });
      const identity = await folderIdentity(local);
      const next = { ...entry, local, identity, remote, mode: 'watch' };
      await save(next);
      stop(entry.id);
      await watch(next);
      return;
    }
    throw new Error('Unknown cloud operation.');
  }

  // Keep the registry atomic while independent WebDAV reads stay concurrent.
  let queue = load().then(() => null, error => error);
  const initial = queue;
  return {
    async call(action, input) {
      const error = await initial;
      if (error) throw error;
      if (['list', 'listFiles', 'preview', 'suggest'].includes(action)) return handle(action, input);
      const result = queue.then(() => handle(action, input));
      queue = result.catch(() => {});
      return result;
    },
    close() {
      stopped = true;
      for (const id of workers.keys()) stop(id);
      clouds.clear();
    },
  };
}

module.exports = { createClouds };
