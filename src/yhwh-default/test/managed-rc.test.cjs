const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const managed = require('../../lib/managed-rc.cjs');

async function fixture(t, environment = {}) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-managed-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const prefix = path.join(home, '.global');
  const options = { home, cwd: home, env: { HOME: home, ...environment } };
  const git = (...args) => execFileSync('git', ['-C', prefix, ...args], { encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trimEnd();
  return { home, prefix, options, git, load: () => managed.load(options),
    write: state => managed.write({ ...options, expected: state.version, settings: state.settings }) };
}

test('a different HOME cannot adopt an already configured inherited PREFIX', async t => {
  const owner = await fixture(t);
  const other = await fixture(t);
  const original = await owner.write(await owner.load());
  const options = { ...other.options, prefix: owner.prefix };
  const preview = await managed.load(options);
  assert.equal(preview.file, path.join(other.prefix, 'etc/rc'));
  const saved = await managed.write({ ...options, expected: preview.version, settings: preview.settings });
  assert.equal(await fs.realpath(saved.filename), path.join(other.prefix, 'etc/rc'));
  assert.equal((await owner.load()).source, original.source);
});

test('generate an rc the shell can source, with prefix projections and ordered overrides', async t => {
  const { home, prefix, options, load, write, git } = await fixture(t, { PATH: '/usr/bin:/custom', MANPATH: '/custom/man:' });
  const exec = path.join(home, 'src/exec');
  const completions = path.join(exec, 'lib/bash/completions');
  await fs.mkdir(completions, { recursive: true });
  await fs.writeFile(path.join(completions, 'example.bash'), 'export EXAMPLE_COMPLETION="$(( ${EXAMPLE_COMPLETION:-0} + 1 ))"\n');
  const first = await load();
  assert.equal(first.source, null);
  assert.deepEqual(first.settings.prefixes.map(row => row.directory), [
    '/', '/usr', '/usr/local', exec, path.join(home, 'src/personal'), path.join(home, 'src/secret'),
  ]);
  assert.equal(first.projected.PATH['/usr/bin'], '/usr');
  assert.equal(first.projected.PATH[`${exec}/lib/bash`], exec);
  assert.equal(first.projected.LD_LIBRARY_PATH[`${exec}/lib`], exec);
  assert.equal(first.projected.PYTHONPATH[`${exec}/lib/python`], exec);
  assert.equal(first.projected.MANPATH[`${exec}/share/man`], exec);
  assert.equal(first.env.EXAMPLE_COMPLETION, '1');

  first.settings.variables.MANDIRS = 'manual:share/man:/invalid:../escape';
  first.settings.variables.EXAMPLE_VALUE = "quoted'\nand multiline";
  first.settings.paths.PATH = { added: ['/handwritten'], disabled: [`${exec}/bin`], order: [`${exec}/lib/bash`, '/handwritten'] };
  first.settings.paths.CDPATH = { added: ['/place'], disabled: [], order: [] };
  const saved = await write(first);
  assert.equal(saved.env.PATH.split(':').slice(0, 2).join(':'), `${exec}/lib/bash:/handwritten`);
  assert.ok(!saved.env.PATH.split(':').includes(`${exec}/bin`));
  assert.ok(saved.env.MANPATH.includes(`${exec}/manual:`));
  assert.ok(!saved.env.MANPATH.includes('invalid'));
  assert.equal(saved.env.CDPATH, '/place');
  assert.equal(await fs.readlink(path.join(home, '.rc')), path.join(prefix, 'etc/.rc'));
  assert.equal(await fs.readlink(path.join(prefix, 'etc/.rc')), 'rc');
  assert.match(await fs.readFile(path.join(home, '.rc'), 'utf8'), /export PREFIX="\$HOME\/\.global"/);
  assert.equal(git('log', '-1', '--format=%B'), 'etc/rc');
  assert.equal(git('show', '--format=', '--name-only', 'HEAD'), 'etc/rc');

  const bash = execFileSync('bash', ['--noprofile', '--norc', '-c', 'printf "%s" "$BASH"'], { encoding: 'utf8' });
  const verified = execFileSync(bash, ['--noprofile', '--norc', '-c',
    'source "$HOME/.rc"; source "$HOME/.rc"; printf "%s\\0" "$PATH" "$CDPATH" "$EXAMPLE_COMPLETION" "$EXAMPLE_VALUE"'],
  { env: options.env, encoding: 'utf8' }).split('\0');
  assert.deepEqual(verified.slice(0, -1), [saved.env.PATH, '/place', '1', first.settings.variables.EXAMPLE_VALUE]);
});

test('migrate old shell choices, keep unrelated staged content, and reject stale writes', async t => {
  const { home, prefix, load, write, git } = await fixture(t);
  const before = ["export OWNER_CUSTOM='keep me'", '# BEGIN YHWH environment',
    '# yhwh-env ["OLD_VALUE","keep the export"]', "export OLD_VALUE='keep the export'",
    '# yhwh-env ["PATH",{"rows":[{"directory":"/old/bin","enabled":true},{"directory":"/usr/lib/bash","enabled":false}],"prefixes":[]}]',
    "export PATH='/old/bin'", '# END YHWH environment', ''].join('\n');
  await fs.writeFile(path.join(home, '.rc'), before);
  await fs.mkdir(prefix);
  git('init');
  await fs.writeFile(path.join(prefix, 'personal'), 'keep this staged');
  git('add', 'personal');

  const first = await load();
  assert.equal(first.source, before);
  assert.equal(first.env.OWNER_CUSTOM, 'keep me');
  assert.equal(first.env.OLD_VALUE, 'keep the export');
  assert.ok(first.env.PATH.split(':').includes('/usr/local/lib/bash'));
  assert.ok(!first.env.PATH.split(':').includes('/usr/lib/bash'));
  const saved = await write(first);
  assert.equal(git('diff', '--cached', '--name-only'), 'personal');
  assert.equal(git('show', '--format=%s', '--name-only', 'HEAD'), 'etc/rc\n\netc/rc');
  assert.match(saved.source, /export OWNER_CUSTOM='keep me'/);
  assert.doesNotMatch(saved.source, /# BEGIN YHWH environment/);
  await assert.rejects(write(first), /environment changed/i);
  await write(saved);
  assert.equal(git('rev-list', '--count', 'HEAD'), '1');
});

test('a failed Git commit restores the rc and its staged entry', async t => {
  const { home, prefix, load, write, git } = await fixture(t);
  const saved = await write(await load());
  const head = git('rev-parse', 'HEAD');
  await fs.writeFile(path.join(prefix, '.git/MERGE_HEAD'), `${head}\n`);
  saved.settings.variables.EDIT_TEST = 'cannot commit';
  await assert.rejects(write(saved), /partial commit during a merge/);
  assert.equal(await fs.readFile(path.join(home, '.rc'), 'utf8'), saved.source);
  assert.equal(git('diff', '--cached', '--name-only'), '');
  assert.equal(git('rev-parse', 'HEAD'), head);
});
