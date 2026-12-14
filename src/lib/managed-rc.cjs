const fs = require('node:fs/promises');
const { constants } = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { createHash } = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { root } = require('./paths.cjs');
const { readShellFile, changeShellFile } = require('./shell-file.cjs');
const { quote } = require('./shell.cjs');
const { rcParts, scopedBlock } = require('./user-rc.cjs');

const run = promisify(execFile);
const helper = path.join(root, 'lib/bash/managed-rc.sh');
const relativeFile = 'etc/rc';
const header = '# YHWH managed shell environment';
const begin = '# >>> YHWH environment >>>';
const end = '# <<< YHWH environment <<<';
const names = ['PATH', 'LD_LIBRARY_PATH', 'PYTHONPATH', 'MANPATH', 'CDPATH'];
const missing = error => { if (error.code !== 'ENOENT') throw error; return null; };
const stat = filename => fs.lstat(filename).catch(missing);

function locations(home, prefix = path.join(home, '.global')) {
  return {
    prefix,
    filename: path.join(home, '.rc'),
    file: path.join(prefix, relativeFile),
    alias: path.join(prefix, 'etc/.rc'),
    installedHelper: path.join(prefix, 'etc/yhwh-env.sh'),
  };
}

function defaults(home, prefix = path.join(home, '.global'), prefixRows = [], inherited = '') {
  const directories = ['/', '/usr', '/usr/local', ...['exec', 'personal', 'secret'].map(name => path.join(home, 'src', name))];
  const rows = new Map(directories.map(directory => [directory, { directory, enabled: true }]));
  for (const directory of inherited.split(':').filter(directory => path.isAbsolute(directory))) {
    rows.set(directory, { directory, enabled: true });
  }
  for (const row of prefixRows) rows.set(row.directory, row);
  return { prefix, prefixes: [...rows.values()], paths: {}, variables: {} };
}

