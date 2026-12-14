const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

(async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-env-ui-'));
  const place = path.join(home, 'tools');
  const profile = path.join(home, 'prefixes');
  await fs.mkdir(path.join(place, 'bin'), { recursive: true });
  await fs.writeFile(profile, place + '\n');
  let app;
  try {
    const env = {
      ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      YHWH_INTERFACE: 'default', YHWH_CONFIG_HOME: path.join(home, 'config'),
      YHWH_SYSTEM_CONFIG: path.join(home, 'system'), YHWH_DATA_DIR: path.join(home, 'data'),
      YHWH_NODE: process.execPath, YHWH_SHELL: 'bash', YHWH_TAB_ANCHOR: '',
      PREFIX_FILE: profile, PREFIXES: place, PREFIX: path.join(home, '.global'),
    };
    for (const key of ['YHWH_NO_SHELL_RC', 'ELECTRON_RUN_AS_NODE', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR', 'YHWH_USER_PREFIX']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(), env,
      args: [path.resolve(__dirname, '..'), '--disable-gpu', `--cwd=${home}`] });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await page.waitForFunction(() => Boolean(window.YHWH?.active()));
    const modes = page.getByRole('navigation', { name: 'Workspace modes', exact: true });
    const envButton = modes.getByRole('button', { name: 'env', exact: true });
    const editor = page.locator('#env-mode');
    await envButton.click();
    await editor.getByRole('heading', { name: 'Environment', exact: true }).waitFor();
    assert.equal(await page.locator('#files').isVisible(), false);
    assert.equal(await page.locator('#terminal-panel').isVisible(), false);

    const prefixes = editor.locator('[data-variable=PREFIXES]');
    await prefixes.getByRole('checkbox').uncheck();
    await prefixes.getByRole('button', { name: 'Save', exact: true }).click();
    await prefixes.getByRole('button', { name: 'Undo changes' }).waitFor({ state: 'hidden' });
    assert.match(await fs.readFile(profile, 'utf8'), /# yhwh-disabled-prefix .*\/tools/);
    assert.equal(await prefixes.getByRole('checkbox').isChecked(), false);

    const prefix = editor.locator('[data-variable=PREFIX]');
    await prefix.getByRole('textbox').fill(place);
    await prefix.getByRole('button', { name: 'Save', exact: true }).click();
    await prefix.getByRole('button', { name: 'Undo changes' }).waitFor({ state: 'hidden' });
    assert.ok((await fs.readFile(path.join(home, '.rc'), 'utf8')).includes(`export PREFIX='${place}'`));

    const commands = editor.locator('[data-variable=PATH]');
    const added = path.join(home, 'missing-bin');
    await commands.getByRole('button', { name: 'Add row', exact: true }).click();
    const rows = commands.locator('li');
    const newRow = rows.last();
    await newRow.getByRole('textbox').fill(added);
    await newRow.getByRole('checkbox').uncheck();
    const previous = rows.nth(await rows.count() - 2);
    await newRow.locator('.env-drag').dragTo(previous.locator('.env-drag'));
    assert.equal(await previous.getByRole('textbox').inputValue(), added);
    await commands.getByRole('button', { name: 'Save', exact: true }).click();
    await commands.getByRole('button', { name: 'Undo changes' }).waitFor({ state: 'hidden' });
    assert.equal(await previous.getByRole('checkbox').isChecked(), false);
    await previous.getByText('Directory does not exist.').waitFor();

    await editor.getByRole('textbox', { name: 'Variable name' }).fill('YHWH_TEST_COLOR');
    await editor.getByRole('textbox', { name: 'Variable value' }).fill('blue sky');
    await editor.getByRole('button', { name: 'Add variable' }).click();
    await editor.locator('summary').filter({ hasText: 'YHWH_TEST_COLOR' }).waitFor();
    await editor.getByRole('searchbox').fill('lue sk');
    assert.equal(await editor.locator('summary').count(), 1);
    assert.equal(await editor.getByRole('heading', { name: 'PATH', exact: true }).isVisible(), false);

    await modes.getByRole('button', { name: 'tty', exact: true }).click();
    await page.locator('#terminal-panel .xterm').waitFor();
    await page.evaluate(() => window.yhwh.call('terminal:run', window.YHWH.active().id, "export YHWH_LIVE_TEST='bright amber'"));
    await page.waitForFunction(async () => {
      const result = await window.yhwh.call('environment:get', window.YHWH.active().id);
      return result.variables.some(row => row.name === 'YHWH_LIVE_TEST' && row.value === 'bright amber');
    });
    await envButton.click();
    await editor.getByRole('searchbox').fill('bright am');
    await editor.locator('summary').filter({ hasText: 'YHWH_LIVE_TEST' }).waitFor();
    console.log('Environment mode, profile checkboxes, rc exports, and live shell search passed.');
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
