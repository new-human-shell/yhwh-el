const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { isImported } = require('../../lib/universes.cjs');
const { userPrefix } = require('../../lib/user-prefix.cjs');
const { userDirectory, userRc, legacyShellRc, readUserRc, ensureUserRc, changeUserRc, rcParts, scopedBlock } = require('../../lib/user-rc.cjs');

const defaults = require('../../../etc/default/defaults.json');
const within = (target, scope) => { const relative = path.relative(scope, target); return !relative || (!relative.startsWith(`..${path.sep}`) && relative !== '..' && !path.isAbsolute(relative)); };

function ancestors(target) {
  const result = [];
  for (let directory = target;; directory = path.dirname(directory)) {
    result.unshift(directory);
    if (directory === path.dirname(directory)) return result;
  }
}

function settingsFile(prefix, scope, name = 'rc') {
  scope = path.resolve(scope);
  const root = path.parse(scope).root;
  const parts = scope.slice(root.length).split(path.sep).filter(Boolean);
  if (process.platform === 'win32') parts.unshift(encodeURIComponent(root));
  return path.join(prefix, 'etc/settings.d', ...parts.map(part => '@' + part), name);
}

function sections(text) {
  const result = [];
  for (const [i, line] of text.split(/\r?\n/).entries()) {
    if (!line.trim() || line.trimStart().startsWith('#')) continue;
    if (!/^\s/.test(line)) result.push({ scope: line.trim(), lines: [], line: i + 1 });
    else {
      if (!result.length) throw new Error(`Line ${i + 1}: shell statements need a path above them.`);
      result.at(-1).lines.push(line.replace(/^(?:\t| {1,4})/, ''));
    }
  }
  return result;
}

// Bash owns shell syntax, expansion, and command substitution. FD 3 keeps
// config output (including arbitrary commands) separate from returned values.
function shell(code, { cwd, env }) {
  return new Promise((resolve, reject) => {
    const { BASH_ENV, ...environment } = env;
    const child = spawn(process.env.YHWH_BASH || 'bash', ['--noprofile', '--norc', '-c', code], {
      cwd, env: environment, stdio: ['ignore', 'pipe', 'pipe', 'pipe'], windowsHide: true,
    });
    let data = '', errors = '', bytes = 0, settled = false;
    const finish = (error, value) => { if (settled) return; settled = true; clearTimeout(timer); error ? reject(error) : resolve(value); };
    const timer = setTimeout(() => { child.kill(); finish(new Error('Config shell exceeded 5 seconds.')); }, 5000);
    child.stdio[3].on('data', chunk => { bytes += chunk.length; if (bytes > 1024 * 1024) { child.kill(); finish(new Error('Config output exceeds 1 MiB.')); } else data += chunk; });
    child.stdout.on('data', () => {});
    child.stderr.on('data', chunk => { if (errors.length < 8000) errors += chunk; });
    child.on('error', error => finish(error));
    child.on('close', code => finish(code ? new Error(errors.trim() || `Config shell exited ${code}.`) : null, data));
  });
}

async function readableRc(filename) {
  try {
    const stat = await fs.stat(filename);
    const uid = process.getuid?.();
    if (!stat.isFile()) return false;
    // Treat rc files as executable shell startup files. Root does not execute
    // another user's configuration; writable-by-everyone files are skipped.
    if (uid !== undefined && ((stat.uid !== uid && stat.uid !== 0) || (stat.mode & 0o022)))
      throw new Error('Shell config must be owned by you or root and not writable by group/others.');
    return true;
  } catch (error) { if (error.code === 'ENOENT' || error.code === 'ENOTDIR') return false; throw error; }
}

