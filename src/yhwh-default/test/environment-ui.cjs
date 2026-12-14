const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { _electron: electron } = require('playwright');

(async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-env.ui-'));
  const place = path.join(home, 'tools');
  const installation = path.join(home, '.global');
  const movedInstallation = path.join(home, 'other install');
  const rc = path.join(home, '.rc');
  await Promise.all([fs.mkdir(path.join(place, 'bin'), { recursive: true }), fs.mkdir(movedInstallation)]);
  let app;
  try {
    const env = {
      ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      YHWH_INTERFACE: 'default', YHWH_CONFIG_HOME: path.join(home, 'config'),
      YHWH_SYSTEM_CONFIG: path.join(home, 'system'), YHWH_DATA_DIR: path.join(home, 'data'),
      YHWH_NODE: process.execPath, YHWH_SHELL: 'bash', YHWH_TAB_ANCHOR: '',
      PREFIX: installation,
      YHWH_TEST_PATHS: `--config=${home}/settings:${home}:~/literal:/opt${home}/outside:${home}-other`,
    };
    for (const key of ['YHWH_NO_SHELL_RC', 'ELECTRON_RUN_AS_NODE', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR', 'YHWH_USER_PREFIX', 'PREFIX_FILE', 'PREFIXES', 'CDPATH']) delete env[key];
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
    const prefix = editor.locator('[data-variable=PREFIX]');
    const commands = editor.locator('[data-variable=PATH]');
    const tabs = editor.getByRole('tablist', { name: 'Environment views' });
    const tab = name => tabs.getByRole('tab', { name, exact: true });
    const headings = () => editor.getByRole('tabpanel').getByRole('heading', { level: 2 }).allTextContents();
    const save = async section => {
      await section.getByRole('button', { name: 'Save', exact: true }).click();
      await editor.locator('.env-content[inert]').waitFor({ state: 'detached' });
      await section.locator('button[title="Undo changes"]').waitFor({ state: 'hidden' });
    };
    assert.equal(await tab('All').getAttribute('aria-selected'), 'true');
    await tab('All').press('ArrowRight');
    assert.equal(await tab('Prefixes').getAttribute('aria-selected'), 'true');
    await prefix.getByRole('textbox').waitFor().catch(async error => {
      const status = await editor.getByRole('status').textContent();
      if (status) throw new Error(status, { cause: error });
      throw error;
    });
    assert.deepEqual(await headings(), ['PREFIXES', 'PREFIX']);
    assert.equal(await prefix.getByRole('textbox').inputValue(), '~/.global');
    const defaultPrefixes = await prefixes.getByRole('textbox').evaluateAll(inputs => inputs.map(input => input.value));
    for (const directory of ['/', '/usr', '/usr/local', '~/src/exec', '~/src/personal', '~/src/secret']) {
      assert.ok(defaultPrefixes.includes(directory), `Expected default prefix ${directory}`);
    }
    await prefixes.getByRole('button', { name: 'Add row', exact: true }).click();
    await prefixes.getByRole('textbox').last().fill('~/tools');
    await save(prefixes);
    await prefixes.getByRole('checkbox', { name: 'Enable ~/tools', exact: true }).waitFor();

    await tab('Paths').click();
    assert.deepEqual(await headings(), ['PATH', 'LD_LIBRARY_PATH', 'PYTHONPATH', 'MANPATH']);
    const derived = commands.locator('.env-projected').filter({ has: page.getByRole('checkbox', { name: 'Enable ~/tools/bin', exact: true }) });
    assert.equal(await derived.getByRole('textbox').inputValue(), '~/tools/bin');
    assert.equal(await derived.getByRole('textbox').evaluate(input => input.readOnly), true);
    const beforeMove = Number(await derived.getAttribute('data-index'));
    await derived.getByRole('button', { name: beforeMove ? 'Move up' : 'Move down', exact: true }).click();
    const afterMove = beforeMove ? beforeMove - 1 : 1;
    assert.equal(Number(await derived.getAttribute('data-index')), afterMove);
    await save(commands);
    assert.equal(Number(await derived.getAttribute('data-index')), afterMove);

    const search = editor.getByRole('searchbox');
    for (const query of ['~/tools/bin', path.join(place, 'bin')]) {
      await search.fill(query);
      assert.equal(await commands.getByRole('textbox').inputValue(), '~/tools/bin');
    }
    await search.clear();
    await derived.getByRole('checkbox').uncheck();
    await save(commands);
    assert.equal(await derived.getByRole('checkbox').isChecked(), false);

    await tab('CDPATH').click();
    assert.deepEqual(await headings(), ['CDPATH']);
    const cdPath = editor.locator('[data-variable=CDPATH]');
    await cdPath.getByRole('button', { name: 'Add row', exact: true }).click();
    await cdPath.getByRole('textbox').last().fill('~/tools');
    await save(cdPath);
    assert.equal(await cdPath.getByRole('checkbox', { name: 'Enable ~/tools', exact: true }).isChecked(), true);

    await tab('~/.rc').click();
    assert.equal(await search.isVisible(), false);
    assert.equal(await editor.locator('.env-source code').textContent(), await fs.readFile(rc, 'utf8'));
    assert.equal((await fs.lstat(rc)).isSymbolicLink(), true);
    assert.equal(execFileSync('git', ['-C', installation, 'log', '-1', '--format=%s'], { encoding: 'utf8', env }).trim(), 'etc/rc');

    await tab('All').click();

    const paths = editor.locator('.env-variable').filter({ hasText: 'YHWH_TEST_PATHS' });
    const shortened = `--config=~/settings:~:~/literal:/opt${home}/outside:${home}-other`;
    assert.equal(await paths.locator('.env-value-summary').textContent(), shortened);
    await paths.locator('summary').click();
    const pathValue = paths.getByRole('textbox');
    assert.equal(await pathValue.inputValue(), shortened);
    await pathValue.press('End');
    await page.keyboard.insertText('/extra');
    await save(paths);
    await editor.locator('summary').filter({ hasText: 'YHWH_TEST_PATHS' }).getByText(`${shortened}/extra`, { exact: true }).waitFor();

    const toolPrefix = prefixes.getByRole('checkbox', { name: 'Enable ~/tools', exact: true });
    await toolPrefix.uncheck();
    await save(prefixes);
    assert.equal(await toolPrefix.isChecked(), false);
    await toolPrefix.check();
    await save(prefixes);

    await prefix.getByRole('textbox').fill('~/other install');
    await save(prefix);
    assert.equal(await prefix.getByRole('textbox').inputValue(), '~/other install');
    assert.equal(await fs.realpath(rc), path.join(movedInstallation, 'etc', 'rc'));

    const added = path.join(home, 'missing-bin');
    await commands.getByRole('button', { name: 'Add row', exact: true }).click();
    const rows = commands.locator('li');
    const newRow = rows.last();
    await newRow.getByRole('textbox').fill(added);
    assert.equal(await newRow.getByRole('textbox').inputValue(), '~/missing-bin');
    await newRow.getByRole('checkbox').uncheck();
    const previous = rows.nth(await rows.count() - 2);
    await newRow.locator('.env-drag').dragTo(previous.locator('.env-drag'));
    assert.equal(await previous.getByRole('textbox').inputValue(), '~/missing-bin');
    await save(commands);
    assert.equal(await previous.getByRole('checkbox').isChecked(), false);
    await previous.getByText('Directory does not exist.').waitFor();

    await editor.getByRole('textbox', { name: 'Variable name' }).fill('YHWH_TEST_COLOR');
    const newValue = editor.getByRole('textbox', { name: 'Variable value' });
    await newValue.fill(`blue sky:${home}/colors`);
    assert.equal(await newValue.inputValue(), 'blue sky:~/colors');
    await editor.getByRole('button', { name: 'Add variable' }).click();
    await editor.locator('summary').filter({ hasText: 'YHWH_TEST_COLOR' }).waitFor();
    await editor.getByRole('searchbox').fill('lue sk');
    assert.equal(await editor.locator('summary').count(), 1);
    assert.equal(await editor.getByRole('heading', { name: 'PATH', exact: true }).isVisible(), false);

    await modes.getByRole('button', { name: 'tty', exact: true }).click();
    await page.locator('#terminal-panel .xterm').waitFor();
    await page.evaluate(() => window.yhwh.call('terminal:run', window.YHWH.active().id,
      'export YHWH_LIVE_PATH="$PATH" YHWH_LIVE_CDPATH="$CDPATH"; export HOME="$HOME/tab-home"; export YHWH_LIVE_TEST="bright amber:$HOME/tools"'));
    await page.waitForFunction(async ({ home, place, value }) => {
      const result = await window.yhwh.call('environment:get', window.YHWH.active().id);
      const variables = Object.fromEntries(result.variables.map(({ name, value }) => [name, value]));
      return variables.YHWH_LIVE_TEST === `bright amber:${home}/tab-home/tools`
        && variables.YHWH_LIVE_CDPATH === place
        && !variables.YHWH_LIVE_PATH.split(':').includes(`${place}/bin`)
        && variables.YHWH_LIVE_PATH.split(':').includes(`${place}/lib/bash`)
        && variables.YHWH_TEST_PATHS === `${value}/extra`
        && variables.YHWH_TEST_COLOR === `blue sky:${home}/colors`;
    }, { home, place, value: env.YHWH_TEST_PATHS });
    await envButton.click();
    await editor.getByRole('searchbox').fill('bright am');
    await editor.locator('summary').filter({ hasText: 'YHWH_LIVE_TEST' }).getByText('bright amber:~/tools', { exact: true }).waitFor();
    console.log('Environment tabs, home paths, projected entries, rc source and live shell exports passed.');
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
