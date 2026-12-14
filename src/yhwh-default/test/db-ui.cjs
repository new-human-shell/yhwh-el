// Run with src/tools/default/headless.cjs after building the Electron app.
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

(async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-db-'));
  const enterprise = path.join(home, 'root');
  const org = path.join(enterprise, 'src', 'example-org');
  const repo = path.join(org, 'example-repo');
  const before = '# Existing output\n\nDescribe the next change.\n';
  const after = '# Next change\n\nKeep this request in the repository.';
  let app;
  try {
    const bin = path.join(enterprise, 'bin');
    const makeOnly = path.join(org, 'make-only');
    const gitOnly = path.join(org, 'git-only');
    await Promise.all([bin, repo, makeOnly, gitOnly].map(dir => fs.mkdir(dir, { recursive: true })));
    for (const dir of [repo, gitOnly]) execFileSync('git', ['init', '-q', dir]);
    await fs.writeFile(path.join(repo, 'review.md'), before);
    await fs.writeFile(path.join(repo, 'Makefile'), '.PHONY: db\ndb:\n\t@cat review.md\n');
    await fs.writeFile(path.join(makeOnly, 'Makefile'), '.PHONY: db\ndb:\n\t@echo extra\n');
    await fs.writeFile(path.join(gitOnly, 'Makefile'), '.PHONY: all\nall:\n\t@echo other\n');
    // The fixture implements the two list queries without requiring a separate Root checkout.
    await fs.writeFile(path.join(bin, 'gits'), `#!/bin/sh
[ "$*" = "-Pl" ] || exit 2
while IFS= read -r entry || [ -n "$entry" ]; do
  if [ -d "$entry/.git" ]; then printf '%s\\n' "$entry"; fi
done
`, { mode: 0o755 });
    await fs.writeFile(path.join(bin, 'makes'), `#!/bin/sh
[ "$*" = "-Pl --if db" ] || exit 2
while IFS= read -r entry || [ -n "$entry" ]; do
  if [ -f "$entry/Makefile" ] && awk '/^db:/ { found = 1 } END { exit !found }' "$entry/Makefile"; then
    printf '%s\\n' "$entry"
  fi
done
`, { mode: 0o755 });

    const env = { ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      YHWH_INTERFACE: 'default', YHWH_CONFIG_HOME: path.join(home, 'config'),
      YHWH_SYSTEM_CONFIG: path.join(home, 'system'), YHWH_DATA_DIR: path.join(home, 'data'),
      YHWH_NODE: process.execPath, YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '1', YHWH_TAB_ANCHOR: '',
      YHWH_DB_ROOT: enterprise, yhwh_terminal: 'false' };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR', 'YHWH_USER_PREFIX']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(), env,
      args: [path.resolve(__dirname, '..'), '--disable-gpu', `--cwd=${enterprise}`, '--db'] });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    const db = page.locator('#db-workspace');
    const nav = db.getByRole('navigation', { name: 'Enterprise files' });
    const output = db.locator('.db-output:visible');
    const modes = page.getByRole('navigation', { name: 'Workspace modes', exact: true });
    const dbButton = modes.getByRole('button', { name: 'db', exact: true });
    await db.waitFor();
    assert.equal(await page.locator('#files').isVisible(), false);
    await nav.getByRole('option', { name: 'example-org', exact: true }).dblclick();
    assert.equal(await nav.getByRole('option').count(), 1);
    await nav.getByRole('option', { name: 'example-repo', exact: true }).click();
    await output.getByRole('heading', { name: 'example-repo', exact: true }).waitFor();
    assert.equal(await output.getByRole('button', { name: 'Copy review prompt' }).isVisible(), true);
    const editor = output.getByLabel('Edit review notes');
    await editor.waitFor();
    await output.getByRole('button', { name: 'Source', exact: true }).click();
    assert.match(await editor.innerText(), /Existing output/);
    await editor.press('Control+a');
    await page.keyboard.insertText(after);
    await editor.press('Control+s');
    await output.getByText('Saved to EDITING-after.md').waitFor();
    assert.equal(await fs.readFile(path.join(repo, 'EDITING-before.md'), 'utf8'), before);
    assert.equal(await fs.readFile(path.join(repo, 'EDITING-after.md'), 'utf8'), after);
    assert.equal(await fs.readFile(path.join(repo, 'review.md'), 'utf8'), before);

    await modes.getByRole('button', { name: 'ed', exact: true }).click();
    await db.waitFor({ state: 'hidden' });
    await page.evaluate(file => window.YHWH.openFile(file), path.join(repo, 'review.md'));
    await page.locator('#documents .cm-content').waitFor();
    await dbButton.click();
    await editor.waitFor();
    await nav.getByRole('option', { name: 'example-repo', exact: true }).press('Control+l');
    const location = nav.getByRole('textbox', { name: 'Virtual path' });
    await location.fill('/example-org/example-repo');
    await location.press('Enter');
    await editor.waitFor();
    const initialEditor = await editor.elementHandle();
    await output.getByRole('button', { name: 'Reload', exact: true }).click();
    await page.waitForFunction(node => !node.isConnected, initialEditor);
    await initialEditor.dispose();
    await editor.waitFor();
    assert.match(await editor.innerText(), /Next change/);
    assert.equal(await page.evaluate(() => window.YHWH.active().file.name), 'review.md');

    const appTabs = page.locator('#tabs').getByRole('tab');
    const originalId = await appTabs.first().getAttribute('data-tab-id');
    assert.equal(await db.getByRole('tablist').count(), 0);
    await page.evaluate(() => window.YHWH.run('new-tab'));
    await page.waitForFunction(id => window.YHWH.active().id !== id, originalId);
    await db.waitFor({ state: 'hidden' });
    await dbButton.click();
    await nav.getByRole('option', { name: 'example-org', exact: true }).waitFor();
    assert.equal(await output.getByRole('heading', { name: 'example-repo' }).count(), 0);
    await appTabs.first().click();
    await editor.waitFor();
    assert.match(await editor.innerText(), /Next change/);
    await output.getByRole('button', { name: 'Copy review prompt' }).click();
    await page.getByText('Review prompt copied.').waitFor();
    assert.match(await app.evaluate(({ clipboard }) => clipboard.readText()), /Run make db/);
    await appTabs.nth(1).click();
    await nav.getByRole('option', { name: 'example-org', exact: true }).waitFor();
    await page.evaluate(() => window.YHWH.run('close-tab'));
    await editor.waitFor();
    assert.equal(await db.locator('.db-pane').count(), 1);

    await modes.getByRole('button', { name: 'tty', exact: true }).click();
    await page.locator('#workspace[data-shell-fullscreen] #terminals .xterm-helper-textarea').and(page.locator(':focus')).waitFor({ state: 'attached' });
    assert.equal(await db.isVisible(), false);
    assert.equal(await page.locator('#files').isVisible(), false);
    await dbButton.click();
    await editor.waitFor();
    assert.match(await editor.innerText(), /Next change/);
    console.log('Db startup, repository discovery, review drafts, separate app tabs, and tty switching passed.');
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
