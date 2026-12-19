const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs/promises');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createClouds, address } = require('../app/clouds.cjs');

test('clouds are per-collection shortcuts and local folders, not a new workspace root', async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-clouds-'));
  t.after(() => fs.rm(home, {recursive:true, force:true}));
  const directory = path.join(home, 'etc');
  const local = path.join(home, 'my files');
  await fs.mkdir(local);
  const seen = [], started = [];
  const clouds = createClouds({
    directory, home, root:home, env:{YHWH_CLOUD_DESKTOP:'portable'},
    shell:{openExternal:url => seen.push(url)},
    choose:async start => { assert.equal(start,'/mnt/horeb'); return local; },
    spawnApp:(name,args) => {
      started.push([name,...args]);
      const child = new EventEmitter();
      child.unref = () => {};
      queueMicrotask(() => child.emit('spawn'));
      return child;
    },
  });
  assert.throws(() => address('http://example.org'));
  assert.throws(() => address('https://user:secret@example.org'));
  const first = 'https://example.org/dav/one/';
  const second = 'https://example.org/dav/two/';
  assert.equal(address('davs://example.org/dav/one'), first);
  await clouds('save',first);
  assert.equal((await clouds('save',second)).length,2);
  await clouds('browse',first);
  await clouds('website',second);
  assert.deepEqual(seen,['davs://example.org/dav/one/','https://example.org/home']);
  await clouds('choose',first);
  await assert.rejects(clouds('choose',second),/another cloud/);
  assert.deepEqual(started,[['portable','--folder',local,'--connect',first]]);
  const config = path.join(home,'.config/yhwh-cloud');
  await fs.mkdir(config,{recursive:true});
  await fs.writeFile(path.join(config,'boxes'),'id\t' + local + '\n');
  await fs.writeFile(path.join(config,'clouds'),'id\t' + first + '\tuser\n');
  await clouds('sync',first,local);
  assert.deepEqual(started.at(-1),['portable','--folder',local]);
  const after = await clouds('forget',first);
  assert.equal(after.length,2);
  assert.ok(after.some(row => row.url === first && row.connected && !row.saved));
  assert.ok((await fs.stat(local)).isDirectory());
});

const { cloudServer } = require('./cloud-server.cjs');
const login = {username:'editor', password:'testinglocal'};
const storage = {
  isEncryptionAvailable: () => true,
  getSelectedStorageBackend: () => 'test-vault',
  encryptString: value => Buffer.from(value.split('').reverse().join('')),
  decryptString: data => data.toString().split('').reverse().join(''),
};

async function fixture(t, options = {}) {
  const server = await cloudServer(t);
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'el-cloud-'));
  const directory = path.join(home, 'state'), local = path.join(home, 'local');
  await fs.mkdir(local);
  const launch = () => createClouds({home, directory, env:{}, choose:async () => local, storage, ...options});
  const call = launch();
  t.after(async () => { await call.stop(); await fs.rm(home, {recursive:true, force:true}); });
  const pair = async () => {
    await call('connect', server.url, {...login, local:await call('pick')});
    return (await call('sync', server.url, local))[0];
  };
  return {server, launch, call, home, local, directory, pair, url:server.url};
}

async function eventually(predicate) {
  for (let n = 0; n < 100; n++) {
    if (await predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 40));
  }
  assert.fail('Timed out waiting for background sync.');
}

