const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');

module.exports = async function ({ app, page, run, open, directory, artifacts }) {
  const copied = async expected => {
    for (let i = 0; i < 80; i++) {
      if (await app.evaluate(({ clipboard }) => clipboard.readText()) === expected) return;
      await new Promise(resolve => setTimeout(resolve, 25));
    }
    assert.equal(await app.evaluate(({ clipboard }) => clipboard.readText()), expected);
  };
  const fixtures = require('./viewer-fixtures.cjs')();
  for (const [name, bytes] of Object.entries(fixtures)) await fs.writeFile(path.join(directory, name), bytes);
  await run('new-tab');
  const owner = await page.evaluate(() => window.YHWH.active().id);
  const note = path.join(directory, 'autosave.md'); await fs.writeFile(note, '# Autosave\r\n\r\nOriginal.\r\n'); await open(note);
  assert.equal(await page.evaluate(() => window.YHWH.active().config.values.autosave), 'true');
  const cursor = await page.evaluate(() => {
    const editor = window.YHWH.active().editor;
    editor.dispatch({ selection: { anchor: 5 }, changes: { from: editor.state.doc.length, insert: '\nAuto saved.' } });
    return editor.state.selection.main.head;
  });
  await page.waitForFunction(() => !window.YHWH.active().dirty);
  assert.match(await fs.readFile(note, 'utf8'), /\r\nAuto saved\./);
  await run('view-mode'); await run('view-mode');
  assert.equal(await page.evaluate(() => window.YHWH.active().editor.state.selection.main.head), cursor);
  assert.equal(await page.evaluate(() => window.YHWH.active().file.mode), 'live');
  // Preserve even an external write with the same size and timestamp.
  const stat = await fs.stat(note), original = await fs.readFile(note, 'utf8');
  const external = original.replace('Original', 'External'); await fs.writeFile(note, external); await fs.utimes(note, stat.atime, stat.mtime);
  await page.evaluate(() => { const e = window.YHWH.active().editor; e.dispatch({ changes: { from: e.state.doc.length, insert: ' My edit' } }); });
  await page.waitForFunction(() => !!window.YHWH.active().autosaveError);
  assert.equal(await fs.readFile(note, 'utf8'), external);
  assert.equal(await page.evaluate(() => window.YHWH.active().dirty), true);
  const reloading = run('reload-file'); await page.locator('[data-choice="1"]').click(); await reloading;
  await page.waitForFunction(() => !window.YHWH.active().dirty);
  // Delegate attachments without replacing an editor or asking about its buffer.
  await app.evaluate(({ shell }) => {
    globalThis.realOpenPath = shell.openPath; globalThis.openedFiles = [];
    shell.openPath = async filename => { globalThis.openedFiles.push(filename); return ''; };
  });
  const currentFile = await page.evaluate(() => {
    const tab = window.YHWH.active(); tab.config.values.autosave = 'false';
    tab.editor.dispatch({ changes: { from: tab.editor.state.doc.length, insert: ' Preserve this draft.' } });
    return tab.file.path;
  });
  for (const name of ['preview.xlsx', 'preview.xls', 'preview.ods', 'preview.wav']) {
    await open(path.join(directory, name));
    assert.equal(await app.evaluate(() => globalThis.openedFiles.at(-1)), path.join(directory, name));
    assert.equal(await page.evaluate(() => window.YHWH.active().file.path), currentFile);
    assert.equal(await page.evaluate(() => window.YHWH.active().dirty), true);
  }
  const videos = ['preview.webm', 'second-preview.webm'].map(name => path.join(directory, name));
  await fs.writeFile(videos[1], fixtures['preview.webm']);
  await page.evaluate(() => window.YHWH.refresh());
  const fileList = page.locator('#file-list');
  await fileList.press('Escape');
  await fileList.getByRole('option', { name: 'preview.webm', exact: true }).click({ modifiers: ['Control'] });
  await fileList.getByRole('option', { name: 'second-preview.webm', exact: true }).click({ modifiers: ['Control'] });
  await page.waitForFunction(() => document.querySelectorAll('#file-list [aria-selected="true"]').length === 2);
  assert.deepEqual(await page.evaluate(() => [...window.YHWH.active().selected]), videos);
  await fileList.press('Enter');
  await page.waitForFunction(id => !window.YHWH.tabs.find(tab => tab.id === id).openingSelection, owner);
  assert.deepEqual(await app.evaluate(() => globalThis.openedFiles.slice(-2)), videos);
  assert.equal(await page.evaluate(() => window.YHWH.active().id), owner);
  await page.evaluate(async videos => {
    const tab = window.YHWH.active();
    for (const filename of videos) await window.YHWH.openFile(filename, tab, { previewMedia: true, newTab: true });
  }, videos);
  assert.deepEqual(await page.evaluate(id => {
    const { tabs } = window.YHWH;
    return tabs.slice(tabs.findIndex(tab => tab.id === id) + 1).map(tab => tab.file?.path);
  }, owner), videos);
  const player = page.locator('.viewer-video:visible');
  await player.waitFor();
  await page.waitForFunction(() => document.querySelector('.viewer-video:focus video')?.readyState >= 1);
  assert.equal(await page.locator('#title-row').isVisible(), false);
  assert.equal(await page.locator('#document > .document-toolbar').isVisible(), false);
  if (await page.locator('#terminal-panel').isHidden()) await run('toggle-terminal');
  assert.equal(await page.locator('#terminal-panel').isVisible(), true);
  const preview = filename => page.evaluate(filename => window.YHWH.openFile(filename, undefined, { previewMedia: true }), filename);
  await preview(videos[1]);
  assert.equal(await page.locator('#terminal-panel').isVisible(), false);
  await player.getByRole('slider', { name: 'Seek', exact: true }).fill('0.2');
  await page.waitForFunction(() => Math.abs(document.querySelector('.viewer-video:focus-within video').currentTime - .2) < .1);
  await player.getByLabel('Playback speed').selectOption('1.5');
  assert.equal(await player.locator('video').evaluate(video => video.playbackRate), 1.5);
  await player.focus();
  await page.keyboard.press('Backspace');
  assert.equal(await player.locator('video').evaluate(video => video.playbackRate), 1);
  await page.keyboard.press('m');
  assert.equal(await player.locator('video').evaluate(video => video.muted), true);
  await page.keyboard.press('Space');
  await page.waitForFunction(() => {
    const playing = document.querySelector('.viewer-video:focus video');
    return playing && (!playing.paused || playing.ended);
  });
  // The short media fixture exercises the controls. Substitute a longer clock
  // for the chord checks so all jump lengths can be asserted independently.
  const video = player.locator('video');
  await video.evaluate(element => {
    element.pause();
    Object.defineProperties(element, {
      duration: { configurable: true, value: 720 },
      currentTime: { configurable: true, writable: true, value: 360 },
    });
  });
  for (const [chord, expected] of [
    ['Shift+ArrowRight', 363], ['Alt+ArrowRight', 373], ['Control+ArrowRight', 433],
    ['Control+Alt+ArrowLeft', 133], ['Control+ArrowLeft', 73], ['Alt+ArrowLeft', 63], ['Shift+ArrowLeft', 60],
  ]) {
    await page.keyboard.press(chord);
    assert.equal(await video.evaluate(element => element.currentTime), expected, chord);
  }
  await page.keyboard.press('Control+Shift+Slash');
  await page.getByRole('button', { name: 'Recent shortcuts', exact: true }).click();
  await page.locator('[data-recent-list]').getByRole('button', { name: /Alt\+Right.*Seek forward 10 seconds/ }).click();
  assert.equal(await page.locator('[data-when]').inputValue(), 'video');
  await page.locator('[data-action]').selectOption('video-seek-forward-3');
  await page.locator('[data-bind]').click();
  await page.getByRole('status').filter({ hasText: 'Alt+Right saved.' }).waitFor();
  await page.getByRole('button', { name: 'Close dialog', exact: true }).click();
  await player.focus();
  await page.keyboard.press('Alt+ArrowRight');
  await page.waitForFunction(() => document.querySelector('.viewer-video:focus video')?.currentTime === 63);
  await fileList.focus();
  await page.keyboard.press('Shift+ArrowRight');
  assert.equal(await video.evaluate(element => element.currentTime), 63);
  await player.focus();
  await video.evaluate(element => { delete element.duration; delete element.currentTime; });
  const hiddenBefore = await page.evaluate(() => window.YHWH.active().config.values.show_hidden);
  await page.keyboard.press('Control+h');
  assert.equal(await page.evaluate(() => window.YHWH.active().config.values.show_hidden), hiddenBefore);
  assert.equal(await player.evaluate(view => view === document.activeElement), true);
  await page.keyboard.press('Control+w');
  await page.waitForFunction(filename => window.YHWH.active().file?.path === filename, videos[0]);
  await page.keyboard.press('Control+w');
  await page.waitForFunction(id => window.YHWH.active().id === id, owner);
  assert.deepEqual(await page.evaluate(() => [...window.YHWH.active().selected]), videos);
  assert.equal(await page.evaluate(() => window.YHWH.active().file.path), currentFile);
  assert.equal(await page.evaluate(() => window.YHWH.active().dirty), true);
  await fs.unlink(videos[1]);

  const selectionFolder = path.join(path.dirname(directory), 'selection-test');
  const childFolder = path.join(selectionFolder, 'folder');
  const notes = [path.join(childFolder, 'nested.txt'), path.join(selectionFolder, 'top.txt')];
  await fs.mkdir(childFolder, { recursive: true });
  for (const filename of notes) await fs.writeFile(filename, 'Open this document');
  await page.evaluate(directory => window.YHWH.navigate(directory), selectionFolder);
  const expandFolder = fileList.locator('[data-expand-folder]');
  await expandFolder.click();
  await fileList.locator('[data-path$="/nested.txt"]').waitFor();
  await expandFolder.press('Control+a');
  await page.waitForFunction(() => document.querySelectorAll('#file-list [aria-selected="true"]').length === 3);
  assert.deepEqual(await page.evaluate(() => [...window.YHWH.active().selected]), [childFolder, ...notes]);
  await page.keyboard.press('Enter');
  await page.waitForFunction(id => !window.YHWH.tabs.find(tab => tab.id === id).openingSelection, owner);
  const opened = await page.evaluate(id => {
    const { tabs } = window.YHWH;
    return tabs.slice(tabs.findIndex(tab => tab.id === id) + 1).map(tab => tab.file?.path || tab.cwd);
  }, owner);
  assert.deepEqual(opened, [childFolder, ...notes]);
  for (const _ of opened) await run('close-tab');
  await page.evaluate(directory => window.YHWH.navigate(directory), directory);

  // A failed system opener reports its real error and retains the document.
  await app.evaluate(({ shell }) => { shell.openPath = async () => 'No application is associated with this file'; });
  await assert.rejects(open(path.join(directory, 'preview.xlsx')), /No application is associated/);
  await app.evaluate(({ shell }) => { shell.openPath = async filename => { globalThis.openedFiles.push(filename); return ''; }; });
  await page.evaluate(async () => {
    await window.yhwh.call('settings:save', { pdf_open: 'preview' }, '/');
    window.YHWH.active().config.values.autosave = 'true';
  });
  // Replacing a recently edited document flushes autosave without prompting.
  await open(path.join(directory, 'preview.pdf'));
  assert.equal(await page.evaluate(() => window.YHWH.active().config.values.pdf_open), 'preview');
  assert.match(await fs.readFile(note, 'utf8'), /Preserve this draft/);
  await open(path.join(directory, 'preview.pdf'));
  await page.waitForFunction(() => document.querySelector('.viewer-pdf .pdf-text-layer')?.textContent.includes('YHWH PDF preview'));
  await page.screenshot({ path: path.join(artifacts, '13-pdf-viewer.png') });
  await open(path.join(directory, 'scroll.pdf'));
  await require('./interface-improvements-2.cjs').pdf({ page, artifacts });
  const secondImage = path.join(directory, 'second image #2.svg');
  await fs.writeFile(secondImage, fixtures['preview.svg']);
  await preview(path.join(directory, 'preview.svg'));
  const image = page.locator('.viewer-image img');
  await page.waitForFunction(() => document.querySelector('.viewer-image:focus img')?.naturalWidth === 20);
  assert.equal(await page.locator('#title-row').isVisible(), false);
  assert.equal(await page.locator('#document > .document-toolbar').isVisible(), false);
  await page.waitForFunction(() => {
    const stage = document.querySelector('.viewer-image .image-stage');
    const frame = stage.querySelector('.image-frame');
    return Math.abs(frame.getBoundingClientRect().width - Math.min(stage.clientWidth, stage.clientHeight)) < 1;
  });
  assert.equal(await page.locator('.viewer-image .image-stage').evaluate(stage => stage.clientHeight === stage.parentElement.clientHeight), true);
  await page.getByRole('button', { name: 'Next image' }).waitFor();
  await page.waitForFunction(() => !document.querySelector('[aria-label="Next image"]').disabled);
  await page.keyboard.press('1');
  await page.keyboard.press('+');
  assert.equal(await image.evaluate(img => img.style.width), '25px');
  await page.keyboard.press('r');
  assert.match(await image.evaluate(img => img.style.transform), /rotate\(90deg\)/);
  await page.keyboard.press('ArrowRight');
  await page.waitForFunction(filename => window.YHWH.active().file?.path === filename, secondImage);
  await page.waitForFunction(() => document.querySelector('.viewer-image:focus img')?.naturalWidth === 20);
  await require('./interface-improvements-2.cjs').moves({ page, directory, artifacts });
  await page.evaluate(directory => window.YHWH.navigate(directory), directory);
  const pdfRow = page.locator('#file-list [data-path$="/preview.pdf"]'), menu = page.locator('#directory-menu');
  await pdfRow.click({ modifiers: ['Control'] });
  assert.equal(await pdfRow.getAttribute('aria-selected'), 'true');
  assert.notEqual(await app.evaluate(() => globalThis.openedFiles.at(-1)), path.join(directory, 'preview.pdf'));
  await pdfRow.click(); await page.waitForFunction(() => window.YHWH.active().file.name === 'preview.pdf');
  await pdfRow.click({ button: 'right' });
  await menu.waitFor();
  assert.deepEqual((await menu.locator('button').allTextContents()).slice(0, 3), ['cp', 'mv', 'rm']);
  await menu.getByRole('menuitem', { name: 'Preview in YHWH', exact: true }).waitFor();
  await menu.getByRole('menuitem', { name: 'Open in system app', exact: true }).waitFor();
  await page.keyboard.press('Escape');
  await menu.waitFor({ state: 'hidden' });
  await page.locator('.viewer-pdf:visible').getByRole('button', { name: 'Open in system app', exact: true }).click();
  assert.equal(await app.evaluate(() => globalThis.openedFiles.at(-1)), path.join(directory, 'preview.pdf'));
  await page.evaluate(async () => { await window.yhwh.call('settings:save', { pdf_open: 'external' }, '/'); await window.YHWH.refresh(); });
  const previewedFile = await page.evaluate(() => window.YHWH.active().file.path);
  await open(path.join(directory, 'scroll.pdf'));
  assert.equal(await app.evaluate(() => globalThis.openedFiles.at(-1)), path.join(directory, 'scroll.pdf'));
  assert.equal(await page.evaluate(() => window.YHWH.active().file.path), previewedFile);
  await page.evaluate(async () => { await window.yhwh.call('settings:save', { pdf_open: 'ask' }, '/'); await window.YHWH.refresh(); });
  const choosingSystemApp = open(path.join(directory, 'scroll.pdf'));
  // A checked input in the previous closed dialog can satisfy check() early.
  await page.locator('#dialog[open] [name="remember-pdf"]').waitFor({ state: 'visible' });
  await page.locator('#dialog[open] [name="remember-pdf"]').check();
  await page.locator('[data-pdf="external"]').click(); await choosingSystemApp;
  assert.equal(await page.evaluate(() => window.YHWH.active().config.values.pdf_open), 'external');
  await page.evaluate(async () => { await window.yhwh.call('settings:save', { pdf_open: 'preview' }, '/'); await window.YHWH.refresh(); });
  await app.evaluate(({ shell }) => { shell.openPath = globalThis.realOpenPath; });
  // Copy paths through the desktop clipboard bridge.
  const nested = path.join(directory, 'nested', 'child.txt');
  await page.evaluate(async filename => { const app = window.YHWH; app.active().selected = new Set([filename]); }, nested);
  const folder = page.locator('#file-list [data-path$="/nested"]');
  await folder.click({ button: 'right' });
  await menu.waitFor();
  assert.deepEqual(await menu.locator('button').allTextContents(), ['cp', 'mv', 'rm']);
  await page.keyboard.press('Escape');
  const anchor = path.dirname(nested);
  await page.evaluate(filename => window.yhwh.call('clipboard:path', filename), anchor);
  await copied(anchor);
  await page.evaluate(({ filename, relative }) => window.yhwh.call('clipboard:path', filename, relative), { filename: anchor, relative: directory });
  await copied('nested');
  const home = await app.evaluate(({ app }) => app.getPath('home'));
  const anchorButton = page.getByRole('button', { name: 'Go to working bookmark', exact: true });
  const setHere = page.getByRole('button', { name: 'Set @', exact: true });
  assert.equal(await page.locator('#files [data-command="open-directory"]').count(), 0);
  assert.equal(await page.locator('#files [data-command="directory-actions"]').count(), 0);
  await run('anchor-set');
  await page.waitForFunction(anchor => window.YHWH.active().anchor === anchor, anchor);
  assert.equal(await page.evaluate(() => window.YHWH.active().cwd), directory);
  assert.equal(await anchorButton.textContent(), '＠');
  assert.match(await anchorButton.getAttribute('aria-description'), /nested$/);
  await run('home');
  await page.waitForFunction(home => window.YHWH.active().cwd === home, home);
  assert.equal(await page.locator('#files-cwd').count(), 0);
  await anchorButton.click();
  await page.waitForFunction(anchor => window.YHWH.active().cwd === anchor, anchor);
  await run('home');
  await page.waitForFunction(home => window.YHWH.active().cwd === home, home);
  await setHere.click();
  await page.waitForFunction(home => window.YHWH.active().anchor === home, home);
  assert.equal(await anchorButton.getAttribute('title'), '~');
  assert.equal(await setHere.isDisabled(), true);
  await run('location');
  const location = page.locator('#location');
  await location.fill('');
  await location.press('@');
  assert.equal(await location.inputValue(), '@');
  assert.equal(await page.evaluate(() => window.YHWH.active().cwd), home);
  await location.press('Escape');
  await page.locator('#file-list').press('@');
  assert.equal(await page.evaluate(() => window.YHWH.active().cwd), home);
  await page.evaluate(directory => window.YHWH.navigate(directory), directory);
  const folderAction = name => page.evaluate(({ name, folder }) => window.yhwh.call('folder-menu:run', window.YHWH.active().id, name, folder), { name, folder: anchor });
  const bundled = await page.evaluate(() => window.yhwh.call('folder-menu:list'));
  const hello = bundled.find(action => action.label === 'Hello world');
  assert.equal((await folderAction(hello.name)).stdout.trim(), 'Hello world!');
  const configDirectory = await page.evaluate(() => window.YHWH.active().config.userDirectory);
  const actions = path.join(configDirectory, 'etc/folder-menu');
  await fs.mkdir(actions, { recursive: true });
  await fs.writeFile(path.join(actions, 'Show folder'), '#!/bin/sh\nprintf "%s\\n%s\\n" "$PWD" "$1"\n', { mode: 0o755 });
  assert.equal((await folderAction('Show folder')).stdout.trim(), `${anchor}\n${anchor}`);
  const disposable = path.join(directory, 'trash-me.txt'); await fs.writeFile(disposable, 'Recoverable');
  // Isolate desktop trash integration while exercising confirmation and UI refresh.
  await app.evaluate(({ shell }) => {
    globalThis.realTrash = shell.trashItem;
    shell.trashItem = async filename => { await process.getBuiltinModule('fs/promises').rename(filename, filename + '.trashed'); };
  });
  await page.evaluate(() => window.YHWH.refresh());
  await page.locator('#file-list [data-path$="/trash-me.txt"]').click({ button: 'right' });
  await menu.getByRole('menuitem', { name: 'rm', exact: true }).click();
  await page.locator('#dialog [data-choice="0"]').waitFor();
  assert.equal(await fs.readFile(disposable, 'utf8'), 'Recoverable');
  await page.locator('#dialog [data-choice="0"]').click();
  await page.locator('#file-list [data-path$="/trash-me.txt"]').waitFor({ state: 'detached' });
  assert.equal(await fs.readFile(disposable + '.trashed', 'utf8'), 'Recoverable');
  await app.evaluate(({ shell }) => { shell.trashItem = globalThis.realTrash; });
  // The alternate shortcut toggles the one shell; app-tab navigation stays global.
  await run('ls');
  if (await page.locator('#terminal-panel').isVisible()) await run('toggle-terminal');
  assert.equal(await page.locator('#terminal-tabs').count(), 0);
  const originalShell = await page.evaluate(() => window.YHWH.active().terminalId);
  await page.keyboard.press('Control+Shift+Backquote');
  await page.waitForFunction(() => document.activeElement === window.YHWH.active().terminal.textarea);
  assert.equal(await page.evaluate(() => window.YHWH.active().terminals.length), 1);
  assert.equal(await page.evaluate(() => window.YHWH.active().terminalId), originalShell);
  await page.keyboard.type("printf 'OWNER:%s\\n' \"$YHWH_TAB\""); await page.keyboard.press('Enter');
  await page.waitForFunction(owner => { const t = window.YHWH.active().terminal; for (let i = 0; i < t.buffer.active.length; i++) if (t.buffer.active.getLine(i)?.translateToString().trim() === `OWNER:${owner}`) return true; return false; }, owner);
  await page.keyboard.press('Control+Shift+Backquote');
  await page.locator('#terminal-panel').waitFor({ state: 'hidden' });
  await page.keyboard.press('Control+Shift+Backquote');
  await page.waitForFunction(() => document.activeElement === window.YHWH.active().terminal.textarea);
  assert.equal(await page.evaluate(() => window.YHWH.active().terminalId), originalShell);
  await assert.rejects(page.evaluate(() => window.yhwh.call('terminal:open', window.YHWH.active().id, crypto.randomUUID())), /already has a shell/);
  await page.keyboard.type('alias x=exit'); await page.keyboard.press('Enter'); await page.keyboard.type('x'); await page.keyboard.press('Enter');
  await page.waitForFunction(() => window.YHWH.active().terminals.length === 0 && document.querySelector('#terminal-panel').hidden);
  await run('focus-terminal');
  await page.waitForFunction(() => window.YHWH.active().terminals.length === 1 && document.activeElement === window.YHWH.active().terminal.textarea);
  await page.keyboard.type("printf 'REOPENED\\n'"); await page.keyboard.press('Enter');
  await page.waitForFunction(() => { const t = window.YHWH.active().terminal; for (let i = 0; i < t.buffer.active.length; i++) if (t.buffer.active.getLine(i)?.translateToString().trim() === 'REOPENED') return true; return false; });
  await run('close-tab');
  console.log('✓ autosave/conflicts, stable Markdown cursor, system file apps, PDF preference/gestures, copy paths, trash and single-shell exit/reopen');
};
