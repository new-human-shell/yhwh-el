const assert = require('node:assert/strict');
const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');

const yhwh = path.resolve(__dirname, '../../bin/yhwh');
const cvnt = path.resolve(__dirname, '../../bin/cvnt');

async function fixture(t) {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-prompt-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const env = { ...process.env, PATH: directory + path.delimiter + process.env.PATH, TMPDIR: directory, HOME: directory, SHELL: 'bash' };
  delete env.YHWH_USER_PREFIX;
  delete env.YHWH_CONFIG_HOME;
  delete env.YHWH_LAUNCHER_DIR;
  delete env.PREFIX;
  delete env.YHWH_NO_SHELL_RC;
  const run = async (program, args, input = '', cwd = directory) => {
    const streams = await fs.mkdtemp(path.join(directory, 'stdio-'));
    const inputPath = path.join(streams, 'stdin'), stdoutPath = path.join(streams, 'stdout'), stderrPath = path.join(streams, 'stderr');
    await fs.writeFile(inputPath, input);
    const stdio = await Promise.all([fs.open(inputPath, 'r'), fs.open(stdoutPath, 'w'), fs.open(stderrPath, 'w')]);
    try {
      const code = await new Promise((resolve, reject) => {
        const child = spawn(program, args, { cwd, env, stdio: stdio.map(stream => stream.fd) });
        child.once('error', reject);
        child.once('close', resolve);
      });
      const [stdout, stderr] = await Promise.all([fs.readFile(stdoutPath, 'utf8'), fs.readFile(stderrPath, 'utf8')]);
      return { code, stdout, stderr };
    } finally {
      await Promise.all(stdio.map(stream => stream.close()));
    }
  };
  const write = (name, text, options) => fs.writeFile(path.join(directory, name), text, options);
  await write('lord', '#!/usr/bin/env sh\nprintf "%s\\n" "$1"\ncat\n', { mode: 0o700 });
  await write('lordhavemercy', '#!/usr/bin/env sh\nprintf "%s %s\\n" "$1" "$PWD"\ncat\n', { mode: 0o700 });
  return { directory, run, write, cli: (args, input, cwd) => run(yhwh, args, input, cwd) };
}

test('LD quotes a colliding heredoc and LM loads identical English without evaluating its content', async t => {
  const { cli, directory, run, write } = await fixture(t);
  const source = [
    'YHWH_EOF',
    "treat `this`, '$stuff', and $(printf surprise) literally",
    'YHWH_EOF_',
    '',
  ].join('\n');
  const linked = await cli(['ld'], source);
  assert.equal(linked.code, 0, linked.stderr);
  assert.match(linked.stdout, /exec lordhavemercy -f << 'YHWH_EOF__'/);
  await write('plan', linked.stdout, { mode: 0o700 });
  const loaded = await cli(['lm', 'plan']);
  const direct = await run(path.join(directory, 'plan'), []);
  assert.equal(loaded.code, 0, loaded.stderr);
  assert.equal(direct.code, 0, direct.stderr);
  assert.equal(loaded.stdout, `-f ${directory}\n${source}`);
  assert.equal(direct.stdout, loaded.stdout);
});

