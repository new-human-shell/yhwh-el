// Run with src/tools/default/headless.cjs.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function verify(interfaceName) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-workspace-preview-'));
  let app;
  try {
    const working = path.join(home, 'work');
    await fs.mkdir(working);
    const image = path.join(working, 'image.svg');
    const extensionless = path.join(working, 'cover');
    const note = path.join(working, 'note.txt');
    const video = path.join(working, 'video.webm');
    const pdf = path.join(working, 'manual');
    const makefile = path.join(working, 'Makefile');
    await fs.writeFile(image, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#478"/></svg>');
    await fs.copyFile(path.join(__dirname, '../../../share/yhwh/assets/icon.png'), extensionless);
    await fs.writeFile(note, 'A preview is read-only.');
    await fs.copyFile(path.join(__dirname, '../../test/fixtures/preview.webm'), video);
    const env = { ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      YHWH_INTERFACE: interfaceName, YHWH_CONFIG_HOME: path.join(home, 'config'), YHWH_SYSTEM_CONFIG: path.join(home, 'system'),
      YHWH_DATA_DIR: path.join(home, 'data'), YHWH_THREE_DATA_DIR: path.join(home, 'three'),
      YHWH_NODE: process.execPath, YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '1',
      YHWH_TAB_ANCHOR: '', yhwh_terminal: 'false' };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR', 'YHWH_USER_PREFIX']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(),
      args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', working], env });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await page.waitForFunction(() => window.YHWH?.nameWorkspaceAction);
    await page.evaluate(() => window.YHWH.run('focus-files'));
    const list = page.getByRole('listbox', { name: 'Directory contents' });
    const row = filename => list.getByRole('option').filter({ hasText: filename });
    const shell = page.locator('#workspace[data-shell-fullscreen] #terminal-panel');
    const shellInput = shell.locator('.xterm-helper-textarea:focus');
    const view = name => page.evaluate(name => window.YHWH.run('files-view-' + name), name);
    await view('icons');
    assert.equal(await list.locator('.file-thumbnail').count(), 0);
    const appearance = async values => {
      await page.evaluate(async values => {
        await window.yhwh.call('settings:save', values, '/');
        await window.YHWH.refresh();
      }, values);
    };
    await appearance({ file_type_icons: 'true' });
    assert.equal(await list.locator('.file-thumbnail').count(), 0);
    await appearance({ thumbnails: 'true', file_type_icons: 'false' });
    await row('image.svg').locator('.file-thumbnail').waitFor();
    await row('cover').locator('.file-thumbnail').waitFor();
    assert.equal(await row('note.txt').locator('.file-thumbnail').count(), 0);
    await view('list');
    assert.equal(await list.locator('.file-thumbnail').count(), 0);
    await row('image.svg').click();
    await page.locator('.image-stage img').waitFor();
    assert.equal(await list.evaluate(list => document.activeElement === list), true);
    await list.press('ArrowDown');
    await page.locator('.workspace-file-preview').getByText('A preview is read-only.').waitFor();
    assert.equal(await page.evaluate(() => Boolean(window.YHWH.active().editor)), false);
    await list.press('ArrowUp');
    await page.locator('.image-stage img').waitFor();
    await page.locator('#documents > .document-content:visible').press('Control+l');
    await shell.waitFor();
    await shellInput.waitFor({ state: 'attached' });
    assert.equal(await page.evaluate(() => window.YHWH.active().file), null);
    assert.equal(await list.isVisible(), false);

    await page.keyboard.press('Control+g');
    await shell.waitFor({ state: 'hidden' });
    await list.waitFor();
    await row('note.txt').click();
    await page.locator('.workspace-file-preview').waitFor();
    await list.press('Enter');
    const editor = page.locator('.cm-content');
    await editor.waitFor();
    await editor.press('Control+l');
    assert.equal(await page.evaluate(() => window.YHWH.active().file.name), 'note.txt');
    await row('image.svg').click();
    assert.equal(await page.evaluate(() => window.YHWH.active().file.name), 'note.txt');

    await app.evaluate(({ shell }) => {
      globalThis.defaultOpens = [];
      shell.openPath = async filename => { globalThis.defaultOpens.push(filename); return ''; };
    });
    await fs.writeFile(pdf, require('../../test/viewer-fixtures.cjs')()['preview.pdf']);
    await fs.writeFile(makefile, 'all:\n\t@echo Hello\n');
    await page.evaluate(() => window.YHWH.refresh());
    await page.evaluate(video => window.YHWH.openFile(video), video);
    await page.evaluate(pdf => window.YHWH.openFile(pdf), pdf);
    assert.deepEqual(await app.evaluate(() => globalThis.defaultOpens), [video, pdf]);
    assert.equal(await page.evaluate(() => window.YHWH.active().file.name), 'note.txt');
    await row('video.webm').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Preview in YHWH', exact: true }).click();
    await page.locator('.viewer-video video').waitFor();
    await page.keyboard.press('Control+l');
    const confirm = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Clear video.webm?' }) });
    await confirm.getByRole('button', { name: 'Cancel', exact: true }).click();
    await page.locator('.viewer-video video').waitFor();
    await page.locator('#documents > .document-content:visible').press('Control+l');
    await confirm.getByRole('button', { name: 'Clear', exact: true }).click();
    await shell.waitFor();
    await shellInput.waitFor({ state: 'attached' });
    await page.keyboard.press('Control+g');
    await shell.waitFor({ state: 'hidden' });

    await row('Makefile').click();
    await list.press('Enter');
    await page.waitForFunction(() => window.YHWH.active().file?.language === 'makefile' && window.YHWH.active().editor);
    await page.evaluate(async () => {
      const editor = window.YHWH.active().editor;
      editor.dispatch({ changes: { from: editor.state.doc.length, insert: '# saved in YHWH\n' } });
      await window.YHWH.run('save');
    });
    assert.equal(await fs.readFile(makefile, 'utf8'), 'all:\n\t@echo Hello\n# saved in YHWH\n');
    assert.deepEqual(await app.evaluate(() => globalThis.defaultOpens), [video, pdf]);

    const consumed = await page.evaluate(() => {
      const tabs = document.querySelector('#tabs');
      const state = selected => tabs.dispatchEvent(new CustomEvent('yhwh:desktop-tab-state', {
        detail: JSON.stringify({ selected, windows: [{ id: 'native-preview-fixture', title: 'Hosted app' }] }),
      }));
      state('native-preview-fixture');
      const key = new KeyboardEvent('keydown', { key: 'l', ctrlKey: true, bubbles: true, cancelable: true });
      document.querySelector('#file-list').dispatchEvent(key);
      state(null);
      return key.defaultPrevented;
    });
    assert.equal(consumed, false);
    assert.equal(await list.isVisible(), true);
    console.log(`✓ ${interfaceName}: text editing, default application handoff, explicit previews and hosted Ctrl+L`);
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

(async () => {
  for (const interfaceName of ['default', 'three']) await verify(interfaceName);
})().catch(error => { console.error(error); process.exitCode = 1; });
