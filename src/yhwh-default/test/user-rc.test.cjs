const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const exec = require('node:util').promisify(execFile);
const { resolveConfig } = require('../app/config.cjs');
const { ensureUserRc, userRc, changeUserRc, scopedBlock, adoptLegacyKeys } = require('../../lib/user-rc.cjs');

async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-user-rc-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const cwd = path.join(home, 'work directory'), user = path.join(home, 'user-config');
  await fs.mkdir(cwd);
  const options = { home, user, system: path.join(home, 'system'), env: { HOME: home, YHWH_NO_SHELL_RC: '0' } };
  return { home, cwd, user, options };
}

test('app settings use settings.rc and leave real startup independent', async t => {
  const { home, cwd, user, options } = await fixture(t);
  const filename = await ensureUserRc(home, user);
  assert.equal(filename, path.join(user, 'settings.rc'));
  assert.equal(await fs.readFile(filename, 'utf8'), '');
  await assert.rejects(fs.stat(path.join(home, '.rc')), { code: 'ENOENT' });
  await fs.writeFile(path.join(home, '.rc'), 'export EDITOR=vi\n', { mode: 0o600 });
  const escaped = cwd.replace(/[\\"$`]/g, '\\$&');
  await changeUserRc(() => scopedBlock(`${escaped}\n    title=working\n    theme=light\n/\n    title=other\n`), home, user);
  assert.equal((await resolveConfig(cwd, options)).values.title, 'working');
  assert.equal((await resolveConfig(home, options)).values.title, 'other');
  const { stdout, stderr } = await exec('bash', ['--noprofile', '--norc', '-c', '. "$HOME/.rc"; printf "%s:%s" "$EDITOR" "${title-}"'], { env: { ...process.env, HOME: home } });
  assert.equal(stdout, 'vi:');
  assert.equal(stderr, '');
});

test('legacy app scopes migrate without changing either shell startup file', async t => {
  const { home, cwd, user, options } = await fixture(t);
  const legacy = path.join(home, '.bshrc'), oldHome = path.join(home, '.rc');
  const oldShell = '# my Bash code\n';
  const authored = `${cwd}\n    title=working\n/\n    title=other\n`;
  await fs.writeFile(legacy, oldShell, { mode: 0o600 });
  await fs.writeFile(oldHome, authored, { mode: 0o600 });
  assert.equal((await resolveConfig(cwd, options)).values.title, 'working');
  await assert.rejects(fs.stat(userRc(home, user)), { code: 'ENOENT' });
  const filename = await ensureUserRc(home, user);
  assert.match(await fs.readFile(filename, 'utf8'), /title=working/);
  assert.equal(await fs.readFile(oldHome, 'utf8'), authored);
  assert.equal(await fs.readFile(legacy, 'utf8'), oldShell);
  await fs.writeFile(oldHome, scopedBlock('/\n    title=old\n'), { mode: 0o600 });
  assert.equal((await resolveConfig(cwd, options)).values.title, 'working');
});

test('conflicting old shell files survive creating settings.rc', async t => {
  const { home, user } = await fixture(t);
  const filename = path.join(home, '.rc'), target = path.join(home, '.global/etc/rc');
  await fs.mkdir(path.dirname(target), { recursive: true });
  await fs.writeFile(filename, 'export EDITOR=vi\n', { mode: 0o600 });
  await fs.writeFile(target, 'export EDITOR=emacs\n', { mode: 0o600 });
  assert.equal(await fs.readFile(await ensureUserRc(home, user), 'utf8'), '');
  assert.equal(await fs.readFile(filename, 'utf8'), 'export EDITOR=vi\n');
  assert.equal(await fs.readFile(target, 'utf8'), 'export EDITOR=emacs\n');
});

test('migrated app assets and dynamic keys preserve their origin after env adoption', async t => {
  const { home, cwd, user, options } = await fixture(t);
  const legacyConfig = path.join(home, 'old-config'), oldHome = path.join(home, '.rc');
  await fs.mkdir(legacyConfig);
  const authored = '# YHWH managed shell environment\n\n'
    + `# yhwh-origin: ${legacyConfig}\n`
    + 'combo=ctrl/alt/f\nyhwh_keys=("$combo focus-files")\n'
    + 'export PATH=/prelude-only\n'
    + scopedBlock('/\n    stylesheet=theme.css\n')
    + '# >>> YHWH environment >>>\ncommand_nonexistent\n# <<< YHWH environment <<<\n';
  await fs.writeFile(oldHome, authored, { mode: 0o600 });
  await changeUserRc(source => adoptLegacyKeys(source, '# yhwh-key ctrl/alt/k hotkeys\n'), home, user);
  const source = await fs.readFile(userRc(home, user), 'utf8');
  assert.ok(source.startsWith(`# yhwh-origin: ${legacyConfig}\n`));
  assert.doesNotMatch(source, /command_nonexistent/);
  const config = await resolveConfig(cwd, options);
  assert.deepEqual(config.warnings, []);
  assert.equal(config.values.stylesheet, path.join(legacyConfig, 'theme.css'));
  assert.deepEqual(config.shellKeys, ['ctrl/alt/f focus-files']);
  assert.notEqual(config.environment.PATH, '/prelude-only');
  assert.equal(await fs.readFile(oldHome, 'utf8'), authored);
});