test('mk installs a short PATH command without running it and rc preserves managed startup files', async t => {
  const { cli, directory, run, write } = await fixture(t);
  await write('.bashrc', '# Keep my settings');
  await write('managed', '# Managed elsewhere\n');
  await fs.symlink('managed', path.join(directory, '.bash_profile'));
  await write('ff', '#!/bin/sh\nexit 23\n', { mode: 0o700 });
  const text = 'Fix focus\nYHWH_EOF\n$(echo literal)';
  const first = await cli(['mk', '--auto'], text);
  assert.equal(first.code, 0, first.stderr);
  assert.equal(first.stdout, 'ff1\n');
  assert.match(first.stderr, /\.bash_profile is managed or shared/);
  assert.equal((await cli(['mk', '--auto'], text)).stdout, first.stdout);
  assert.equal(await fs.readlink(path.join(directory, '.bash_profile')), 'managed');
  assert.equal(await fs.readFile(path.join(directory, 'managed'), 'utf8'), '# Managed elsewhere\n');
  const rc = await cli(['rc']);
  assert.equal(rc.code, 1);
  assert.equal(rc.stdout, path.join(directory, '.bashrc') + '\n');
  assert.equal((await fs.readFile(path.join(directory, '.bashrc'), 'utf8')).match(/# YHWH commands/g).length, 1);
  const result = await run('bash', ['--noprofile', '-ic', 'ff1']);
  assert.equal(result.code, 0, result.stderr);
  assert.equal(result.stdout, `-f ${directory}\n${text}\n`);
  assert.equal((await cli(['mk', 'ff1', '--', 'different prompt'])).code, 1);
  assert.equal((await run('bash', ['--noprofile', '-ic', 'ff1'])).stdout, result.stdout);
});

test('prompt preparation is text-only and input sources retain their order', async t => {
  const { cli, write } = await fixture(t);
  await write('first.md', 'First file\n');
  const generated = await cli(['gen:', '--no-refine', 'fix', 'focus']);
  assert.equal(generated.code, 0, generated.stderr);
  assert.match(generated.stdout, /^-n\n[\s\S]*"request":"fix focus"/);
  const draft = generated.stderr.match(/^Draft: (.+\/yhwh-gen-[^/]+\/draft\.md)$/m)?.[1];
  assert.ok(draft, generated.stderr);
  assert.equal(await fs.readFile(draft, 'utf8'), generated.stdout);

  const merged = await cli(['add', '-f', 'first.md', '-', '--', 'finish it'], 'Piped requirements\n');
  assert.equal(merged.code, 0, merged.stderr);
  const sources = JSON.parse(merged.stdout.trim().split('\n').at(-1)).sources;
  assert.deepEqual(sources.map(source => source.text), ['First file\n', 'Piped requirements\n', 'finish it']);
  const sudocode = await cli(['nsh', '--', 'Make a pipeline']);
  assert.match(sudocode.stdout, /^-n\n[\s\S]*shortest legible pipelines[\s\S]*"source":"Make a pipeline"/);

  await write('yhwh-boop', '#!/usr/bin/env sh\nprintf "%s\\n" "$1"\n', { mode: 0o700 });
  assert.equal((await cli(['boop', 'external!'])).stdout, 'external!\n');
  assert.match((await cli(['unfamiliar', 'question'])).stdout, /^-n\n[\s\S]*"command":"unfamiliar"/);
});

test('rc setup preserves authored code and key directives and sources Bash only once', async t => {
  const { cli, directory, run, write } = await fixture(t);
  const authored = 'runs=$(( ${runs:-0} + 1 ))\n# yhwh-key ctrl/alt/k hotkeys\n';
  await write('.bshrc', authored);
  await write('.bashrc', '. "$HOME/.bshrc"\n');
  for (const flags of [['--rc-only'], [], []]) {
    const result = await cli(['rc', ...flags]);
    assert.equal(result.code, 0, result.stderr);
  }
  assert.equal(await fs.readFile(path.join(directory, '.bshrc'), 'utf8'), authored);
  const canonical = path.join(directory, '.rc');
  assert.equal(await fs.realpath(canonical), path.join(directory, '.global/etc/rc'));
  const source = await fs.readFile(canonical, 'utf8');
  assert.equal(source.trim().split('\n').length, 1);
  assert.match(source, / # yhwh-shell-setup$/m);
  assert.equal(JSON.parse((await cli(['rc', '--status'])).stdout).installed, true);
  const result = await run('bash', ['--noprofile', '-ic', 'printf "%s:" "$runs"; type -t yhwh; type -t getat; type -t setat; complete -p yhwh']);
  assert.equal(result.code, 0, result.stderr);
  assert.match(result.stdout, /^1:file\nfunction\nfunction\ncomplete.*yhwh/m);
  await fs.mkdir(path.join(directory, 'old bin'));
  await write('old bin/yhwh', '#!/bin/sh\necho old YHWH\n', { mode: 0o700 });
  const precedence = await run('bash', ['--noprofile', '--norc', '-c', `
    launcher=$1
    user_bin="$HOME/.global/bin"
    export PATH="$HOME/old bin:$launcher::$PATH:$user_bin:$launcher"
    . "$HOME/.rc"
    first=$PATH
    . "$HOME/.rc"
    [[ $PREFIX == "$HOME/.global" && $PATH == "$first" && $PATH == "$launcher:$user_bin:$HOME/old bin::"* ]] || exit 1
    command -v yhwh
  `, 'bash', path.dirname(yhwh)]);
  assert.equal(precedence.code, 0, precedence.stderr);
  assert.equal(precedence.stdout.trim(), yhwh);

  await write('yhwh-trial', '#!/bin/sh\nexit 88\n', { mode: 0o700 });
  await fs.mkdir(path.join(directory, 'trial directory'));
  const completion = await run('bash', ['--noprofile', '--norc', '-c', `
    . "$HOME/.rc"
    complete_for() {
      COMP_WORDS=("$@")
      COMP_CWORD=$((\${#COMP_WORDS[@]} - 1))
      _yhwh_complete
      printf '<%s>\\n' "\${COMPREPLY[@]}"
    }
    complete_for yhwh tri
    complete_for yhwh get a
    complete_for yhwh rc --r
    complete_for yhwh nu --template = alp
    complete_for setat -a tri
  `]);
  assert.equal(completion.code, 0, completion.stderr);
  assert.equal(completion.stdout, '<trial>\n<at>\n<--rc-only>\n<alpine>\n<trial directory>\n');

});

test('installation prefix uses the shell rc, environment, and home default', async t => {
  const { cli, directory, run, write } = await fixture(t);
  const fallback = await cli(['prefix']);
  assert.equal(fallback.stdout.trim(), path.join(directory, '.global'));
  await write('.bshrc', 'echo startup output\nPREFIX="$HOME/custom prefix"\n', { mode: 0o600 });
  const configured = await cli(['prefix', '--json']);
  const layout = JSON.parse(configured.stdout);
  assert.equal(layout.source, '~/.bshrc');
  assert.equal(layout.dirs.man, path.join(directory, 'custom prefix/share/man'));
  assert.equal(layout.log, path.join(directory, 'custom prefix/var/log/yhwh'));
  await write('.rc', 'PREFIX="$HOME/canonical prefix"\n', { mode: 0o600 });
  const canonical = JSON.parse((await cli(['prefix', '--json'])).stdout);
  assert.equal(canonical.source, '~/.rc');
  assert.equal(canonical.prefix, path.join(directory, 'canonical prefix'));
  const override = await run('env', ['PREFIX=~/explicit prefix', yhwh, 'prefix']);
  assert.equal(override.stdout.trim(), path.join(directory, 'explicit prefix'));
});

test('home keys migrate to settings.rc and reject stale edits', async t => {
  const { cli, directory, write } = await fixture(t);
  const authored = 'export FAVORITE=terminal\n# yhwh-key ctrl/alt/k hotkeys\n';
  await write('.bshrc', authored);
  const keys = (...args) => cli(['keys', 'rc', ...args]);
  const edit = await keys('bind', 'f8', 'focus-files', 'files', '--expect=null');
  assert.equal(edit.code, 0, edit.stderr);
  const existing = JSON.parse((await keys('list')).stdout).find(binding => binding.combo === 'f8');
  assert.equal(existing.command, 'focus-files');
  assert.equal(existing.when, 'files');
  const stale = await keys('disable', 'f8', '--expect=null');
  assert.notEqual(stale.code, 0);
  assert.match(stale.stderr, /changed on disk/);
  assert.equal((await keys('reset', 'f8', '--expect=' + JSON.stringify(existing))).code, 0);
  const inherited = JSON.parse((await keys('list')).stdout).find(binding => binding.combo === 'ctrl/alt/k');
  assert.equal(inherited.filename, path.join(directory, '.config/yhwh/settings.rc'));
  assert.equal((await keys('reset', 'ctrl/alt/k', '--expect=' + JSON.stringify(inherited))).code, 0);
  assert.deepEqual(JSON.parse((await keys('list')).stdout), []);
  assert.equal(await fs.readFile(path.join(directory, '.bshrc'), 'utf8'), authored);
});

test('Covenant is discoverable and requires an interactive Unix terminal', async t => {
  const { cli, run } = await fixture(t);
  const help = await cli(['cvnt', '--help']);
  assert.equal(help.code, 0, help.stderr);
  assert.match(help.stdout, /Covenant.*root login shell/s);
  assert.equal((await run(cvnt, ['--help'])).stdout, help.stdout);
  assert.match((await cli(['commands'])).stdout, /^cvnt$/m);
  const invocation = await cli(['cvnt']);
  assert.equal(invocation.code, 1);
  assert.match(invocation.stderr, /interactive terminal|requires a Unix host/);
  const extra = await cli(['cvnt', 'id']);
  assert.equal(extra.code, 1);
  assert.match(extra.stderr, /Usage:/);
});

test('do invokes the writer from the Git root and supplies the existing law', async t => {
  const { cli, directory, run, write } = await fixture(t);
  const git = await run('git', ['init', '-q']);
  assert.equal(git.code, 0, git.stderr);
  const law = path.join(directory, 'doc', 'law');
  await fs.mkdir(law, { recursive: true });
  await write('doc/law/one.md', 'Retain durable rules.');
  const result = await cli(['do', '--', 'Build a preview'], '', law);
  assert.equal(result.code, 0, result.stderr);
  assert.ok(result.stdout.startsWith(`-f ${directory}\n`));
  assert.deepEqual(JSON.parse(result.stdout.trim().split('\n').at(-1)), {
    request: 'Build a preview', law: [{ name: 'one.md', text: 'Retain durable rules.' }],
  });
});
