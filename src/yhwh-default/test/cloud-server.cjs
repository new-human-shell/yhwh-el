const { createServer } = require('node:http');
const { createHash } = require('node:crypto');
const { once } = require('node:events');

// One account on an isolated loopback server with conditional writes.
async function cloudServer(t) {
  const files = new Map();
  const folders = new Set(['']);
  const etag = data => '"' + createHash('sha256').update(data).digest('hex') + '"';
  const base = '/dav/main/';
  const fixture = {files, folders};
  const server = createServer(async (req, res) => {
    const send = (status, data = '', headers = {}) => res.writeHead(status, headers).end(data);
    if (req.headers.authorization !== 'Basic ' + Buffer.from('editor:testinglocal').toString('base64'))
      return send(401);
    const url = decodeURIComponent(req.url);
    if (fixture.intercept && await fixture.intercept(req, res)) return;
    if (!url.startsWith(base) && url !== '/dav/') return send(404);
    const name = url.slice(base.length);
    const data = files.get(name);
    if (req.method === 'PROPFIND') {
      const entries = new Map([[url, null]]);
      if (url === '/dav/') entries.set(base, null);
      else {
        for (const [path, bytes] of [...files, ...[...folders].map(dir => [dir, null])]) {
          if (!path.startsWith(name) || path === name) continue;
          const first = path.slice(name.length).split('/')[0];
          const child = name + first;
          if (path === child) entries.set(base + child, bytes);
          else entries.set(base + child + '/', null);
        }
        if (entries.size === 1 && !folders.has(name)) return send(404);
      }
      const xml = [...entries].map(([path, file]) =>
        '<d:response><d:href>' + path.split('/').map(encodeURIComponent).join('/') +
        '</d:href><d:propstat><d:prop>' +
        (file === null ? '<d:resourcetype><d:collection/></d:resourcetype>' :
          '<d:resourcetype/><d:getetag>' + etag(file) + '</d:getetag>') +
        '</d:prop><d:status>HTTP/1.1 200 OK</d:status></d:propstat></d:response>').join('');
      return send(207, '<d:multistatus xmlns:d="DAV:">' + xml + '</d:multistatus>');
    }
    if (req.headers['if-match'] && (!data || req.headers['if-match'] !== etag(data))) return send(412);
    if (req.headers['if-none-match'] === '*' && data) return send(412);
    if (req.method === 'MKCOL') { folders.add(name); return send(201); }
    if (req.method === 'GET') return data ? send(200, data, {ETag:etag(data)}) : send(404);
    if (req.method === 'DELETE') { files.delete(name); return send(204); }
    if (req.method === 'PUT') {
      const chunks = [];
      for await (const chunk of req) chunks.push(chunk);
      const bytes = Buffer.concat(chunks);
      files.set(name, bytes);
      return send(201, '', {ETag:etag(bytes)});
    }
    send(405);
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  fixture.url = 'http://127.0.0.1:' + server.address().port + base;
  fixture.close = () => { server.close(); server.closeAllConnections(); };
  t?.after(fixture.close);
  return fixture;
}

module.exports = {cloudServer};
