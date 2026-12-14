const fs = require('node:fs/promises');
const { constants, createReadStream } = require('node:fs');
const { spawn } = require('node:child_process');
const { randomUUID } = require('node:crypto');
const http = require('node:http');
const path = require('node:path');

const noteLimit = 1024 * 1024;
const pdfLimit = 96 * 1024 * 1024;
const kinds = new Set(['pdf', 'pdf-list', 'website', 'launch']);
const mediaTypes = {
  '.html': 'text/html; charset=utf-8', '.htm': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json', '.md': 'text/plain; charset=utf-8', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif',
  '.webp': 'image/webp', '.avif': 'image/avif', '.ico': 'image/x-icon',
  '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.mp3': 'audio/mpeg',
  '.wasm': 'application/wasm', '.pdf': 'application/pdf',
};

function childEnvironment() {
  const env = { ...process.env };
  for (const name of ['MAKEFLAGS', 'MFLAGS', 'GNUMAKEFLAGS', 'MAKELEVEL', 'MAKEFILES', 'ELECTRON_RUN_AS_NODE', 'YHWH_TAB']) delete env[name];
  return env;
}

function capture(command, args, cwd, input = null) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { cwd, env: childEnvironment(), stdio: [input === null ? 'ignore' : 'pipe', 'pipe', 'pipe'] });
    let stdout = '', stderr = '', overflow = false;
    const timer = setTimeout(() => child.kill('SIGKILL'), 45_000);
    child.stdout.setEncoding('utf8').on('data', chunk => {
      stdout += chunk;
      if (stdout.length > 2 * noteLimit) { overflow = true; child.kill('SIGKILL'); }
    });
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-32_768); });
    child.on('error', error => { clearTimeout(timer); reject(error); });
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (overflow) reject(new Error('Command output exceeds two megabytes.'));
      else if (code !== 0) reject(new Error(stderr.trim() || stdout.trim() || `${command} exited with ${signal || code}.`));
      else resolve(stdout);
    });
    if (input !== null) {
      child.stdin.on('error', () => {});
      child.stdin.end(input);
    }
  });
}

async function findRoot(...startingPoints) {
  const checked = new Set();
  for (const start of startingPoints.filter(Boolean)) {
    for (let dir = path.resolve(start); !checked.has(dir); dir = path.dirname(dir)) {
      checked.add(dir);
      const required = ['bin/gits', 'bin/makes', 'src'];
      if ((await Promise.all(required.map(name => fs.access(path.join(dir, name)).then(() => true, () => false)))).every(Boolean)) {
        return fs.realpath(dir);
      }
    }
  }
  throw new Error('Choose the Root checkout containing bin/gits, bin/makes, and src/.');
}

async function discover(root) {
  const source = path.join(root, 'src');
  const orgs = await fs.readdir(source, { withFileTypes: true });
  const candidates = (await Promise.all(orgs.filter(org => org.isDirectory() && !org.name.startsWith('.')).map(async org => {
    const repos = await fs.readdir(path.join(source, org.name), { withFileTypes: true });
    return repos.filter(repo => repo.isDirectory() && !repo.name.startsWith('.') && !repo.name.includes('\n') && !org.name.includes('\n'))
      .map(repo => path.join(source, org.name, repo.name));
  }))).flat();
  const git = await capture(path.join(root, 'bin/gits'), ['-Pl'], root, candidates.join('\n'));
  const make = await capture(path.join(root, 'bin/makes'), ['-Pl', '--if', 'db'], root, git);
  return make.split('\n').filter(Boolean).map(directory => {
    const id = path.relative(source, directory);
    const [org, name] = id.split(path.sep);
    return { id, org, name, directory };
  });
}

