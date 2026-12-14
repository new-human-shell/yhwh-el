const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { readUserRc, changeUserRc } = require('../../lib/user-rc.cjs');
const { prefixRows, changePrefixRows } = require('../../lib/prefixes.cjs');
const { quote, quoteFish } = require('../../lib/shell.cjs');

const start = '# BEGIN YHWH environment';
const end = '# END YHWH environment';
const metadata = '# yhwh-env ';
const names = /^[a-zA-Z_][a-zA-Z0-9_]*$/;
const reserved = /^(?:PWD|OLDPWD|SHLVL|_|SHELLOPTS|BASHOPTS|YHWH_(?:TAB|TAB_ANCHOR|WINDOW|CWAT|EXTERNAL_TAB_ANCHOR|SHELL_LIB|NAVIGATION_FILE)|__yhwh_.*)$/;
const special = ['PREFIXES', 'PREFIX', 'PATH'];
const version = value => createHash('sha256').update(JSON.stringify(value ?? null)).digest('hex');
const home = env => env.HOME || os.homedir();
const readOnly = name => !names.test(name) || reserved.test(name);
const has = (object, name) => Object.hasOwn(object, name);

function readBlock(source = '') {
  const lines = source.split(/\r?\n/);
  const first = lines.indexOf(start), last = lines.indexOf(end);
  if (first === -1 && last === -1) return { lines, first, last, settings: {} };
  if (first === -1 || last < first || lines.lastIndexOf(start) !== first || lines.lastIndexOf(end) !== last) {
    throw new Error('The environment block in ~/.rc has mismatched markers.');
  }
  const settings = Object.fromEntries(lines.slice(first + 1, last).filter(line => line.startsWith(metadata))
    .map(line => JSON.parse(line.slice(metadata.length))));
  return { lines, first, last, settings };
}

function startupValue(value) {
  return quote(value).replaceAll('\n', '\'"\n"\'');
}

function command(name, value, shell) {
  if (shell === 'fish') return value === null ? `set -eg ${name}` : `set -gx ${name} ${quoteFish(value)}`;
  if (shell === 'powershell' || shell === 'pwsh') return value === null
    ? `Remove-Item Env:${name} -ErrorAction SilentlyContinue` : `$env:${name} = '${value.replaceAll("'", "''")}'`;
  return value === null ? `unset ${name}` : `export ${name}=${startupValue(value)}`;
}

function listValue(rows) {
  return rows.filter(row => row.enabled).map(row => row.directory).join(path.delimiter);
}

function pathValue(value) {
  return value === undefined ? [] : value.split(path.delimiter).map(directory => ({ directory, enabled: true }));
}

function effectivePath(setting, prefixes) {
  const enabled = prefixes.filter(row => row.enabled).map(row => row.directory);
  const inactive = new Set(setting.prefixes.filter(directory => !enabled.includes(directory)).flatMap(projections.PATH));
  const represented = new Set(setting.rows.map(row => row.directory));
  const discovered = enabled.filter(directory => !setting.prefixes.includes(directory)).flatMap(projections.PATH);
  return [
    ...setting.rows.map(row => ({ ...row, inactive: row.enabled && inactive.has(row.directory) })),
    ...discovered.filter(directory => !represented.has(directory)).map(directory => ({ directory, enabled: true })),
  ];
}

async function readConfig() {
  return readBlock(await readUserRc() || '').settings;
}

function expandLiteral(input, env, cwd) {
  const directory = /^~(?:[\\/]|$)/.test(input) ? home(env) + input.slice(1) : input;
  return path.resolve(cwd, directory);
}

async function status(directory, name, env, cwd) {
  const filename = expandLiteral(directory, env, cwd);
  try {
    const details = await fs.stat(filename);
    if (!details.isDirectory()) return 'This path points to a file.';
    await fs.access(filename, constants.R_OK | (process.platform === 'win32' ? 0 : constants.X_OK));
    if (name === 'PREFIX') await fs.access(filename, constants.W_OK);
    if (name === 'PATH' && process.platform !== 'win32' && details.mode & 0o002) return 'Anyone can write here.';
    return '';
  } catch (error) {
    if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return 'Directory does not exist.';
    if (error.code === 'EACCES' || error.code === 'EPERM') return name === 'PREFIX' ? 'Needs write and search permissions.' : 'Needs read and search permissions.';
    return 'Directory could not be checked.';
  }
}

async function load({ cwd, env, live }, prefixEnvironment) {
  const [settings, prefixes] = await Promise.all([readConfig(), prefixRows(prefixEnvironment)]);
  const rows = {
    PREFIXES: prefixes.rows,
    PATH: settings.PATH ? effectivePath(settings.PATH, prefixes.rows) : pathValue(env.PATH),
  };
  const prefix = settings.PREFIX ?? env.PREFIX ?? path.join(home(env), '.global');
  const values = { ...env };
  for (const [name, value] of Object.entries(settings)) {
    if (value === null) delete values[name];
    else values[name] = value;
  }
  await Promise.all(Object.entries(rows).map(async ([name, entries]) => {
    rows[name] = await Promise.all(entries.map(async row => ({
      ...row, warning: row.inactive ? 'Inactive while its prefix is disabled.' : await status(row.directory, name, env, cwd),
    })));
  }));
  return {
    cwd, live, rows, prefix, prefixWarning: await status(prefix, 'PREFIX', env, cwd),
    versions: { rc: version(settings), prefixes: version(prefixes.source) },
    variables: Object.entries(values).filter(([name, value]) => !special.includes(name) && typeof value === 'string' && !name.startsWith('__yhwh_'))
      .sort(([a], [b]) => a.localeCompare(b)).map(([name, value]) => ({ name, value, editable: !readOnly(name) })),
  };
}

