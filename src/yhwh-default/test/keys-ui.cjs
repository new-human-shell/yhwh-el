// Run with src/tools/default/headless.cjs, or on an existing desktop display.
const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
(async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-key-ui-'));
  const config = path.join(temp, 'prefix'), directory = path.join(temp, 'files');
  await fs.mkdir(directory); await fs.mkdir(path.join(config, 'etc/keys/alt/ctrl'), { recursive: true });
  await fs.writeFile(path.join(directory, 'keyboard.txt'), 'File selection fixture\n');
  await fs.writeFile(path.join(config, 'rc'), '/\n    autosave=false\n', { mode: 0o600 });
  const outputFile = path.join(directory, 'from-executable');
  await fs.writeFile(path.join(config, 'etc/keys/alt/ctrl/u'), '#!/bin/sh\ncat > from-executable\nprintf "%s\\n" "$YHWH_KEY"\n', { mode: 0o755 });
  const variant = process.env.YHWH_TEST_INTERFACE === 'three' ? 'three' : 'default';
  const env = { ...process.env, YHWH_INTERFACE: variant, HOME: temp, YHWH_CONFIG_HOME: config, YHWH_SYSTEM_CONFIG: path.join(temp, 'system'), YHWH_DATA_DIR: path.join(temp, 'profile'), YHWH_THREE_DATA_DIR: path.join(temp, 'profile-three'), YHWH_SHELL: require('node:child_process').execFileSync('which', ['bash'], { encoding: 'utf8' }).trim(), YHWH_NODE: process.execPath, YHWH_NO_SHELL_RC: '1', HISTFILE: '/dev/null' };
  const { executable, systemDirs } = require('../../lib/executable.cjs');
  const sudo = process.platform === 'linux' && await executable('sudo', [...systemDirs, '/usr/local/bin']).catch(() => null);
  if (sudo) {
    env.PATH = temp + path.delimiter + env.PATH;
    env.TEST_COVENANT_ARGS = path.join(temp, 'covenant-args');
    await fs.writeFile(path.join(temp, 'xdg-terminal-exec'),
      '#!/bin/sh\nprintf "%s\\n" "$@" > "$TEST_COVENANT_ARGS"\n', { mode: 0o700 });
  }
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.YHWH_BINNAMON_BRIDGE_DIR;
  delete env.YHWH_NATIVE_TERMINAL_DIR;
  let app;
  try {
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(), args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', directory], env });
    const page = await app.firstWindow(), errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.waitForFunction(() => window.YHWH?.active());
    const run = id => page.evaluate(id => window.YHWH.run(id), id);
    const rail = page.getByRole('navigation', { name: 'Workspace modes', exact: true });
    assert.equal(await rail.getByRole('button', { name: 'ls', exact: true }).textContent(), 'ls');
    assert.equal(await rail.locator('[data-command=margins], [data-command=inbox], [data-command=focus-document]').count(), 0);
    const shortcutsButton = page.locator('.titlebar').getByRole('button', { name: 'alias · Keyboard shortcuts', exact: true });
    assert.equal(await shortcutsButton.count(), 0);
    await page.keyboard.press('F12');
    const hotkeysSearch = page.getByRole('searchbox', { name: 'Search commands or shortcuts' });
    await hotkeysSearch.waitFor();
    const hotkeysRow = page.locator('[data-key-command=hotkeys]');
    assert.deepEqual((await hotkeysRow.locator('[data-edit-key]').evaluateAll(keys => keys.map(key => key.dataset.editKey))).sort(),
      ['alt/shift/slash', 'ctrl/alt/shift/k', 'ctrl/shift/slash', 'f1', 'f12']);
    await hotkeysSearch.fill('Ctrl + Shift + E');
    assert.match(await page.locator('.key-results').textContent(), /Cycle Files pane/i);
    await page.keyboard.press('Escape');
    const commandsButton = page.locator('.tab-strip').getByRole('button', { name: '/lib', exact: true });
    assert.match(await commandsButton.locator('kbd').textContent(), /Ctrl\+(Shift\+)?P/);
    await commandsButton.click();
    const search = page.locator('#palette-search'), results = page.locator('[data-palette-command]');
    await search.fill('Ctrl+T');
    assert.equal(await results.first().getAttribute('data-palette-command'), 'new-tab');
    await search.fill('Ctrl+?');
    assert.equal(await results.first().getAttribute('data-palette-command'), 'hotkeys');
    await page.locator('#dialog').getByRole('button', { name: 'Keyboard shortcuts' }).click();
    await hotkeysSearch.waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+p');
    await search.fill('focus');
    await page.keyboard.press('Control+j');
    assert.equal(await results.first().evaluate(button => document.activeElement === button), true);
    const outlineWidth = await results.first().evaluate(button => parseFloat(getComputedStyle(button).outlineWidth));
    assert.ok(Math.abs(outlineWidth - 1) < 0.1, 'focus outline is one pixel within device-scale rounding');
    await page.keyboard.press('ArrowDown');
    assert.equal(await results.nth(1).evaluate(button => document.activeElement === button), true);
    await page.keyboard.press('Control+k');
    await page.keyboard.press('ArrowUp');
    assert.equal(await search.evaluate(input => document.activeElement === input), true);
    await search.fill('covenant');
    assert.equal(await results.first().getAttribute('data-palette-command'), 'cvnt');
    if (sudo) {
      await page.keyboard.press('Enter');
      await page.locator('#dialog').waitFor({ state: 'hidden' });
      for (let attempt = 0; attempt < 100 && !await fs.stat(env.TEST_COVENANT_ARGS).catch(() => null); attempt++) {
        await new Promise(resolve => setTimeout(resolve, 20));
      }
      assert.deepEqual((await fs.readFile(env.TEST_COVENANT_ARGS, 'utf8')).trimEnd().split('\n'), ['--', sudo, '-i', '-u', 'root']);
    } else await page.keyboard.press('Escape');
    await page.keyboard.press('Alt+o'); await page.keyboard.press('Control+a'); await page.keyboard.press('Delete');
    assert.equal(await page.locator('#location').inputValue(), '');
    assert.equal(await page.locator('#dialog').isVisible(), false);
    await page.locator('#location').fill(directory);
    await page.keyboard.press('Control+Shift+b');
    await page.waitForFunction(() => window.YHWH.active().expanded === 'terminal').catch(async error => {
      error.message += '\n' + JSON.stringify(await page.evaluate(() => ({
        expanded: window.YHWH.active().expanded, toast: document.querySelector('#toast').textContent,
        hasTerminal: Boolean(window.YHWH.active().terminalId),
        command: window.YHWH.active().config.keys.bindings.find(binding => binding.combo === 'ctrl/shift/b')?.command,
      })));
      throw error;
    });
    assert.equal(await page.locator('#files').isVisible(), true);
    assert.equal(await page.locator('#terminal-panel').isVisible(), true);
    await page.waitForFunction(() => document.activeElement === window.YHWH.active().terminal.textarea);
    // Readline: type abc, move to the beginning, Ctrl+E, append d. No app toggle.
    await page.keyboard.type("printf 'KEYS_READY\\n'"); await page.keyboard.press('Enter');
    await page.waitForFunction(() => { const buffer = window.YHWH.active().terminal.buffer.active; for (let i = 0; i < buffer.length; i++) if (buffer.getLine(i)?.translateToString().trim() === 'KEYS_READY') return true; return false; });
    await page.keyboard.type("printf 'READLINE:%s\\n' abc");
    await page.keyboard.press('Control+a'); await page.keyboard.press('Control+e');
    await page.keyboard.type('d'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => {
      const buffer = window.YHWH.active().terminal.buffer.active;
      for (let i = 0; i < buffer.length; i++) if (buffer.getLine(i)?.translateToString().trim() === 'READLINE:abcd') return true;
      return false;
    });
    assert.equal(await page.locator('#files').isVisible(), true);
    const originalTerminal = await page.evaluate(() => window.YHWH.active().terminalId);
    const terminal = page.locator('#terminal-panel'), files = page.locator('#files'), focusArea = page.locator('#reading-stack');
    await page.keyboard.press('Control+Shift+e');
    await page.waitForFunction(() => window.YHWH.active().expanded === 'files');
    await terminal.waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+f');
    await files.waitFor({ state: 'hidden' });
    assert.equal(await terminal.isVisible(), true);
    assert.equal(await focusArea.isVisible(), true);
    await page.keyboard.press('Control+Shift+b');
    await page.waitForFunction(() => window.YHWH.active().expanded === 'terminal');
    assert.equal(await focusArea.isVisible(), false);
    await page.keyboard.press('Control+Shift+f');
    await terminal.waitFor({ state: 'hidden' });
    assert.equal(await focusArea.isVisible(), true);
    await page.keyboard.press('Control+Shift+f');
    await terminal.waitFor({ state: 'visible' });
    assert.equal(await files.isVisible(), false);
    assert.equal(await focusArea.isVisible(), false);
    await page.keyboard.press('Control+Shift+e');
    await files.waitFor({ state: 'visible' });
    assert.equal(await focusArea.isVisible(), false);
    await page.keyboard.press('Control+Shift+b');
    await terminal.waitFor({ state: 'hidden' });
    assert.equal(await files.isVisible(), true);
    assert.equal(await focusArea.isVisible(), true);
    await run('expand-files');
    await run('toggle-files');
    await files.waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+f');
    await files.waitFor();
    assert.equal(await focusArea.isVisible(), true);
    // Both terminal shortcuts and the size cycle reuse the running shell.
    await page.keyboard.press('Control+Shift+Backquote');
    await page.waitForFunction(() => document.activeElement === window.YHWH.active().terminal.textarea);
    assert.equal(await page.evaluate(() => window.YHWH.active().expanded), 'terminal');
    await run('expand-terminal');
    const initialHeight = (await terminal.boundingBox()).height;
    await page.keyboard.type('abcd');
    await page.keyboard.press('Control+a');
    await page.evaluate(() => {
      window.testTerminalKeys = [];
      window.YHWH.active().terminal.onData(data => window.testTerminalKeys.push(data));
    });
    for (const key of ['Control+ArrowLeft', 'Alt+ArrowUp', 'Control+d']) {
      await page.keyboard.press(key);
    }
    const maximized = () => page.evaluate(() => window.YHWH.active().expanded === 'terminal');
    await page.keyboard.press('Control+Shift+ArrowUp'); assert.equal(await maximized(), true);
    await page.keyboard.press('Control+Shift+j'); assert.equal(await maximized(), false);
    assert.equal((await terminal.boundingBox()).height, initialHeight);
    await page.keyboard.press('Control+Shift+k'); assert.equal(await maximized(), true);
    await page.keyboard.press('Control+Shift+ArrowDown'); assert.equal(await maximized(), false);
    assert.equal((await terminal.boundingBox()).height, initialHeight);
    await page.keyboard.press('Alt+Shift+k');
    assert.equal((await terminal.boundingBox()).height, initialHeight + 24);
    assert.equal(await page.evaluate(() => document.activeElement === window.YHWH.active().terminal.textarea), true);
    await page.keyboard.press('Alt+Shift+ArrowDown');
    assert.equal((await terminal.boundingBox()).height, initialHeight);
    assert.deepEqual(await page.evaluate(() => window.testTerminalKeys), ['\x1b[1;5D', '\x1b[1;3A', '\x04']);
    await page.keyboard.press('Control+e'); await page.keyboard.press('Control+u');
    const divider = await terminal.getByRole('separator', { name: 'Resize terminal' }).boundingBox();
    const x = divider.x + divider.width / 2, y = divider.y + divider.height / 2;
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x, y - 32);
    await page.mouse.up();
    const chosenHeight = (await terminal.boundingBox()).height;
    assert.ok(chosenHeight > initialHeight);
    await page.keyboard.press('Control+Shift+f');
    await terminal.waitFor({ state: 'hidden' });
    assert.equal(await files.isVisible(), false);
    await page.keyboard.press('Control+Shift+f');
    await terminal.waitFor({ state: 'visible' });
    assert.equal(await files.isVisible(), true);
    assert.equal((await terminal.boundingBox()).height, chosenHeight);
    await page.keyboard.press('Control+b');
    await page.waitForFunction(() => window.YHWH.active().expanded === 'terminal');
    assert.ok((await terminal.boundingBox()).height > chosenHeight);
    await page.keyboard.press('Control+b');
    await terminal.waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+b');
    await page.waitForFunction(() => document.activeElement === window.YHWH.active().terminal.textarea);
    assert.equal((await terminal.boundingBox()).height, chosenHeight);
    assert.equal(await page.evaluate(() => window.YHWH.active().terminals.length), 1);
    assert.equal(await page.evaluate(() => window.YHWH.active().terminalId), originalTerminal);
    assert.equal(await page.locator('#terminal-tabs').count(), 0);
    assert.equal(await page.evaluate(() => window.YHWH.tabs.length), 1);
    const first = await page.evaluate(() => window.YHWH.active().id);
    await page.keyboard.press('Control+t'); await page.waitForFunction(() => window.YHWH.tabs.length === 2);
    const second = await page.evaluate(() => window.YHWH.active().id);
    await page.keyboard.press('Control+t'); await page.waitForFunction(() => window.YHWH.tabs.length === 3);
    const third = await page.evaluate(() => window.YHWH.active().id);
    await page.keyboard.press('Control+1'); await page.waitForFunction(id => window.YHWH.active().id === id, first);
    await run('focus-files');
    await page.keyboard.press('Alt+2'); await page.waitForFunction(id => window.YHWH.active().id === id, second);
    assert.equal(await page.locator('#file-list').getAttribute('data-view'), 'list');
    await page.keyboard.press('Alt+1'); await page.waitForFunction(id => window.YHWH.active().id === id, first);
    await run('focus-terminal'); await page.waitForFunction(() => document.activeElement === window.YHWH.active().terminal.textarea);
    await page.keyboard.press('Control+Tab'); await page.waitForFunction(id => window.YHWH.active().id === id, second);
    await page.keyboard.press('Control+Shift+Tab'); await page.waitForFunction(id => window.YHWH.active().id === id, first);
    await page.keyboard.press('Control+9');
    assert.equal(await page.evaluate(() => window.YHWH.active().id), first);
    await page.keyboard.press('Alt+3'); await page.waitForFunction(id => window.YHWH.active().id === id, third);
    await page.keyboard.press('Control+Shift+PageUp');
    await page.waitForFunction(id => window.YHWH.tabs[1].id === id, third);
    await page.keyboard.press('Control+Tab'); await page.waitForFunction(id => window.YHWH.active().id === id, second);
    await page.keyboard.press('Control+Shift+Tab'); await page.waitForFunction(id => window.YHWH.active().id === id, third);
    // Close the middle tab after visiting the first. The first is more recent
    // than the second, even though the second is the next tab in strip order.
    await page.locator(`#tabs [data-tab="${first}"]`).click();
    await page.locator(`#tabs [data-tab="${third}"]`).click();
    await page.keyboard.press('Control+w');
    await page.waitForFunction(id => window.YHWH.tabs.length === 2 && window.YHWH.active().id === id, second);
    await page.keyboard.press('Control+Shift+t'); await page.waitForFunction(() => window.YHWH.tabs.length === 3);
    const current = await page.evaluate(() => window.YHWH.active().id);
    await page.locator(`#tabs [data-tab="${first}"]`).click({ button: 'middle' });
    await page.waitForFunction(() => window.YHWH.tabs.length === 2);
    assert.equal(await page.evaluate(() => window.YHWH.active().id), current);

    await page.keyboard.press('Alt+h');
    await page.waitForFunction(() => document.activeElement.id === 'file-list');
    await page.keyboard.press('Control+j');
    await page.waitForFunction(() => document.querySelector('#file-list [aria-selected="true"] .file-name')?.textContent === 'keyboard.txt');
    await page.keyboard.press('F6');
    await page.waitForFunction(() => document.activeElement === window.YHWH.active().terminal.textarea);
    await page.keyboard.press('F6');
    await page.waitForFunction(() => document.activeElement.closest('#document'));
    await page.keyboard.press('Shift+F6');
    await page.waitForFunction(() => document.activeElement === window.YHWH.active().terminal.textarea);
    await page.keyboard.press('Shift+F6');
    await page.waitForFunction(() => document.activeElement.id === 'file-list');
    const nested = path.join(directory, 'nested');
    await fs.mkdir(nested);
    await page.evaluate(nested => window.YHWH.navigate(nested), nested);
    await run('focus-files');
    await page.keyboard.press('Alt+ArrowLeft');
    await page.waitForFunction(directory => window.YHWH.active().cwd === directory, directory);
    await page.keyboard.press('Alt+ArrowRight');
    await page.waitForFunction(nested => window.YHWH.active().cwd === nested, nested);
    await page.keyboard.press('Alt+ArrowUp');
    await page.waitForFunction(directory => window.YHWH.active().cwd === directory, directory);
    await page.keyboard.press('Alt+Enter');
    await page.waitForFunction(() => window.YHWH.active().expanded === 'files');
    const locationForm = page.locator('#location-form');
    assert.ok(await locationForm.isHidden());
    await page.keyboard.press('Alt+Enter');
    await page.waitForFunction(() => window.YHWH.active().expanded === '');
    await page.keyboard.press('Alt+o');
    await page.waitForFunction(() => document.activeElement.id === 'location');
    await locationForm.locator('input').fill(nested);
    await page.keyboard.press('Escape');
    assert.ok(await locationForm.isHidden());
    assert.equal(await page.evaluate(() => window.YHWH.active().cwd), directory);
    await page.waitForFunction(() => document.activeElement.id === 'file-list');
    await page.keyboard.press('Alt+o');
    await run('focus-files');
    assert.ok(await locationForm.isHidden());
    await page.keyboard.press('Control+Shift+Slash');
    await page.getByRole('heading', { name: 'Hotkeys', exact: true }).waitFor();
    await hotkeysSearch.fill('Alt+2');
    const secondTabBinding = page.locator('[data-key-command=tab-2]');
    assert.match(await secondTabBinding.textContent(), /Switch to tab 2/);
    const captureShortcut = async key => {
      await secondTabBinding.getByRole('button', { name: 'Add hotkey for Switch to tab 2' }).click();
      await page.keyboard.press(key);
    };
    await captureShortcut('Alt+2');
    assert.match(await page.locator('.key-conflict').textContent(), /Alt\+2 is already assigned/);
    assert.equal(await page.locator('[data-bind]').isDisabled(), true);
    await page.locator('[data-cancel-edit]').click();
    await captureShortcut('Alt+1');
    assert.match(await page.locator('.key-conflict').textContent(), /Switch to tab 1 \(Any pane\)/);
    assert.equal(await page.locator('[data-bind]').textContent(), 'Replace binding');
    await page.locator('[data-cancel-edit]').click();
    for (const key of ['F9', 'F8']) {
      await captureShortcut(key);
      await page.getByRole('button', { name: 'Save binding' }).click();
      await page.getByRole('status').filter({ hasText: `${key} saved.` }).waitFor();
    }
    assert.deepEqual((await secondTabBinding.locator('[data-edit-key]').evaluateAll(keys => keys.map(key => key.dataset.editKey))).sort(),
      ['alt/2', 'ctrl/2', 'f8', 'f9']);
    const remappedTab = await page.evaluate(() => window.YHWH.tabs[1].id);
    await page.locator('#dialog [data-close]').click();
    for (const key of ['F9', 'F8']) {
      await page.keyboard.press('Alt+1');
      assert.notEqual(await page.evaluate(() => window.YHWH.active().id), remappedTab);
      await page.keyboard.press(key);
      await page.waitForFunction(id => window.YHWH.active().id === id, remappedTab);
    }
    await page.keyboard.press('Control+Shift+Slash');
    await hotkeysSearch.fill('F8');
    assert.match(await page.locator('.key-results').textContent(), /Switch to tab 2/);
    await page.getByRole('button', { name: 'Recent shortcuts', exact: true }).click();
    await page.locator('[data-recent-list]').getByRole('button', { name: /F8.*Switch to tab 2/ }).click();
    assert.equal(await page.locator('[data-capture]').inputValue(), 'F8');
    assert.equal(await page.locator('[data-action]').inputValue(), 'tab-2');
    await page.locator('#dialog [data-close]').click();
    await page.locator(`#tabs [data-tab="${current}"]`).click();

    await page.keyboard.press('Control+Alt+Shift+k');
    await page.locator('[data-record]').click();
    await page.locator('[data-capture]').waitFor();
    await page.keyboard.press('Control+b');
    assert.equal(await page.locator('[data-capture]').inputValue(), 'Ctrl+B');
    await page.locator('[data-advanced]').click(); await page.locator('[data-query]').fill('ctrl');
    assert.ok(await page.locator('.key-row').count() > 20);
    await page.locator('[data-query]').fill('grep ctrl | grep -v alt'); await page.locator('[data-shell]').click();
    await page.waitForFunction(() => document.querySelector('[data-output]')?.textContent.includes('ctrl/t'));
    assert.doesNotMatch(await page.locator('[data-output]').textContent(), /ctrl\/alt/);
    await page.locator('[data-query]').fill('cd alt/ctrl'); await page.locator('[data-shell]').click();
    await page.waitForFunction(() => document.querySelector('[data-namespace]').textContent === '/ctrl/alt');
    assert.match(await page.locator('[data-output]').textContent(), /ctrl\/alt\/shift\/k/);
    await page.locator('#dialog [data-close]').click();
    await page.keyboard.press('Control+Alt+u');
    await page.waitForFunction(() => document.querySelector('#dialog[open] h2')?.textContent === 'Key command · ctrl/alt/u'
      && document.querySelector('.key-output')?.textContent.trim() === 'ctrl/alt/u');
    assert.match(await fs.readFile(outputFile, 'utf8'), /^cwd\t/m);
    await page.locator('#dialog [data-close]').click();

    // External module changes are live after a reload, preserving an unsaved buffer.
    const filename = path.join(directory, 'draft.md'); await fs.writeFile(filename, 'original');
    await page.evaluate(filename => window.YHWH.openFile(filename), filename);
    await page.evaluate(() => window.YHWH.getEditor().dispatch({ changes: { from: 0, insert: 'unsaved ' } }));
    const modulePath = path.join(config, 'etc/keys/ctrl/alt/j.js');
    await fs.mkdir(path.dirname(modulePath), { recursive: true });
    await fs.writeFile(modulePath, "export default api => api.notice('External module loaded');\n");
    await run('reload-keys'); await page.keyboard.press('Control+Alt+j');
    await page.waitForFunction(() => document.querySelector('#toast').textContent === 'External module loaded');
    assert.equal(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), 'unsaved original');
    const artifacts = require('../../lib/paths.cjs').output(variant, 'screenshots'); await fs.mkdir(artifacts, { recursive: true });
    await run('hotkeys'); await page.locator('[data-advanced]').click(); await page.locator('[data-query]').fill('ctrl');
    await page.screenshot({ path: path.join(artifacts, 'keys-advanced.png') });
    await page.locator('#dialog [data-close]').click();

    const background = await page.evaluate(() => window.YHWH.tabs.find(tab => tab !== window.YHWH.active()).id);
    await page.locator(`#tabs [data-close-tab="${background}"]`).click();
    await page.waitForFunction(() => window.YHWH.tabs.length === 1);
    await page.keyboard.press('Control+w');
    await page.locator('#dialog').getByRole('button', { name: 'Cancel', exact: true }).click();
    assert.equal(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), 'unsaved original');
    await page.keyboard.press('Control+w');
    await page.locator('#dialog').getByRole('button', { name: 'Discard', exact: true }).click();
    await page.locator('.welcome:visible').waitFor();
    assert.equal(await page.locator('#tabs [data-tab]').count(), 1);
    assert.equal(await page.locator(`#tabs [data-tab="${current}"]`).count(), 0);
    assert.equal(await fs.readFile(filename, 'utf8'), 'original');
    const home = await page.evaluate(() => window.YHWH.active().id);

    await page.keyboard.press('Control+Shift+t');
    await page.waitForFunction(() => window.YHWH.getEditor()?.state.doc.toString() === 'original');
    await page.locator(`#tabs [data-close-tab="${home}"]`).click();
    await page.waitForFunction(() => window.YHWH.tabs.length === 1);
    const reopened = await page.evaluate(() => window.YHWH.active().id);
    await page.locator(`#tabs [data-close-tab="${reopened}"]`).click();
    await page.locator('.welcome:visible').waitFor();
    assert.equal(await page.locator(`#tabs [data-tab="${reopened}"]`).count(), 0);
    assert.deepEqual(errors, []);
    console.log('✓ terminal Ctrl+E and vertical expansion; tab shortcuts and last-tab welcome screen; capture, filters, pipelines, namespaces, executable/module reloads');
  } finally {
    if (app) {
      await app.evaluate(({ app }) => app.exit()).catch(() => {});
      await app.close().catch(() => {});
    }
    await fs.rm(temp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
