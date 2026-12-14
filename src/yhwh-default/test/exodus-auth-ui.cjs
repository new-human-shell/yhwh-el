// Run with src/tools/default/headless.cjs. The Electron fixture never runs sudo authentication.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');
const { submitExodusPassword } = require('./exodus-fixture.cjs');

async function verify() {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-exodus-ui-'));
  let app;
  try {
    const env = { ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      YHWH_INTERFACE: 'default', YHWH_CONFIG_HOME: path.join(home, 'config'), YHWH_SYSTEM_CONFIG: path.join(home, 'system'),
      YHWH_DATA_DIR: path.join(home, 'data'), YHWH_NODE: process.execPath, YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '1',
      YHWH_TAB_ANCHOR: '' };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(),
      args: [require.resolve('./exodus-fixture.cjs'), '--disable-gpu', '--cwd', home], env });
    const page = await app.firstWindow();
    page.on('pageerror', error => console.error(error.message));
    page.setDefaultTimeout(10000);
    try {
      await page.waitForFunction(() => window.YHWH?.commands.has('mount-directory'));
    } catch (error) {
      console.error('Startup status:', await page.locator('#toast').textContent());
      throw error;
    }
    const button = label => page.getByRole('button', { name: label, exact: true });
    const chooseLevel = async value => {
      await page.locator('#mode-name').click();
      await page.locator(`#dialog [data-energy="${value}"]`).click();
    };
    const level = () => page.locator('body').getAttribute('data-level');
    await chooseLevel(100);
    await page.waitForFunction(() => document.body.dataset.level === 'genesis');
    await button('/mnt').click();
    await page.getByRole('status').filter({ hasText: 'Permission denied' }).waitFor();
    assert.equal(await button('/mnt/sinai').count(), 0);

    const note = path.join(home, 'before-exodus.md');
    await fs.writeFile(note, '# Before Exodus\n');
    await page.evaluate(filename => window.YHWH.openFile(filename), note);
    await page.waitForFunction(() => window.YHWH.active().file?.name === 'before-exodus.md');
    const originalTab = await page.evaluate(() => window.YHWH.active().id);
    const starts = await app.evaluate(() => globalThis.exodusTerminalStarts);

    const dialog = page.getByRole('dialog', { name: 'Enter Exodus mode?', exact: true });
    const password = dialog.getByLabel('Password:', { exact: true });
    await chooseLevel(120);
    await dialog.waitFor();
    await page.waitForFunction(() => document.activeElement.id === 'exodus-password');
    assert.equal(await password.getAttribute('type'), 'password');
    assert.equal(await level(), 'genesis');
    assert.deepEqual((await app.evaluate(() => globalThis.exodusRequests)).filter(request => request.action === 'authenticate'), []);
    assert.equal(await page.locator('.workspace-command-surface input[type="password"]:visible').count(), 0);
    assert.equal(await page.locator('#terminal-panel').isVisible(), false);
    await dialog.evaluate(async element => {
      const sources = [...[element, ...element.querySelectorAll('*')].flatMap(node =>
        [null, '::before', '::after', '::backdrop'].map(pseudo => getComputedStyle(node, pseudo).backgroundImage)
      ), ...Array.from(element.querySelectorAll('img'), image => image.src)];
      const src = sources.map(source => /url\(["']?([^"')]+)["']?\)/.exec(source)?.[1] || source)
        .find(value => /sinai[^/]*\.(png|jpe?g|webp)(?:$|\?)/i.test(value));
      if (!src) throw new Error('The Exodus dialog is missing its Sinai image.');
      const image = new Image();
      image.src = src;
      await image.decode();
    });

    await password.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await level(), 'genesis');
    assert.equal(await page.evaluate(() => window.YHWH.active().file?.name), 'before-exodus.md');

    await chooseLevel(120);
    await password.fill('wrong fixture password');
    await password.press('Enter');
    await page.locator('#exodus-auth-status').filter({ hasText: /password|denied/i }).waitFor();
    assert.equal(await dialog.isVisible(), true);
    assert.equal(await password.inputValue(), '');
    assert.equal(await level(), 'genesis');

    await submitExodusPassword(page);
    await page.waitForFunction(() => document.body.dataset.level === 'exodus');
    const welcome = page.locator('.document-content:visible > .welcome');
    await welcome.getByText(/promised L&&D/).waitFor();
    assert.match(await welcome.innerText(), /OS[\s\S]*\/mnt\/sinai[\s\S]*L&&D[\s\S]*L\|\|D/);
    const exodusTab = await page.evaluate(() => window.YHWH.active().id);
    assert.notEqual(exodusTab, originalTab);
    assert.equal(await page.locator('#exodus-password').inputValue(), '');
    assert.equal(await app.evaluate(() => globalThis.exodusTerminalStarts), starts);
    assert.doesNotMatch(await page.locator('body').innerText(), /\[sudo\]|fixture password/);
    assert.equal((await app.evaluate(() => globalThis.exodusRequests)).filter(request => request.action === 'authenticate').length, 2);

    await button('/mnt/sinai').click();
    await page.getByRole('heading', { name: 'Help from a higher power', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await chooseLevel(100);
    await button('/mnt').waitFor();
    await page.waitForFunction(() => document.body.dataset.level === 'genesis');
    await page.waitForFunction(() => window.YHWH.active().config.values.mode === 'genesis');
    await button('/mnt').click();
    await page.getByRole('status').filter({ hasText: 'Permission denied' }).waitFor();
    assert.equal((await app.evaluate(() => globalThis.exodusRequests)).at(-1).action, 'revoke');

    await page.evaluate(() => window.YHWH.run('settings'));
    const settings = page.locator('#dialog');
    await settings.locator('[data-category=presence]').click();
    const energy = settings.locator('input[name=energy]');
    assert.equal(await energy.inputValue(), '100');
    await energy.press('End');
    assert.equal(await energy.inputValue(), '120');
    const save = settings.getByRole('button', { name: 'Save settings', exact: true });
    await save.click();
    try {
      await password.waitFor();
    } catch (error) {
      console.error('Exodus settings status:', await page.locator('#toast').textContent());
      throw error;
    }
    await password.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
    assert.equal(await settings.isVisible(), true);
    assert.equal(await level(), 'genesis');
    await save.click();
    await submitExodusPassword(page);
    await settings.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => document.body.dataset.level === 'exodus');
    await page.locator(`#tabs [data-tab-id="${originalTab}"]`).click();
    assert.equal(await page.evaluate(() => window.YHWH.active().file?.name), 'before-exodus.md');
    const welcomeTab = page.locator(`#tabs [data-tab-id="${exodusTab}"]`);
    await welcomeTab.locator('[data-close-tab]').click();
    await welcomeTab.waitFor({ state: 'detached' });
    console.log('✓ Exodus gates its Sinai welcome on the password dialog and revokes access when the level is lowered.');
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

verify().catch(error => { console.error(error); process.exitCode = 1; });
