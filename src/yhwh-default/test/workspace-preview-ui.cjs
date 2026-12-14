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
    const cover = path.join(working, 'cover');
    const note = path.join(working, 'note.txt');
    const video = path.join(working, 'video.webm');
    const pdf = path.join(working, 'manual');
    const desktop = path.join(working, 'wnix-installer.desktop');
    const script = path.join(working, 'script');
    const makefile = path.join(working, 'Makefile');
    const binary = path.join(working, 'data.bin');
    const desktopText = '[Desktop Entry]\nType=Application\nName=Wnix Installer\nExec=wnix-ark\n';
    const scriptText = '#!/usr/bin/env python3\nfrom pathlib import Path\nprint(Path.cwd())\n';
    await fs.writeFile(image, '<svg xmlns="http://www.w3.org/2000/svg" width="400" height="200"><rect width="400" height="200" fill="#478"/></svg>');
    await fs.copyFile(path.join(__dirname, '../../../share/yhwh/assets/icon.png'), cover);
    await fs.writeFile(note, 'This is an ordinary note.');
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
    const editor = page.locator('.cm-content:visible');
    const opened = filename => page.waitForFunction(filename => window.YHWH.active().file?.name === filename
      && window.YHWH.active().editor, filename);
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
    await row('cover').click();
    await page.locator('.image-stage img').waitFor();
    assert.equal(await list.evaluate(list => document.activeElement === list), true);
    await list.press('ArrowDown');
    assert.equal(await row('image.svg').getAttribute('aria-selected'), 'true');
    assert.equal(await page.evaluate(() => window.YHWH.active().file.name), 'cover');
    await page.locator('#documents > .document-content:visible').press('Control+l');
    await shell.waitFor();
    await shellInput.waitFor({ state: 'attached' });
    assert.equal(await page.evaluate(() => window.YHWH.active().file), null);
    assert.equal(await list.isVisible(), false);

    await page.keyboard.press('Control+g');
    await shell.waitFor({ state: 'hidden' });
    await list.waitFor();
    await row('note.txt').click();
    await opened('note.txt');
    await editor.getByText('This is an ordinary note.').waitFor();
    await editor.press('Control+l');
    assert.equal(await page.evaluate(() => window.YHWH.active().file.name), 'note.txt');
    await row('cover').click();
    await page.locator('.image-stage img').waitFor();

    await app.evaluate(({ shell }) => {
      globalThis.defaultOpens = [];
      shell.openPath = async filename => { globalThis.defaultOpens.push(filename); return ''; };
    });
    const systemOpens = expected => app.evaluate(async (_, count) => {
      const deadline = Date.now() + 5000;
      while (globalThis.defaultOpens.length < count && Date.now() < deadline) {
        await new Promise(resolve => setTimeout(resolve, 25));
      }
      return globalThis.defaultOpens;
    }, expected.length).then(actual => assert.deepEqual(actual, expected));
    await Promise.all([
      fs.writeFile(pdf, require('../../test/viewer-fixtures.cjs')()['preview.pdf']),
      fs.writeFile(desktop, desktopText),
      fs.writeFile(script, scriptText),
      fs.writeFile(makefile, 'all:\n\t@echo Hello\n'),
      fs.writeFile(binary, Buffer.from([0, 255, 1, 128])),
    ]);
    await page.evaluate(() => window.YHWH.refresh());

    await row('wnix-installer.desktop').click();
    await opened('wnix-installer.desktop');
    await editor.locator('.syntax-meta').filter({ hasText: 'Desktop Entry' }).waitFor();
    await editor.locator('.syntax-property').filter({ hasText: /^Exec$/ }).waitFor();
    await editor.locator('.syntax-string').filter({ hasText: /^wnix-ark$/ }).waitFor();
    assert.equal(await page.locator('#language-picker').textContent(), 'Auto · Desktop Entry');
    assert.equal(await page.evaluate(() => window.YHWH.active().editor.state.doc.toString()), desktopText);
    await row('script').click();
    await opened('script');
    await editor.locator('.syntax-keyword').filter({ hasText: /^import$/ }).waitFor();
    assert.equal(await page.evaluate(() => window.YHWH.active().editor.state.doc.toString()), scriptText);
    await row('wnix-installer.desktop').dblclick();
    await opened('wnix-installer.desktop');
    await systemOpens([]);

    await appearance({ pdf_open: 'external', autosave: 'false' });
    await page.evaluate(() => window.YHWH.run('ed'));
    await page.evaluate(() => {
      const editor = window.YHWH.active().editor;
      editor.dispatch({ changes: { from: editor.state.doc.length, insert: '# Draft\n' } });
    });
    await row('manual').dblclick();
    await systemOpens([pdf]);
    assert.equal(await page.evaluate(() => window.YHWH.active().dirty), true);
    assert.equal(await page.evaluate(() => window.YHWH.active().file.name), 'wnix-installer.desktop');
    assert.equal(await page.getByRole('dialog').isVisible(), false);

    await row('manual').click();
    await page.getByRole('button', { name: 'Discard', exact: true }).click();
    const pdfPages = page.getByRole('region', { name: 'PDF pages' });
    await pdfPages.locator('canvas').first().waitFor();
    assert.equal(await page.locator('#title-row').isVisible(), false);
    assert.equal(await page.locator('#document > .document-toolbar').isVisible(), false);
    assert.equal(await page.getByLabel('PDF zoom').inputValue(), 'page');
    assert.equal(await pdfPages.evaluate(pages => {
      const cover = pages.querySelector('.pdf-page-image');
      const spareWidth = pages.clientWidth - cover.offsetWidth;
      const spareHeight = pages.clientHeight - cover.offsetHeight;
      return spareWidth >= 0 && spareHeight >= 0 && Math.min(spareWidth, spareHeight) < 12;
    }), true, 'The entire page fits and uses the available width or height');
    await pdfPages.press('Control+f');
    const pdfSearch = page.getByRole('searchbox', { name: 'Search PDF text' });
    await pdfSearch.waitFor();
    await pdfSearch.press('Escape');
    await pdfSearch.waitFor({ state: 'hidden' });
    await systemOpens([pdf]);
    await row('manual').dblclick();
    await systemOpens([pdf, pdf]);
    await row('manual').click({ button: 'right' });
    await page.getByRole('menuitem', { name: 'Open in system app', exact: true }).click();
    await systemOpens([pdf, pdf, pdf]);
    await row('data.bin').click();
    assert.equal(await row('data.bin').getAttribute('aria-selected'), 'true');
    assert.equal(await pdfPages.isVisible(), true);
    await row('data.bin').dblclick();
    const expectedOpens = [pdf, pdf, pdf, binary];
    await systemOpens(expectedOpens);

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
    await opened('Makefile');
    assert.equal(await page.evaluate(() => window.YHWH.active().file.language), 'makefile');
    await page.evaluate(async () => {
      const editor = window.YHWH.active().editor;
      editor.dispatch({ changes: { from: editor.state.doc.length, insert: '# saved in YHWH\n' } });
      await window.YHWH.run('save');
    });
    assert.equal(await fs.readFile(makefile, 'utf8'), 'all:\n\t@echo Hello\n# saved in YHWH\n');
    await systemOpens(expectedOpens);

    const cd = page.locator('#cd-mode');
    const cdPdf = cd.getByRole('button', { name: 'manual', exact: true });
    await page.locator('.ribbon [data-command="cd"]').click();
    await cdPdf.dblclick();
    await systemOpens([...expectedOpens, pdf]);
    assert.equal(await cd.isVisible(), true);
    await cdPdf.click();
    await pdfPages.locator('canvas').first().waitFor();
    await systemOpens([...expectedOpens, pdf]);
    await page.evaluate(() => window.YHWH.run('ls'));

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
    console.log(`✓ ${interfaceName}: one-click editing and highlighting, PDF preview, system app handoff, explicit previews and hosted Ctrl+L`);
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

(async () => {
  for (const interfaceName of ['default', 'three']) await verify(interfaceName);
})().catch(error => { console.error(error); process.exitCode = 1; });
