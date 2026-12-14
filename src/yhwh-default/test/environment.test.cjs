const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const environment = require('../app/environment.cjs');

test('shell-sourced environment exposes provenance and persists sparse changes', async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-env-'));
  const previousHome = process.env.HOME;
  process.env.HOME = home;
  t.after(async () => {
    if (previousHome === undefined) delete process.env.HOME;
    else process.env.HOME = previousHome;
    await fs.rm(home, { recursive: true, force: true });
  });
  const prefix = path.join(home, "my tools");
  const install = path.join(home, '.global');
  await fs.mkdir(prefix);
  const env = { HOME: home, PATH: '/usr/bin:/bin', PREFIXES: prefix, COLOR_THEME: 'blue sky' };
  const context = { cwd: home, env, live: false };
  const apply = (name, view, choice) => environment.save({ name, expected: view.versions.rc, ...choice }, context,
    () => assert.fail('Literal paths should not require shell expansion'));

  await environment.initialize(context);
  const initial = await environment.load(context);
  const projected = initial.rows.PATH.find(row => row.directory === `${prefix}/bin`);
  assert.deepEqual({ enabled: projected.enabled, prefix: projected.prefix, projected: projected.projected },
    { enabled: true, prefix, projected: true });
  assert.equal(initial.rows.MANPATH.find(row => row.directory === `${prefix}/share/man`).prefix, prefix);
  assert.equal(initial.rows.PYTHONPATH.find(row => row.directory === `${prefix}/lib/python`).prefix, prefix);
  assert.match(initial.source, /^add_to_prefixes "\$HOME\/my tools"$/m);
  assert.equal(initial.file, path.join(install, 'etc/rc'));

  const changed = await apply('PATH', initial, { rows: initial.rows.PATH.map(row =>
    row.directory === projected.directory ? { ...row, enabled: false } : row) });
  assert.equal(changed.rows.PATH.find(row => row.directory === projected.directory).enabled, false);
  assert.match(changed.source, /disable_path_entry PATH/);
  assert.doesNotMatch(changed.source, /order_path_entries PATH/);
  await assert.rejects(apply('CDPATH', initial, { rows: [] }), /changed/);
  const withCdpath = await apply('CDPATH', changed, { rows: [{ directory: '~/my tools', enabled: true }] });
  const multiline = "a'quoted value\nand another line";
  const withVariable = await apply('COLOR_THEME', withCdpath, { value: multiline });
  await assert.rejects(apply('MANDIRS', withVariable, { value: '/etc/man' }), /relative/);
  const withManuals = await apply('MANDIRS', withVariable, { value: 'doc/man' });
  assert.ok(withManuals.rows.MANPATH.some(row => row.directory === `${prefix}/doc/man`));
  assert.ok(!withManuals.rows.MANPATH.some(row => row.directory === `${prefix}/share/man`));

  const exported = execFileSync('bash', ['--noprofile', '--norc', '-c',
    '. "$HOME/.rc"; printf "%s\\0" "$PATH" "$CDPATH" "$COLOR_THEME"'], {
    env: { ...env, PATH: process.env.PATH }, encoding: 'utf8', cwd: home,
  }).split('\0');
  assert.ok(!exported[0].split(':').includes(`${prefix}/bin`));
  assert.ok(exported[0].split(':').includes(`${prefix}/lib/bash`));
  assert.deepEqual(exported.slice(1, 3), [prefix, multiline]);
});
