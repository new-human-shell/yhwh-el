const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { desktopKeys } = require('../../lib/desktop-keys.cjs');
const { resolveConfig } = require('../app/config.cjs');
const keys = require('../../lib/keys.cjs');
const { commandFor } = require('../../lib/workspace-keys.cjs');
const { match } = require('../../lib/key-names.cjs');

test('desktop sessions forward both Files chords, layout arrows, and resize arrows', async () => {
  const config = { values: {}, keys: { bindings: await keys.scan(keys.defaults) } };
  const bindings = new Map(desktopKeys(config).map(key => [key.combo, key]));
  assert.equal(bindings.has('ctrl/d'), false);
  for (const combo of ['ctrl/f', 'ctrl/shift/e']) assert.equal(bindings.get(combo).action, 'cycle-files');
  const actions = {
    up: ['terminal-expand', 'terminal-grow'], down: ['terminal-collapse', 'terminal-shrink'],
    left: ['files-collapse', 'files-shrink'], right: ['files-expand', 'files-grow'],
  };
  for (const [direction, [step, resize]] of Object.entries(actions)) {
    const key = direction[0].toUpperCase() + direction.slice(1);
    for (const [mod, gtk, qt, action] of [['ctrl', 'Control', 'Ctrl', step], ['alt', 'Alt', 'Alt', resize]]) {
      const combo = `${mod}/shift/${direction}`;
      assert.deepEqual(bindings.get(combo), { combo, action, gtk: `<${gtk}><Shift>${key}`, qt: `${qt}+Shift+${key}` });
    }
  }
  config.values.desktop_keys = 'ctrl/shift/h';
  assert.deepEqual(desktopKeys(config), [
    { combo: 'ctrl/shift/h', action: 'files-collapse', gtk: '<Control><Shift>h', qt: 'Ctrl+Shift+H' },
  ]);
});

test('desktop accelerators and pane bindings come from the same sourceable home rc', async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-key-contract-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const base = path.join(home, 'work folder');
  await fs.mkdir(path.join(home, '.global', 'etc'), { recursive: true });
  await fs.mkdir(base);
  const rc = path.join(home, '.global', 'etc', 'rc');
  await fs.symlink(rc, path.join(home, '.rc'));
  await fs.writeFile(rc, [
    'focus_key=ctrl/alt/f2',
    'export yhwh_desktop_keys="$focus_key ctrl/shift/e ctrl/l ctrl/z ctrl/alt/g n"',
    'yhwh_keys+=("$focus_key tab-2" "ctrl/shift/e off" "ctrl/l tab-1" "ctrl/z tab-1" "ctrl/alt/g open-file" "n tab-4")',
    'yhwh_keys+=("f8 toggle-files files" "f8 toggle-terminal editor")',
    '# yhwh-key f8 help terminal',
    '',
  ].join('\n'));
  const environment = { HOME: home, YHWH_USER_PREFIX: '', YHWH_NO_SHELL_RC: '0' };
  const config = await resolveConfig(base, {
    home, system: path.join(home, 'missing'), user: path.join(home, 'config'), env: environment,
  });
  assert.deepEqual(config.warnings, []);
  config.keys = await keys.load(config);
  assert.deepEqual(desktopKeys(config), [
    { combo: 'ctrl/alt/f2', action: 'tab-2', gtk: '<Control><Alt>F2', qt: 'Ctrl+Alt+F2' },
  ]);
  const command = focus => commandFor(match(config.keys.bindings, 'f8', focus), focus);
  assert.equal(command('files'), 'toggle-files');
  assert.equal(command('editor'), 'toggle-terminal');
  assert.equal(command('terminal'), 'help');
  assert.equal(Object.hasOwn(JSON.parse(JSON.stringify(config)), 'shellKeys'), false);
  config.values.desktop_keys = '';
  assert.deepEqual(desktopKeys(config), []);
});
