const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const managed = require('../../lib/managed-rc.cjs');
const { prefixRows } = require('../../lib/prefixes.cjs');

const paths = ['PATH', 'LD_LIBRARY_PATH', 'PYTHONPATH', 'MANPATH', 'CDPATH'];
const special = new Set(['PREFIXES', 'PREFIX', ...paths]);
const names = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const reserved = /^(?:HOME|PWD|OLDPWD|SHLVL|_|SHELLOPTS|BASHOPTS|BASH_ENV|ENV|YHWH_(?:TAB|TAB_ANCHOR|WINDOW|CWAT|EXTERNAL_TAB_ANCHOR|SHELL_LIB|NAVIGATION_FILE)|(?:__yhwh_|_YHWH_|_ROOT_ADDED_).*)$/;
const readOnly = name => !names.test(name) || reserved.test(name);
const split = value => value === undefined ? [] : value.split(path.delimiter);
const shellHome = env => env.HOME || os.homedir();

async function options({ cwd, env }) {
  const home = os.homedir();
  const legacy = await prefixRows({ ...env, HOME: home,
    PREFIX_FILE: env.PREFIX_FILE && path.resolve(cwd, env.PREFIX_FILE),
  });
  return { cwd, env, home, prefix: env.PREFIX && path.resolve(cwd, expandHome(env.PREFIX, env)), prefixRows: legacy.rows };
}

function expandHome(value, env) {
  return /^~(?:\/|$)/.test(value) ? shellHome(env) + value.slice(1) : value;
}

async function status(directory, name, env, cwd) {
  if (name === 'MANPATH' && directory === '') return '';
  try {
    const filename = path.resolve(cwd, expandHome(directory, env));
    const details = await fs.stat(filename);
    if (!details.isDirectory()) return 'This path points to a file.';
    await fs.access(filename, constants.R_OK | constants.X_OK | (name === 'PREFIX' ? constants.W_OK : 0));
    if (name === 'PATH' && details.mode & 0o002) return 'Anyone can write here.';
    return '';
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return 'Directory does not exist.';
    if (error.code === 'EACCES' || error.code === 'EPERM') return name === 'PREFIX' ? 'Needs write and search permissions.' : 'Needs read and search permissions.';
    return 'Directory could not be checked.';
  }
}

function directoryRows(name, env, snapshot) {
  const active = split(env[name]);
  const { disabled = [], order = [] } = snapshot.settings.paths[name] || {};
  const owners = snapshot.projected[name] || {};
  const rows = active.map(directory => ({ directory, enabled: true }));
  for (const directory of disabled) {
    if (active.includes(directory)) continue;
    const index = order.indexOf(directory);
    const next = index < 0 ? -1 : rows.findIndex(row => order.indexOf(row.directory) > index);
    rows.splice(next < 0 ? rows.length : next, 0, { directory, enabled: false });
  }
  return rows.map(row => Object.hasOwn(owners, row.directory)
    ? { ...row, prefix: owners[row.directory], projected: true } : row);
}

async function describe(context, snapshot, useLive = true) {
  const { cwd, live } = context;
  const env = live && useLive && snapshot.source !== null ? context.env : snapshot.env;
  const rows = {
    PREFIXES: snapshot.settings.prefixes ?? split(env.PREFIXES).filter(Boolean).map(directory => ({ directory, enabled: true })),
    ...Object.fromEntries(paths.map(name => [name, directoryRows(name, env, snapshot)])),
  };
  const prefix = env.PREFIX || snapshot.settings.prefix || path.join(shellHome(env), '.global');
  await Promise.all(Object.entries(rows).map(async ([name, entries]) => {
    rows[name] = await Promise.all(entries.map(async row => ({ ...row, warning: await status(row.directory, name, env, cwd) })));
  }));
  return {
    cwd, live, home: shellHome(env), rows, prefix, prefixWarning: await status(prefix, 'PREFIX', env, cwd),
    versions: { rc: snapshot.version }, source: snapshot.source, file: snapshot.file || snapshot.filename,
    variables: Object.entries(env).filter(([name, value]) => !special.has(name) && typeof value === 'string'
      && !/^(?:__yhwh_|_YHWH_|_ROOT_ADDED_)/.test(name))
      .sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => ({ name, value, editable: !readOnly(name) })),
  };
}

async function load(context) {
  return describe(context, await managed.load(await options(context)));
}

async function replay(context) {
  const snapshot = await managed.load(await options(context));
  return snapshot.source === null ? context.env : snapshot.env;
}

