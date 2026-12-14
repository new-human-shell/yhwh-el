const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { gunzip } = require('node:zlib');
const { program } = require('../../lib/keys.cjs');

const pageName = /^(.+)\.([0-9nlo][\da-z]*)(?:\.(gz|xz|bz2|zst|lz|lzma|Z))?$/i;
const sectionDirectory = /^(man|cat)[0-9nlo][\da-z]*$/i;
const localeDirectory = /^[a-z]{2,3}(?:_[a-z]{2})?(?:\.[\w-]+)?(?:@[\w-]+)?$/i;
const limit = 1024 * 1024;
const readdir = directory => fs.readdir(directory, { withFileTypes: true }).catch(() => []);
const inside = (child, parent) => {
  const relative = path.relative(parent, child);
  return relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
};

function defaultRoots(env, cwd) {
  // This path is used on man implementations without manpath, and on hosts
  // that have documentation files but no formatter. Preserve colon placement.
  const candidates = (env.PATH || '').split(path.delimiter).filter(Boolean).flatMap(directory => {
    const prefix = path.dirname(path.resolve(cwd, directory));
    return [path.join(prefix, 'man'), path.join(prefix, 'share', 'man')];
  });
  return [...candidates, '/usr/local/share/man', '/usr/share/man'];
}

async function manualRoots({ env = process.env, cwd = process.cwd(), global = true } = {}) {
  let reported;
  for (const args of [['-q'], []]) {
    try {
      const result = await program('manpath', args, { cwd, env, timeout: 3000 });
      if (result.code === 0 && result.stdout.trim()) {
        reported = result.stdout.trimEnd().split(path.delimiter);
        break;
      }
    } catch (error) {
      if (error.code === 'ENOENT') break;
      throw error;
    }
  }
  if (!reported) {
    const defaults = defaultRoots(env, cwd);
    reported = (env.MANPATH ?? '').split(path.delimiter).flatMap(entry => entry || defaults);
  }
  const home = path.resolve(cwd, env.HOME || os.homedir());
  return [...new Set(reported.filter(Boolean).map(directory => path.resolve(cwd, directory)))].filter(directory => global || inside(directory, home));
}

function localeRank(name, env) {
  const locale = (env.LC_ALL || env.LC_MESSAGES || env.LANG || 'C').toLowerCase();
  const language = locale.split(/[_.@]/)[0];
  const base = locale.split(/[.@]/)[0];
  const candidate = name.toLowerCase();
  if (candidate === locale) return 0;
  if (candidate.split(/[.@]/)[0] === base) return 1;
  if (candidate.split(/[.@]/)[0] === language) return 2;
  return -1;
}

async function scanManualRoot(root, env) {
  const entries = await readdir(root);
  const locations = entries.filter(entry => (entry.isDirectory() || entry.isSymbolicLink()) && localeDirectory.test(entry.name))
    .map(entry => ({ directory: path.join(root, entry.name), rank: localeRank(entry.name, env) }))
    .filter(entry => entry.rank >= 0).sort((a, b) => a.rank - b.rank);
  const locales = await Promise.all(locations.map(async ({ directory }) => ({ directory, entries: await readdir(directory) })));
  return (await Promise.all([...locales, { directory: root, entries }].map(async ({ directory, entries: children }) => {
    const sections = children.filter(entry => (entry.isDirectory() || entry.isSymbolicLink()) && sectionDirectory.test(entry.name))
      .sort((a, b) => Number(a.name.startsWith('cat')) - Number(b.name.startsWith('cat')));
    return (await Promise.all(sections.map(async ({ name }) => {
      const section = path.join(directory, name);
      return (await readdir(section)).flatMap(entry => {
        if (!entry.isFile() && !entry.isSymbolicLink()) return [];
        const match = pageName.exec(entry.name);
        return match ? [{ name: match[1], section: match[2], file: path.join(section, entry.name), root,
          formatted: name.startsWith('cat') }] : [];
      });
    }))).flat();
  }))).flat();
}

async function manualCatalog(options = {}) {
  const env = options.env || process.env;
  const roots = await manualRoots(options);
  const pages = new Map();
  for (const page of (await Promise.all(roots.map(root => scanManualRoot(root, env)))).flat()) {
    const key = `${page.name}/${page.section}`;
    if (!pages.has(key)) pages.set(key, page);
  }
  return { roots, pages: [...pages.values()].sort((a, b) => a.name.localeCompare(b.name) || a.section.localeCompare(b.section)) };
}

async function readManual(page, { env = process.env, cwd = process.cwd(), roots } = {}) {
  const filename = page.file;
  const stat = await fs.stat(filename);
  if (!stat.isFile() || stat.size > limit) throw new Error('This manual exceeds the reader’s size limit.');
  const displayEnv = { ...env, MANOPT: '', MANPAGER: 'cat', PAGER: 'cat', MANWIDTH: '96', GROFF_NO_SGR: '1' };
  const plain = output => output.replace(/[^\n]\x08/g, '').trimEnd();
  if (!page.formatted) {
    try {
      // Let man resolve the selected page within its hierarchy first. In
      // particular this preserves .so aliases and the formatter's locale rules.
      const args = roots?.length ? ['-M', roots.join(path.delimiter), '--', page.name]
        : ['-M', page.root, '--', page.section, page.name];
      const result = await program('man', args, { cwd, env: displayEnv, timeout: 10000 });
      if (result.code === 0 && result.stdout.trim()) return plain(result.stdout);
      const local = await program('man', ['-l', '--', filename], { cwd: page.root, env: displayEnv, timeout: 10000 });
      if (local.code === 0 && local.stdout.trim()) return plain(local.stdout);
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
  }
  const bytes = await fs.readFile(filename);
  if (filename.endsWith('.gz')) return plain((await promisify(gunzip)(bytes, { maxOutputLength: limit })).toString('utf8'));
  if (/\.(?:xz|bz2|zst|lz|lzma|Z)$/.test(filename)) throw new Error('This compressed manual needs the system man formatter.');
  return plain(bytes.toString('utf8'));
}

module.exports = { manualCatalog, readManual };
