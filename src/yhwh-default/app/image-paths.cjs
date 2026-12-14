const fs = require('node:fs/promises');
const path = require('node:path');

const variables = ['IMAGE_PATH', 'IMAGE_PATH_IS_RECURSIVE', 'PREFIX', 'PREFIXES'];
const stat = filename => fs.stat(filename).catch(() => null);

function expandPathDirectory(value, cwd, home) {
  if (!value) return value;
  const expanded = value.replace(/\$(?:\{PWD\}|PWD(?![a-zA-Z0-9_]))/g, () => cwd);
  return /^~(?:[/\\]|$)/.test(expanded) ? home + expanded.slice(1) : expanded;
}

function pathList(value) {
  if (!value) return [];
  // The separator is a colon, except for drive letters in Windows paths.
  return process.platform === 'win32'
    ? value.match(/[a-z]:[/\\][^:]*|[^:]+/gi) || [] : value.split(':').filter(Boolean);
}

function environmentFromShell(inherited, rows) {
  const current = rows.includes('__yhwh_images=1')
    ? Object.fromEntries(rows.filter(row => row.startsWith('__yhwh_image_')).map(row => {
      const equals = row.indexOf('=');
      return [row.slice('__yhwh_image_'.length, equals), row.slice(equals + 1)];
    }))
    : inherited;
  return Object.fromEntries(variables.map(key => [key, current[key]]));
}

function pathContext(env, cwd, home) {
  const directory = value => path.resolve(cwd, expandPathDirectory(value, cwd, home));
  const prefixes = pathList(env.PREFIXES).map(directory);
  const prefix = env.PREFIX === undefined ? undefined : env.PREFIX && directory(env.PREFIX);
  const bases = [prefix, ...prefixes].filter(Boolean);
  const recursive = (env.IMAGE_PATH_IS_RECURSIVE ?? '1') !== '';
  const roots = [];
  if (env.IMAGE_PATH === undefined && prefix) roots.push([path.join(prefix, 'etc'), true]);
  for (const entry of pathList(env.IMAGE_PATH)) {
    const expanded = expandPathDirectory(entry, cwd, home);
    if (path.isAbsolute(expanded)) roots.push([path.normalize(expanded), recursive]);
    else for (const base of bases.length ? bases : [cwd]) roots.push([path.resolve(base, expanded), recursive]);
  }
  for (const extra of prefixes) roots.push([path.join(extra, 'etc'), true]);
  return { prefix, roots };
}

async function prefixWarning(context, raw) {
  if (context.prefix !== undefined && (!context.prefix || !(await stat(context.prefix))?.isDirectory())) return raw;
  return null;
}

async function recursiveImage(root, basename) {
  const folders = [root];
  while (folders.length) {
    const folder = folders.pop();
    const candidate = path.join(folder, basename);
    if ((await stat(candidate))?.isFile()) return candidate;
    const entries = await fs.readdir(folder, { withFileTypes: true }).catch(() => []);
    const subfolders = entries.filter(entry => entry.isDirectory()).map(entry => entry.name).sort();
    for (const name of subfolders.reverse()) folders.push(path.join(folder, name));
  }
  return null;
}

async function findDocumentImage(source, filename, roots) {
  if (!source || source.includes('\0')) return null;
  const decoded = decodePath(source);
  const names = [...new Set([source, decoded])];
  for (const name of names) {
    const direct = path.resolve(path.dirname(filename), name);
    if ((await stat(direct))?.isFile()) return direct;
  }
  if (path.isAbsolute(source)) return null;
  const checked = new Map();
  for (const [root, recursive] of roots) {
    const previous = checked.get(root);
    if (previous || previous === false && !recursive) continue;
    checked.set(root, recursive);
    if (previous === undefined) for (const name of names) {
      const target = path.resolve(root, name);
      const relative = path.relative(root, target);
      if (relative !== '..' && !relative.startsWith('..' + path.sep) && !path.isAbsolute(relative)
          && (await stat(target))?.isFile()) return target;
    }
    if (recursive) for (const name of names) {
      const found = await recursiveImage(root, path.basename(name));
      if (found) return found;
    }
  }
  return null;
}

function decodePath(source) {
  try {
    const decoded = decodeURIComponent(source);
    return decoded.includes('\0') ? source : decoded;
  } catch { return source; }
}

module.exports = { environmentFromShell, pathContext, prefixWarning, findDocumentImage };