function readContract(raw) {
  const stdout = raw.trim();
  if (!stdout) return { kind: 'markdown', notes: 'Describe what you would like to see or edit here.' };
  if (!stdout.startsWith('{')) return { kind: 'markdown', notes: raw };
  let value;
  try { value = JSON.parse(stdout); }
  catch { return { kind: 'markdown', notes: raw }; }
  if (value.version === undefined && value.kind === undefined) return { kind: 'markdown', notes: raw };
  if (value.version !== 1 || !kinds.has(value.kind)) throw new Error('Expected an db version 1 artifact.');
  const { kind, title, notes, target, path: artifact, url, root } = value;
  for (const field of [title, notes, target, artifact, url, root]) {
    if (field !== undefined && typeof field !== 'string') throw new Error('Artifact fields must be strings.');
  }
  if (target !== undefined && !/^[a-zA-Z0-9_][a-zA-Z0-9_.-]*$/.test(target)) throw new Error('Use a named Make target for target.');
  if (kind === 'launch' && !target) throw new Error('A launch artifact needs a Make target.');
  if (['pdf', 'pdf-list'].includes(kind) && !artifact) throw new Error('A PDF artifact needs a path.');
  if (kind === 'website' && !artifact && !url) throw new Error('A website needs a path or an HTTPS URL.');
  if (url && new URL(url).protocol !== 'https:') throw new Error('External website URLs must use HTTPS.');
  return { kind, title, notes, target, path: artifact, url, root, auto: value.auto === true };
}

function contained(directory, filename) {
  const relative = path.relative(directory, filename);
  return relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative);
}

async function localPath(directory, filename) {
  if (path.isAbsolute(filename)) throw new Error('Use a path relative to this repository.');
  const resolved = path.resolve(directory, filename);
  if (!contained(directory, resolved)) throw new Error('Artifact path is outside this repository.');
  const real = await fs.realpath(resolved);
  if (!contained(directory, real)) throw new Error('Artifact links must stay inside this repository.');
  return real;
}

async function readReview(directory, name, limit = noteLimit) {
  try {
    const handle = await fs.open(path.join(directory, name), constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK);
    try {
      const stat = await handle.stat();
      if (!stat.isFile() || stat.size > limit) throw new Error(`${name} must be a regular file under ${limit} bytes.`);
      return await handle.readFile('utf8');
    } finally { await handle.close(); }
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw error;
  }
}

async function writeReview(directory, name, content, first = false) {
  const filename = path.join(directory, name);
  const temporary = path.join(directory, `.db-${randomUUID()}.tmp`);
  await fs.writeFile(temporary, content, { flag: 'wx', mode: 0o600 });
  try {
    if (first) await fs.link(temporary, filename).catch(error => { if (error.code !== 'EEXIST') throw error; });
    else await fs.rename(temporary, filename);
  } finally { await fs.unlink(temporary).catch(() => {}); }
}

function assertAnnotation(annotation) {
  const fields = ['page', 'selector', 'kind', 'field', 'before', 'after'];
  if (!annotation || !fields.every(field => typeof annotation[field] === 'string' && annotation[field].length <= 100_000)
      || !['text', 'prompt', 'resize', 'move'].includes(annotation.kind)) throw new Error('Invalid website edit.');
  return Object.fromEntries(fields.map(field => [field, annotation[field]]));
}

async function startWebsite(directory, artifact) {
  const entry = await localPath(directory, artifact.path);
  const root = await localPath(directory, artifact.root || path.dirname(artifact.path));
  const entryPath = path.relative(root, entry);
  if (!contained(root, entry) || !/\.html?$/i.test(entry) || !(await fs.stat(entry)).isFile()) {
    throw new Error('A local website needs an HTML entry inside its publishing directory.');
  }
  let origin;
  const server = http.createServer(async (request, response) => {
    try {
      if (!['GET', 'HEAD'].includes(request.method) || request.headers.host !== new URL(origin).host) {
        response.writeHead(403).end();
        return;
      }
      const address = new URL(request.url, origin);
      const pathname = decodeURIComponent(address.pathname);
      if (pathname.split('/').some(part => part.startsWith('.') || part.includes('\\'))) {
        response.writeHead(404).end();
        return;
      }
      let filename;
      try { filename = await localPath(root, '.' + pathname); }
      catch (error) {
        if (error.code !== 'ENOENT' || pathname.endsWith('/') || path.extname(pathname)) throw error;
        filename = await localPath(root, '.' + pathname + '.html');
      }
      if ((await fs.stat(filename)).isDirectory()) {
        if (!address.pathname.endsWith('/')) {
          response.writeHead(302, { Location: address.pathname + '/' + address.search }).end();
          return;
        }
        filename = await localPath(root, path.relative(root, path.join(filename, 'index.html')));
      }
      const stat = await fs.stat(filename);
      const type = mediaTypes[path.extname(filename).toLowerCase()];
      if (!stat.isFile() || !type || path.relative(root, filename).split(path.sep).some(part => part.startsWith('.'))) {
        response.writeHead(404).end();
        return;
      }
      response.writeHead(200, {
        'Content-Type': type, 'Content-Length': stat.size, 'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'no-referrer',
        'X-YHWH-Site-Path': encodeURIComponent(path.relative(directory, filename)),
      });
      if (request.method === 'HEAD') response.end();
      else createReadStream(filename).on('error', () => response.destroy()).pipe(response);
    } catch {
      response.writeHead(404).end();
    }
  });
  await new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', resolve);
  });
  origin = `http://127.0.0.1:${server.address().port}`;
  return { origin, url: origin + '/' + entryPath.split(path.sep).map(encodeURIComponent).join('/'), root, server };
}

