const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { spawn } = require('node:child_process');
const { canonical, listing, modifiers, inheritScoped } = require('./key-names.cjs');
const { root } = require('./paths.cjs');
const { userRc, legacyShellRc, readUserRc, changeUserRc, keySource, adoptLegacyKeys } = require('./user-rc.cjs');
const { readShellFile } = require('./shell-file.cjs');
const { bindingScopes, commandSource, parseBindings, parseShellBindings, updateBinding } = require('./bshrc-format.cjs');
const defaults = path.join(root, 'etc/keys');
// Upgrade only byte-for-byte copies of retired defaults.
// Custom modules, masks, executable programs and symlinks remain user-owned.
const retiredDefaults = Object.fromEntries([
  ['ctrl/1.js', 'tab-1', "api.keyContext === 'files' ? 'files-view-icons' : 'tab-1'"],
  ['ctrl/2.js', 'tab-2', "api.keyContext === 'files' ? 'files-view-list' : 'tab-2'"],
  ['alt/1.js', 'focus-files', "'focus-files'"],
  ['alt/2.js', 'focus-editor', "'focus-editor'"],
  ['alt/3.js', 'focus-terminal', "'focus-terminal'"],
  ['ctrl/tab.js', 'next-tab', "api.keyContext === 'terminal' ? 'next-terminal' : 'next-tab'"],
  ['ctrl/pagedown.js', 'next-tab', "api.keyContext === 'terminal' ? 'next-terminal' : 'next-tab'"],
  ['ctrl/pageup.js', 'previous-tab', "api.keyContext === 'terminal' ? 'previous-terminal' : 'previous-tab'"],
  ['ctrl/shift/tab.js', 'previous-tab', "api.keyContext === 'terminal' ? 'previous-terminal' : 'previous-tab'"],
  ['ctrl/shift/t.js', 'reopen-tab', "api.keyContext === 'terminal' ? 'new-terminal' : 'reopen-tab'"],
  ['ctrl/shift/b.js', 'expand-terminal', "'expand-terminal'"],
  ['ctrl/shift/backtick.js', 'new-terminal', "'new-terminal'"],
  ['ctrl/shift/w.js', 'quit', "api.keyContext === 'terminal' ? 'close-terminal' : 'quit'"],
  ['f6.js', 'maximize', "'maximize'"],
].map(([name, command, action]) => [name, `// command: ${command}\nexport default api => api.run(${action});\n`]));

const replacedDefaults = {
  'shift/slash.js': [commandSource('hotkeys'), commandSource('shortcut-guide')],
  'ctrl/b.js': commandSource('toggle-terminal'),
  'ctrl/d.js': commandSource('expand-files'),
  'ctrl/shift/e.js': commandSource('toggle-files'),
  'ctrl/h.js': commandSource('toggle-hidden', 'files'),
  'ctrl/l.js': [commandSource('location'), commandSource('move-right')],
  'alt/up.js': [commandSource('parent'), commandSource('parent', 'files')],
  'alt/left.js': commandSource('back'),
  'alt/right.js': commandSource('forward'),
  'alt/shift/up.js': [commandSource('terminal-grow'), commandSource('terminal-expand')],
  'alt/shift/down.js': [commandSource('terminal-shrink'), commandSource('terminal-collapse')],
  'alt/shift/right.js': [commandSource('files-grow'), commandSource('files-expand')],
  'alt/shift/left.js': [commandSource('files-shrink'), commandSource('files-collapse')],
  'ctrl/shift/h.js': commandSource('toggle-hidden', 'files'),
  'ctrl/shift/k.js': commandSource('markdown-link', 'editor'),
  ...retiredDefaults,
};