test('El can browse an account, preview media and pair a nested collection without an external app', async t => {
  const {call, server, url, local} = await fixture(t);
  const account = new URL('../', url).href;
  const file = '星 & ?/image #1.png';
  server.files.set(file, Buffer.from([137, 80, 0, 11]));
  await assert.rejects(call('inspect', account, {...login, password:'bad'}), /password/);
  const root = await call('inspect', account, login);
  assert.equal(root.entries[0].url, url);
  const dir = await call('inspect', account, {path:'main'});
  assert.equal(dir.entries[0].name, '星 & ?');
  const nested = await call('inspect', account, {path:dir.entries[0].path});
  const preview = await call('preview', account, {path:nested.entries[0].path});
  assert.deepEqual(await fs.readFile(preview), server.files.get(file));
  assert.equal(path.basename(preview), 'image #1.png');
  assert.deepEqual(await fs.readdir(local), []);
  await assert.rejects(call('preview', account, {path:'../outside'}));
  await assert.rejects(call('connect', account, {path:'main', local}), /Choose/);
  await call('connect', account, {path:'main', local:await call('pick')});
  await call('leave', account);
  await assert.rejects(call('inspect', account, {}), /password/);
  const [row] = await call('sync', url, local);
  assert.equal(row.status, 'Up to date', row.error);
  assert.deepEqual(await fs.readFile(path.join(local, file)), server.files.get(file));
  assert.equal((await call('inspect', url, {local})).entries[0].name, '星 & ?');
  await call.stop();
  await assert.rejects(fs.stat(preview), {code:'ENOENT'});
});

test('background sync resumes after restart and replays offline edits for regular files of all types', async t => {
  const {call, launch, home, local, server, pair, directory, url} = await fixture(t, {interval:100});
  const note = path.join(local, 'note');
  await fs.writeFile(note, 'original');
  await fs.mkdir(path.join(local, '.git'));
  await fs.writeFile(path.join(local, '.git', 'config'), 'private');
  await fs.symlink(directory, path.join(local, 'elsewhere'));
  const clip = Buffer.alloc(2 ** 21 + 1, 0xfe);
  server.files.set('nested/clip.mp4', clip);
  const row = await pair();
  assert.equal(row.persistent, true);
  assert.equal(row.status, 'Up to date', row.error);
  assert.deepEqual(await fs.readFile(path.join(local, 'nested/clip.mp4')), clip);
  assert.deepEqual([...server.files.keys()].sort(), ['nested/clip.mp4', 'note']);
  await call.stop();
  await fs.writeFile(note, 'changed while closed');
  server.files.set('second.pdf', Buffer.from('%PDF'));
  const record = path.join(directory,'cloud-sync',(await fs.readdir(path.join(directory,'cloud-sync')))[0]);
  assert.equal((await fs.readFile(record,'utf8')).includes(login.password), false);
  let offline = true;
  server.intercept = (_, res) => {
    if (!offline) return false;
    res.writeHead(503).end();
    return true;
  };
  const resumed = launch();
  try {
    await eventually(async () => (await resumed('list'))[0].status === 'Retrying');
    await fs.writeFile(note, 'edited offline');
    offline = false;
    await eventually(() => server.files.get('note').toString() === 'edited offline');
    await eventually(async () => (await fs.readFile(path.join(local, 'second.pdf'), 'utf8').catch(() => '')) === '%PDF');
    await fs.writeFile(path.join(local, 'added.txt'), 'new');
    await eventually(() => server.files.has('added.txt'));
    await resumed('disconnect', url, local);
    assert.deepEqual(await resumed('list'), []);
    assert.equal(await fs.readFile(note, 'utf8'), 'edited offline');
    assert.equal(server.files.get('note').toString(), 'edited offline');
    await assert.rejects(fs.access(record));
  } finally { await resumed.stop(); }
});

test('session-only sign-in, conflicting edits and interrupted listings preserve user content', async t => {
  const {server, local, directory, url, call, pair, launch} = await fixture(t, {
    storage:{...storage, getSelectedStorageBackend: () => 'basic_text'},
  });
  const note = path.join(local, 'note.md');
  await fs.writeFile(note, 'local start');
  server.files.set('note.md', Buffer.from('other start'));
  const row = await pair();
  assert.equal(row.persistent, false);
  const conflict = (await fs.readdir(local)).find(name => name.includes('cloud conflict'));
  assert.equal(await fs.readFile(path.join(local,conflict),'utf8'), 'other start');
  assert.equal(server.files.get('note.md').toString(), 'local start');
  await call.stop();
  const resumed = launch();
  try {
    const [row] = await resumed('list');
    assert.equal(row.status,'Sign in');
    await resumed('connect', url, {...login, local});
    await resumed('sync', url, local);
    server.intercept = (_, res) => {
      res.writeHead(207).end('<d:multistatus xmlns:d="DAV:"/>');
      return true;
    };
    assert.equal((await resumed('sync', url, local))[0].status,'Retrying');
    assert.equal(await fs.readFile(note,'utf8'), 'local start');
    server.intercept = null;
    await fs.rename(local, local + '-unmounted');
    await fs.mkdir(local);
    assert.equal((await resumed('sync', url, local))[0].status,'Retrying');
    assert.equal(server.files.get('note.md').toString(),'local start');
    assert.deepEqual(await fs.readdir(local), []);
  } finally { await resumed.stop(); }
});

