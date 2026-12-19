// Run with YHWH_CLOUD_SYNC=/absolute/path/to/yhwh-cloud-sync node src/yhwh-default/test/clouds-integration.cjs
// Exercises the real CLI against an isolated, authenticated HTTPS WebDAV fixture.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const { once } = require('node:events');
const fs = require('node:fs/promises');
const https = require('node:https');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: wait } = require('node:timers/promises');
const { createClouds } = require('../app/clouds.cjs');

function xml(href, etag) {
  const resource = etag ? '<getetag>' + etag + '</getetag>' : '<resourcetype><collection/></resourcetype>';
  return '<response><href>' + href + '</href><propstat><prop>' + resource +
    '</prop><status>HTTP/1.1 200 OK</status></propstat></response>';
}
async function run() {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-el-dav-'));
  const local = path.join(home, 'Local notes');
  const certpath = path.join(home, 'test.crt'), keypath = path.join(home, 'test.key');
  const username = 'Mo', password = 'with spaces and $dollars';
  const prefix = '/dav/Notes%20Here/';
  const files = new Map([['cloud.md', { etag: '"1"', text: 'remote original' }]]);
  let server, clouds;
  try {
    await fs.mkdir(local);
    await fs.writeFile(path.join(local, 'disk.md'), 'local original');
    execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=127.0.0.1',
      '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', keypath, '-out', certpath], { stdio: 'ignore' });
    const cert = await fs.readFile(certpath);
    server = https.createServer({ cert, key: await fs.readFile(keypath) }, async (req, res) => {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      if (req.headers.authorization !== 'Basic ' + Buffer.from(username + ':' + password).toString('base64'))
        return res.writeHead(401).end();
      if (req.method === 'PROPFIND' && [prefix, '/dav/'].includes(req.url)) {
        const children = req.url === prefix ? Array.from(files, ([name, data]) => xml(prefix + name, data.etag)).join('') : xml(prefix);
        return res.writeHead(207, { 'Content-Type': 'application/xml' })
          .end('<multistatus xmlns="DAV:">' + xml(req.url) + children + '</multistatus>');
      }
      const name = req.url.slice(prefix.length);
      if (!req.url.startsWith(prefix)) return res.writeHead(404).end();
      const prior = files.get(name);
      if (req.method === 'PUT') {
        if (prior ? req.headers['if-match'] !== prior.etag : req.headers['if-none-match'] !== '*') return res.writeHead(412).end();
        const etag = prior ? '"3"' : '"2"';
        files.set(name, { etag, text: Buffer.concat(chunks).toString() });
        return res.writeHead(201, { ETag: etag }).end();
      }
      if (req.method === 'GET' && prior) return res.writeHead(200, { ETag: prior.etag }).end(prior.text);
      return res.writeHead(404).end();
    });
    server.listen(0, '127.0.0.1');
    await once(server, 'listening');
    // Isolate the child's cache and trust just the new self-signed test certificate.
    process.env.HOME = home;
    process.env.NODE_EXTRA_CA_CERTS = certpath;
    const fetch = (url, options) => new Promise((resolve, reject) => {
      const req = https.request(url, { ...options, ca: cert }, res => resolve(new Response(res, { status: res.statusCode, headers: res.headers })));
      req.on('error', reject);
      req.end(options.body);
    });
    clouds = createClouds(path.join(home, 'profile'), { isEncryptionAvailable: () => false }, { home, fetch });
    const url = 'https://127.0.0.1:' + server.address().port;
    const { id, items } = await clouds.call('add', { url, username, password });
    assert.deepEqual(items.map(item => item.name), ['Notes Here']);
    assert.deepEqual(await clouds.call('preview', { id, parts: ['Notes Here', 'cloud.md'] }), { text: 'remote original' });
    await clouds.call('sync', { id, parts: ['Notes Here'], local });
    async function synced() {
      for (let i = 0; i < 100; i++) {
        const row = (await clouds.call('list')).entries[0];
        if (row.status === 'Up to date') return;
        if (!row.watching || !['Checking for changes', 'Watching'].includes(row.status)) throw new Error(row.status);
        await wait(100);
      }
      throw new Error('Timed out waiting for sync');
    }
    await synced();
    assert.equal(await fs.readFile(path.join(local, 'cloud.md'), 'utf8'), 'remote original');
    assert.equal(files.get('disk.md').text, 'local original');
    await clouds.call('pause', { id });
    await fs.writeFile(path.join(local, 'disk.md'), 'offline edit');
    files.set('cloud.md', { text: 'remote edit', etag: '"4"' });
    await clouds.call('resume', { id });
    await synced();
    assert.equal(files.get('disk.md').text, 'offline edit');
    assert.equal(await fs.readFile(path.join(local, 'cloud.md'), 'utf8'), 'remote edit');
    console.log('El → yhwh-cloud-sync → HTTPS WebDAV: initial merge, local edit, remote edit, pause and resume passed.');
  } finally {
    clouds?.close();
    server?.close();
    server?.closeAllConnections();
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}
run().catch(error => { console.error(error); process.exitCode = 1; });
