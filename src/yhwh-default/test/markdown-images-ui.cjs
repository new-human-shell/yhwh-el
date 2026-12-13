// Run with src/tools/default/headless.cjs against a built desktop app.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function main() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-markdown-images-'));
  let app;
  try {
    const images = path.join(temp, 'images');
    const note = path.join(temp, 'first-image.md');
    const firstLine = '![First image](<images/first image.svg>)';
    const wikiLine = 'An inline ![[diagram.svg|40]] with a requested width.';
    const source = [firstLine, wikiLine, 'The note remains editable.', ''].join('\n\n');
    const svg = '<svg xmlns="http://www.w3.org/2000/svg" width="20" height="12"><rect width="20" height="12" fill="teal"/></svg>';
    await fs.mkdir(images);
    await Promise.all([
      fs.writeFile(note, source),
      fs.writeFile(path.join(images, 'first image.svg'), svg),
      fs.writeFile(path.join(temp, 'diagram.svg'), svg),
    ]);
    const env = {
      ...process.env, HOME: temp, HISTFILE: '/dev/null',
      YHWH_INTERFACE: 'default', YHWH_CONFIG_HOME: path.join(temp, 'config'),
      YHWH_SYSTEM_CONFIG: path.join(temp, 'system'), YHWH_DATA_DIR: path.join(temp, 'profile'),
      YHWH_NO_SHELL_RC: '1', YHWH_NODE: process.execPath, yhwh_terminal: 'false',
    };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(),
      args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', temp], env });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await page.waitForFunction(() => window.YHWH?.active());
    const open = filename => page.evaluate(filename => window.YHWH.openFile(filename), filename);
    const mode = () => page.evaluate(() => window.YHWH.active().file.mode);
    const run = name => page.evaluate(name => window.YHWH.run(name), name);
    const content = page.locator('.cm-content:visible');
    const loadedImage = alt => page.waitForFunction(alt => {
      const image = Array.from(document.querySelectorAll('.cm-content img')).find(image => image.alt === alt);
      return image?.complete && image.naturalWidth > 0;
    }, alt);
    const checkPreview = async image => {
      const preview = page.locator('dialog[open] .markdown-image-preview');
      await preview.waitFor();
      assert.equal(await preview.getAttribute('src'), await image.evaluate(image => image.currentSrc));
      await page.keyboard.press('Escape');
      await preview.waitFor({ state: 'hidden' });
    };

    await open(note);
    assert.equal(await mode(), 'live');
    const firstImage = content.locator('img[alt="First image"]');
    await loadedImage('First image');
    assert.equal(await firstImage.evaluate(image => image.naturalWidth), 20);
    assert.doesNotMatch(await content.locator('.cm-line').first().textContent(), /!\[First image\]/);
    const diagram = content.locator('img[src$="/diagram.svg"]');
    await diagram.waitFor();
    assert.equal(await diagram.evaluate(image => image.getBoundingClientRect().width), 40);
    const firstBounds = await firstImage.boundingBox(), diagramBounds = await diagram.boundingBox();
    assert.ok(firstBounds.y + firstBounds.height < diagramBounds.y);

    await firstImage.click({ modifiers: ['Alt'] });
    await firstImage.waitFor({ state: 'hidden' });
    assert.equal(await content.locator('.cm-line').first().textContent(), firstLine);
    assert.equal(await mode(), 'live');
    await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
    await loadedImage('First image');

    await firstImage.click();
    await page.waitForFunction(length => {
      const { from, to } = window.YHWH.getEditor().state.selection.main;
      return from === 0 && to === length;
    }, firstLine.length);
    assert.equal(await firstImage.isVisible(), true);
    await firstImage.click();
    await checkPreview(firstImage);
    await page.keyboard.press('Space');
    await checkPreview(firstImage);
    await page.keyboard.press('Enter');
    await firstImage.waitFor({ state: 'hidden' });
    assert.equal(await content.locator('.cm-line').first().textContent(), firstLine);

    await run('markdown-source');
    assert.equal(await mode(), 'source');
    assert.equal(await content.locator('img').count(), 0);
    assert.equal(await content.locator('.cm-line').first().textContent(), firstLine);
    assert.match(await content.textContent(), /!\[\[diagram\.svg\|40\]\]/);
    assert.equal(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), source);
    await run('markdown-source');

    const sinai = path.resolve(__dirname, '../../../mnt/sinai');
    const shortcut = path.join(sinai, 'media', 'On The Lamb');
    const target = path.join(sinai, 'boot', 'kernel', 'Documentation', 'FOLLOWME.md');
    await open(shortcut);
    assert.equal(await mode(), 'live');
    assert.equal(await page.evaluate(() => window.YHWH.active().file.linkPath), target);
    await loadedImage('rabbit-and-moon.jpg');
    const authoredBounds = await content.locator('img[alt="rabbit-and-moon.jpg"]').boundingBox();
    const editorBounds = await content.boundingBox();
    assert.ok(authoredBounds.width > 100 && authoredBounds.x + authoredBounds.width <= editorBounds.x + editorBounds.width);
    await content.getByText('FOLLOWME', { exact: true }).click();
    await page.waitForFunction(filename => {
      const tab = window.YHWH.active();
      return tab.file?.path === filename && tab.file.mode === 'live' && !!tab.editor;
    }, path.join(path.dirname(target), 'advanced', 'FOLLOWME.md'));
    await loadedImage('rabbit-and-moon.jpg');
    await run('reading-view');
    await page.waitForFunction(() => {
      const image = document.querySelector('.reading-view:not([hidden]) img[alt="rabbit-and-moon.jpg"]');
      return image?.complete && image.naturalWidth > 0;
    });
    const readingImage = page.locator('.reading-view:visible img[alt="rabbit-and-moon.jpg"]');
    await readingImage.click();
    await checkPreview(readingImage);
    console.log('✓ first-line images, sized wiki embeds, image editing and previews, and the On The Lamb trail');
  } finally {
    if (app) {
      await app.evaluate(({ app }) => app.exit()).catch(() => {});
      await app.close().catch(() => {});
    }
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 5 });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
