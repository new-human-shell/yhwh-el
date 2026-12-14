const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const exec = promisify(require('node:child_process').execFile);
const keys = require('../../lib/keys.cjs');
const names = require('../../lib/key-names.cjs');
const { parseBindings, updateBinding } = require('../../lib/bshrc-format.cjs');
const { resolveConfig, saveSettings } = require('../app/config.cjs');
async function fixture(t) { const base = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-keys-')); t.after(() => fs.rm(base, { recursive: true, force: true })); return base; }
async function write(filename, source, mode = 0o644) { await fs.mkdir(path.dirname(filename), { recursive: true }); await fs.writeFile(filename, source, { mode }); }
test('Bash key arrays and legacy directives share chord resolution and editing', () => {
  const source = [
    'yhwh_keys=(',
    "  'Alt+Control+k hotkeys'",
    '  "alt/d location files" # Files only',
    "  'ctrl/shift/b off'",
    '  "$variable"',
    ')',
    '# yhwh-key ctrl/alt/k palette',
    'export yhwh_theme=yhwh',
    '',
  ].join('\n');
  const bindings = text => parseBindings(text, '/home/abe/.bshrc');
  assert.deepEqual(bindings(source).map(({ combo, command, when, kind }) => [combo, command, when, kind]), [
    ['ctrl/alt/k', 'palette', '', 'js'],
    ['alt/d', 'location', 'files', 'js'],
    ['ctrl/shift/b', '', '', 'disabled'],
  ]);
  const updated = updateBinding(source, 'alt/d', 'bind', 'focus-files');
  assert.match(updated, /export yhwh_theme=yhwh/);
  assert.equal(bindings(updated).find(item => item.combo === 'alt/d').command, 'focus-files');
  assert.equal(bindings(updateBinding(updated, 'ctrl/alt/k', 'reset')).some(item => item.combo === 'ctrl/alt/k'), false);
});
test('prefix profiles, nested overrides, reordered modifiers, masks and external edits', async t => {
  const base = await fixture(t), user = path.join(base, 'user'), work = path.join(base, 'work'), nested = path.join(work, 'a/b');
  t.mock.method(os, 'homedir', () => base);
  await fs.mkdir(nested, { recursive: true });
  await write(path.join(user, 'etc/profile'), 'export yhwh_keys_directory=etc/buttons\nexport yhwh_title="Abe owns the machine"\nexport ABE_KEY_ENV=hello\n');
  await write(path.join(user, 'etc/buttons/ctrl/alt/k.js'), "export default api => api.notice('user');\n");
  await write(path.join(work, '.yhwh/etc/buttons/alt/ctrl/k.js'), "export default api => api.notice('local');\n");
  await write(path.join(nested, '.yhwh/etc/buttons/ctrl/b'), '');
  const config = await resolveConfig(nested, { user, system: path.join(base, 'system') });
  assert.equal(config.values.title, 'Abe owns the machine'); assert.equal(config.environment.ABE_KEY_ENV, 'hello');
  assert.equal(JSON.stringify(config).includes('ABE_KEY_ENV'), true); // Explicit profile settings are inspectable; host env is not copied.
  assert.equal(Object.keys(config).includes('environment'), false);
  let result = await keys.load(config);
  assert.match(result.bindings.find(item => item.combo === 'ctrl/alt/k').source, /local/);
  assert.equal(result.bindings.find(item => item.combo === 'ctrl/b').kind, 'disabled');
  await write(path.join(work, '.yhwh/etc/buttons/alt/ctrl/k.js'), "export default api => api.notice('changed');\n");
  result = await keys.load(config); assert.match(result.bindings.find(item => item.combo === 'ctrl/alt/k').source, /changed/);
  assert.deepEqual(keys.namespace(result.bindings, 'cd alt/ctrl').bindings, keys.namespace(result.bindings, 'cd ctrl/alt').bindings);
  assert.equal(result.warnings.length, 0);
});
test('executable bits win over suffixes; symlinks execute with stdin, stdout, environment and cwd', async t => {
  const base = await fixture(t), directory = path.join(base, 'keys'), executable = path.join(base, 'custom.sh');
  await write(executable, '#!/bin/sh\nprintf "%s:%s:" "$ABE_KEY_ENV" "$PWD"\ncat\n', 0o755);
  await fs.mkdir(path.join(directory, 'ctrl'), { recursive: true }); await fs.symlink(executable, path.join(directory, 'ctrl/k.js'));
  await write(path.join(directory, 'ctrl/p.py'), 'print("requires an interpreter host")\n');
  await fs.symlink(directory, path.join(directory, 'loop'));
  const result = await keys.scan(directory); assert.equal(result.find(item => item.combo === 'ctrl/k').kind, 'exec'); assert.equal(result.find(item => item.combo === 'ctrl/p').kind, 'unsupported');
  await write(path.join(directory, 'ctrl/k'), '#!/bin/sh\nprintf extensionless\n', 0o755);
  await write(path.join(directory, 'ctrl/b.js'), "export default api => api.notice('module');\n");
  await write(path.join(directory, 'ctrl/b'), '');
  const layered = await keys.load({ prefixes: [base], values: { keys_directory: 'keys' } });
  assert.equal(layered.bindings.find(item => item.combo === 'ctrl/b').kind, 'disabled');
  const output = await keys.program(path.join(directory, 'ctrl/k.js'), [], { cwd: base, env: { ...process.env, ABE_KEY_ENV: 'hi' }, input: 'selected\tfile\n' });
  assert.equal(output.stdout, `hi:${base}:selected\tfile\n`); assert.equal(output.code, 0);
  const failed = await keys.program('/bin/sh', ['-c', 'echo message >&2; exit 7'], { cwd: base, env: process.env }); assert.equal(failed.code, 7); assert.match(failed.stderr, /message/);
});
test('line listings support filters, regexes, pipelines and namespace browsing', async t => {
  const base = await fixture(t), bindings = await keys.scan(keys.defaults);
  assert.equal(bindings.find(item => item.combo === 'ctrl/e')?.command, 'markdown-source');
  assert.ok(names.filter(bindings, 'ctrl').length > 20); assert.ok(names.filter(bindings, '/ctrl.*shift/').length > 4);
  assert.ok(names.filter(bindings, 'ctrl/*/k').some(item => item.command === 'hotkeys'));
  const result = await keys.program('/bin/sh', ['-c', 'grep ctrl | grep -v alt'], { cwd: base, env: process.env, input: names.listing(bindings) });
  assert.match(result.stdout, /ctrl\/t\tjs\tnew-tab/); assert.doesNotMatch(result.stdout, /ctrl\/alt/);
  const output = names.listing(keys.namespace(bindings, 'cd alt/ctrl').bindings);
  assert.match(output, /ctrl\/alt\/shift\/k/); assert.doesNotMatch(output, /ctrl\/t\t/);
});
test('profile paths and completions are sourced by Bash using ordinary prefixes', async t => {
  const base = await fixture(t), user = path.join(base, 'user');
  await write(path.join(user, 'etc/profile'), 'export yhwh_bashrc_file="$YHWH_PREFIX/etc/interactive"\nexport yhwh_completions_directory=lib/complete\n');
  await write(path.join(user, 'etc/interactive'), 'declare -g ABE_INTERACTIVE=yes\n');
  await write(path.join(user, 'lib/complete/abe'), 'abe_complete() { printf works; }\n');
  const result = await exec('bash', ['--noprofile', '--norc', '-c', 'eval "$("$YHWH_NODE" "$YHWH_PREFIX_SHELL")"; printf "%s:" "$ABE_INTERACTIVE"; abe_complete'], { cwd: base, env: { ...process.env, YHWH_CONFIG_HOME: user, YHWH_SYSTEM_CONFIG: path.join(base, 'system'), YHWH_NODE: process.execPath, YHWH_PREFIX_SHELL: path.resolve(__dirname, '../../tools/prefix-shell.cjs') } });
  assert.equal(result.stdout, 'yes:works');
});
test('Bshrc settings and Three settings writes feed the Unix workspace configuration', async t => {
  const directory = await fixture(t), config = path.join(directory, 'config');
  const previous = Object.fromEntries(['HOME', 'YHWH_CONFIG_HOME', 'YHWH_USER_PREFIX', 'YHWH_NO_SHELL_RC'].map(name => [name, process.env[name]]));
  Object.assign(process.env, { HOME: directory, YHWH_CONFIG_HOME: config, YHWH_USER_PREFIX: config, YHWH_NO_SHELL_RC: '0' });
  t.after(() => { for (const [name, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[name]; else process.env[name] = value;
  } });
  await write(path.join(directory, '.bshrc'), 'yhwh_panel_resize_pixels=48\nyhwh_autosave=false\n');
  await write(path.join(config, 'rc.three'), '/\n    autosave=true\n');
  assert.equal((await resolveConfig(directory)).values.panel_resize_pixels, '48');
  assert.equal((await resolveConfig(directory)).values.autosave, 'false');
  assert.equal((await resolveConfig(directory, { variant: 'three' })).values.autosave, 'true');
  await saveSettings({ autosave: 'false', spatial_effects: 'false' }, '/', { variant: 'three' });
  const desktop = (await resolveConfig(directory)).values;
  const three = (await resolveConfig(directory, { variant: 'three' })).values;
  assert.equal(desktop.autosave, three.autosave);
  assert.equal(three.autosave, 'false');
  assert.equal(three.spatial_effects, 'false');
  assert.equal(desktop.spatial_effects, undefined);
});
test('keyboard names preserve exact modifier combinations and physical digit keys', () => {
  assert.equal(names.canonical('alt/ctrl/shift/k.js'), 'ctrl/alt/shift/k');
  assert.equal(names.fromEvent({ key: 'E', code: 'KeyE', ctrlKey: true, shiftKey: false }), 'ctrl/e');
  assert.equal(names.fromEvent({ key: '!', code: 'Digit1', ctrlKey: true, shiftKey: true }), 'ctrl/shift/1');
  assert.throws(() => names.canonical('../ctrl/k'));
  const clipboard = [{ combo: 'ctrl/c', when: 'files', command: 'files-copy' }];
  assert.equal(names.match(clipboard, 'ctrl/c', 'files').command, 'files-copy');
  assert.equal(names.match(clipboard, 'ctrl/c', 'terminal'), undefined);
  assert.equal(names.match(clipboard, 'ctrl/c'), undefined); // Inputs retain native editing.
});

test('binding editor writes ordinary files, restores inheritance and protects changed/custom sources', async t => {
  const base = await fixture(t), user = path.join(base, 'user'); await fs.mkdir(user);
  const config = { userDirectory: user, prefixes: [user], values: { keys_directory: 'etc/keys' } };
  const find = async combo => (await keys.load(config)).bindings.find(binding => binding.combo === combo) || null;
  await keys.save(config, 'ctrl/alt/j', 'bind', 'new-tab', null, 'files');
  assert.equal((await find('ctrl/alt/j')).when, 'files');
  assert.equal(await fs.readFile(path.join(user, 'etc/keys/ctrl/alt/j.js'), 'utf8'), keys.commandSource('new-tab', 'files'));
  const before = await find('ctrl/alt/j');
  await fs.writeFile(before.filename, keys.commandSource('close-tab', 'files'));
  await assert.rejects(keys.save(config, before.combo, 'bind', 'new-tab', before), /changed on disk/);
  assert.match(await fs.readFile(before.filename, 'utf8'), /close-tab/);
  await keys.save(config, 'ctrl/b', 'disable', 'cycle-terminal', await find('ctrl/b'));
  assert.equal((await find('ctrl/b')).kind, 'disabled');
  await keys.save(config, 'ctrl/b', 'reset', 'cycle-terminal', await find('ctrl/b'));
  assert.equal((await find('ctrl/b')).command, 'cycle-terminal');
  const copiedDefault = path.join(user, 'etc/keys/ctrl/b.js');
  await write(copiedDefault, keys.commandSource('toggle-terminal'));
  assert.equal((await find('ctrl/b')).command, 'cycle-terminal');
  await write(copiedDefault, keys.commandSource('toggle-terminal', 'files'));
  assert.equal((await find('ctrl/b')).command, 'toggle-terminal');
  const oldFiles = path.join(user, 'etc/keys/ctrl/d.js');
  await write(oldFiles, keys.commandSource('expand-files'));
  await write(path.join(user, 'etc/keys/ctrl/shift/e.js'), keys.commandSource('toggle-files'));
  assert.equal(await find('ctrl/d'), null);
  assert.equal((await find('ctrl/shift/e')).command, 'cycle-files');
  await write(oldFiles, keys.commandSource('expand-files', 'files'));
  assert.equal((await find('ctrl/d')).when, 'files');
  await fs.writeFile(before.filename, "export default api => api.notice('custom');\n");
  await assert.rejects(keys.save(config, before.combo, 'bind', 'new-tab', await find(before.combo)), /custom file/);
});

test('default prefix installation preserves user files and every shipped module calls its documented command', async t => {
  const base = await fixture(t), filename = path.join(base, 'etc/keys/ctrl/b.js');
  await write(filename, 'my own module'); await write(path.join(base, 'etc/profile'), '# my profile\n');
  await keys.seed(base);
  assert.equal(await fs.readFile(filename, 'utf8'), 'my own module');
  assert.equal(await fs.readFile(path.join(base, 'etc/profile'), 'utf8'), '# my profile\n');
  await assert.rejects(fs.stat(path.join(base, 'etc/keys/ctrl/t.js')), { code: 'ENOENT' });
  for (const binding of await keys.scan(keys.defaults)) {
    const module = await import(`data:text/javascript;base64,${Buffer.from(binding.source).toString('base64')}`);
    const invoked = []; await module.default({ run: command => invoked.push(command) });
    assert.deepEqual(invoked, [binding.command]);
  }
});

test('numbered tabs, Vim directions and terminal input share one default keymap', async () => {
  const { bindingFor, directions } = require('../../lib/workspace-keys.cjs');
  const config = { keys: { bindings: await keys.scan(keys.defaults) }, values: {} };
  const paneActions = [
    ['files-collapse', 'files-shrink'],
    ['terminal-collapse', 'terminal-shrink'],
    ['terminal-expand', 'terminal-grow'],
    ['files-expand', 'files-grow'],
  ];
  for (const context of ['', 'files', 'editor', 'terminal', 'document']) {
    for (const modifier of ['ctrl', 'alt']) for (let number = 1; number <= 9; number++) {
      assert.equal(bindingFor(config, `${modifier}/${number}`, context).command, `tab-${number}`);
    }
    for (const modifiers of ['ctrl', 'alt', 'ctrl/alt/shift']) {
      for (const direction of ['left', 'down', 'up', 'right']) {
        assert.equal(bindingFor(config, `${modifiers}/${direction}`, context), undefined);
      }
    }
    assert.equal(bindingFor(config, 'ctrl/d', context), undefined);
    directions.forEach((direction, index) => {
      const letter = 'HJKL'[index];
      const arrow = 'Arrow' + direction[0].toUpperCase() + direction.slice(1);
      for (const [modifier, action] of [['ctrl', paneActions[index][0]], ['alt', paneActions[index][1]]]) {
        const options = { markdown: true };
        const event = { [modifier + 'Key']: true, shiftKey: true };
        const byArrow = bindingFor(config, names.fromEvent({ ...event, key: arrow, code: arrow }), context, options);
        const byLetter = bindingFor(config, names.fromEvent({ ...event, key: letter, code: 'Key' + letter }), context, options);
        assert.equal(byArrow.command, action);
        assert.equal(byLetter.command, action);
        assert.equal(byArrow.spec, byLetter.spec);
        assert.equal(Boolean(byArrow.spec.incremental), modifier === 'alt');
      }
    });
  }
  assert.equal(bindingFor(config, 'ctrl/j', 'files').command, 'move-down');
  assert.equal(bindingFor(config, 'ctrl/j', 'terminal'), undefined);
  assert.equal(bindingFor(config, 'ctrl/j', 'terminal', { terminalInput: false }).command, 'move-down');
  assert.equal(bindingFor(config, 'alt/k', 'terminal').command, 'focus-up');
  assert.equal(bindingFor(config, 'alt/shift/k', 'terminal').command, 'terminal-grow');
  assert.equal(bindingFor(config, 'alt/shift/h', 'document', { terminal: false }).command, 'files-shrink');
  assert.equal(bindingFor(config, 'f6', 'terminal').command, 'focus-next');
  assert.equal(bindingFor(config, 'shift/f6', 'terminal').command, 'focus-previous');
  assert.equal(bindingFor(config, 'shift/slash', 'terminal'), undefined);
  assert.equal(bindingFor(config, 'ctrl/slash', 'terminal').command, 'slash-commands');
  assert.equal(bindingFor(config, 'ctrl/shift/slash', 'terminal').command, 'shortcut-guide');
});

test('copies of old pane shortcuts inherit current defaults while custom bindings still work', async t => {
  const home = await fixture(t), directory = path.join(home, 'etc/keys');
  const { bindingFor } = require('../../lib/workspace-keys.cjs');
  const config = { home, userDirectory: home, prefixes: [home], values: {} };
  const old = [
    ['alt/shift/up', 'terminal-expand', '', 'terminal-grow'],
    ['alt/shift/down', 'terminal-collapse', '', 'terminal-shrink'],
    ['alt/shift/left', 'files-collapse', '', 'files-shrink'],
    ['alt/shift/right', 'files-expand', '', 'files-grow'],
    ['ctrl/shift/h', 'toggle-hidden', 'files', 'files-collapse'],
    ['ctrl/shift/k', 'markdown-link', 'editor', 'terminal-expand'],
  ];
  for (const [combo, command, context] of old) {
    await write(path.join(directory, combo + '.js'), keys.commandSource(command, context));
  }
  config.keys = await keys.load(config);
  for (const [combo, command, context, replacement] of old) {
    assert.equal(bindingFor(config, combo, context, { markdown: true }).command, replacement);
    assert.equal(await fs.readFile(path.join(directory, combo + '.js'), 'utf8'), keys.commandSource(command, context));
  }
  await write(path.join(directory, 'ctrl/shift/h.js'), keys.commandSource('focus-files'));
  config.keys = await keys.load(config);
  assert.equal(bindingFor(config, 'ctrl/shift/h', 'files').command, 'focus-files');
});

test('a video-scoped override preserves the inherited workspace shortcut outside the player', () => {
  const { parseBindings, updateBinding } = require('../../lib/bshrc-format.cjs');
  const workspace = { combo: 'alt/right', command: 'forward' };
  const source = updateBinding('', 'alt/right', 'bind', 'video-seek-forward-60', 'video');
  const override = parseBindings(source, '/home/abe/.bshrc')[0];
  const bindings = [names.inheritScoped(override, workspace)];
  assert.equal(names.match(bindings, 'alt/right', 'files'), workspace);
  assert.equal(names.match(bindings, 'alt/right', 'video').command, 'video-seek-forward-60');
  const masked = parseBindings(updateBinding(source, 'alt/right', 'disable', '', 'video'), '/home/abe/.bshrc')[0];
  assert.equal(masked.when, 'video');
  assert.equal(masked.kind, 'disabled');
});

test('retired defaults upgrade without changing customized, executable or symlink bindings', async t => {
  const base = await fixture(t), directory = path.join(base, 'etc/keys');
  const legacy = "// command: new-terminal\nexport default api => api.run('new-terminal');\n";
  await write(path.join(directory, 'ctrl/shift/backtick.js'), legacy);
  await write(path.join(directory, 'ctrl/shift/b.js'), keys.commandSource('expand-terminal'));
  await write(path.join(directory, 'ctrl/1.js'), "// command: tab-1\nexport default api => api.run(api.keyContext === 'files' ? 'files-view-icons' : 'tab-1');\n");
  await write(path.join(directory, 'ctrl/2.js'), keys.commandSource('new-tab'));
  await write(path.join(directory, 'alt/1.js'), keys.commandSource('focus-files'));
  await write(path.join(directory, 'alt/up.js'), keys.commandSource('parent'));
  await write(path.join(directory, 'ctrl/tab.js'), "export default api => api.notice('custom');\n");
  const executable = "// command: reopen-tab\nexport default api => api.run(api.keyContext === 'terminal' ? 'new-terminal' : 'reopen-tab');\n";
  await write(path.join(directory, 'ctrl/shift/t.js'), executable, 0o755);
  const source = path.join(base, 'linked.js'); await write(source, legacy);
  await fs.symlink(source, path.join(directory, 'ctrl/shift/w.js'));
  await keys.seed(base);
  assert.match(await fs.readFile(path.join(directory, 'ctrl/shift/backtick.js'), 'utf8'), /run\('toggle-terminal'\)/);
  assert.equal(await fs.readFile(path.join(directory, 'ctrl/shift/b.js'), 'utf8'), keys.commandSource('toggle-maximized-terminal'));
  assert.equal(await fs.readFile(path.join(directory, 'ctrl/1.js'), 'utf8'), keys.commandSource('tab-1'));
  assert.equal(await fs.readFile(path.join(directory, 'ctrl/2.js'), 'utf8'), keys.commandSource('new-tab'));
  assert.match(await fs.readFile(path.join(directory, 'ctrl/tab.js'), 'utf8'), /notice\('custom'\)/);
  assert.equal(await fs.readFile(path.join(directory, 'ctrl/shift/t.js'), 'utf8'), executable);
  assert.equal((await fs.lstat(path.join(directory, 'ctrl/shift/w.js'))).isSymbolicLink(), true);
  assert.equal(await fs.readFile(source, 'utf8'), legacy);
  const loaded = await keys.load({ userDirectory: base, prefixes: [base], values: {} });
  assert.equal(loaded.bindings.find(binding => binding.combo === 'alt/1').command, 'tab-1');
  assert.equal(loaded.bindings.find(binding => binding.combo === 'alt/up'), undefined);
});

test('old copies of the bare question mark shortcut yield to the new default', async t => {
  const base = await fixture(t);
  t.mock.method(os, 'homedir', () => base);
  const config = { userDirectory: base, prefixes: [base], values: {} };
  const filename = path.join(base, 'etc/keys/shift/slash.js');
  for (const action of ['hotkeys', 'shortcut-guide']) {
    const source = keys.commandSource(action);
    await write(filename, source);
    await keys.seed(base);
    const { bindings } = await keys.load(config);
    assert.equal(names.match(bindings, 'shift/slash', 'terminal'), undefined);
    assert.equal(names.match(bindings, 'ctrl/shift/slash', 'terminal').command, 'shortcut-guide');
    assert.equal(await fs.readFile(filename, 'utf8'), source);
  }
  await write(filename, keys.commandSource('shortcut-guide', 'files'));
  const { bindings } = await keys.load(config);
  assert.equal(names.match(bindings, 'shift/slash', 'files').command, 'shortcut-guide');
});

test('Bash tabs read the host bashrc before bshrc and discover its live commands', async t => {
  const base = await fixture(t);
  const etc = path.resolve(__dirname, '../../../etc/shell');
  await write(path.join(base, '.bashrc'), 'export HOST_RC=shared\nalias from_bashrc="printf shared"\n');
  await write(path.join(base, '.bshrc'), 'from_bshrc() { printf " %s" "${HOST_RC:-skip}"; }\n');
  const env = { ...process.env, HOME: base, HISTFILE: '/dev/null', yhwh_home_rc: 'yes', YHWH_USER_PREFIX: path.join(base, 'commands'), YHWH_NO_SHELL_RC: '0', YHWH_SHELL_LIB: path.resolve(etc, '../../lib/yhwh/session') };
  const bash = (script, extra = {}) => exec('bash', ['--rcfile', path.join(etc, 'bashrc'), '-ic', script], { cwd: base, env: { ...env, ...extra } });
  const normal = await bash('from_bashrc; from_bshrc; printf "\\n%s" "$PATH"');
  assert.match(normal.stdout, /^shared shared\n/);
  assert.ok(normal.stdout.split('\n')[1].split(path.delimiter).includes(path.join(base, 'commands/bin')));
  assert.equal((await bash('from_bshrc', { yhwh_home_rc: 'no' })).stdout, ' skip');
  assert.equal((await bash('command -v from_bashrc || command -v from_bshrc || :', { YHWH_NO_SHELL_RC: '1' })).stdout, '');
});
