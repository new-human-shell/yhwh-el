const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function pageFile(root, name, section, description) {
  const parent = path.join(root, `man${section}`);
  await fs.mkdir(parent, { recursive: true });
  await fs.writeFile(path.join(parent, `${name}.${section}`),
    `.TH ${name.toUpperCase()} ${section}\n.SH NAME\n${name} \\- ${description}\n`);
}

(async () => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-man-'));
  const home = path.join(directory, 'home'), global = path.join(directory, 'home-global');
  const local = path.join(home, 'manuals'), live = path.join(home, 'live-manuals');
  let app;
  try {
    await Promise.all([
      pageFile(local, 'manual-local-fixture', 1, 'Local manual fixture'),
      pageFile(local, 'manual-local-fixture', 7, 'Section seven fixture'),
      pageFile(global, 'manual-global-fixture', 8, 'Global manual fixture'),
      pageFile(live, 'manual-live-fixture', 1, 'Live manual fixture'),
    ]);
    await fs.symlink('manual-local-fixture.1', path.join(local, 'man1', 'manual-alias.1'));
    await fs.writeFile(path.join(home, '.bashrc'), 'export MANSECT=7:1:8\n');
    const env = { ...process.env, HOME: home, MANPATH: [local, global].join(path.delimiter),
      XDG_RUNTIME_DIR: home, YHWH_INTERFACE: 'default', YHWH_CONFIG_HOME: path.join(home, 'config'),
      YHWH_SYSTEM_CONFIG: path.join(home, 'system'), YHWH_DATA_DIR: path.join(home, 'data'), YHWH_NODE: process.execPath,
      YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '0', YHWH_ROOT_BASHRC: path.join(home, '.bashrc'), YHWH_TAB_ANCHOR: '', HISTFILE: '/dev/null' };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(), args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', home], env });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await page.waitForFunction(() => window.YHWH?.workspaceShellInput);
    const rail = page.locator('.ribbon');
    const man = rail.locator('[data-command=man]');
    await man.click();
    const manual = page.locator('#man-mode');
    const results = manual.locator('.man-results');
    const search = manual.getByRole('searchbox', { name: 'Search manuals' });
    const scope = manual.getByRole('checkbox', { name: 'Global' });
    await manual.waitFor();
    assert.equal(await page.locator('#navigation-area').isVisible(), false);
    assert.equal(await page.locator('#terminal-panel').isVisible(), false);
    assert.equal(await scope.isChecked(), true);
    assert.equal(await results.getByRole('button').count(), 9);
    await results.getByRole('button', { name: /Administration/ }).click();
    await results.getByRole('button', { name: /manual-global-fixture\(8\)/ }).waitFor();
    await manual.getByRole('button', { name: /Sections/ }).click();

    await search.fill('manual-');
    await results.getByRole('button', { name: /manual-global-fixture/ }).waitFor();
    assert.equal(await results.getByRole('button', { name: /manual-local-fixture/ }).count(), 1);
    await scope.uncheck();
    await results.getByRole('button', { name: /manual-local-fixture/ }).waitFor();
    assert.equal(await results.getByRole('button', { name: /manual-global-fixture/ }).count(), 0);
    await search.fill('manual-ali');
    await search.press('Enter');
    await manual.getByText('Local manual fixture', { exact: false }).waitFor();
    await manual.getByRole('button', { name: /Results/ }).click();
    await search.fill('manual-local');
    await search.press('Enter');
    await manual.getByText('Section seven fixture', { exact: false }).waitFor();
    await manual.getByRole('button', { name: /Results/ }).click();
    await search.fill('manual-local-fixture(1)');
    await search.press('Enter');
    await manual.getByText('Local manual fixture', { exact: false }).waitFor();

    await page.keyboard.press('Control+p');
    const palette = page.locator('#palette-search');
    await palette.fill('ls');
    await palette.press('Enter');
    await manual.waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+p');
    await palette.fill('man manual-local-fixture');
    await palette.press('Enter');
    await search.waitFor();
    assert.equal(await search.inputValue(), 'manual-local-fixture');

    await rail.locator('[data-command=tty]').click();
    const shell = page.locator('#terminal-panel .xterm-helper-textarea').first();
    await shell.press('Control+c');
    await page.keyboard.insertText(`export MANPATH='${live}'`);
    await shell.press('Enter');
    await page.waitForFunction(async () => (await window.yhwh.call('shell:prefix', window.YHWH.active().id, 'manuals')).some(page => page.name === 'manual-live-fixture'));
    await man.click();
    await search.fill('manual-');
    await results.getByRole('button', { name: /manual-live-fixture/ }).waitFor();
    assert.equal(await results.getByRole('button', { name: /manual-local-fixture/ }).count(), 0);
    console.log('Manual mode passed section browsing, scoped search, aliases, shell section order, palette commands, and live MANPATH.');
  } finally {
    await app?.close();
    await fs.rm(directory, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