function shellPath(directory, home) {
  if (directory === home) return '"$HOME"';
  if (directory.startsWith(home + '/')) return '"$HOME' + directory.slice(home.length).replace(/["$`\\]/g, '\\$&') + '"';
  return quote(directory);
}

function block(source) {
  const lines = (source ?? '').split('\n');
  const first = lines.indexOf(begin), last = lines.indexOf(end);
  if (first === -1 && last === -1) return { lines, first, last };
  if (first === -1 || last <= first || lines.lastIndexOf(begin) !== first || lines.lastIndexOf(end) !== last) {
    throw new Error('The managed environment in ~/.rc has mismatched markers.');
  }
  return { lines, first, last };
}

const bootstrap = [
  'if [[ ! ${__yhwh_rc_inspecting-} ]]; then',
  '    __yhwh_rc_file=${BASH_SOURCE[0]}',
  '    case $__yhwh_rc_file in */*) ;; *) __yhwh_rc_file=./$__yhwh_rc_file ;; esac',
  '    while [[ -L $__yhwh_rc_file ]]; do',
  '        if command -v readlink >/dev/null; then',
  '            __yhwh_rc_link=$(command readlink "$__yhwh_rc_file") || return',
  '        else',
  '            __yhwh_rc_link=$(/run/current-system/sw/bin/readlink "$__yhwh_rc_file") || return',
  '        fi',
  '        case $__yhwh_rc_link in',
  '            /*) __yhwh_rc_file=$__yhwh_rc_link ;;',
  '            *) __yhwh_rc_file=${__yhwh_rc_file%/*}/$__yhwh_rc_link ;;',
  '        esac',
  '    done',
  '    source "${__yhwh_rc_file%/*}/yhwh-env.sh" || return',
  '    unset __yhwh_rc_file __yhwh_rc_link',
  'fi',
];

function legacyEnvironment(source, settings) {
  if (source === null) return null;
  const { shell, scoped } = rcParts(source);
  if (!shell && scoped === source) return scopedBlock(source);
  const lines = source.split(/\r?\n/);
  const first = lines.indexOf('# BEGIN YHWH environment');
  const last = lines.indexOf('# END YHWH environment');
  if (first !== -1 || last !== -1) {
    if (first < 0 || last <= first) throw new Error('The old environment in ~/.rc has mismatched markers.');
    if (settings) {
      for (const line of lines.slice(first + 1, last)) {
        if (!line.startsWith('# yhwh-env ')) continue;
        const [name, value] = JSON.parse(line.slice('# yhwh-env '.length));
        if (name === 'PREFIX' && typeof value === 'string' && path.isAbsolute(value)) {
          settings.prefix = value;
        } else if (name === 'PATH' && Array.isArray(value?.rows)) {
          const enabled = value.rows.filter(row => row.enabled).map(row => row.directory);
          settings.paths.PATH = { added: enabled, order: enabled, disabled: value.rows.filter(row => !row.enabled).map(row => row.directory) };
        } else if (/^[A-Za-z_][A-Za-z0-9_]*$/.test(name) && (typeof value === 'string' || value === null)) {
          settings.variables[name] = value;
        }
      }
    }
    lines.splice(first, last - first + 1);
  }
  return lines.filter(line => !/^\[ ! -r .* # yhwh-shell-setup$/.test(line)).join(source.includes('\r\n') ? '\r\n' : '\n');
}

function render(settings, home, source = null) {
  const { lines, first, last } = block(source);
  const directory = value => shellPath(value, home);
  const variables = Object.entries(settings.variables).sort(([a], [b]) => a.localeCompare(b));
  const generated = [begin, ...bootstrap, '', '__yhwh_rc_begin', 'unset PREFIXES',
    ...settings.prefixes.map(row => `${row.enabled ? 'add_to_prefixes' : 'disable_prefix'} ${directory(row.directory)}`),
    'export PREFIXES="${PREFIXES-}"', '', `export PREFIX=${directory(settings.prefix)}`,
    'export MANDIRS="${MANDIRS-etc/man:share/man}"',
    ...variables.map(([name, value]) => value === null ? `unset ${name}` : `export ${name}=${quote(value)}`),
    ...(variables.length ? [`yhwh_remember_exports ${variables.map(([name]) => name).join(' ')}`] : []),
    '', 'yhwh_project_prefixes'];
  for (const name of names) {
    const overrides = settings.paths[name];
    if (!overrides) continue;
    const { added, disabled, order } = overrides;
    if (!added.length && !disabled.length && !order.length) continue;
    generated.push('',
      ...added.map(value => `${name === 'PATH' ? 'add_to_path' : `add_to_directory ${name}`} ${directory(value)}`),
      ...disabled.map(value => `disable_path_entry ${name} ${directory(value)}`));
    if (order.length) generated.push(`order_path_entries ${name} ${order.map(directory).join(' ')}`);
  }
  generated.push('', '__yhwh_rc_end', end);
  if (first >= 0) lines.splice(first, last - first + 1, ...generated);
  else {
    if (lines.at(-1) === '') lines.pop();
    if (lines.length) lines.push('');
    lines.push(...generated, '');
  }
  if (lines[0] !== header) lines.unshift(header, '');
  return lines.join('\n') + (lines.at(-1) ? '\n' : '');
}

async function inspect(home, prefix) {
  let local = locations(home, prefix);
  const homeInfo = await stat(local.filename);
  let link;
  if (homeInfo?.isSymbolicLink()) {
    link = path.resolve(home, await fs.readlink(local.filename));
    if (path.basename(path.dirname(link)) !== 'etc' || !['rc', '.rc'].includes(path.basename(link))) {
      throw new Error(`${local.filename} already links to another shell file.`);
    }
    local = locations(home, path.dirname(path.dirname(link)));
  } else if (homeInfo && !homeInfo.isFile()) {
    throw new Error(`${local.filename} must be a regular configuration file.`);
  }
  const canonical = await stat(local.file);
  if (canonical && !canonical.isFile()) throw new Error(`${local.file} must be a regular configuration file.`);
  const canonicalSource = await readShellFile(local.file);
  // An inherited PREFIX may belong to a different HOME. A new home needs
  // its own startup file before it can attach to a configured installation.
  if (!homeInfo && local.prefix !== locations(home).prefix && canonicalSource?.startsWith(`${header}\n`)) return inspect(home);
  const homeSource = homeInfo ? await readShellFile(local.filename) : null;
  const aliasInfo = await stat(local.alias);
  if (aliasInfo && (!aliasInfo.isSymbolicLink() || path.resolve(path.dirname(local.alias), await fs.readlink(local.alias)) !== local.file)) {
    throw new Error(`${local.alias} already contains a shell configuration.`);
  }
  if (homeSource !== null && canonicalSource !== null && homeSource !== canonicalSource) {
    throw new Error(`Both ${local.filename} and ${local.file} contain different shell configurations.`);
  }
  const source = homeSource ?? canonicalSource;
  const managed = block(source).first >= 0;
  const version = createHash('sha256').update(JSON.stringify([local.file, source])).digest('hex');
  return { ...local, homeInfo, aliasInfo, link, source, canonicalSource, managed, version };
}

async function bashExecutable() {
  for (const directory of (process.env.PATH || '').split(path.delimiter)) {
    const filename = path.resolve(directory, 'bash');
    if (await fs.access(filename, constants.X_OK).then(() => true, () => false)) return filename;
  }
  throw new Error('YHWH needs Bash to read ~/.rc.');
}

async function readEnvironment(filename, { home, cwd = home, env = {} }) {
  const bash = await bashExecutable();
  const input = { HOME: home, ...env };
  for (const name of ['BASH_ENV', 'ENV', 'SHELLOPTS', 'BASHOPTS']) delete input[name];
  const runner = 'source "$1" || exit; __yhwh_rc_inspecting=1; source "$2" >&2 || exit; [[ ${__yhwh_managed_rc_loaded-} ]] || exit 1; __yhwh_rc_report';
  const output = await new Promise((resolve, reject) => {
    const child = spawn(bash, ['--noprofile', '--norc', '-c', runner, 'yhwh-rc', helper, filename], { cwd, env: input });
    const chunks = [], errors = [];
    let length = 0;
    const timer = setTimeout(() => child.kill('SIGKILL'), 10000);
    child.stdout.on('data', chunk => {
      length += chunk.length;
      if (length > 8 * 1024 * 1024) child.kill('SIGKILL');
      else chunks.push(chunk);
    });
    child.stderr.on('data', chunk => { if (errors.length < 8) errors.push(chunk); });
    child.on('error', reject);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      if (code === 0) resolve(Buffer.concat(chunks).toString('utf8'));
      else reject(new Error(`Bash could not load ~/.rc${signal ? ` (${signal})` : ''}. ${Buffer.concat(errors).toString('utf8').trim()}`.trim()));
    });
    child.stdin.end();
  });
  const fields = output.split('\0');
  const shell = Object.create(null), base = Object.create(null), projected = Object.create(null);
  const settings = { prefix: '', prefixes: [], paths: {}, variables: Object.create(null) };
  for (let index = 0; index < fields.length - 1; index += 3) {
    const [type, key, value] = fields.slice(index, index + 3);
    if (type === 'env') shell[key] = value;
    else if (type === 'base') base[key] = value;
    else if (type === 'prefix') settings.prefixes.push({ directory: value, enabled: key === 'on' });
    else if (type === 'export' || type === 'unset') settings.variables[key] = type === 'export' ? value : null;
    else if (type === 'projected') {
      const separator = key.indexOf(':');
      const name = key.slice(0, separator), directory = key.slice(separator + 1);
      projected[name] ??= Object.create(null);
      projected[name][directory] = value;
    } else if (type === 'add' || type === 'disable' || type === 'order') {
      const overrides = settings.paths[key] ??= { added: [], disabled: [], order: [] };
      overrides[{ add: 'added', disable: 'disabled', order: 'order' }[type]].push(value);
    }
  }
  settings.prefix = shell.PREFIX;
  return { settings, env: shell, base, projected };
}

async function evaluate(source, options) {
  const staging = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-env-'));
  try {
    const filename = path.join(staging, 'rc');
    await fs.writeFile(filename, source, { mode: 0o600 });
    return await readEnvironment(filename, options);
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}

async function load(options) {
  const current = await inspect(options.home, options.prefix);
  if (current.managed) {
    const filename = current.homeInfo ? current.filename : current.file;
    return { ...current, ...await readEnvironment(filename, options) };
  }
  const settings = defaults(options.home, current.prefix, options.prefixRows, options.env?.PREFIXES);
  const source = render(settings, options.home, legacyEnvironment(current.source, settings));
  return { ...current, ...await evaluate(source, options) };
}

async function openRepository(prefix) {
  // Ignore the caller's Git worktree overrides and use the installation's own repository.
  const env = Object.fromEntries(Object.entries(process.env).filter(([name]) =>
    !/^GIT_(?:DIR|WORK_TREE|INDEX_FILE|COMMON_DIR|OBJECT_DIRECTORY|ALTERNATE_OBJECT_DIRECTORIES|PREFIX)$/.test(name)));
  const git = (...args) => run('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'commit.gpgSign=false', '-C', prefix, ...args], { env });
  if (!await stat(path.join(prefix, '.git'))) await git('init');
  const { stdout } = await git('rev-parse', '--show-toplevel');
  if (await fs.realpath(stdout.trimEnd()) !== await fs.realpath(prefix)) throw new Error(`${prefix} needs its own Git repository.`);
  for (const role of ['AUTHOR', 'COMMITTER']) {
    if (!await git('var', `GIT_${role}_IDENT`).then(() => true, () => false)) {
      env[`GIT_${role}_NAME`] ??= 'YHWH';
      env[`GIT_${role}_EMAIL`] ??= 'yhwh@localhost';
    }
  }
  return git;
}

async function installLinks(target, existing) {
  const directory = path.dirname(target.file);
  if (!await stat(target.alias)) await fs.symlink('rc', target.alias);
  if (existing.link === target.alias) return;
  const staging = await fs.mkdtemp(path.join(path.dirname(target.filename), '.yhwh-rc-'));
  try {
    const replacement = path.join(staging, 'rc');
    await fs.symlink(target.alias, replacement);
    const actual = await stat(target.filename);
    if (actual?.ino !== existing.homeInfo?.ino || actual?.dev !== existing.homeInfo?.dev || actual?.ctimeMs !== existing.homeInfo?.ctimeMs) {
      throw new Error(`${target.filename} changed. Reload the Environment view and try again.`);
    }
    if (actual) await fs.rename(replacement, target.filename);
    else await fs.symlink(target.alias, target.filename);
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
  // The helper's link and the public link now point at the same regular file.
  if (await fs.realpath(target.filename) !== await fs.realpath(path.join(directory, 'rc'))) {
    throw new Error(`Could not point ${target.filename} at ${target.file}.`);
  }
}

async function commitSource(git, target, source, previous) {
  const { stdout: staged } = await git('ls-files', '--stage', '--', relativeFile);
  const entry = /^(\d{6}) ([a-f0-9]+) 0\tetc\/rc\n$/.exec(staged);
  if (staged && !entry) throw new Error(`Resolve the Git conflict in ${target.file} first.`);
  await changeShellFile(target.file, current => {
    if ((current ?? null) !== previous) throw new Error(`${target.file} changed. Reload it and try again.`);
    return source;
  });
  try {
    await git('add', '-f', '--', relativeFile);
    const changed = await git('diff', '--cached', '--name-only', '--', relativeFile);
    if (changed.stdout) await git('commit', '--only', '-m', relativeFile, '--', relativeFile);
  } catch (error) {
    if (entry) await git('update-index', '--add', '--cacheinfo', `${entry[1]},${entry[2]},${relativeFile}`);
    else await git('rm', '--cached', '--ignore-unmatch', '-f', '--', relativeFile);
    if (await readShellFile(target.file) === source) {
      if (previous === null) await fs.unlink(target.file);
      else await changeShellFile(target.file, current => current === source ? previous : current);
    }
    throw error;
  }
}

async function write(options) {
  const { home, expected, settings } = options;
  const guard = await fs.open(path.join(home, '.yhwh-env-lock'), 'wx', 0o600).catch(error => {
    if (error.code === 'EEXIST') throw new Error('The shell environment is already being saved. Try again.');
    throw error;
  });
  try {
    const existing = await inspect(home, options.prefix);
    if (expected !== existing.version) throw new Error('The shell environment changed. Reload it and try again.');
    const target = locations(home, settings.prefix);
    if (!path.isAbsolute(target.prefix)) throw new Error('Choose an absolute installation prefix.');
    if (target.file !== existing.file && (await stat(target.file) || await stat(target.alias))) {
      throw new Error(`${target.prefix} already contains a shell configuration.`);
    }
    const previous = existing.managed ? existing.source : legacyEnvironment(existing.source);
    const source = render(settings, home, options.edit ? options.edit(previous || '') : previous);
    const evaluated = await evaluate(source, options);
    await fs.mkdir(target.prefix, { recursive: true, mode: 0o700 });
    const git = await openRepository(target.prefix);
    const support = await fs.readFile(helper, 'utf8');
    if ((await stat(target.installedHelper))?.isSymbolicLink()) throw new Error(`${target.installedHelper} must be a regular shell file.`);
    await changeShellFile(target.installedHelper, previous => {
      if (previous && !previous.startsWith('# Shell operations used by the readable environment file generated by YHWH.')) {
        throw new Error(`${target.installedHelper} already contains a shell file.`);
      }
      return support;
    }, { initial: () => '', createParent: true });
    await commitSource(git, target, source, target.file === existing.file ? existing.canonicalSource : null);
    await installLinks(target, existing);
    return { ...await inspect(home, target.prefix), ...evaluated };
  } finally {
    await guard.close();
    await fs.unlink(path.join(home, '.yhwh-env-lock'));
  }
}

module.exports = { defaults, helper, header, load, locations, write };
