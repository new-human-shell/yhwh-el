const fs = require('node:fs/promises');
const path = require('node:path');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const { fileType } = require('./file-type.cjs');
const { mediaViewer } = require('./file-mime.cjs');
const { decodeTextFile, encodeTextFile, isPdf, textFileEncoding } = require('./text-file.mjs');
const { createHash } = require('node:crypto');
const version = (stat, bytes) => `${stat.mtimeMs}:${stat.size}:${createHash('sha256').update(bytes).digest('hex')}`;
const compareNames = new Intl.Collator(undefined, { numeric: true }).compare;
const maxTextSize = 16 * 1024 * 1024;
const maxPdfSize = 64 * 1024 * 1024;

async function list(directory, hidden = false, resolve = filename => filename) {
  const entries = (await fs.readdir(directory, { withFileTypes: true })).filter(item => hidden || !item.name.startsWith('.'));
  async function describe(item) {
    const filename = path.join(directory, item.name);
    try { const stat = await fs.stat(await resolve(filename)); return { name: item.name, path: filename, directory: stat.isDirectory(), symlink: item.isSymbolicLink(), size: stat.size, modified: stat.mtimeMs }; }
    catch { return { name: item.name, path: filename, directory: false, broken: true, size: 0, modified: 0 }; }
  }
  // Keep other tabs' filesystem requests moving during large directory scans.
  const rows = [];
  for (let first = 0; first < entries.length; first += 64) {
    rows.push(...await Promise.all(entries.slice(first, first + 64).map(describe)));
  }
  return rows.sort((a, b) => Number(b.directory) - Number(a.directory) || compareNames(a.name, b.name));
}

async function detect(filename, buffer, config = {}, languageRules = '') {
  let mime = '', type;
  // This is the shared-mime-info database used by Linux desktop file managers.
  // libmagic is the fallback on machines without xdg-mime (including macOS).
  for (const [command, args] of [['xdg-mime', ['query', 'filetype', filename]], ['file', ['--brief', '--mime-type', '--', filename]]]) {
    try {
      const candidate = (await exec(command, args, { timeout: 2000, maxBuffer: 8192 })).stdout.trim();
      if (!candidate) continue;
      const guess = fileType(filename, buffer, config, candidate, languageRules);
      mime = candidate;
      type = guess;
      if (!['text/plain', 'application/octet-stream'].includes(guess.mime) || guess.language !== 'plain') break;
    } catch {}
  }
  return type || fileType(filename, buffer, config, mime, languageRules);
}

async function inspect(filename, config, languageRules) {
  filename = path.resolve(filename);
  const stat = await fs.stat(filename);
  if (!stat.isFile()) throw new Error('Open a regular file.');
  const handle = await fs.open(filename, 'r');
  let prefix;
  try { const buffer = Buffer.alloc(Math.min(stat.size, 8192)); const { bytesRead } = await handle.read(buffer); prefix = buffer.subarray(0, bytesRead); } finally { await handle.close(); }
  const encoding = textFileEncoding(prefix);
  const wide = encoding.startsWith('utf-16') || encoding.startsWith('utf-32');
  const source = wide ? Buffer.from(decodeTextFile(prefix, true)?.content || '') : prefix;
  const type = isPdf(prefix) ? fileType(filename, prefix, config, 'application/pdf', languageRules)
    : await detect(filename, source, config, languageRules);
  const result = { path: filename, name: path.basename(filename), size: stat.size, modified: stat.mtimeMs, ...type };
  return { stat, prefix, result };
}

async function info(filename, config, languageRules) {
  return (await inspect(filename, config, languageRules)).result;
}

async function read(filename, config, languageRules, { previewMedia = false, binaryAction } = {}) {
  const { stat, prefix, result } = await inspect(filename, config, languageRules);
  filename = result.path;
  const binary = { ...result, kind: 'binary', external: true };
  if (isPdf(prefix)) {
    const preview = previewMedia || binaryAction === 'preview'
      || (binaryAction !== 'external' && ['ask', 'preview'].includes(config?.pdf_open));
    if (!preview || stat.size > maxPdfSize) return binary;
    return { ...result, kind: 'pdf', bytes: new Uint8Array(await fs.readFile(filename)) };
  }
  const media = mediaViewer(result.viewer) ? { ...result, kind: result.viewer } : null;
  if (previewMedia && media) return media;
  const fallback = binaryAction === 'preview' && media ? media : binary;
  if (stat.size > maxTextSize) return fallback;
  const bytes = await fs.readFile(filename);
  const text = decodeTextFile(bytes);
  if (!text) return fallback;
  return { ...result, ...text, modified: version(stat, bytes), kind: 'text', viewer: null, external: false, newline: text.content.includes('\r\n') ? '\r\n' : '\n' };
}

async function save(filename, content, modified, force = false, encoding) {
  const stat = await fs.stat(filename).catch(error => { if (error.code === 'ENOENT') return null; throw error; });
  if (!force && !stat && modified != null) throw new Error('This file was removed from disk. Use Save as to keep your edits, or explicitly overwrite from the file menu.');
  const compareContent = !force && stat && typeof modified === 'string';
  const original = stat && (compareContent || !encoding) ? await fs.readFile(filename) : null;
  if (!force && stat && modified != null && (compareContent ? version(stat, original) !== modified : stat.mtimeMs !== modified)) throw new Error('This file changed on disk. Reload it or explicitly overwrite from the file menu.');
  const bytes = encodeTextFile(content, encoding || (original && textFileEncoding(original)) || 'utf-8');
  // Write through the existing file so symbolic links, permissions, and hard
  // links keep their normal Unix meaning. No per-directory metadata is created.
  await fs.writeFile(filename, bytes);
  return { modified: version(await fs.stat(filename), bytes) };
}

async function create(filename, directory = false) {
  if (directory) await fs.mkdir(filename);
  else await fs.writeFile(filename, '', { flag: 'wx' });
  return path.resolve(filename);
}

async function move(source, destination, { rename = false } = {}) {
  // rename() overwrites on Unix. The GUI and CLI must not silently destroy a
  // different file when a title is edited.
  await fs.lstat(destination).then(() => { throw new Error('A file with that name already exists.'); }, error => { if (error.code !== 'ENOENT') throw error; });
  if (rename && process.platform === 'linux') {
    // GNU mv uses RENAME_NOREPLACE on Linux. -T keeps a concurrently created
    // directory from turning the destination into a move inside that directory.
    const before = await fs.lstat(source, { bigint: true });
    await exec('mv', ['-nT', '--', source, destination]);
    const old = await fs.lstat(source, { bigint: true }).catch(error => {
      if (error.code === 'ENOENT') return null;
      throw error;
    });
    if (old?.dev === before.dev && old?.ino === before.ino) throw new Error('A file with that name already exists.');
    return destination;
  }
  try { await fs.rename(source, destination); }
  catch (error) {
    if (error.code !== 'EXDEV') throw error;
    await fs.cp(source, destination, { recursive: true, preserveTimestamps: true, errorOnExist: true, force: false });
    await fs.rm(source, { recursive: true });
  }
  return destination;
}

module.exports = { list, info, read, detect, save, create, move };
