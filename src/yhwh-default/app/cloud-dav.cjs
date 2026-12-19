const { SaxesParser } = require('saxes');

const properties = '<?xml version="1.0" encoding="utf-8"?>' +
  '<propfind xmlns="DAV:"><prop><resourcetype/><getcontentlength/></prop></propfind>';
const maxBytes = 8 * 1024 * 1024;

function segment(name) {
  if (typeof name !== 'string' || !name || name === '.' || name === '..' || /[\\/\x00-\x1f\x7f]/.test(name))
    throw new Error('Invalid WebDAV name.');
  return encodeURIComponent(name);
}

function rootAddress(value) {
  const input = String(value || '').trim();
  if (!input || /[\\\x00-\x1f?#]/.test(input)) throw new Error('Use a domain or an HTTPS WebDAV directory URL.');
  const url = new URL(input.includes('://') ? input : 'https://' + input);
  if (url.protocol !== 'https:' || url.username || url.password)
    throw new Error('Use HTTPS and enter the username and password separately.');
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent);
  url.pathname = '/' + (parts.length ? parts : ['dav']).map(segment).join('/') + '/';
  return url.href;
}

function address(root, parts, directory = true) {
  if (!Array.isArray(parts) || (!directory && !parts.length)) throw new Error('Choose a WebDAV path.');
  return root + parts.map(segment).join('/') + (directory && parts.length ? '/' : '');
}

// Only direct children of the requested directory are actionable. Never follow
// a server-supplied URL, even if it looks like an absolute WebDAV path.
function readListing(xml, parent) {
  const url = new URL(parent), entries = new Map();
  const parser = new SaxesParser({ xmlns: true });
  const chain = [];
  let row, props, text, isListing = false;
  parser.on('doctype', () => { throw new Error('Unexpected XML document type.'); });
  parser.on('opentag', tag => {
    const key = tag.uri === 'DAV:' ? tag.local : '';
    chain.push(key);
    text = '';
    if (chain.length === 1) isListing = key === 'multistatus';
    if (key === 'response' && chain.length === 2) row = {};
    if (key === 'propstat') props = {};
    if (props && key === 'collection' && chain.at(-2) === 'resourcetype') props.directory = true;
  });
  parser.on('text', value => { text += value; });
  parser.on('cdata', value => { text += value; });
  parser.on('closetag', () => {
    const key = chain.pop();
    if (!row) return;
    if (key === 'href' && chain.at(-1) === 'response') row.href = text.trim();
    if (props && key === 'getcontentlength') props.size = Number(text);
    if (props && key === 'status') props.good = /^HTTP\/\S+ 2\d\d\b/.test(text.trim());
    if (key === 'propstat') {
      if (props?.good) Object.assign(row, props);
      props = null;
    }
    if (key !== 'response') return;
    const item = row;
    row = null;
    if (!item.good || !item.href) return;
    try {
      const child = new URL(item.href, url);
      if (child.origin !== url.origin || child.search || child.hash || child.username || child.password) return;
      const parts = child.pathname.replace(/\/$/, '').split('/').map(decodeURIComponent);
      const name = parts.pop();
      segment(name);
      if ('/' + parts.slice(1).map(segment).join('/') + '/' !== url.pathname) return;
      entries.set(name, { name, directory: !!item.directory, size: Number.isSafeInteger(item.size) ? item.size : null });
    } catch { /* A malformed href cannot be selected. */ }
  });
  parser.write(xml).close();
  if (!isListing) throw new Error('Expected a WebDAV directory listing.');
  return Array.from(entries.values()).sort((a, b) => b.directory - a.directory || a.name.localeCompare(b.name));
}

async function request(fetch, cloud, parts, preview = false) {
  const url = address(cloud.url, parts, !preview);
  const authorization = 'Basic ' + Buffer.from(cloud.username + ':' + cloud.password).toString('base64');
  const response = await fetch(url, {
    method: preview ? 'GET' : 'PROPFIND',
    redirect: 'error', cache: 'no-store', credentials: 'omit', signal: AbortSignal.timeout(20000),
    headers: { authorization, ...(!preview && { Depth: '1', 'Content-Type': 'application/xml; charset=utf-8' }) },
    body: preview ? undefined : properties,
  });
  if (response.status !== (preview ? 200 : 207)) {
    await response.body?.cancel();
    if (response.status === 401) throw new Error('Sign in again. Check your WebDAV username and password.');
    throw new Error('WebDAV returned HTTP ' + response.status + '. Check the server and directory.');
  }
  const chunks = [];
  let length = 0;
  for await (const chunk of response.body) {
    length += chunk.length;
    if (length > maxBytes) throw new Error(preview ? 'For large files, sync this folder and open it locally.' : 'Directory exceeds 8 MiB.');
    chunks.push(chunk);
  }
  const bytes = Buffer.concat(chunks);
  if (!preview) return readListing(bytes.toString('utf8'), url);
  const type = response.headers.get('content-type')?.split(';')[0].toLowerCase();
  if (/^image\/(jpeg|png|webp|gif|avif)$/.test(type)) return { image: 'data:' + type + ';base64,' + bytes.toString('base64') };
  if (!bytes.includes(0)) {
    try { return { text: new TextDecoder('utf-8', { fatal: true }).decode(bytes) }; }
    catch { /* Binary or another encoding. */ }
  }
  throw new Error('Sync this folder to view this kind of file locally.');
}

module.exports = { rootAddress, address, request };
