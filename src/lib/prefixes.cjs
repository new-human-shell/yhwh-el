const fs = require('node:fs/promises');
const { realpathSync } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { root: checkout } = require('./paths.cjs');
const { changeShellFile } = require('./shell-file.cjs');
const disabled = '# yhwh-disabled-prefix ';

function rootPrefix(env) {
  const home = env.HOME || os.homedir();
  const sources = [
    env.YHWH_ROOT_BASHRC,
    path.join(home, 'root/etc/bashrc'),
    env.ROOT && path.join(env.ROOT, 'etc/bashrc'),
    path.resolve(checkout, '../../../etc/bashrc'),
    path.join(home, 'src/root/etc/bashrc'),
  ];
  for (const source of sources.filter(Boolean)) {
    try {
      const filename = realpathSync(source);
      const directory = path.resolve(filename, path.basename(filename) === 'root-init.sh' ? '../../..' : '../..');
      realpathSync(path.join(directory, 'lib/bash/prefix.sh'));
      return directory;
    } catch {}
  }
}

function valid(directory) {
  if (!path.isAbsolute(directory) || /[:\r\n\0]/.test(directory)) {
    throw new Error('Use an absolute directory path without colons or line breaks.');
  }
  return path.normalize(directory).replace(/\/$/, '') || '/';
}

function profile(env) {
  return path.resolve(env.PREFIX_FILE || path.join(env.HOME || os.homedir(), '.config/root/prefixes'));
}

function parseRows(source) {
  return source.split(/\r?\n/).flatMap(line => {
    if (line.startsWith(disabled)) return [{ directory: valid(line.slice(disabled.length)), enabled: false }];
    return line && !line.startsWith('#') ? [{ directory: valid(line), enabled: true }] : [];
  });
}

async function prefixRows(env = process.env) {
  const filename = profile(env);
  const source = await fs.readFile(filename, 'utf8').catch(error => { if (error.code !== 'ENOENT') throw error; return null; });
  const rows = source === null ? (await listPrefixes(env)).map(directory => ({ directory, enabled: true })) : parseRows(source);
  return { source, rows };
}

async function changePrefixRows(env, change) {
  const filename = profile(env);
  const current = await prefixRows(env);
  let rows;
  await changeShellFile(filename, source => {
    if ((source ?? null) !== current.source) throw new Error('The prefix profile changed. Reload it and try again.');
    rows = change(current);
    const comments = source?.split(/\r?\n/).filter(line => line.startsWith('#') && !line.startsWith(disabled)) || [];
    return [...comments, ...rows.map(row => (row.enabled ? '' : disabled) + valid(row.directory)), ''].join('\n');
  }, { createParent: true });
  return rows;
}

async function listPrefixes(env = process.env) {
  try {
    const text = await fs.readFile(profile(env), 'utf8');
    return [...new Set(parseRows(text).filter(row => row.enabled).map(row => row.directory))];
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    if (env.PREFIXES !== undefined) return [...new Set(env.PREFIXES.split(':').filter(Boolean).map(valid))];
    return [...new Set([
      rootPrefix(env),
      env.PREFIX || path.join(env.HOME || os.homedir(), '.global'),
    ].filter(Boolean).map(value => valid(path.resolve(value))))];
  }
}

async function setPrefix(directory, enabled, env = process.env) {
  const target = valid(path.resolve(directory));
  if (enabled) {
    for (const part of ['bin', 'lib', 'etc']) {
      if (!await fs.stat(path.join(target, part)).then(stat => stat.isDirectory(), () => false)) {
        throw new Error('Enable a civilized place with bin, lib, and etc directories.');
      }
    }
  }
  const rows = await changePrefixRows(env, ({ rows }) => {
    const existing = rows.find(row => row.directory === target);
    if (!existing && enabled) return [...rows, { directory: target, enabled: true }];
    return rows.map(row => row.directory === target ? { ...row, enabled } : row);
  });
  return rows.filter(row => row.enabled).map(row => row.directory);
}

module.exports = { listPrefixes, setPrefix, prefixRows, changePrefixRows };
