const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const exec = promisify(execFile);
const { resolveConfig, saveSettings, quote } = require('../app/config.cjs');
const files = require('../../lib/files.cjs');
const root = path.resolve(__dirname, '..');
async function fixture(t) { const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-test-')); t.after(() => fs.rm(directory, { recursive: true, force: true })); return directory; }
async function rc(directory, text) { await fs.mkdir(directory, { recursive: true }); await fs.writeFile(path.join(directory, 'rc'), text, { mode: 0o600 }); }

 test('missing configuration is ordinary; browsing creates no directory metadata', async t => {
  const base = await fixture(t), directory = path.join(base, 'files'); await fs.mkdir(directory);
  const config = await resolveConfig(directory, { system: path.join(base, 'system'), user: path.join(base, 'user') });
  assert.equal(config.values.theme, 'yhwh'); assert.deepEqual(config.warnings, []);
  assert.deepEqual(await fs.readdir(directory), []);
 });
 test('system → user → ancestor → child configuration; scopes match complete path components', async t => {
  const base = await fixture(t), system = path.join(base, 'system'), user = path.join(base, 'user'), folder = path.join(base, 'work'), child = path.join(folder, 'notes');
  await fs.mkdir(child, { recursive: true });
  await rc(system, `/\n    title='system'\n${folder}\n    font_size=18\n`);
  await rc(user, `/\n    title='user'\n${folder}-other\n    font_size=99\n`);
  await rc(path.join(folder, '.yhwh'), `.\n    title='ancestor'\nnotes\n    theme=nietzsche\n    bg='notes/boop.png'\n`);
  await rc(path.join(child, '.yhwh'), `.\n    title='child'\n`);
  const config = await resolveConfig(path.join(child, 'uncreated.md'), { system, user });
  assert.deepEqual(config.warnings, []);
  assert.equal(config.values.title, 'child'); assert.equal(config.values.font_size, '18'); assert.equal(config.values.theme, 'nietzsche');
  assert.equal(config.values.bg, path.join(folder, 'notes/boop.png'));
 });
 test('shell expansion, command substitution, comments, arbitrary commands, and relative assets use the config base', async t => {
  const base = await fixture(t), user = path.join(base, 'config'), target = path.join(base, 'some directory'); await fs.mkdir(target);
  await rc(user, `$YHWH_TEST_TARGET\n    title="hello $YHWH_TEST_NAME" # normal shell comment\n    bg="$(printf 'wallpaper.png')"\n    printf 'stdout is not a setting'\n    printf done > shell-command-ran\n`);
  const config = await resolveConfig(target, { system: path.join(base, 'missing'), user, env: { YHWH_TEST_TARGET: target, YHWH_TEST_NAME: 'Abe' } });
  assert.deepEqual(config.warnings, []); assert.equal(config.values.title, 'hello Abe'); assert.equal(config.values.bg, path.join(user, 'wallpaper.png'));
  assert.equal(await fs.readFile(path.join(user, 'shell-command-ran'), 'utf8'), 'done');
 });
 test('more specific scopes win within one rc, regardless of where its root section is written', async t => {
  const base = await fixture(t), user = path.join(base, 'config');
  await rc(user, `${base}\n    title=specific\n/\n    title=general\n`);
  const config = await resolveConfig(base, { system: path.join(base, 'missing'), user });
  assert.equal(config.values.title, 'specific');
 });
 test('a local identical relative value still has a new origin; mangled setting names win', async t => {
  const base = await fixture(t), user = path.join(base, 'config'), target = path.join(base, 'notes'); await fs.mkdir(target);
  await rc(user, `/\n    bg='same.png'\n`);
  await rc(path.join(target, '.yhwh'), `.\n    bg='same.png'\n    title=ordinary\n    yhwh_title=mangled\n`);
  const config = await resolveConfig(target, { system: path.join(base, 'missing'), user });
  assert.equal(config.values.bg, path.join(target, 'same.png')); assert.equal(config.values.title, 'mangled');
 });
 test('unsafe permissions and failing shell code produce actionable warnings', async t => {
  const base = await fixture(t), user = path.join(base, 'config');
  await rc(user, `/\n    false\n`);
  let config = await resolveConfig(base, { system: path.join(base, 'missing'), user }); assert.match(config.warnings[0], /exited 1/);
  if (process.getuid) { await fs.chmod(path.join(user, 'rc'), 0o666); config = await resolveConfig(base, { system: path.join(base, 'missing'), user }); assert.match(config.warnings[0], /not writable/); }
 });
 test('GUI settings save literal path names and quoted text, never shell source from a filename', async t => {
  const base = await fixture(t), user = path.join(base, 'config'), target = path.join(base, 'literal $name $(printf surprise)');
  await fs.mkdir(target);
  const previous = { HOME: process.env.HOME, YHWH_CONFIG_HOME: process.env.YHWH_CONFIG_HOME };
  Object.assign(process.env, { HOME: base, YHWH_CONFIG_HOME: user });
  await rc(user, `${base}\n    show_hidden=true\n`);
  try {
    await saveSettings({ title: "Abe's directory" }, target);
    await saveSettings({ show_hidden: 'false' }, '/');
    const config = await resolveConfig(target, { system: path.join(base, 'missing'), user, home: base });
    assert.deepEqual(config.warnings, []);
    assert.equal(config.values.title, "Abe's directory");
    assert.equal(config.values.show_hidden, 'true');
    assert.equal(await fs.realpath(config.userRc), path.join(user, 'settings.rc'));
    assert.equal(await fs.readFile(path.join(user, 'rc'), 'utf8'), `${base}\n    show_hidden=true\n`);
  }
  finally { for (const [key, value] of Object.entries(previous)) {
    if (value === undefined) delete process.env[key]; else process.env[key] = value;
  } }
 });
 test('extensionless files follow desktop MIME detection or their shebang; language overrides are declarative', async t => {
  const base = await fixture(t), plain = path.join(base, 'boop'), script = path.join(base, 'executable');
  await fs.writeFile(plain, 'hello there\n'); await fs.writeFile(script, '#!/usr/bin/env python3\nprint("hi")\n');
  assert.equal((await files.read(plain)).language, 'plain'); assert.equal((await files.read(script)).language, 'python');
  assert.equal((await files.read(plain, { file_types: '[{"filename":"^boop$","language":"markdown"}]' })).language, 'markdown');
  for (const [name, language] of [['notes.tex', 'latex'], ['app.swift', 'swift'], ['app.rs', 'rust']]) { const filename = path.join(base, name); await fs.writeFile(filename, ''); assert.equal((await files.read(filename)).language, language); }
 });
 test('syntax detection uses normalized MIME, filenames, file headers and ordered flat rules', () => {
  const { fileType } = require('../../lib/file-type.cjs');
  const { languageRuleLine } = require('../../lib/editor-language.mjs');
  const detect = (name, mime, content = '', rules = '') => fileType(name, Buffer.from(content), {}, mime, rules);
  for (const [name, mime, content, language] of [
    ['source', ' Text/X-CSRC; charset=UTF-8 ', '', 'c'],
    ['.bashrc', 'text/plain', '', 'shell'],
    ['Dockerfile.dev', 'text/plain', '', 'dockerfile'],
    ['Makefile', 'text/x-makefile', '', 'makefile'],
    ['rules.mk', 'text/plain', '', 'makefile'],
    ['unit.service', 'text/x-systemd-unit', '', 'properties files'],
    ['App.tsx', 'text/javascript', 'export const App = () => <div />;', 'tsx'],
    ['tiles.tsx', 'application/x-tiled-tsx', '<?xml version="1.0"?><tileset />', 'xml'],
    ['SETTINGS.JSON', 'text/plain', '', 'json'],
    ['script', 'text/plain', '#!/usr/bin/env -S python3 -u\nprint(1)', 'python'],
    ['config', 'text/plain', '{"abc": 123}', 'json'],
    ['page', 'application/octet-stream', '<!DOCTYPE html><html></html>', 'html'],
    ['layout', 'text/plain', '<?xml version="1.0"?><layout />', 'xml'],
    ['paper', 'application/x-tex', '', 'latex'],
    ['diff', 'text/x-patch', '', 'diff'],
    ['note', 'text/plain', 'notes are not code', 'plain'],
  ]) assert.equal(detect(name, mime, content).language, language, name);

  const rules = '# Local assignments\n'
    + 'mime\ttext/plain\tmarkdown\n'
    + 'extension\tthing\tjson\n'
    + languageRuleLine('/notes/sub/a.thing', 'toml', 'directory')
    + languageRuleLine('/agent/a\twith\\literal.thing', 'python', 'filename');
  assert.equal(detect('/notes/sub/child/a.thing', 'text/plain', '', rules).language, 'toml');
  assert.equal(detect('/notes/sub-other/a.thing', 'text/plain', '', rules).language, 'json');
  assert.equal(detect('/agent/a\twith\\literal.thing', 'text/plain', '', rules).language, 'python');
  assert.equal(detect('/other/anything', 'text/plain', '', rules).language, 'markdown');
  assert.equal(detect('/other/doc.pdf', 'application/pdf', '', 'extension\tpdf\tmarkdown').viewer, 'pdf');
 });
 test('extensionless dictionary notes keep their links and resolve within the selected folder', async () => {
  const { fileType } = require('../../lib/file-type.cjs');
  const { dictionaryNote, resolveLocalLink, wikiReference } = require('../../lib/wiki-link.mjs');
  const detect = (name, content) => fileType(name, Buffer.from(content), {}, 'text/plain');
  assert.equal(detect('less', '# less\n\n[[_3c|<]]\n').language, 'markdown');
  assert.equal(detect('_3c', '# <\n\n∎\n').dictionary, true);
  assert.equal(detect('profile', '# shell\n\n[[ yes ]]\n').language, 'shell');
  assert.equal(detect('less', '# less\n\n[[_3c|<]]\n').viewer, null);
  assert.deepEqual(wikiReference(' _3c | < '), { href: '_3c', label: '<', labelStart: 7, labelEnd: 8 });
  const term = '# model\r\n\r\n[[form]]\r\n[[thing]]\r\n[[rule|rule]] @ [hns]\r\n[[study]] @ [my-lab.2]\r\n';
  assert.equal(detect('model', term).dictionary, true);
  assert.deepEqual(dictionaryNote(term).senses.map(sense => [sense.words[0].href, sense.scope]),
    [['form', null], ['thing', null], ['rule', 'hns'], ['study', 'my-lab.2']]);
  assert.equal(dictionaryNote('# <\n\n∎\n').senses[0].primitive, true);
  assert.equal(dictionaryNote('# model\n\n[[form]]\n\nAn ordinary paragraph.'), null);
  const entries = ['less', 'less.md', 'sub/closest.md', 'child/other.md', '_3c'].map(name =>
    ({ name: name.split('/').at(-1), path: '/dict/' + name, directory: false }));
  const folders = ['sub', 'child'].map(name => ({ name, path: '/dict/' + name, directory: true }));
  const files = [...entries, ...folders];
  const resolve = (name, wiki = true) => resolveLocalLink({ name, directory: '/dict/sub', root: '/dict', wiki,
    stat: async path => {
      const chosen = files.find(item => item.path === path);
      if (!chosen) throw new Error('ENOENT');
      return chosen;
    },
    list: async dir => files.filter(item => item.path.slice(0, item.path.lastIndexOf('/')) === dir),
  });
  assert.equal((await resolve('less')).path, '/dict/less');
  assert.equal((await resolve('closest')).path, '/dict/sub/closest.md');
  assert.equal((await resolve('closest', false)).path, '/dict/sub/closest.md');
  assert.equal((await resolve('/less', false)).path, '/dict/less');
  assert.equal((await resolve('/_3c')).path, '/dict/_3c');
  assert.equal((await resolve('other')).path, '/dict/child/other.md');
  await assert.rejects(() => resolve('../../other'), /leaves this folder view/);
 });
 test('text saves preserve symlinks; conflicts and filename collisions preserve the existing data', async t => {
  const base = await fixture(t), filename = path.join(base, 'one'), alias = path.join(base, 'alias'), other = path.join(base, 'two');
  await files.create(filename); await fs.symlink(filename, alias); await fs.writeFile(other, 'other');
  const original = await files.read(alias); await files.save(alias, 'first', original.modified);
  assert.equal((await fs.lstat(alias)).isSymbolicLink(), true); assert.equal(await fs.readFile(filename, 'utf8'), 'first');
  await assert.rejects(files.save(alias, 'bad', original.modified + ':stale'), /changed on disk/);
  await assert.rejects(files.move(filename, other), /already exists/);
  assert.equal(await fs.readFile(other, 'utf8'), 'other');
  await fs.unlink(other);
  await assert.rejects(files.save(other, 'unexpected resurrection', 1), /removed from disk/);
 });
 test('binary files are never decoded as editable text; newly created files have no imposed extension', async t => {
  const base = await fixture(t), binary = path.join(base, 'binary'), plain = path.join(base, 'boop');
  await fs.writeFile(binary, Buffer.from([0, 1, 2, 3])); await files.create(plain);
  assert.equal((await files.read(binary)).kind, 'binary'); assert.equal((await files.read(plain)).kind, 'text');
  assert.deepEqual((await fs.readdir(base)).sort(), ['binary', 'boop']);
 });

test('Text opens in the editor even with a viewer available, and binary opens honor the requested action', async t => {
  const base = await fixture(t), fixtures = require('../../test/viewer-fixtures.cjs')();
  const previewBinary = { binaryAction: 'preview' };
  for (const name of ['preview.svg', 'preview.csv', 'preview.tsv']) {
    const filename = path.join(base, name); await fs.writeFile(filename, fixtures[name]);
    const file = await files.read(filename);
    assert.equal(file.kind, 'text', name);
    assert.equal(file.viewer, null, name);
    assert.equal(file.content, Buffer.from(fixtures[name]).toString('utf8'), name);
    assert.equal((await files.read(filename, {}, '', previewBinary)).kind, 'text', name);
  }
  for (const name of ['preview.xlsx', 'preview.wav', 'preview.webm']) {
    const filename = path.join(base, name); await fs.writeFile(filename, fixtures[name]);
    const file = await files.read(filename);
    assert.equal(file.kind, 'binary', name);
    assert.equal(file.content, undefined, name); assert.equal(file.bytes, undefined, name);
  }
  for (const [name, kind] of [['preview.svg', 'image'], ['preview.webm', 'video']]) {
    const preview = await files.read(path.join(base, name), {}, '', { previewMedia: true });
    assert.equal(preview.kind, kind, name);
    assert.equal(preview.bytes, undefined, name);
  }
  assert.equal((await files.read(path.join(base, 'preview.webm'), {}, '', previewBinary)).kind, 'video');
  const filename = path.join(base, 'document'); await fs.writeFile(filename, fixtures['preview.pdf']);
  assert.equal((await files.read(filename)).kind, 'binary');
  const file = await files.read(filename, { pdf_open: 'preview' });
  assert.equal(file.mime, 'application/pdf'); assert.equal(file.kind, 'pdf');
  assert.deepEqual(Buffer.from(file.bytes), fixtures['preview.pdf']);
  assert.equal((await files.read(filename, { pdf_open: 'external' }, '', previewBinary)).kind, 'pdf');
  assert.equal((await files.read(filename, { pdf_open: 'preview' }, '', { binaryAction: 'external' })).kind, 'binary');
});
test('Names and MIME guide highlighting while text detection validates the entire file', async t => {
  const base = await fixture(t);
  for (const [name, content, language] of [
    ['Makefile', 'all:\n\t@printf hello\n', 'makefile'],
    ['chapter.tex', '\\section{Chapter}\n', 'latex'],
    ['run', '#!/bin/sh\necho hello\n', 'shell'],
    ['a.newtype', 'Plain text in an unregistered format.\n', 'plain'],
    ['pretend.zip', 'Readable prose with an archive suffix.\n', 'plain'],
  ]) {
    const filename = path.join(base, name);
    await fs.writeFile(filename, content);
    const file = await files.read(filename);
    assert.equal(file.kind, 'text', name);
    assert.equal(file.content, content, name);
    assert.equal(file.language, language, name);
  }
  const disguised = path.join(base, 'disguised.md');
  await fs.writeFile(disguised, Buffer.concat([Buffer.alloc(8192, 0x41), Buffer.from([1, 2, 3, 4])]));
  assert.equal((await files.read(disguised)).kind, 'binary');
});
test('Saves retain Unicode encoding and preserve the current disk version check', async t => {
  const { encodeTextFile } = require('../../lib/text-file.mjs');
  const base = await fixture(t);
  assert.equal(Buffer.from(encodeTextFile('A', 'utf-32le')).toString('hex'), 'fffe000041000000');
  assert.equal(Buffer.from(encodeTextFile('A', 'utf-32be')).toString('hex'), '0000feff00000041');
  for (const encoding of ['utf-8-bom', 'utf-16le', 'utf-16be', 'utf-32le', 'utf-32be', 'utf-16le-no-bom', 'utf-16be-no-bom']) {
    const filename = path.join(base, encoding);
    const content = 'A longer ASCII sentence with שלום 🌱\r\n';
    const original = encodeTextFile(content, encoding);
    await fs.writeFile(filename, original);
    const opened = await files.read(filename);
    assert.equal(opened.kind, 'text', encoding);
    assert.equal(opened.content, content, encoding);
    assert.equal(opened.encoding, encoding, encoding);
    assert.equal(opened.newline, '\r\n', encoding);
    await files.save(filename, content + 'Saved\r\n', opened.modified);
    assert.deepEqual(await fs.readFile(filename), Buffer.from(encodeTextFile(content + 'Saved\r\n', encoding)));
    await assert.rejects(files.save(filename, content, opened.modified), /changed on disk/);
  }
});
 test('CLI shares file operations, accepts Obsidian-style args, and dispatches adjacent executables', async t => {
  const base = await fixture(t), bin = path.join(base, 'bin'); await fs.mkdir(bin);
  const filename = path.join(base, 'boop');
  const cli = async args => (await exec(process.execPath, [path.join(root, '../tools/default/cli.cjs'), ...args], { cwd: base, env: { ...process.env, YHWH_BIN: bin } })).stdout;
  await cli(['create', `path=${filename}`, 'content=hello']); await cli(['append', filename, ' world']);
  assert.equal(await cli(['read', filename]), 'hello world');
  await fs.writeFile(path.join(bin, 'yhwh-three'), '#!/bin/sh\nprintf "three:%s" "$1"\n', { mode: 0o755 });
  assert.equal(await cli(['three', 'works']), 'three:works'); assert.match(await cli(['commands']), /^three$/m);
 });
 test('Bash completion discovers the same adjacent yhwh-* commands', async t => {
  const base = await fixture(t), bin = path.join(base, 'bin'); await fs.mkdir(bin);
  await fs.writeFile(path.join(bin, 'yhwh'), '#!/bin/sh\nexec '+quote(path.join(root, '../../bin/yhwh'))+' \"$@\"\n', { mode: 0o755 });
  await fs.writeFile(path.join(bin, 'yhwh-three'), '#!/bin/sh\n', { mode: 0o755 });
  const output = await exec('bash', ['--noprofile', '--norc', '-c', `source ${quote(path.join(root, '../../lib/bash/completions/yhwh.bash'))}\nCOMP_WORDS=(yhwh thr); COMP_CWORD=1; _yhwh_complete; printf '%s\\n' "\${COMPREPLY[@]}"`], { env: { ...process.env, PATH: `${bin}:${process.env.PATH}` } });
  assert.match(output.stdout, /^three$/m);
 });
 test('real shell cd and file-manager cd share cwd; navigation waits for a foreground command', { timeout: 12000 }, async t => {
  const base = await fixture(t), other = path.join(base, "quoted ' %20 # directory"); await fs.mkdir(other);
  const state = path.join(base, 'tab'), profile = path.join(base, 'configuration');
  await fs.mkdir(state); await fs.mkdir(path.join(profile, 'etc'), { recursive: true });
  await fs.writeFile(path.join(profile, 'etc/profile'), 'yhwh_at_rc=.at\nyhwh_cd() { printf "hook:%s\\n" "$PWD"; }\n');
  await fs.mkdir(path.join(other, 'bin'));
  await fs.writeFile(path.join(other, '.at'), 'abe() { printf "from-at\\n"; }\n');
  const anchorFile = path.join(state, '@');
  await fs.writeFile(anchorFile, base);
  const tools = path.join(base, 'tools');
  await fs.mkdir(tools);
  await fs.writeFile(path.join(tools, 'lordhavemercy'), '#!/bin/sh\nprintf "linked prompt: "\ncat\n', { mode: 0o700 });
  await fs.writeFile(path.join(base, '.bashrc'), 'export PATH="$HOME/tools:$PATH"\nalias abealias="printf alias-active"\n');
  const env = { ...process.env, HOME: base, SHELL: 'bash', YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '0', yhwh_home_rc: 'yes', YHWH_SYSTEM_CONFIG: path.join(base, 'system'), YHWH_CONFIG_HOME: profile, YHWH_USER_PREFIX: profile, HISTFILE: '/dev/null' };
  const child = spawn(process.execPath, [path.join(root, '../tools/default/terminal-host.cjs')], { env, stdio: ['ignore', 'ignore', 'pipe', 'ipc'] });
  t.after(() => { if (child.connected) child.disconnect(); });
  const messages = []; let stderr = ''; child.stderr.on('data', data => stderr += data); child.on('message', message => messages.push(message));
  async function until(predicate) { for (let i = 0; i < 150; i++) { if (predicate()) return; if (child.exitCode !== null) throw new Error(stderr || 'Shell host exited'); await new Promise(resolve => setTimeout(resolve, 40)); } throw new Error('Timed out waiting for shell event'); }
  child.send({ type: 'start', id: 'one', cwd: base, env: { YHWH_TAB_ANCHOR: anchorFile } });
  await until(() => messages.some(message => message.type === 'prompt'));
  assert.ok((await require('../../lib/tab-anchor.cjs').readShell(anchorFile)).includes('alias=abealias'));
  child.send({ type: 'run', id: 'one', transcript: 'live', source: 'typed="raw  shell"\nprintf "<%s>\\n" "$typed"' });
  await until(() => messages.some(message => message.type === 'workspace-live-done' && message.transcript === 'live'));
  const glass = messages.filter(message => message.type === 'workspace-live-output' && message.transcript === 'live');
  assert.equal(glass.map(message => message.data).join(''), '<raw  shell>\n');
  child.send({ type: 'write', id: 'one', data: 'printf "<%s>\\n" "tty:$typed"\r' });
  await until(() => messages.some(message => message.type === 'data' && message.data.includes('<tty:raw  shell>')));
  const { publish } = require('../../lib/prompt-cli.cjs');
  const command = await publish('Use my shell', { env, cwd: base });
  child.send({ type: 'run', id: 'one', source: command.name });
  await until(() => messages.map(message => message.data || '').join('').includes('linked prompt: Use my shell'));
  child.send({ type: 'write', id: 'one', data: `cd -- ${quote(other)}\r` });
  await until(() => messages.some(message => message.type === 'cwd' && message.cwd === other));
  messages.length = 0;
  child.send({ type: 'write', id: 'one', data: 'sleep 0.4; printf "finished\\n"\r' });
  child.send({ type: 'cd', id: 'one', cwd: base });
  await until(() => messages.some(message => message.type === 'cwd' && message.cwd === base && message.fromFiles));
  assert.equal(messages.some(message => message.data?.includes('finished')), true);
  const cdCommand = `cd -- ${quote(base)}`;
  assert.ok(!messages.map(message => message.data || '').join('').includes(cdCommand));
  child.send({ type: 'write', id: 'one', data: 'history 5; printf "HISTORY:%s\\n" checked\r' });
  await until(() => messages.map(message => message.data || '').join('').includes('HISTORY:checked'));
  assert.ok(!messages.map(message => message.data || '').join('').includes(cdCommand));
  assert.equal(messages.some(message => message.type === 'error'), false);
  await fs.writeFile(anchorFile, other);
  child.send({ type: 'anchor', id: 'one' });
  child.send({ type: 'run', id: 'one', source: 'if type -t abe; then echo LOADED; else echo CLEAN; fi\nprintf "PATH:%s\\n" "$PATH"\ncd @' });
  await until(() => messages.filter(message => message.type === 'cwd' && message.cwd === other).length === 1);
  const data = messages.map(message => message.data || '').join('');
  assert.match(data, /^CLEAN\r?$/m);
  assert.ok(!data.includes(path.join(other, 'bin')));
  assert.ok(data.includes('hook:' + other));

  if (process.platform === 'linux') {
    const alias = path.join(base, 'directory alias');
    await fs.symlink(base, alias);
    messages.length = 0;
    child.send({ type: 'write', id: 'one', data: `cd -- ${quote(alias)}\r` });
    await until(() => messages.some(message => message.type === 'cwd' && message.cwd === alias));
    messages.length = 0;
    child.send({ type: 'write', id: 'one', data: `PROMPT_COMMAND=(); builtin cd -- ${quote(other)}; sleep 1\r` });
    await until(() => messages.some(message => message.type === 'cwd' && message.cwd === other));
  }
 });

 test('world views merge shared directories and read both live book sources', async () => {
  const worlds = require('../app/worlds.cjs');
  for (const name of ['root', 'yhwh']) {
    const worldRoot = await worlds.enter(name), focus = { worldRoot, cwd: worldRoot };
    assert.equal(worlds.directory(focus, '..'), worldRoot);
    focus.cwd = path.join(worldRoot, 'usr');
    const rows = await worlds.list(focus, false);
    assert.ok(rows.some(row => row.name === 'share' && row.directory));
    assert.equal(await worlds.physical(focus, path.join(focus.cwd, 'share')), path.resolve(root, '../../mnt/we/usr/share'));
  }
  for (const name of ['sinai', 'horeb']) {
    const { items } = await worlds.books(name);
    assert.equal(items.length, 10);
    assert.equal(items[0].url, 'https://www.amazon.com/dp/B0HNQ23QKT');
    assert.equal(items[9].title, 'Dudetheyreontome');
  }
 });

 test('Three inherits shared settings and applies rc.three at each scope without changing default', async t => {
  const base = await fixture(t), user = path.join(base, 'config'), system = path.join(base, 'system'), target = path.join(base, 'work');
  await fs.mkdir(target);
  await rc(user, "/\n    font_size=19\n    motion=1\n");
  await fs.writeFile(path.join(user, 'rc.three'), "/\n    motion=0\n    title='Three only'\n", { mode:0o600 });
  await rc(path.join(target, '.yhwh'), ".\n    font_size=21\n");
  const options = { system,user };
  const ordinary = await resolveConfig(target, options), three = await resolveConfig(target, { ...options, variant:'three' });
  assert.equal(ordinary.values.motion, '1'); assert.equal(three.values.motion, '0');
  assert.equal(three.values.title, 'Three only'); assert.equal(ordinary.values.title, undefined);
  assert.equal(three.values.font_size, '21');
 });
