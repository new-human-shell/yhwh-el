const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const environment = require('../app/environment.cjs');
const { setPrefix } = require('../../lib/prefixes.cjs');

test('save and source environment choices without losing disabled directories', async t => {
  const previousHome = process.env.HOME;
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-env-'));
  process.env.HOME = home;
  t.after(async () => {
    process.env.HOME = previousHome;
    await fs.rm(home, { recursive: true, force: true });
  });

  const prefix = path.join(home, "my tools");
  const other = path.join(home, 'other');
  await Promise.all([prefix, other].flatMap(directory =>
    ['bin', 'etc/man/man1', 'lib/python3.13'].map(part => fs.mkdir(path.join(directory, part), { recursive: true }))));
  const env = { HOME: home, PATH: `/usr/bin:${prefix}/bin:/bin`, PREFIXES: prefix, COLOR_THEME: 'blue sky' };
  const context = { cwd: home, env, live: true };
  const open = () => environment.load(context, env);
  const apply = (name, expected, choice) => environment.save({ name, expected, ...choice }, context, env,
    () => assert.fail('Literal paths should not require shell expansion'));

  const original = await open();
  assert.equal(original.prefix, path.join(home, '.global'));
  assert.equal(original.prefixWarning, 'Directory does not exist.');
  assert.equal(original.variables.find(row => row.name === 'COLOR_THEME').value, 'blue sky');
  await apply('PREFIX', original.versions.rc, { value: '~/my tools' });
  await assert.rejects(apply('PATH', original.versions.rc, { rows: [] }), /changed/);

  const beforePath = await open();
  await apply('PATH', beforePath.versions.rc, { rows: [
    { directory: '/bin', enabled: true },
    { directory: `${prefix}/bin`, enabled: false },
    { directory: '/usr/bin', enabled: true },
  ] });
  const beforeValue = await open();
  const multiline = "a'quoted value\nand another line";
  await apply('COLOR_THEME', beforeValue.versions.rc, { value: multiline });
  await apply('PREFIXES', beforeValue.versions.prefixes, { rows: [
    { directory: other, enabled: true },
    { directory: prefix, enabled: false },
  ] });

  const result = await open();
  assert.deepEqual(result.rows.PATH.map(row => [row.directory, row.enabled]), [
    ['/bin', true], [`${prefix}/bin`, false], ['/usr/bin', true],
    [`${other}/bin`, true], [`${other}/lib/bash`, true],
  ]);
  assert.deepEqual(result.rows.PREFIXES.map(row => [row.directory, row.enabled]), [[other, true], [prefix, false]]);
  assert.equal(result.prefix, prefix);
  assert.equal(result.prefixWarning, '');
  const stored = await environment.readConfig();
  const exported = execFileSync('/bin/sh', ['-c', '. "$HOME/.rc"; printf "%s\\0" "$PATH" "$PREFIX" "$COLOR_THEME"'], {
    env: { HOME: home }, encoding: 'utf8',
  }).split('\0');
  assert.deepEqual(exported.slice(0, 3), ['/bin:/usr/bin', prefix, multiline]);

  const projected = await environment.project(env, result.rows.PREFIXES, stored.PATH);
  assert.equal(projected.PREFIXES, other);
  assert.equal(projected.PATH, `/bin:/usr/bin:${other}/bin:${other}/lib/bash`);
  assert.equal(projected.MANPATH, `${other}/etc/man:`);
  assert.equal(projected.PYTHONPATH, `${other}/lib/python3.13`);

  await setPrefix(prefix, true, env);
  const enabled = await open();
  assert.deepEqual(enabled.rows.PREFIXES.map(row => [row.directory, row.enabled]), [[other, true], [prefix, true]]);
});