function createDb({ appRoot, shell, actions = new Map(), writes = new Map() }) {
  let selectedRoot, scanRevision = 0, repos = new Map();
  const contracts = new Map(), servers = new Map();
  const websiteOrigins = new Set();
  function repo(id) {
    const entry = repos.get(id);
    if (!entry) throw new Error('Refresh the db navigator and select a repository.');
    return entry;
  }
  function state(id) {
    const result = contracts.get(id);
    if (!result) throw new Error('Open the repository in db first.');
    return result;
  }
  function serialize(directory, operation) {
    const previous = writes.get(directory) || Promise.resolve();
    const work = previous.catch(() => {}).then(operation);
    writes.set(directory, work);
    return work.finally(() => { if (writes.get(directory) === work) writes.delete(directory); });
  }
  function closeSites() {
    for (const value of servers.values()) value.then(site => site.server.close()).catch(() => {});
    servers.clear();
    websiteOrigins.clear();
  }
  async function list(start, explicit) {
    const scan = ++scanRevision;
    const root = explicit ? await findRoot(start)
      : await findRoot(selectedRoot, process.env.YHWH_DB_ROOT || process.env.YHWH_ED_ROOT, start, appRoot);
    const found = await discover(root);
    if (scan !== scanRevision) throw new Error('A newer db refresh finished first.');
    if (root !== selectedRoot) {
      contracts.clear();
      closeSites();
    } else {
      for (const id of contracts.keys()) if (!found.some(entry => entry.id === id)) contracts.delete(id);
    }
    selectedRoot = root;
    repos = new Map(found.map(entry => [entry.id, entry]));
    return { root, repos: found.map(({ id, org, name }) => ({ id, org, name })) };
  }
  async function annotations(directory) {
    const content = await readReview(directory, 'EDITING-site.json');
    return content === null ? [] : JSON.parse(content).map(assertAnnotation);
  }
  async function open(id) {
    const { directory, name } = repo(id);
    const assertCurrent = () => {
      if (repos.get(id)?.directory !== directory) throw new Error('The db workspace changed while opening this repository.');
    };
    let raw, artifact, problem, files = [], previewURL;
    try {
      raw = await capture('make', ['--no-print-directory', '-s', 'db'], directory);
      artifact = readContract(raw);
    } catch (error) {
      artifact = { kind: 'markdown', notes: `# ${name}\n\nThe db target could not be opened.\n\n${error.message}\n` };
      raw ||= artifact.notes;
      problem = error.message;
    }
    const before = artifact.kind === 'markdown' ? raw : `# ${artifact.title || name}\n\n${artifact.notes || ''}\n\n## make db\n\n\`\`\`json\n${raw.trim()}\n\`\`\`\n`;
    try {
      if (artifact.kind === 'pdf') await localPath(directory, artifact.path);
      if (artifact.kind === 'pdf-list') {
        const folder = await localPath(directory, artifact.path);
        const items = await fs.readdir(folder, { withFileTypes: true });
        files = items.filter(item => item.isFile() && /\.pdf$/i.test(item.name)).map(item => ({
          name: item.name, path: path.relative(directory, path.join(folder, item.name)),
        })).sort((a, b) => a.name.localeCompare(b.name));
      }
      if (artifact.kind === 'website' && artifact.path) {
        assertCurrent();
        const key = JSON.stringify([directory, artifact.root, artifact.path]);
        if (!servers.has(key)) {
          const opening = startWebsite(directory, artifact);
          servers.set(key, opening);
          opening.catch(() => { if (servers.get(key) === opening) servers.delete(key); });
        }
        const site = await servers.get(key);
        assertCurrent();
        previewURL = site.url;
        websiteOrigins.add(new URL(previewURL).origin);
      }
    } catch (error) {
      problem = error.code === 'ENOENT' ? `Artifact missing\n${artifact.path}` : error.message;
    }
    const savedBefore = await readReview(directory, 'EDITING-before.md', 3 * noteLimit);
    const after = await readReview(directory, 'EDITING-after.md');
    const siteEdits = artifact.kind === 'website' ? await annotations(directory) : [];
    assertCurrent();
    contracts.set(id, { before, artifact, files });
    return { artifact, problem, files, previewURL, directory, siteEdits, after, before: savedBefore ?? before };
  }
  function isWebsiteURL(value) {
    try { return websiteOrigins.has(new URL(value).origin); } catch { return false; }
  }

  async function save(id, content, expected) {
    if (typeof content !== 'string' || Buffer.byteLength(content) > noteLimit) throw new Error('Notes must be Markdown under one megabyte.');
    const { directory } = repo(id), { before } = state(id);
    return serialize(directory, async () => {
      if (await readReview(directory, 'EDITING-after.md') !== expected) throw new Error('EDITING-after.md changed on disk. Copy your draft before reopening the repository.');
      await writeReview(directory, 'EDITING-before.md', before, true);
      await writeReview(directory, 'EDITING-after.md', content);
      return content;
    });
  }
  async function annotate(id, value) {
    const { directory } = repo(id), { before, artifact } = state(id);
    if (artifact.kind !== 'website') throw new Error('This repository has no website preview.');
    const annotation = assertAnnotation(value);
    return serialize(directory, async () => {
      const edits = await annotations(directory);
      const index = edits.findIndex(edit => ['page', 'selector', 'kind', 'field'].every(key => edit[key] === annotation[key]));
      if (index >= 0) annotation.before = edits.splice(index, 1)[0].before;
      if (annotation.before !== annotation.after) edits.splice(index < 0 ? edits.length : index, 0, annotation);
      const source = JSON.stringify(edits, null, 2) + '\n';
      if (Buffer.byteLength(source) > noteLimit) throw new Error('Website review exceeds one megabyte.');
      await writeReview(directory, 'EDITING-before.md', before, true);
      await writeReview(directory, 'EDITING-site.json', source);
      return edits;
    });
  }
  async function pdf(id, selected, external) {
    const { directory } = repo(id), { artifact, files } = state(id);
    const allowed = artifact.kind === 'pdf' && selected === artifact.path
      || artifact.kind === 'pdf-list' && files.some(file => file.path === selected);
    if (!allowed) throw new Error('Select a PDF from this repository’s db output.');
    const filename = await localPath(directory, selected);
    if (external) {
      const error = await shell.openPath(filename);
      if (error) throw new Error(error);
      return;
    }
    const stat = await fs.stat(filename);
    if (!stat.isFile() || stat.size > pdfLimit) throw new Error('Use the system PDF viewer for this file.');
    return { name: path.basename(filename), bytes: await fs.readFile(filename), viewer: 'pdf' };
  }
  async function external(id, kind) {
    const { directory } = repo(id);
    if (kind === 'website') {
      const { artifact } = state(id);
      if (artifact.kind !== 'website' || !artifact.url) throw new Error('No external website URL.');
      await shell.openExternal(artifact.url);
      return;
    }
    const error = await shell.openPath(directory);
    if (error) throw new Error(error);
  }
  function run(id) {
    const { directory } = repo(id), { artifact } = state(id);
    if (!artifact.target) throw new Error('This repository did not provide a Make target.');
    const previous = actions.get(directory);
    if (previous?.running) return previous;
    const status = { running: true, output: '' };
    actions.set(directory, status);
    const child = spawn('make', ['--no-print-directory', artifact.target], {
      cwd: directory, env: childEnvironment(), stdio: ['ignore', 'pipe', 'pipe'],
    });
    for (const stream of [child.stdout, child.stderr]) stream.setEncoding('utf8').on('data', data => {
      status.output = (status.output + data).slice(-16_384);
    });
    child.on('error', error => Object.assign(status, { running: false, code: 1, output: error.message }));
    child.on('close', code => { if (status.running) Object.assign(status, { running: false, code }); });
    return status;
  }
  return {
    list, open, save, annotate, pdf, external, run,
    status: id => actions.get(repo(id).directory) || null,
    close() { scanRevision++; repos.clear(); contracts.clear(); closeSites(); }, isWebsiteURL,
  };
}
module.exports = { createDb, discover, findRoot, readContract };