async function configLocations(target, { system = process.env.YHWH_SYSTEM_CONFIG || '/etc/yhwh', user = userDirectory(), globalOnly = false,
  home = os.homedir(), env = process.env } = {}) {
  env = { ...process.env, ...env };
  const locations = [{ directory: system, base: system }, { directory: user, base: user }];
  const legacy = path.join(home, '.yhwh');
  if (!env.YHWH_USER_PREFIX && !locations.some(({ directory }) => path.resolve(directory) === legacy))
    locations.push({ directory: legacy, base: legacy });
  const prefix = userPrefix(env, home);
  if (!locations.some(({ directory }) => path.resolve(directory) === prefix)) locations.push({ directory: prefix, base: prefix });
  if (globalOnly) return locations;
  const physical = await fs.realpath(target).catch(() => target);
  const foreignPrefixes = new Set();
  // A guest's shell profiles should only be evaluated inside the guest.
  if (physical !== target) {
    for (let directory = physical; directory !== path.dirname(directory); directory = path.dirname(directory)) {
      if (await isImported(directory)) foreignPrefixes.add(directory);
    }
  }
  for (const directory of ancestors(target)) {
    const real = foreignPrefixes.size && await fs.realpath(directory).catch(() => directory);
    if (foreignPrefixes.has(real) || await isImported(directory)) break;
    const local = path.join(directory, '.yhwh');
    if (local !== prefix && local !== path.resolve(user)) locations.push({ directory: local, base: directory });
  }
  return locations;
}

async function scopedSettings(filename, directory, name, target, base, env, files, warnings, inline) {
  const matching = [];
  try {
    if (inline !== undefined || filename && await readableRc(filename)) {
      files.push(filename);
      const entries = sections(inline ?? await fs.readFile(filename, 'utf8'));
      const code = 'set -e\n' + entries.map(entry => `__yhwh_scope="${entry.scope}"\nprintf '%s\\0' "$__yhwh_scope" >&3`).join('\n');
      const expanded = (await shell(code, { cwd: base, env })).split('\0');
      matching.push(...entries.map((entry, i) => ({ ...entry, scope: path.resolve(base, expanded[i]) }))
        .filter(entry => within(target, entry.scope)));
    }
  } catch (error) { warnings.push(`${filename}: ${error.message}`); }
  const hasSettings = directory && await fs.stat(path.join(directory, 'etc/settings.d')).then(stat => stat.isDirectory(), () => false);
  for (const scope of hasSettings ? ancestors(target) : []) {
    const source = settingsFile(directory, scope, name);
    try {
      if (!(await readableRc(source))) continue;
      files.push(source);
      matching.push({ scope, source, lines: (await fs.readFile(source, 'utf8')).split(/\r?\n/) });
    } catch (error) { warnings.push(`${source}: ${error.message}`); }
  }
  return matching.sort((a, b) => a.scope.length - b.scope.length);
}