test('reviewing a large delete batch cannot authorize a replacement batch', async t => {
  const {server, local, url, pair, call} = await fixture(t);
  for (let i=0; i<12; i++) server.files.set(i+'.txt', Buffer.from(String(i)));
  assert.equal((await pair()).status, 'Up to date');
  for (let i=0; i<11; i++) await fs.unlink(path.join(local, i+'.txt'));
  const [review] = await call('sync', url, local);
  assert.equal(review.pendingDeletes.length,11);
  assert.equal(server.files.size,12);
  await fs.unlink(path.join(local, '11.txt'));
  const [changed] = await call('confirmDeletes', url, local);
  assert.equal(changed.pendingDeletes.length,12);
  assert.equal(server.files.size,12);
  await call('confirmDeletes', url, local);
  assert.equal(server.files.size,0);
});

test('stale writes, failed renames and remote deletes leave a recoverable copy', async t => {
  const {server, local, url, pair, call} = await fixture(t);
  const note = path.join(local, 'original.txt');
  await fs.writeFile(note, 'original');
  assert.equal((await pair()).status, 'Up to date');
  await fs.writeFile(note, 'changed locally');
  server.intercept = req => {
    if (req.method === 'PUT') server.files.set('original.txt', Buffer.from('remote race'));
    return false;
  };
  const [stale] = await call('sync', url, local);
  assert.match(stale.error, /412/);
  assert.equal(server.files.get('original.txt').toString(), 'remote race');
  assert.equal(await fs.readFile(note, 'utf8'), 'changed locally');
  server.intercept = null;
  await call('sync', url, local);
  const conflict = (await fs.readdir(local)).find(name => name.includes('cloud conflict'));
  assert.equal(await fs.readFile(path.join(local, conflict), 'utf8'), 'remote race');
  await fs.rename(note, path.join(local, 'renamed.txt'));
  server.intercept = (req, res) => {
    if (req.method !== 'PUT') return false;
    res.writeHead(503).end();
    return true;
  };
  assert.equal((await call('sync', url, local))[0].status, 'Retrying');
  assert.equal(server.files.get('original.txt').toString(), 'changed locally');
  server.intercept = null;
  await call('sync', url, local);
  assert.equal(server.files.has('original.txt'), false);
  assert.equal(server.files.get('renamed.txt').toString(), 'changed locally');
  server.files.delete('renamed.txt');
  await call('sync', url, local);
  const trash = path.join(local, '.yhwh/trash');
  const [id] = await fs.readdir(trash);
  assert.equal(await fs.readFile(path.join(trash, id, 'renamed.txt'), 'utf8'), 'changed locally');
});

test('a slow remote download cannot block or overwrite a local save', async t => {
  const {server, local, url, pair, call} = await fixture(t);
  const note = path.join(local, 'note.md');
  await fs.writeFile(note, 'original');
  await pair();
  server.files.set('note.md', Buffer.from('remote update'));
  let started, finish;
  const waiting = new Promise(resolve => { started = resolve; });
  const release = new Promise(resolve => { finish = resolve; });
  server.intercept = async req => {
    if (req.method === 'GET') { started(); await release; }
    return false;
  };
  const pending = call('sync', url, local);
  await waiting;
  await fs.writeFile(note, 'typed while downloading');
  assert.equal((await call('list'))[0].status, 'Syncing');
  finish();
  assert.match((await pending)[0].error, /changed/);
  assert.equal(await fs.readFile(note, 'utf8'), 'typed while downloading');
  assert.equal(server.files.get('note.md').toString(), 'remote update');
});