async function scan(directory, warnings = []) {
  const found = [];
  async function walk(relative = '', ancestors = new Set()) {
    const full = path.join(directory, relative);
    let real, entries;
    try { real = await fs.realpath(full); if (ancestors.has(real)) return; entries = await fs.readdir(full, { withFileTypes: true }); }
    catch (error) { if (!['ENOENT', 'ENOTDIR'].includes(error.code)) warnings.push(`${full}: ${error.message}`); return; }
    const next = new Set([...ancestors, real]);
    for (const entry of entries.sort((a, b) => a.name.localeCompare(b.name))) {
      const name = path.join(relative, entry.name), filename = path.join(directory, name);
      try {
        const stat = await fs.stat(filename);
        if (stat.isDirectory()) { await walk(name, next); continue; }
        if (!stat.isFile()) continue;
        const combo = canonical(name.split(path.sep).join('/'));
        const executable = !!(stat.mode & 0o111);
        const kind = executable ? 'exec' : stat.size === 0 ? 'disabled' : filename.endsWith('.js') ? 'js' : 'unsupported';
        if (!executable && stat.size > 1024 * 1024) throw new Error('Key module exceeds 1 MiB.');
        const source = kind === 'js' ? await fs.readFile(filename, 'utf8') : '';
        const command = source.match(/^\/\/ command: (.+)$/m)?.[1] || '';
        const scope = source.match(/^\/\/ when: (\w+)$/m)?.[1];
        const when = bindingScopes.includes(scope) ? scope : '';
        found.push({ combo, filename, kind, source, command, when, prefix: directory });
      } catch (error) { warnings.push(`${filename}: ${error.message}`); }
    }
  }
  await walk(); return found;
}
async function seed(prefix, keysDirectory = 'etc/keys') {
  const destination = path.resolve(prefix, keysDirectory);
  await fs.mkdir(path.join(prefix, 'etc'), { recursive: true });
  try { await fs.copyFile(path.join(root, 'etc/profile'), path.join(prefix, 'etc/profile'), require('node:fs').constants.COPYFILE_EXCL); }
  catch (error) { if (error.code !== 'EEXIST') throw error; }
  try { await fs.mkdir(destination, { recursive: true }); }
  catch { return; }
  // Existing unmodified retired bindings still get their compatibility update.
  // New profiles inherit defaults directly so upgrades need no copying.
  for (const [relative, legacy] of Object.entries(retiredDefaults)) {
    const target = path.join(destination, relative);
    const stat = await fs.lstat(target).catch(error => {
      if (!['ENOENT', 'ENOTDIR'].includes(error.code)) throw error;
    });
    if (stat?.isFile() && !(stat.mode & 0o111) && await fs.readFile(target, 'utf8') === legacy)
      await fs.copyFile(path.join(defaults, relative), target);
  }
}
async function load(config) {
  const warnings = [], effective = new Map();
  const locations = [{ directory: defaults, prefix: root }, ...config.prefixes.map(prefix => ({ directory: path.resolve(prefix, config.values.keys_directory || 'etc/keys'), prefix }))];
  const directories = [...new Set(locations.map(location => location.directory))];
  for (const directory of directories) {
    const prefix = locations.find(location => location.directory === directory).prefix;
    const inherited = new Map(effective), seen = new Set();
    // A user can install ctrl/b beside the shipped ctrl/b.js. Programs and
    // extensionless masks take precedence over importable variants in a layer.
    const rank = binding => binding.kind === 'exec' ? 2 : /\.(js|sh|py)$/.test(binding.filename) ? 0 : 1;
    for (const binding of (await scan(directory, warnings)).sort((a, b) => rank(a) - rank(b) || a.filename.localeCompare(b.filename))) {
      // Old copies in the user prefix inherit the current defaults.
      if (prefix === config.userDirectory && binding.kind === 'js'
          && [].concat(replacedDefaults[path.relative(directory, binding.filename)] || []).includes(binding.source)
          && (await fs.lstat(binding.filename).catch(() => null))?.isFile()) continue;
      if (seen.has(binding.combo)) { warnings.push(`Duplicate ${binding.combo} in ${directory}; ${binding.filename} wins.`); }
      seen.add(binding.combo);
      effective.set(binding.combo, inheritScoped({ ...binding, prefix }, inherited.get(binding.combo)));
    }
  }
  const homeDirectory = config.home || os.homedir();
  const home = config.userRc || userRc(homeDirectory, config.userDirectory);
  try {
    const [source, legacy] = await Promise.all([
      readUserRc(homeDirectory, path.dirname(home), { legacy: config.legacySettings }),
      readShellFile(legacyShellRc(homeDirectory)).catch(() => null),
    ]);
    const text = keySource(source || '', legacy), literal = parseBindings(text, home);
    const overrides = config.shellKeys === undefined ? literal : parseBindings(text, home, { arrays: false });
    for (const binding of parseShellBindings(config.shellKeys || [], home)) {
      const direct = literal.find(item => item.combo === binding.combo && item.source === binding.source && item.when === binding.when);
      const entry = direct || { ...binding, bshrc: false };
      effective.set(entry.combo, inheritScoped(entry, effective.get(entry.combo)));
    }
    for (const binding of overrides)
      effective.set(binding.combo, inheritScoped(binding, effective.get(binding.combo)));
  } catch (error) { warnings.push(`${home}: ${error.message}`); }
  return { bindings: [...effective.values()].sort((a, b) => a.combo.localeCompare(b.combo)), directories, warnings };
}
function program(executable, args, { cwd, env, input = '', timeout = 30000, signal, onData, captureDirectory = false }) {
  if (signal?.aborted) return Promise.resolve({ cancelled: true });
  return new Promise((resolve, reject) => {
    const stdio = captureDirectory ? ['pipe', 'pipe', 'pipe', 'pipe'] : ['pipe', 'pipe', 'pipe'];
    const child = spawn(executable, args, { cwd, env, stdio, detached: process.platform !== 'win32', windowsHide: true });
    let stdout = '', stderr = '', size = 0, settled = false;
    let directory = '';
    const stop = () => { try { if (process.platform !== 'win32' && child.pid) process.kill(-child.pid, 'SIGKILL'); else child.kill('SIGKILL'); } catch {} };
    const cancel = () => { stop(); finish(null, { cancelled: true }); };
    const finish = (error, value) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      signal?.removeEventListener('abort', cancel);
      error ? reject(error) : resolve(value);
    };
    const timer = timeout > 0 && setTimeout(() => { stop(); finish(new Error('Key command exceeded 30 seconds.')); }, timeout);
    signal?.addEventListener('abort', cancel, { once: true });
    for (const name of ['stdout', 'stderr']) child[name].setEncoding('utf8').on('data', chunk => {
      if (settled) return;
      size += Buffer.byteLength(chunk);
      if (size > 1024 * 1024) { stop(); finish(new Error(onData ? 'Command output exceeds 1 MiB.' : 'Key command output exceeds 1 MiB.')); return; }
      if (name === 'stdout') stdout += chunk; else stderr += chunk;
      onData?.(name, chunk);
    });
    child.stdin.on('error', () => {}); child.stdin.end(input);
    if (captureDirectory) child.stdio[3].setEncoding('utf8').on('data', chunk => {
      if (directory.length < 65536) directory += chunk;
    });
    child.on('error', error => finish(error));
    child.on('close', code => {
      const reported = captureDirectory && directory.endsWith('\0') && directory.indexOf('\0') === directory.length - 1 && directory.slice(0, -1);
      finish(null, { stdout, stderr, code, ...(reported && path.isAbsolute(reported) ? { directory: reported } : {}) });
    });
  });
}
function namespace(bindings, input, current = '') {
  let value = input.trim().replace(/^cd(?:\s+|$)/, '');
  if (!value || value === '/') value = '';
  else if (value === '..') value = current.split('/').slice(0, -1).join('/');
  else if (value.startsWith('./')) value = [current, value.slice(2)].filter(Boolean).join('/');
  else value = value.replace(/^\//, '');
  const directory = canonical(value, true), required = directory.split('/').filter(Boolean);
  if (required.some(part => !modifiers.includes(part))) throw new Error('A namespace contains modifiers such as ctrl/alt.');
  return { directory, bindings: bindings.filter(binding => required.every(part => binding.combo.split('/').includes(part))) };
}
async function saveHome(config, value, action, command, expected, when = '') {
  const combo = canonical(value), homeDirectory = config.home || os.homedir();
  const home = config.userRc || userRc(homeDirectory, config.userDirectory);
  const current = (await load(config)).bindings.find(binding => binding.combo === combo) || null;
  if (JSON.stringify(current) !== JSON.stringify(expected)) throw new Error('This binding changed on disk. Reload keys before editing.');
  if (action === 'reset' && !current?.bshrc) return;
  const legacy = await readShellFile(legacyShellRc(homeDirectory)).catch(() => null);
  await changeUserRc(source => {
    const homeBinding = parseBindings(keySource(source, legacy), home).find(binding => binding.combo === combo) || null;
    let own = null;
    if (current?.bshrc) {
      own = { ...current };
      delete own.inherited;
    }
    if (JSON.stringify(homeBinding) !== JSON.stringify(own || null)) throw new Error('This binding changed on disk. Reload keys before editing.');
    return updateBinding(adoptLegacyKeys(source, legacy), combo, action, command, when);
  }, homeDirectory, path.dirname(home));
}
async function save(config, value, action, command, expected, when = '') {
  const combo = canonical(value), loaded = await load(config);
  const current = loaded.bindings.find(binding => binding.combo === combo) || null;
  if (JSON.stringify(current) !== JSON.stringify(expected)) throw new Error('This binding changed on disk. Reload keys before editing.');
  if (!['bind', 'disable', 'reset'].includes(action) || !/^[a-z0-9][a-z0-9-]*$/.test(command) ||
      (when !== '' && !bindingScopes.includes(when))) throw new Error('Invalid binding action.');
  const directory = path.resolve(config.userDirectory, config.values.keys_directory || 'etc/keys');
  const existing = (await scan(directory)).filter(binding => binding.combo === combo);
  // Hand-written modules, programs and symlinks stay under the editor's control.
  for (const item of existing) {
    const stat = await fs.lstat(item.filename);
    if (stat.isSymbolicLink() || (stat.mode & 0o111) || (item.source && item.source !== commandSource(item.command, item.when))) throw new Error('Open this binding’s source to edit it; it contains a custom file.');
  }
  for (const item of existing) await fs.unlink(item.filename);
  if (action !== 'reset') {
    const filename = path.join(directory, combo + '.js'); await fs.mkdir(path.dirname(filename), { recursive: true });
    await fs.writeFile(filename, action === 'disable' ? '' : commandSource(command, when), { flag: 'wx', mode: 0o644 });
  }
}
module.exports = { defaults, scan, seed, load, program, namespace, listing, save, saveHome, commandSource };