async function resolveConfig(target, options = {}) {
  target = path.resolve(target);
  const values = { ...defaults }, origins = {}, files = [], warnings = [];
  if (options.terminalFontSize) values.terminal_font_size = options.terminalFontSize;
  const launchEnvironment = { ...process.env, ...options.env };
  let environment = launchEnvironment;
  let keyArray;
  const parseEnvironment = output => Object.fromEntries(output.split('\0').filter(Boolean).map(item => {
    const i = item.indexOf('='); return [item.slice(0, i), item.slice(i + 1)];
  }));
  async function evaluate(code, shellOptions) {
    const lines = [];
    if (keyArray) {
      const saved = keyArray.map(([index, value]) => `[${index}]=${quote(value)}`).join(' ');
      lines.push(`declare -a yhwh_keys=(${saved})`);
    }
    lines.push(code, 'command -p env -0 >&3',
      "builtin printf '\\0' >&3",
      'if builtin declare -p yhwh_keys &>/dev/null; then',
      "  builtin printf '1\\0' >&3",
      '  for __yhwh_key_index in "${!yhwh_keys[@]}"; do',
      "    builtin printf '%s\\0%s\\0' \"$__yhwh_key_index\" \"${yhwh_keys[$__yhwh_key_index]}\" >&3",
      '  done',
      'fi');
    const output = await shell(lines.join('\n'), shellOptions);
    const boundary = output.indexOf('\0\0');
    if (boundary < 0) throw new Error('Config shell did not return its environment.');
    const [array, ...rows] = output.slice(boundary + 2).split('\0');
    keyArray = array === '1' ? [] : undefined;
    if (keyArray) for (let index = 0; index + 1 < rows.length; index += 2) {
      if (/^(?:0|[1-9]\d*)$/.test(rows[index])) keyArray.push([rows[index], rows[index + 1]]);
    }
    return parseEnvironment(output.slice(0, boundary));
  }
  const home = options.home || os.homedir();
  const personal = options.user || userDirectory(home);
  const legacySettings = Boolean(options.home || !options.user);
  const canonical = [{ directory: null, base: personal }];
  const filenameForHome = userRc(home, personal);
  const homeRc = legacyShellRc(home);
  if (process.platform !== 'win32' && environment.YHWH_NO_SHELL_RC !== '1') try {
    if (await readableRc(homeRc)) {
      files.push(homeRc);
      const next = await evaluate(`set -a\n. ${quote(homeRc)}`, { cwd: home, env: { ...environment, YHWH_CONFIG_ONLY: '1' } });
      for (const [key, value] of Object.entries(next)) {
        if (key.startsWith('yhwh_') && value !== environment[key]) { values[key.slice(5)] = value; origins[key.slice(5)] = home; }
      }
    }
  } catch (error) { warnings.push(`${homeRc}: ${error.message}`); }
  const locations = await configLocations(target, { ...options, user: personal });
  let origin, homeConfig;
  try {
    const source = await readUserRc(home, personal, { legacy: legacySettings });
    if (source !== null) {
      homeConfig = rcParts(source);
      const marker = source.split(/\r?\n/, 1)[0].match(/^# yhwh-origin: (.+)$/)?.[1];
      if (marker && path.isAbsolute(marker)) origin = marker;
    }
  } catch (error) { warnings.push(`${filenameForHome}: ${error.message}`); }
  if (origin && await fs.stat(origin).then(stat => stat.isDirectory(), () => false)) canonical[0].base = origin;
  for (const { directory, base } of [...locations, ...canonical]) {
    for (const name of directory ? ['etc/profile', 'rc'] : ['rc']) {
      const filename = directory ? path.join(directory, name) : filenameForHome;
      if (!directory && !homeConfig) continue;
      try {
        if (name === 'etc/profile') {
          if (!await readableRc(filename)) continue;
          files.push(filename);
          const next = await evaluate(`set -ae\n. ${quote(filename)}`, { cwd: base, env: { ...environment, YHWH_PREFIX: directory } });
          for (const [key, value] of Object.entries(next)) if (value !== environment[key] && !['PWD', 'OLDPWD', 'SHLVL', '_', 'YHWH_PREFIX'].includes(key)) { const setting = key.replace(/^yhwh_/, ''); values[setting] = value; origins[setting] = directory; }
          environment = next;
          continue;
        }
        const duplicate = directory && origin === path.resolve(directory);
        const shared = await scopedSettings(duplicate ? null : filename, directory, name, target, base, environment, files, warnings,
          directory ? undefined : homeConfig.scoped);
        let scopeEnvironment = environment;
        if (!directory && process.platform !== 'win32' && homeConfig.shell.trim()) {
          const prelude = await readableRc(filename) ? `. ${quote(filename)}` : homeConfig.shell;
          scopeEnvironment = await evaluate(`set -ae\n${prelude}`, {
            cwd: base, env: { ...environment, YHWH_CONFIG_ONLY: '1' },
          });
          scopeEnvironment.PATH = environment.PATH;
          environment = { ...environment };
          for (const [key, value] of Object.entries(scopeEnvironment)) {
            if (!key.startsWith('yhwh_') || value === environment[key]) continue;
            const setting = key.slice(5);
            if (options.variant !== 'three' && ['spatial_effects', 'spatial_strength', 'motion'].includes(setting)) continue;
            values[setting] = value;
            origins[setting] = base;
            environment[key] = value;
          }
        }
        const matching = directory && options.variant === 'three'
          ? [...shared.filter(entry => !entry.source),
            ...await scopedSettings(path.join(directory, 'rc.three'), directory, 'rc.three', target, base, environment, files, warnings),
            ...shared.filter(entry => entry.source)].sort((a, b) => a.scope.length - b.scope.length)
          : shared;
        if (!matching.length) continue;
        const next = await evaluate(`set -ae\n${matching.flatMap(entry => entry.source ? `. ${quote(entry.source)}` : entry.lines).join('\n')}`, {
          cwd: base, env: directory ? scopeEnvironment : { ...scopeEnvironment, YHWH_CONFIG_ONLY: '1' },
        });
        const assigned = new Set(matching.flatMap(entry => entry.lines).map(line => line.match(/^\s*(?:export\s+)?([a-zA-Z_][a-zA-Z0-9_]*)=/)?.[1]).filter(Boolean));
        // Keep shell variables available for later files. Only changed variables
        // become settings, so the host's PATH, HOME, etc. remain ordinary env vars.
        if (!directory) environment = { ...environment };
        for (const [key, value] of Object.entries(next).sort(([a], [b]) => Number(a.startsWith('yhwh_')) - Number(b.startsWith('yhwh_')))) {
          const setting = key.replace(/^yhwh_/, '');
          if (!directory && options.variant !== 'three' && ['spatial_effects', 'spatial_strength', 'motion'].includes(setting)) continue;
          if ((value !== scopeEnvironment[key] || assigned.has(key)) && !key.startsWith('__yhwh_') && !['PWD', 'OLDPWD', 'SHLVL', '_', 'YHWH_EXPAND', 'SHELLOPTS'].includes(key)) {
            values[setting] = value; origins[setting] = base;
            if (!directory) environment[key] = value;
          }
        }
        if (directory) environment = next;
      } catch (error) { warnings.push(`${filename}: ${error.message}`); }
    }
  }
  for (const [key, value] of Object.entries(launchEnvironment)) {
    if (key.startsWith('yhwh_')) { values[key.slice(5)] = value; origins[key.slice(5)] = process.cwd(); }
  }
  for (const key of ['bg', 'stylesheet']) {
    if (values[key] && !/^(?:https?:|data:|file:)/.test(values[key])) values[key] = path.resolve(origins[key] || personal, values[key]);
  }
  const prefixes = [];
  for (const { directory } of locations) if (await fs.stat(directory).then(stat => stat.isDirectory(), () => false)) prefixes.push(directory);
  const result = { values, origins, files, warnings, prefixes, userDirectory: personal, userRc: filenameForHome };
  // Process environments stay on the owning side of IPC, never in renderer config.
  Object.defineProperty(result, 'environment', { value: environment });
  Object.defineProperty(result, 'home', { value: home });
  Object.defineProperty(result, 'legacySettings', { value: legacySettings });
  Object.defineProperty(result, 'shellKeys', {
    value: keyArray?.map(([, value]) => value) ?? (launchEnvironment.YHWH_NO_SHELL_RC === '1' ? undefined : []),
  });
  return result;
}

const { quote } = require('../../lib/shell.cjs');

async function saveSettings(values, scope = path.parse(os.homedir()).root) {
  const lines = Object.entries(values).map(([key, value]) => {
    if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(key)) throw new Error('Invalid setting name.');
    if (/[\0\r\n]/.test(String(value))) throw new Error('Use the rc editor for multiline settings.');
    return `${key}=${quote(value)}`;
  });
  if (!lines.length) return;
  const absolute = path.resolve(scope);
  if (/[\r\n]/.test(absolute)) throw new Error('Use a directory without line breaks for scoped settings.');
  const scopeLine = absolute.replace(/[\\"$`]/g, '\\$&');
  const block = scopedBlock(`${scopeLine}\n${lines.map(line => `    ${line}`).join('\n')}\n`);
  await changeUserRc(source => source + (source && !source.endsWith('\n') ? '\n' : '') + block);
}

module.exports = { defaults, sections, resolveConfig, configLocations, userDirectory, userRc, ensureUserRc, saveSettings, ancestors, settingsFile, quote, within };
