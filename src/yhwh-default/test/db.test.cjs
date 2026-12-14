const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createDb, readContract } = require('../app/db.cjs');

test('db accepts plain Markdown and checks versioned artifact commands', () => {
  const notes = '# Request\n\nAdd a preview here.\n';
  assert.deepEqual(readContract(notes), { kind: 'markdown', notes });
  assert.equal(readContract('{"version":1,"kind":"pdf","path":"out/book.pdf"}').path, 'out/book.pdf');
  assert.throws(() => readContract('{"version":1,"kind":"launch","target":"--eval=foo"}'), /named Make target/);
  assert.throws(() => readContract('{"version":1,"kind":"website","url":"file:///etc/passwd"}'), /HTTPS/);
});

test('db anchors website drafts and Markdown notes inside the checkout', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-db-service-'));
  const directory = path.join(root, 'src', 'org', 'web');
  const site = path.join(directory, 'site');
  const local = name => path.join(directory, name);
  const options = { appRoot: root, writes: new Map() };
  const service = createDb(options);
  const peer = createDb(options);
  t.after(async () => {
    service.close();
    peer.close();
    await fs.rm(root, { recursive: true, force: true });
  });
  await fs.mkdir(site, { recursive: true });
  await fs.mkdir(path.join(root, 'bin'));
  for (const name of ['gits', 'makes']) {
    await fs.writeFile(path.join(root, 'bin', name), '#!/bin/sh\ncat\n', { mode: 0o755 });
  }
  const contract = JSON.stringify({ version: 1, kind: 'website', path: 'site/index.html' });
  await fs.writeFile(local('Makefile'), `db: ; @printf '%s\\n' '${contract}'\n`);
  await fs.writeFile(local('site/index.html'), '<h1>Root</h1>');
  const html = '<h1>Original heading</h1>';
  await fs.writeFile(local('site/page.html'), html);
  await fs.writeFile(local('private.md'), 'Private draft');
  await fs.symlink(local('private.md'), local('site/private.md'));
  await service.list(root, true);
  const id = 'org/web';
  const info = await service.open(id);
  await assert.rejects(peer.open(id), /Refresh the db navigator/);
  await peer.list(root, true);
  const peerInfo = await peer.open(id);
  assert.notEqual(peerInfo.previewURL, info.previewURL);
  const prettyURL = new URL('page', info.previewURL);
  const response = await fetch(prettyURL);
  assert.equal(await response.text(), html);
  assert.equal(decodeURIComponent(response.headers.get('X-YHWH-Site-Path')), 'site/page.html');
  assert.equal((await fetch(new URL('private.md', info.previewURL))).status, 404);

  const edit = { page: 'site/page.html', selector: 'h1', field: 'text:0', kind: 'text', before: 'Original heading', after: 'Draft heading' };
  await service.annotate(id, edit);
  await service.annotate(id, { ...edit, before: edit.after, after: 'Revised heading' });
  const edits = JSON.parse(await fs.readFile(local('EDITING-site.json'), 'utf8'));
  assert.deepEqual(edits, [{ ...edit, after: 'Revised heading' }]);
  assert.equal(await fs.readFile(local('site/page.html'), 'utf8'), html);
  const before = await fs.readFile(local('EDITING-before.md'), 'utf8');
  assert.equal(before, info.before);

  const [saved, conflicted] = await Promise.allSettled([
    service.save(id, 'New notes', info.after),
    peer.save(id, 'Conflicting draft', peerInfo.after),
  ]);
  assert.deepEqual(saved, { status: 'fulfilled', value: 'New notes' });
  assert.equal(conflicted.status, 'rejected');
  assert.match(conflicted.reason.message, /changed on disk/);
  peer.close();
  assert.equal(service.isWebsiteURL(info.previewURL), true);
  assert.equal(peer.isWebsiteURL(peerInfo.previewURL), false);
  assert.equal(await fs.readFile(local('EDITING-after.md'), 'utf8'), 'New notes');
  const reopened = await service.open(id);
  assert.equal(reopened.after, 'New notes');
  assert.deepEqual(reopened.siteEdits, edits);
});
