const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { createClouds } = require('../app/clouds.cjs');
const { rootAddress, address, request } = require('../app/cloud-dav.cjs');

const input = { url: 'notes.example', username: 'Dave', password: 'session secret' };
const row = (href, props = '', status = 200) => `<D:response><D:href>${href}</D:href>
  <D:propstat><D:prop>${props}</D:prop><D:status>HTTP/1.1 ${status} OK</D:status></D:propstat></D:response>`;
const listing = (...rows) => new Response('<D:multistatus xmlns:D="DAV:">' + rows.join('') + '</D:multistatus>', { status: 207 });
const account = { ...input, url: 'https://notes.example/dav/' };

async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'el-clouds-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const profile = path.join(home, 'profile'), horeb = path.join(home, 'horeb');
  const fetch = async () => listing(row('/dav/'));
  const options = { home, horeb, fetch, executable: path.join(home, 'missing-helper') };
  const store = { isEncryptionAvailable: () => false };
  const open = () => {
    const service = createClouds(profile, store, options);
    t.after(() => service.close());
    return service;
  };
  return { home, profile, horeb, store, open };
}

test('WebDAV URLs stay under the selected HTTPS origin and folder', async () => {
  assert.equal(rootAddress('notes.example'), account.url);
  assert.equal(rootAddress('https://notes.example/dav/Family notes'), account.url + 'Family%20notes/');
  for (const url of ['http://example', 'https://user:pass@host/', 'https://host/dav/?q', 'https://host/#part', 'https://host/dav/a%2Fb'])
    assert.throws(() => rootAddress(url));
  for (const name of ['..', '.', 'a/b', 'a\\b', '\n']) assert.throws(() => address(account.url, [name]));
  const entries = await request(async (url, options) => {
    assert.equal(url, account.url);
    assert.equal(options.method, 'PROPFIND');
    assert.equal(options.headers.Depth, '1');
    assert.equal(options.redirect, 'error');
    assert.equal(options.headers.authorization, 'Basic ' + Buffer.from('Dave:session secret').toString('base64'));
    return listing(row('/dav/'), row('/dav/%23Read%20me.md', '<D:getcontentlength>33</D:getcontentlength>'),
      row('/dav/Pages/', '<D:resourcetype><D:collection/></D:resourcetype>'),
      row('/dav/Pages/nested.md'), row('https://foreign.example/dav/other'), row('/dav/%2Fetc'), row('/dav/secret', '', 403));
  }, account, []);
  assert.deepEqual(entries, [{ name: 'Pages', directory: true, size: null }, { name: '#Read me.md', directory: false, size: 33 }]);
  await assert.rejects(request(async () => new Response('', { status: 401 }), account, []), /Sign in/);
  await assert.rejects(request(async () => new Response('<!DOCTYPE x>', { status: 207 }), account, []), /document type/);
  await assert.rejects(request(async () => new Response(Buffer.alloc(8 * 1024 * 1024 + 1)), account, ['large'], true), /large files/);
});

test('Session-only credentials never persist, and remembered passwords are scoped to account and server', async t => {
  const { store, open, profile } = await fixture(t);
  const service = open();
  await assert.rejects(service.call('add', { ...input, remember: true }), /keyring/);
  const { id } = await service.call('add', input);
  const registry = path.join(profile, 'clouds');
  assert.equal((await fs.stat(registry)).mode & 0o777, 0o600);
  assert.ok(!(await fs.readFile(registry, 'utf8')).includes(input.password));
  assert.ok(!JSON.stringify(await service.call('list')).includes(input.password));
  service.close();
  const second = open();
  assert.equal((await second.call('list')).entries[0].locked, true);
  await assert.rejects(second.call('listFiles', { id, parts: [] }), /Sign in/);
  let saved;
  Object.assign(store, {
    isEncryptionAvailable: () => true,
    getSelectedStorageBackend: () => 'gnome_libsecret',
    encryptString: value => { saved = value; return Buffer.from('encrypted'); },
    decryptString: () => saved,
  });
  await second.call('login', { id, password: input.password, remember: true });
  second.close();
  const third = open();
  assert.equal((await third.call('list')).entries[0].locked, false);
  third.close();
  const contents = await fs.readFile(registry, 'utf8');
  assert.ok(!contents.includes(input.password));
  await fs.writeFile(registry, contents.replace('https://notes.example', 'https://other.example'));
  assert.equal((await open().call('list')).entries[0].locked, true);
});

test('Horeb uses distinct subfolders, refuses unsafe pairings, and never removes local files on Forget', async t => {
  const { open, home, horeb } = await fixture(t);
  const service = open();
  const { id } = await service.call('add', input);
  const { id: other } = await service.call('add', { ...input, url: 'second.example' });
  await assert.rejects(service.call('suggest', { id, parts: [] }), /Choose a folder/);
  const parts = ['A', 'Notes'];
  const fallback = await service.call('suggest', { id, parts });
  assert.equal(path.dirname(fallback.suggested), path.join(home, 'Horeb'));
  await fs.mkdir(horeb);
  const { suggested: local } = await service.call('suggest', { id, parts });
  assert.equal(path.dirname(local), horeb);
  assert.notEqual(local, (await service.call('suggest', { id, parts: ['B', 'Notes'] })).suggested);
  await assert.rejects(service.call('sync', { id, parts, local: home }), /profile/);
  await service.call('sync', { id, parts, local });
  assert.match((await service.call('list')).entries[0].status, /Cannot start yhwh-cloud-sync/);
  await assert.rejects(service.call('sync', { id: other, parts, local: horeb }), /overlaps/);
  await fs.rename(local, local + '-old');
  await fs.mkdir(local);
  await service.call('resume', { id });
  assert.match((await service.call('list')).entries[0].status, /replaced/);
  await fs.writeFile(path.join(local, 'saved.md'), 'Keep');
  await service.call('forget', { id });
  assert.equal(await fs.readFile(path.join(local, 'saved.md'), 'utf8'), 'Keep');
  assert.deepEqual((await service.call('list')).entries.map(item => item.id), [other]);
});
