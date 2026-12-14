const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { eternalCommand } = require('../../lib/eternal.cjs');
const { eternalSession } = require('../../lib/eternal-mode.cjs');
const { levelAt } = require('../../lib/levels.cjs');
const { isSamuelRuntime } = require('../../lib/runtime-mode.cjs');
const paths = require('../../lib/paths.cjs');

test('Samuel follows restricted runtime access', () => {
  assert.equal(levelAt(80).id, 'genesis');
  assert.equal(eternalSession({ uid: 1000 }).mode, 'genesis');
  assert.equal(eternalSession({ uid: 1000, permissions: 'workspace-write' }).mode, 'samuel');
  assert.deepEqual(eternalSession({ uid: 1000, permissions: 'read-only' }), {
    uid: 1000, mode: 'samuel', agent: 'codex', permissions: 'read-only', reasoning: 'maximum',
  });
  assert.deepEqual(eternalSession({ uid: 0, confined: true }), {
    uid: 0, mode: 'samuel', agent: 'codex', permissions: 'read-only', reasoning: 'maximum',
  });
});

test('a non-root process with a restricted UID map is confined', { skip: process.platform !== 'linux' }, async t => {
  const environment = ['YHWH_SANDBOX', 'APP_SANDBOX_CONTAINER_ID', 'container'].map(key => [key, process.env[key]]);
  for (const [key] of environment) delete process.env[key];
  t.after(() => {
    for (const [key, value] of environment) if (value !== undefined) process.env[key] = value;
  });
  let uidMap = '0 0 4294967295\n';
  t.mock.method(process, 'geteuid', () => 1000);
  t.mock.method(fs, 'access', async () => { throw new Error('No sandbox marker'); });
  t.mock.method(fs, 'stat', async () => ({ dev: 1, ino: 1 }));
  t.mock.method(fs, 'readFile', async filename => filename.endsWith('/uid_map') ? uidMap : '');
  assert.equal(await isSamuelRuntime(), false);
  uidMap = '1000 1000 1\n';
  assert.equal(await isSamuelRuntime(), true);
});

test('Eternal defaults to Codex with the bundled persona, YOLO mode and maximum reasoning', async t => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-codex-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const name = process.platform === 'win32' ? 'codex.exe' : 'codex';
  const file = path.join(cwd, name);
  await fs.writeFile(file, '', { mode: 0o755 });

  const uid = 1000;
  const command = await eternalCommand(cwd, { PATH: cwd }, { uid });
  const instructions = await fs.readFile(paths.etc('chat', 'AGENTS.md'), 'utf8');
  const persona = mode => fs.readFile(paths.etc('chat', mode + '.md'), 'utf8');
  const fullPrompt = async mode => 'developer_instructions=' + JSON.stringify(instructions.trimEnd() + '\n\n' + await persona(mode));
  assert.match(instructions, /You are YHWH/);
  assert.deepEqual(command, {
    file, session: { mode: 'genesis', uid, agent: 'codex', permissions: 'yolo', reasoning: 'maximum' },
    args: [
      '-c', await fullPrompt('genesis'),
      '-c', 'model_reasoning_effort="max"', '--dangerously-bypass-approvals-and-sandbox',
    ],
  });
  const prompt = 'Explain this workspace pane.';
  const prompted = await eternalCommand(cwd, { PATH: cwd }, { uid, prompt });
  assert.deepEqual(prompted.args, [...command.args, '--', prompt]);

  const env = { YHWH_CODEX: './' + name };
  const workspace = await eternalCommand(cwd, env, { uid, agent: 'claude', permissions: 'workspace-write', reasoning: 'medium' });
  assert.deepEqual(workspace, {
    file, session: { mode: 'samuel', uid, agent: 'codex', permissions: 'workspace-write', reasoning: 'medium' },
    args: [
      '-c', await fullPrompt('samuel'), '-c', 'model_reasoning_effort="medium"',
      '--sandbox', 'workspace-write', '--ask-for-approval', 'on-request',
    ],
  });

  const samuel = await eternalCommand(cwd, env, { uid: 0, agent: 'other', permissions: 'yolo', confined: true });
  assert.deepEqual(samuel, {
    file, session: { mode: 'samuel', uid: 0, agent: 'codex', permissions: 'read-only', reasoning: 'maximum' },
    args: ['-c', await fullPrompt('samuel'), ...command.args.slice(2, -1), '--sandbox', 'read-only', '--ask-for-approval', 'never'],
  });

  const exodus = await eternalCommand(cwd, env, { uid: 0 });
  assert.equal(exodus.session.mode, 'exodus');
  assert.equal(exodus.args[1], await fullPrompt('exodus'));
  assert.match(exodus.args[1], /Mo[\s\S]*\/mnt\/sinai[\s\S]*PID 1/);
  assert.equal(exodus.args.at(-1), '--dangerously-bypass-approvals-and-sandbox');

  await assert.rejects(eternalCommand(cwd, { YHWH_CODEX: 'missing-codex', PATH: cwd }), /Install Codex on PATH/);
});

test('Eternal passes backend-independent settings to a launcher on PATH', async t => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-backend-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const agent = 'custom-backend';
  const file = path.join(cwd, agent);
  await fs.writeFile(file, '', { mode: 0o755 });

  const options = { uid: 1000, agent, permissions: 'yolo', reasoning: 'high' };
  const command = await eternalCommand(cwd, { PATH: cwd }, options);
  assert.deepEqual(command, {
    file, session: { mode: 'genesis', uid: 1000, agent, permissions: 'yolo', reasoning: 'high' },
    args: [],
    env: {
      YHWH_MODE: 'genesis',
      YHWH_BACKEND_PERMISSIONS: 'yolo',
      YHWH_BACKEND_REASONING: 'high',
      YHWH_AGENT_INSTRUCTIONS: paths.etc('chat', 'AGENTS.md'),
      YHWH_MODE_INSTRUCTIONS: paths.etc('chat', 'genesis.md'),
    },
  });
  assert.deepEqual(await eternalCommand(cwd, {}, { ...options, agent: file }), {
    ...command, session: { ...command.session, agent: file },
  });
  await assert.rejects(
    eternalCommand(cwd, { PATH: cwd }, { agent: 'missing-backend' }),
    /Install the Eternal backend missing-backend on PATH/,
  );
});

test('Claude Code uses the interactive CLI and refuses root YOLO', async t => {
  const cwd = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-claude-'));
  t.after(() => fs.rm(cwd, { recursive: true, force: true }));
  const file = path.join(cwd, 'claude fixture');
  await fs.writeFile(file, '', { mode: 0o755 });
  const env = { YHWH_CLAUDE: file };
  const options = { agent: 'claude', uid: 1000 };
  const command = await eternalCommand(cwd, env, options);
  assert.equal(command.file, file);
  assert.equal(command.session.mode, 'genesis');
  assert.equal(command.args[0], '--append-system-prompt');
  assert.match(command.args[1], /Call the operator Abe/);
  assert.deepEqual(command.args.slice(2), ['--effort', 'max', '--permission-mode', 'bypassPermissions', '--settings', '{"sandbox":{"enabled":false}}']);
  await assert.rejects(eternalCommand(cwd, env, { ...options, uid: 0 }), /Choose Codex for Exodus/);
});
