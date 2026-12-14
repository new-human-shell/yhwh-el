// Run with src/tools/default/headless.cjs after building the Electron app.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

(async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-ask-'));
  const workspace = path.join(home, 'root');
  const agent = path.join(home, 'codex-fixture');
  const calls = path.join(home, 'calls');
  const humans = path.join(workspace, 'HUMANS.md');
  const custom = path.join(workspace, 'review notes.md');
  const first = 'The help screen names its commands.';
  const rejected = 'The editor starts in Reading view.';
  const last = 'The manual includes the available commands.';
  const edited = 'The help screen names commands and their shortcuts.';
  let app;
  try {
    const repo = path.join(workspace, 'src', 'example-org', 'example-repo');
    await fs.mkdir(repo, { recursive: true });
    for (const directory of [workspace, repo]) execFileSync('git', ['init', '-q', directory]);
    await fs.writeFile(path.join(workspace, 'AGENTS.md'), '# Root fixture\n');
    await fs.writeFile(agent, `#!/usr/bin/env node
const fs = require('node:fs');
const output = process.argv[process.argv.indexOf('--output-last-message') + 1];
fs.appendFileSync(${JSON.stringify(calls)}, 'run\\n');
fs.writeFileSync(output, JSON.stringify({ proposals: ${JSON.stringify([first, rejected, last].map(sentence => ({ path: 'root', statements: [sentence] })))} }));
`, { mode: 0o755 });
    const env = { ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      YHWH_INTERFACE: 'default', YHWH_CONFIG_HOME: path.join(home, 'config'),
      YHWH_SYSTEM_CONFIG: path.join(home, 'system'), YHWH_DATA_DIR: path.join(home, 'data'),
      YHWH_NODE: process.execPath, YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '1', YHWH_TAB_ANCHOR: '',
      YHWH_ED_ROOT: workspace, ASK_CODEX: agent, yhwh_terminal: 'false' };
    for (const key of ['ASK_OUTPUT', 'ELECTRON_RUN_AS_NODE', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR', 'YHWH_USER_PREFIX']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(), env,
      args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', workspace] });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    const ask = page.getByRole('button', { name: 'ask', exact: true });
    const dialog = page.getByRole('dialog', { name: 'Ask', exact: true });
    const hunk = dialog.getByLabel('Proposed text');
    const generate = dialog.getByRole('button', { name: 'Generate proposals' });
    await ask.click();
    await dialog.getByText(first, { exact: false }).waitFor();
    await assert.rejects(fs.stat(humans), { code: 'ENOENT' });

    await hunk.press('e');
    const editor = dialog.getByRole('textbox', { name: 'Edit proposed addition' });
    const acceptEdit = dialog.getByRole('button', { name: 'Accept edit' });
    assert.match(await editor.inputValue(), /The help screen names its commands\./);
    await editor.fill(`root:\n\n    ${'x'.repeat(161)}`);
    await acceptEdit.click();
    await dialog.getByRole('alert').getByText(/160/).waitFor();
    await assert.rejects(fs.stat(humans), { code: 'ENOENT' });
    await editor.fill(`root:\n\n    ${edited}`);
    await acceptEdit.click();
    await dialog.getByText(rejected, { exact: false }).waitFor();
    assert.match(await fs.readFile(humans, 'utf8'), /^root:\n\n    The help screen names commands and their shortcuts\./);

    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    await ask.click();
    await dialog.getByText(rejected, { exact: false }).waitFor();
    assert.equal(await fs.readFile(calls, 'utf8'), 'run\n');
    await hunk.press('r');
    await dialog.getByText(last, { exact: false }).waitFor();
    await hunk.press('a');
    await generate.waitFor();
    const accepted = await fs.readFile(humans, 'utf8');
    assert.ok(accepted.includes(last));
    assert.ok(!accepted.includes(rejected));
    assert.equal(await fs.readFile(calls, 'utf8'), 'run\n');

    await dialog.getByRole('button', { name: 'Change', exact: true }).click();
    const output = dialog.getByRole('textbox', { name: 'Output file' });
    await output.fill('review notes.md');
    await output.press('Enter');
    await dialog.getByText(custom, { exact: true }).waitFor();
    await generate.click();
    await dialog.getByText(first, { exact: false }).waitFor();
    await dialog.getByRole('button', { name: 'Accept', exact: true }).click();
    await dialog.getByText(rejected, { exact: false }).waitFor();
    assert.ok((await fs.readFile(custom, 'utf8')).includes(first));
    assert.equal(await fs.readFile(humans, 'utf8'), accepted);
    await dialog.getByRole('button', { name: 'Close dialog' }).click();
    await ask.click();
    await dialog.getByText(custom, { exact: true }).waitFor();
    await dialog.getByText(rejected, { exact: false }).waitFor();
    assert.equal(await fs.readFile(calls, 'utf8'), 'run\nrun\n');
    console.log('Ask generation, cached review, keyboard decisions, edit validation, and output configuration passed.');
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
