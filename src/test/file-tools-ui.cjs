const assert = require('node:assert/strict');

module.exports = async function fileTools(page, { mobile = false, screenshot } = {}) {
  const run = command => page.evaluate(command => window.YHWH.run(command), command);
  const tap = locator => mobile ? locator.tap() : locator.click();
  const testDir = await page.evaluate(async () => {
    const here = window.YHWH.active().cwd;
    const directory = `${here.replace(/\/$/, '')}/test file tools`;
    await window.yhwh.call('file:create', directory, true);
    for (const name of ['draft-a.md', 'draft-b.md']) {
      const file = `${directory}/${name}`;
      await window.yhwh.call('file:create', file, false);
      const version = (await window.yhwh.call('file:read', file)).modified;
      await window.yhwh.call('file:save', file, 'first line\nlabel: TODO\n', version);
    }
    await window.YHWH.newTab(directory);
    return directory;
  });
  for (const name of ['Nameless', 'Nameless 1']) {
    if (mobile) await tap(page.getByRole('button', { name: 'New file', exact: true }));
    else await page.keyboard.press('Control+n');
    await page.waitForFunction(name => window.YHWH.active().file?.name === name && window.YHWH.active().editor, name);
  }
  const files = page.getByRole('listbox', { name: 'Directory contents' });
  const row = name => files.getByRole('option', { name: new RegExp(name.replace('.', '\\.')) });
  await run('focus-files');
  await row('draft-a.md').waitFor();
  assert.equal(await page.locator('#location').isVisible(), false);

  if (!mobile) {
    await row('draft-b.md').click();
    await page.keyboard.press('F2');
    const inline = files.getByRole('textbox', { name: 'Rename file', exact: true });
    assert.equal(await inline.evaluate(input => input.value.slice(input.selectionStart, input.selectionEnd)), 'draft-b');
    await inline.fill('discard.md');
    await inline.press('Escape');
    assert.equal(await inline.count(), 0);
    assert.equal(await row('draft-b.md').getAttribute('aria-selected'), 'true');

    await page.keyboard.press('F2');
    await inline.fill('draft-a.md');
    await inline.press('Enter');
    await files.locator('input[aria-invalid="true"]').waitFor();
    assert.equal(await inline.inputValue(), 'draft-a.md');
    await inline.fill('renamed-b.md');
    await inline.press('Enter');
    await row('renamed-b.md').waitFor();
    assert.equal(await row('renamed-b.md').getAttribute('aria-selected'), 'true');
    await page.waitForFunction(() => document.querySelector('#file-list') === document.activeElement);
    await page.keyboard.press('F2');
    await inline.fill('draft-b.md');
    await inline.press('Enter');
    await row('draft-b.md').waitFor();
  }

  if (mobile) {
    await tap(page.getByRole('button', { name: 'Open menu' }));
    await tap(page.getByRole('button', { name: 'Files actions', exact: true }));
    await tap(page.getByRole('button', { name: 'grep · Search files' }));
  } else {
    await files.press('Escape');
    await page.keyboard.press('Control+p');
    await page.locator('#palette-search').fill('grep');
    await tap(page.locator('[data-palette-command="grep"]'));
  }

  const grep = page.locator('.file-tool[aria-label="grep search"]');
  await grep.getByRole('combobox', { name: 'Search in' }).selectOption('path');
  await tap(grep.getByText('find filters', { exact: true }));
  await grep.getByLabel('Extension').fill('md');
  await tap(grep.getByRole('button', { name: 'Search', exact: true }));
  await grep.getByRole('status').filter({ hasText: '2 matches' }).waitFor();
  await tap(grep.getByRole('button', { name: 'Select in Files' }));
  await tap(row('draft-a.md'));
  if (mobile) {
    await tap(page.getByRole('button', { name: 'Done selecting' }));
  } else {
    assert.equal(await grep.getByRole('combobox', { name: 'Scope' }).inputValue(), 'selection');
  }
  await grep.getByRole('combobox', { name: 'Search in' }).selectOption('contents');
  await grep.getByRole('textbox', { name: 'Regular expression' }).fill('(?<=label: )TODO');
  await tap(grep.getByRole('button', { name: 'Search', exact: true }));
  await grep.getByRole('status').filter({ hasText: '1 match' }).waitFor();
  await tap(grep.getByRole('button', { name: /draft-a\.md:2/ }));
  await page.waitForFunction(() => {
    const { editor, file } = window.YHWH.active();
    return file?.name === 'draft-a.md' && editor?.state.doc.lineAt(editor.state.selection.main.head).number === 2;
  });
  if (!mobile) {
    await run('grep');
    await grep.getByRole('button', { name: 'Close grep', exact: true }).click();
    await grep.waitFor({ state: 'hidden' });
  }

  if (mobile) {
    await tap(page.getByRole('button', { name: 'Open menu' }));
    await tap(page.getByRole('button', { name: 'Files actions', exact: true }));
    await tap(page.getByRole('button', { name: 'sed · Rename files' }));
    await tap(page.getByRole('button', { name: 'Select in Files' }));
    if (await row('draft-a.md').getAttribute('aria-selected') === 'false') await tap(row('draft-a.md'));
    await tap(row('draft-b.md'));
    await tap(page.getByRole('button', { name: 'Done selecting' }));
  } else {
    await row('draft-a.md').click();
    await row('draft-b.md').click({ modifiers: ['Control'] });
    await page.keyboard.press('F2');
  }
  const sed = page.locator('.file-tool[aria-label="sed rename"]');
  await sed.getByRole('textbox', { name: 'Regex' }).fill('^draft-');
  await sed.getByRole('textbox', { name: 'Replace with' }).fill('final-');
  const rename = sed.getByRole('button', { name: 'Rename', exact: true });
  await sed.getByRole('cell', { name: 'final-a.md' }).waitFor();
  await sed.getByRole('textbox', { name: 'Replace with' }).press('Enter');
  assert.equal(await page.evaluate(async dir => (await window.yhwh.call('path:stat', `${dir}/draft-a.md`)).directory, testDir), false);
  if (screenshot) await page.screenshot({ path: screenshot });
  await tap(rename);
  await sed.getByRole('status').filter({ hasText: /Renamed 2/ }).waitFor();
  for (const name of ['final-a.md', 'final-b.md']) {
    assert.match(await page.evaluate(path => window.yhwh.call('file:read', path).then(file => file.content), `${testDir}/${name}`), /label: TODO/);
  }
  if (mobile) return;

  const destination = `${testDir}/transfer destination`;
  await page.evaluate(directory => window.yhwh.call('file:create', directory, true), destination);
  const navigate = directory => page.evaluate(directory => window.YHWH.navigate(directory), directory);
  const exists = filename => page.evaluate(filename => window.yhwh.call('path:stat', filename).then(() => true, () => false), filename);
  const menu = page.getByRole('menu', { name: 'File transfers' });
  const copy = menu.getByRole('menuitemcheckbox', { name: 'cp', exact: true });
  const move = menu.getByRole('menuitemcheckbox', { name: 'mv', exact: true });
  const remove = menu.getByRole('menuitem', { name: 'rm', exact: true });
  const background = async button => files.click({ button, position: { x: 12, y: (await files.evaluate(list => list.clientHeight)) - 12 } });
  await run('focus-files');
  await row('final-a.md').click();
  await row('final-b.md').click({ modifiers: ['Control'] });
  await row('final-a.md').click({ button: 'right' });
  assert.deepEqual(await menu.locator('button').allTextContents(), ['cp', 'mv', 'rm']);
  assert.equal(await row('final-a.md').getAttribute('aria-selected'), 'true');
  assert.equal(await row('final-b.md').getAttribute('aria-selected'), 'true');
  await page.keyboard.press('Escape');
  await background('left');
  await row('final-a.md').click({ button: 'right' });
  assert.equal(await row('final-a.md').getAttribute('aria-selected'), 'true');
  assert.equal(await row('final-b.md').getAttribute('aria-selected'), 'false');
  await copy.click();
  await navigate(destination);
  await background('right');
  assert.equal(await copy.getAttribute('aria-checked'), 'true');
  await copy.click();
  await row('final-a.md').waitFor();
  assert.equal(await exists(`${testDir}/final-a.md`), true);

  await navigate(testDir);
  await row('final-b.md').click({ button: 'right' });
  await move.click();
  await navigate(destination);
  await background('right');
  await move.click();
  const confirmMove = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Move selected files' }) });
  await confirmMove.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await exists(`${testDir}/final-b.md`), true);
  assert.equal(await exists(`${destination}/final-b.md`), false);
  await background('right');
  assert.equal(await move.getAttribute('aria-checked'), 'true');
  await move.click();
  await confirmMove.getByRole('button', { name: 'Move', exact: true }).click();
  await row('final-b.md').waitFor();
  assert.equal(await exists(`${testDir}/final-b.md`), false);

  await row('final-a.md').click({ button: 'right' });
  await remove.click();
  const confirmTrash = page.getByRole('dialog').filter({ has: page.getByRole('heading', { name: 'Move to Trash' }) });
  await confirmTrash.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(await exists(`${destination}/final-a.md`), true);
  await row('final-a.md').click({ button: 'right' });
  await remove.click();
  await confirmTrash.getByRole('button', { name: 'Move to Trash', exact: true }).click();
  await row('final-a.md').waitFor({ state: 'hidden' });
  assert.equal(await exists(`${destination}/final-a.md`), false);
};