function validateDirectory(value, name) {
  if (typeof value !== 'string' || /[\0\r\n]/.test(value) || (name !== 'PREFIX' && value.includes(path.delimiter))
      || Buffer.byteLength(value) > 16384 || (!value && name !== 'PATH')) {
    throw new Error(name === 'PATH' ? 'Use one directory per row, without colons or line breaks.' : 'Enter a directory path.');
  }
}

async function resolveDirectory(value, name, { cwd, env }, expand) {
  validateDirectory(value, name);
  if (!value || path.isAbsolute(value)) return value;
  const literal = expandLiteral(value, env, cwd);
  if (/^~(?:[\\/]|$)/.test(value) || await fs.stat(literal).then(() => true, () => false)) {
    return name === 'PATH' && !value.startsWith('~') ? value : literal;
  }
  return /[$`*?['"\\]|^~/.test(value) ? expand(value) : name === 'PATH' ? value : literal;
}

async function save(request, context, prefixEnvironment, expand) {
  const { name, expected } = request || {};
  if (typeof name !== 'string' || readOnly(name)) throw new Error('Choose an editable environment variable.');
  let setting;
  if (name === 'PATH' || name === 'PREFIXES') {
    if (!Array.isArray(request.rows) || request.rows.length > 1000) throw new Error('Use up to 1,000 directories.');
    setting = await Promise.all(request.rows.map(async row => {
      let directory = await resolveDirectory(row?.directory, name, context, expand);
      validateDirectory(directory, name);
      if (name === 'PREFIXES') {
        if (!path.isAbsolute(directory)) throw new Error('Use absolute prefix directories.');
        directory = path.resolve(directory);
      }
      return { directory, enabled: row.enabled === true };
    }));
    if (name === 'PATH') setting = { rows: setting, prefixes: (await prefixRows(prefixEnvironment)).rows.filter(row => row.enabled).map(row => row.directory) };
  } else if (name === 'PREFIX') {
    setting = await resolveDirectory(request.value, name, context, expand);
    validateDirectory(setting, name);
  } else {
    setting = request.value;
    if (setting !== null && (typeof setting !== 'string' || setting.includes('\0') || Buffer.byteLength(setting) > 32768)) {
      throw new Error('Use a text value up to 32 KiB.');
    }
  }
  if (name === 'PREFIXES') {
    const directories = new Set(setting.map(row => row.directory));
    if (directories.size !== setting.length) throw new Error('Each prefix directory can appear once.');
    await changePrefixRows(prefixEnvironment, ({ source }) => {
      if (version(source) !== expected) throw new Error('The prefix profile changed. Reload it and try again.');
      return setting;
    });
    return { name, setting };
  }
  await changeUserRc(source => {
    const { lines, first, last, settings } = readBlock(source);
    if (version(settings) !== expected) throw new Error('The saved environment changed. Reload it and try again.');
    const saved = Object.fromEntries([...Object.entries(settings).filter(([key]) => key !== name), [name, setting]]
      .sort(([one], [two]) => one.localeCompare(two)));
    const block = [start, ...Object.entries(saved).flatMap(([key, value]) =>
      [metadata + JSON.stringify([key, value]), command(key, key === 'PATH' ? listValue(value.rows) : value)]), end];
    if (first >= 0) lines.splice(first, last - first + 1, ...block);
    else lines.splice(lines.at(-1) === '' ? lines.length - 1 : lines.length, 0, ...block);
    return lines.join('\n') + (lines.at(-1) ? '\n' : '');
  });
  return { name, setting };
}

const projections = {
  PATH: directory => [path.join(directory, 'bin'), path.join(directory, 'lib/bash')],
  BINPATH: directory => [path.join(directory, 'bin')],
  LIBPATH: directory => [path.join(directory, 'lib')],
  LD_LIBRARY_PATH: directory => [path.join(directory, 'lib')],
  ETCPATH: directory => [path.join(directory, 'etc')],
  MANPATH: directory => [path.join(directory, 'etc/man')],
  PYTHONPATH: async directory => {
    const library = path.join(directory, 'lib');
    const names = await fs.readdir(library).catch(() => []);
    return (await Promise.all(names.filter(name => /^python[^:\r\n]*$/.test(name)).sort().map(async name => {
      const filename = path.join(library, name);
      return await fs.stat(filename).then(stat => stat.isDirectory() ? filename : null, () => null);
    }))).filter(Boolean);
  },
};

async function project(env, rows, pathSetting) {
  const enabled = rows.filter(row => row.enabled).map(row => row.directory);
  const projected = { ...env, PREFIXES: enabled.join(path.delimiter) };
  for (const [name, directories] of Object.entries(projections)) {
    const owned = `_ROOT_ADDED_${name}`;
    const previous = new Set(env[owned]?.split(path.delimiter) || []);
    const additions = (await Promise.all(enabled.map(directories))).flat();
    const trailingDefault = name === 'MANPATH' && (env[name] === undefined || env[name].endsWith(path.delimiter));
    let values = (env[name]?.split(path.delimiter) || []).filter(value => !previous.has(value));
    if (trailingDefault && values.at(-1) === '') values.pop();
    if (name === 'PATH' && pathSetting) {
      values = effectivePath(pathSetting, rows).filter(row => row.enabled && !row.inactive).map(row => row.directory);
    }
    const added = name === 'PATH' && pathSetting ? [] : [...new Set(additions)].filter(value => !values.includes(value));
    values.push(...added);
    if (trailingDefault && values.length) values.push('');
    projected[name] = values.length || (name === 'PATH' && pathSetting) ? values.join(path.delimiter) : undefined;
    projected[owned] = added.length ? added.join(path.delimiter) : undefined;
  }
  return projected;
}

module.exports = { command, listValue, load, project, readConfig, save, status };
