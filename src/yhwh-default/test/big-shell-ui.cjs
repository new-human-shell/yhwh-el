const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function verify(interfaceName) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-big-shell-'));
  const work = path.join(home, 'work'), folder = path.join(work, 'folder with spaces');
  let app;
  try {
    await fs.mkdir(folder, { recursive: true });
    await fs.writeFile(path.join(work, '.hidden'), 'hidden fixture');
    await fs.writeFile(path.join(folder, 'fixture.txt'), 'file visible in Files\n');
    await fs.writeFile(path.join(home, '.bashrc'), "PS1='SHELL_TEST> '\n");
    const rootBashrc = path.join(home, 'root-bashrc');
    await fs.writeFile(rootBashrc, '');
    const agent = path.join(home, 'codex');
    await fs.writeFile(agent, `#!/usr/bin/env node
const readline = require('node:readline');
console.log('LLM fixture ready');
readline.createInterface({ input: process.stdin, output: process.stdout, terminal: true })
  .on('line', line => console.log('LLM got ' + line));
`, { mode: 0o755 });
    const env = { ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      PREFIX: path.join(home, '.global'), PREFIX_FILE: path.join(home, 'prefixes'),
      YHWH_INTERFACE: interfaceName, YHWH_CONFIG_HOME: path.join(home, 'config'), YHWH_SYSTEM_CONFIG: path.join(home, 'system'),
      YHWH_DATA_DIR: path.join(home, 'data'), YHWH_THREE_DATA_DIR: path.join(home, 'three'),
      YHWH_NODE: process.execPath, YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '0', YHWH_ROOT_BASHRC: rootBashrc,
      YHWH_TAB_ANCHOR: '', PATH: home + path.delimiter + process.env.PATH, yhwh_terminal: 'false' };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'PREFIXES', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(), args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', work], env });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await page.waitForFunction(() => window.YHWH?.workspaceShellInput && window.YHWH.definitionFiles);
    const run = name => page.evaluate(name => window.YHWH.run(name), name);
    const tools = page.getByRole('navigation', { name: 'Workspace modes' });
    assert.deepEqual(await tools.getByRole('button').allTextContents(), ['ls', 'cd', 'ed', 'db', 'tty', 'env', 'man', '/etc']);
    assert.equal(await page.locator('.titlebar-center button').allTextContents().then(text => text.join('')), 'YHWH');
    const sh = tools.getByRole('button', { name: 'tty', exact: true });
    const ls = tools.getByRole('button', { name: 'ls', exact: true });
    const cd = page.locator('#cd-mode');
    const palette = async mode => {
      await page.keyboard.press('Control+p');
      const input = page.locator('#palette-search');
      await input.fill(mode);
      await input.press('Enter');
    };
    const focusArea = page.locator('#focus-area');
    const fullscreen = page.locator('#workspace[data-shell-fullscreen] #terminal-panel');
    const panel = page.locator('#terminal-panel');
    const files = page.getByRole('listbox', { name: 'Directory contents' });
    const tty = panel.locator('#terminals');
    const terminalInput = pane => pane.locator('.xterm:visible .xterm-helper-textarea');
    const rows = pane => pane.locator('.xterm-rows:visible');
    const line = (pane, value) => rows(pane).getByText(value, { exact: true });
    const shell = async (pane, source) => {
      await terminalInput(pane).focus();
      await page.keyboard.type(source);
      await page.keyboard.press('Enter');
    };
    const ttyId = () => page.evaluate(() => window.YHWH.active().terminals[0]?.id);
    const checkFullscreen = async () => {
      await fullscreen.waitFor();
      await terminalInput(tty).and(page.locator(':focus')).waitFor({ state: 'attached' });
      assert.equal(await sh.getAttribute('aria-pressed'), 'true');
      assert.equal(await files.isVisible(), false);
      assert.equal(await page.locator('#reading-stack').isVisible(), false);
      const shellBounds = await fullscreen.boundingBox(), workspaceBounds = await focusArea.boundingBox();
      for (const axis of ['x', 'y', 'width', 'height']) {
        assert.ok(Math.abs(shellBounds[axis] - workspaceBounds[axis]) <= 2, `Fullscreen terminal ${axis}`);
      }
      assert.equal(await page.locator('.xterm:visible').count(), 1);
    };

    await ls.click();
    await ls.click();
    await files.waitFor();
    assert.equal(await page.locator('.file-filter').count(), 0);
    await palette('cd');
    await cd.waitFor();
    assert.equal(await files.isVisible(), false);
    assert.equal(await focusArea.isVisible(), false);
    assert.equal(await cd.getAttribute('data-view'), 'icons');
    const icon = cd.locator('.cd-entry-icon').first();
    assert.equal((await icon.boundingBox()).width, 52);
    await page.keyboard.press('Control+2');
    assert.equal(await cd.getAttribute('data-view'), 'list');
    await page.keyboard.press('Control+3');
    await cd.getByText('Modified', { exact: true }).waitFor();
    await page.keyboard.press('Control+1');
    const hidden = cd.getByRole('button', { name: 'Hidden', exact: true });
    await hidden.click();
    await cd.getByRole('button', { name: '.hidden', exact: true }).waitFor();
    assert.equal(await hidden.getAttribute('aria-pressed'), 'true');
    await hidden.click();
    await cd.getByRole('button', { name: '.hidden', exact: true }).waitFor({ state: 'hidden' });
    await fs.writeFile(path.join(work, 'added.txt'), 'created outside YHWH');
    await cd.getByRole('button', { name: 'added.txt', exact: true }).waitFor();
    const folderButton = cd.getByRole('button', { name: 'folder with spaces' });
    await folderButton.click();
    await cd.getByRole('button', { name: 'fixture.txt' }).waitFor();
    assert.equal(await page.evaluate(() => window.YHWH.active().cwd), folder);
    await cd.getByRole('button', { name: 'Back', exact: true }).click();
    await folderButton.waitFor();
    await cd.getByRole('button', { name: 'Forward', exact: true }).click();
    await cd.getByRole('button', { name: 'fixture.txt' }).waitFor();
    await palette('ls');
    await files.waitFor();
    assert.equal(await cd.isVisible(), false);
    await run('slash-commands');
    const dock = page.locator('#documents .workspace-command-surface[data-docked]');
    await dock.waitFor();
    await palette('ed');
    await dock.waitFor({ state: 'hidden' });
    await page.locator('#documents .welcome:visible').waitFor();
    const fixture = files.getByRole('option').filter({ hasText: 'fixture.txt' });
    await fixture.click();
    await page.locator('.cm-editor:visible').getByText('file visible in Files').waitFor();
    await run('new-tab');
    await page.waitForFunction(() => window.YHWH.active().mode === 'ls');
    await run('previous-tab');
    await page.waitForFunction(() => window.YHWH.active().mode === 'ed' && window.YHWH.active().file?.name === 'fixture.txt');
    await run('next-tab');
    await run('close-tab');
    await ls.click();
    await page.locator('#files [data-command="parent"]').click();
    assert.equal(await panel.isVisible(), false);
    await sh.click();
    await checkFullscreen();
    const terminalId = await ttyId();
    assert.ok(terminalId);
    await line(tty, 'SHELL_TEST>').last().waitFor();
    await shell(tty, 'live_value=shared; cd "folder with spaces"; printf "TTY_%s\\n" "$live_value"');
    await line(tty, 'TTY_shared').waitFor();
    await page.waitForFunction(folder => window.YHWH.active().cwd === folder, folder);
    await page.keyboard.press('Control+g');
    await fullscreen.waitFor({ state: 'hidden' });
    assert.equal(await sh.getAttribute('aria-pressed'), 'false');
    assert.equal(await panel.isVisible(), false);
    await files.getByRole('option').filter({ hasText: 'fixture.txt' }).waitFor();

    await page.keyboard.press('Control+g');
    await checkFullscreen();
    assert.equal(await ttyId(), terminalId);
    await line(tty, 'TTY_shared').waitFor();
    await panel.getByRole('button', { name: 'Hide terminal', exact: true }).click();
    await panel.waitFor({ state: 'hidden' });

    await run('terminal-bottom');
    await panel.waitFor();
    await files.waitFor();
    assert.equal(await fullscreen.count(), 0);
    await shell(tty, 'printf "DOCK_%s\\n" "$live_value"');
    await line(tty, 'DOCK_shared').waitFor();
    const dockedHeight = (await panel.boundingBox()).height;
    await sh.click();
    await checkFullscreen();
    assert.equal(await ttyId(), terminalId);
    assert.ok((await panel.boundingBox()).height > dockedHeight);
    await shell(tty, 'printf "FULL_%s\\n" "$live_value"');
    await line(tty, 'FULL_shared').waitFor();
    await sh.click();
    await checkFullscreen();
    await ls.click();
    await files.waitFor();
    await panel.waitFor();
    assert.equal(await fullscreen.count(), 0);
    assert.equal((await panel.boundingBox()).height, dockedHeight);
    await line(tty, 'FULL_shared').waitFor();

    await page.evaluate(() => window.YHWH.movePanel('terminal', 'right'));
    const rightDock = page.locator('#right-panels > #terminal-panel');
    await rightDock.waitFor();
    await sh.click();
    await checkFullscreen();
    await ls.click();
    await rightDock.waitFor();
    await run('terminal-bottom');

    await sh.click();
    await checkFullscreen();
    await shell(tty, 'codex');
    await line(tty, 'LLM fixture ready').waitFor();
    await shell(tty, 'hello from tty');
    await line(tty, 'LLM got hello from tty').waitFor();
    const firstTab = await page.evaluate(() => window.YHWH.active().id);
    await run('new-tab');
    await page.waitForFunction(() => window.YHWH.active().mode === 'ls');
    await run('previous-tab');
    await page.waitForFunction(id => window.YHWH.active().id === id && window.YHWH.active().mode === 'tty', firstTab);
    await checkFullscreen();
    assert.equal(await ttyId(), terminalId);
    await line(tty, 'LLM got hello from tty').waitFor();

    await ls.click();
    await tools.locator('[data-command="settings"]').click();
    const settings = page.locator('#dialog');
    const size = settings.locator('[name="ui_font_size"]');
    await size.press('End');
    await page.waitForFunction(() => getComputedStyle(document.documentElement).fontSize === '24px');
    await settings.getByRole('button', { name: 'Reset ui font size' }).click();
    assert.equal(await size.inputValue(), '17');
    await size.press('ArrowRight');
    await settings.getByRole('button', { name: 'yhwh', exact: true }).click();
    for (const feature of ['Merch', 'Media player', 'Mail', 'House reminder']) {
      await settings.getByRole('switch', { name: new RegExp('^' + feature) }).uncheck();
    }
    await settings.getByRole('button', { name: 'Save settings' }).click();
    await settings.waitFor({ state: 'hidden' });
    await page.waitForFunction(() => getComputedStyle(document.documentElement).fontSize === '18px');
    for (const selector of ['#mode-song-player', '#merch-shortcut', '#house-reminder']) {
      assert.equal(await page.locator(selector).isVisible(), false, selector);
    }
    await page.locator('#var-button').click();
    await page.locator('#var-menu').waitFor();
    assert.equal(await page.getByRole('menuitem', { name: '/var/mail', exact: true }).count(), 0);
    await page.keyboard.press('Escape');

    await run('new-tab');
    await page.keyboard.press('p');
    await checkFullscreen();
    await shell(tty, 'rintf "FIRST_%s\\n" key');
    await line(tty, 'FIRST_key').waitFor();
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

(async () => {
  await verify('default');
  await verify('three');
  console.log('ls, cd, ed, tty, tab state, and interface settings passed in El and Three.');
})().catch(error => { console.error(error); process.exitCode = 1; });