function validateDirectory(value, name) {
  const empty = paths.includes(name);
  if (typeof value !== 'string' || /[\0\r\n:]/.test(value) || Buffer.byteLength(value) > 16384 || (!value && !empty)) {
    throw new Error(empty ? 'Use one directory per row, without colons or line breaks.' : 'Enter a directory path without colons or line breaks.');
  }
}

async function resolveDirectory(value, name, { cwd, env }, expand) {
  validateDirectory(value, name);
  if (!value) return '';
  if (/^~(?:\/|$)/.test(value)) return path.resolve(expandHome(value, env));
  if (path.isAbsolute(value)) return name === 'PREFIXES' || name === 'PREFIX' ? path.resolve(value) : value;
  const literal = path.resolve(cwd, value);
  const entered = /[$`*?['"\\]|^~/.test(value) && !await fs.stat(literal).then(() => true, () => false)
    ? await expand(value) : value;
  return paths.includes(name) ? entered : path.resolve(cwd, entered);
}

function pathSettings(name, rows, snapshot, env) {
  const before = directoryRows(name, env, snapshot);
  const inherited = new Set([...split(snapshot.base[name]), ...Object.keys(snapshot.projected[name] || {})]);
  const oldOrder = snapshot.settings.paths[name]?.order || [];
  const present = new Set(rows.map(row => row.directory));
  const existing = before.map(row => row.directory);
  const baseline = [...existing.filter(directory => present.has(directory)), ...[...present].filter(directory => !existing.includes(directory))];
  const reordered = rows.some((row, index) => row.directory !== baseline[index]);
  return {
    added: [...present].filter(directory => !inherited.has(directory)),
    disabled: [...new Set([...rows.filter(row => !row.enabled).map(row => row.directory),
      ...existing.filter(directory => inherited.has(directory) && !present.has(directory))])],
    order: reordered ? [...present] : oldOrder.filter(directory => present.has(directory)),
  };
}

async function save(request, context, expand) {
  const { name, expected } = request || {};
  if (typeof name !== 'string' || readOnly(name)) throw new Error('Choose an editable environment variable.');
  const configuration = await options(context);
  const snapshot = await managed.load(configuration);
  if (expected !== snapshot.version) throw new Error('The startup file changed. Reload the environment and try again.');
  const settings = { ...snapshot.settings, prefix: snapshot.prefix,
    paths: { ...snapshot.settings.paths }, variables: { ...snapshot.settings.variables } };
  if (name === 'PREFIXES' || paths.includes(name)) {
    if (!Array.isArray(request.rows) || request.rows.length > 1000) throw new Error('Use up to 1,000 directories.');
    const rows = await Promise.all(request.rows.map(async row => {
      const directory = await resolveDirectory(row?.directory, name, context, expand);
      validateDirectory(directory, name);
      return { directory, enabled: row.enabled === true };
    }));
    if (name === 'PREFIXES') {
      if (new Set(rows.map(row => row.directory)).size !== rows.length) throw new Error('Each prefix directory can appear once.');
      settings.prefixes = rows;
    } else settings.paths[name] = pathSettings(name, rows, snapshot, context.live ? context.env : snapshot.env);
  } else if (name === 'PREFIX') {
    settings.prefix = await resolveDirectory(request.value, name, context, expand);
    validateDirectory(settings.prefix, name);
    if (!(await fs.stat(settings.prefix).catch(() => null))?.isDirectory()) throw new Error('Choose an existing installation directory.');
  } else {
    const { value } = request;
    if (value !== null && (typeof value !== 'string' || value.includes('\0') || Buffer.byteLength(value) > 32768)) {
      throw new Error('Use a text value up to 32 KiB.');
    }
    if (name === 'MANDIRS' && value && split(value).some(directory =>
      !directory || path.isAbsolute(directory) || path.normalize(directory).split('/')[0] === '..' || /[\r\n]/.test(directory))) {
      throw new Error('Use colon-separated manual paths relative to each prefix.');
    }
    settings.variables[name] = value;
  }
  const saved = await managed.write({ ...configuration, expected, settings });
  return describe(context, saved, false);
}

async function initialize(context) {
  const configuration = await options(context);
  const snapshot = await managed.load(configuration);
  if (!snapshot.managed || snapshot.link !== snapshot.alias || !snapshot.aliasInfo) {
    await managed.write({ ...configuration, expected: snapshot.version, settings: { ...snapshot.settings, prefix: snapshot.prefix } });
  }
}

async function editSource(context, edit) {
  const configuration = await options(context);
  const snapshot = await managed.load(configuration);
  const updated = await managed.write({ ...configuration, expected: snapshot.version,
    settings: { ...snapshot.settings, prefix: snapshot.prefix }, edit });
  return updated.filename;
}

module.exports = { initialize, load, replay, save, editSource };
