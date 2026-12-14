// Run with src/tools/default/headless.cjs against a built desktop app.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');
const { output } = require('../../lib/paths.cjs');

async function checkLamb({ page, content, open, mode, run, temp, documentation }) {
  const lamb = path.join(documentation, 'advanced/religion/for/beginners/dudetheyreontome/On the Lamb.md');
  const source = (await fs.readFile(lamb, 'utf8')).replace(/\r\n/g, '\n');
  const videoMarkup = source.split('\n').find(line => line.startsWith('<video'));
  const videoURL = new URL(videoMarkup.match(/\bsrc="([^"]+)"/)[1]);
  const clip = await fs.readFile(path.join(__dirname, '../../test/fixtures/preview-landscape.webm'));
  await page.route(new URL('/**', videoURL).href, route => route.request().url() === videoURL.href
    ? route.fulfill({ contentType: 'video/webm', body: clip }) : route.abort());

  const reading = page.locator('.reading-view:visible');
  const liveVideo = content.locator('video[controls]').first();
  const readingVideo = reading.locator('video[controls]').first();
  const quoted = /I saw the lamb\./;
  const firstCommand = /echo 山三/;
  const style = (locator, ...properties) => locator.evaluate((el, properties) =>
    properties.map(property => getComputedStyle(el).getPropertyValue(property)), properties);
  const quoteStyle = locator => style(locator, 'color', 'border-left-color', 'border-left-style', 'border-left-width');
  const ruleStyle = locator => style(locator, 'border-top-color', 'border-top-style', 'border-top-width');
  const fenceStyle = locator => style(locator, 'background-color', 'font-family');
  const mediaSize = locator => style(locator, 'width', 'height');
  const readyVideo = async locator => page.waitForFunction(video => video.readyState === 4, await locator.elementHandle());
  const artifacts = output('default', 'screenshots');
  await fs.mkdir(artifacts, { recursive: true });

  await open(lamb);
  assert.equal(await mode(), 'live');
  await readyVideo(liveVideo);
  const rule = content.locator('.live-rule').first();
  assert.equal(await rule.isVisible(), true);
  assert.doesNotMatch(await rule.textContent(), /---/);
  const liveQuote = content.locator('.live-quote').filter({ hasText: quoted }).first();
  const liveFence = content.locator('.live-fence').filter({ hasText: firstCommand }).first();
  const liveStyles = await Promise.all([quoteStyle(liveQuote), ruleStyle(rule), fenceStyle(liveFence), mediaSize(liveVideo)]);
  assert.doesNotMatch(await content.innerText(), /<video|```sh/);
  assert.equal(await liveVideo.getAttribute('style'), null);
  await page.screenshot({ path: path.join(artifacts, 'on-the-lamb-live-preview.png') });

  await run('reading-view');
  assert.equal(await mode(), 'reading');
  await readyVideo(readingVideo);
  const readingStyles = await Promise.all([
    quoteStyle(reading.locator('blockquote').filter({ hasText: quoted }).first()),
    ruleStyle(reading.locator('hr').first()),
    fenceStyle(reading.locator('pre').first()),
    mediaSize(readingVideo),
  ]);
  assert.deepEqual(liveStyles, readingStyles);
  assert.equal(await reading.locator('hr').first().isVisible(), true);
  await page.screenshot({ path: path.join(artifacts, 'on-the-lamb-reading.png') });

  await run('markdown-source');
  assert.equal(await mode(), 'source');
  assert.equal(await content.locator('video').count(), 0);
  assert.match(await content.innerText(), /> _I saw the lamb\._[\s\S]+---[\s\S]+<video[\s\S]+```sh/);
  assert.equal(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), source);
  assert.equal(await page.evaluate(() => window.YHWH.active().dirty), false);
  await run('markdown-source');
  for (const [markup, selector] of [['---', '.live-rule-editing'], ['```sh', '.live-fence-editing']]) {
    await page.evaluate(markup => {
      const editor = window.YHWH.getEditor();
      const start = editor.state.doc.toString().indexOf(markup);
      editor.dispatch({ selection: { anchor: start + 1 } });
    }, markup);
    assert.equal(await content.locator(selector).first().textContent(), markup);
  }

  // Keep the authored note untouched while exercising an actual change transaction.
  const editableLamb = path.join(temp, 'On the Lamb.md');
  await fs.writeFile(editableLamb, source.slice(0, source.indexOf('## Scene 2')));
  await open(editableLamb);
  await readyVideo(liveVideo);
  await liveVideo.click({ position: { x: 40, y: 30 } });
  assert.equal(await liveVideo.evaluate(video => video === document.activeElement), true);
  await liveVideo.evaluate(video => { video.pause(); video.muted = true; });
  await liveVideo.press('Space');
  const previousVideo = await liveVideo.elementHandle();
  await page.waitForFunction(video => video.currentTime >= 0.15, previousVideo);
  const playbackTime = await previousVideo.evaluate(video => video.currentTime);
  await page.evaluate(() => {
    const view = window.YHWH.getEditor();
    const end = view.state.doc.length;
    view.dispatch({ changes: { from: end, insert: '\nA nearby edit.\n' }, selection: { anchor: end } });
  });
  assert.equal(await liveVideo.evaluate((video, previous) => video === previous, previousVideo), true);
  const updatedTime = await liveVideo.evaluate(video => video.currentTime);
  assert.ok(updatedTime >= playbackTime - 0.05,
    `Playback should not restart after an unrelated edit (${playbackTime} → ${updatedTime})`);
  await previousVideo.evaluate(video => video.pause());
  await previousVideo.dispose();

  await liveVideo.click({ modifiers: ['Alt'], position: { x: 40, y: 30 } });
  await liveVideo.waitFor({ state: 'hidden' });
  await content.getByText(videoMarkup, { exact: true }).waitFor();
  assert.equal(await mode(), 'live');
  await page.keyboard.press(process.platform === 'darwin' ? 'Meta+ArrowDown' : 'Control+End');
  await liveVideo.waitFor();
  console.log('✓ On the Lamb in Live Preview and Reading, editable Source, and native video controls');
}

async function main() {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-markdown-images-'));
  let app;
  try {
    const images = path.join(temp, 'images');
    const note = path.join(temp, 'first-image.md');
    const sketch = path.join(temp, 'Editing.md');
    const headings = ['h1 heading', 'h2 heading', 'h3 heading'];
    const example = ['Intro', ...headings.map((heading, i) => '#'.repeat(i + 1) + ' ' + heading),
      '![[by-path.svg]]\n![[by-prefix.svg]]', ''].join('\n\n');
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
    const extra = path.join(temp, 'extra prefix');
    for (const directory of ['image-path/nested', 'alternate', 'extra prefix/etc/nested', 'navigation/quoted space/literal space']) {
      await fs.mkdir(path.join(temp, directory), { recursive: true });
    }
    await Promise.all([
      fs.writeFile(sketch, example),
      fs.writeFile(path.join(temp, 'image-path/nested/by-path.svg'), svg),
      fs.writeFile(path.join(temp, 'alternate/by-path.svg'), svg.replaceAll('width="20"', 'width="30"')),
      fs.writeFile(path.join(extra, 'etc/nested/by-prefix.svg'), svg),
    ]);
    const env = {
      ...process.env, HOME: temp, HISTFILE: '/dev/null',
      YHWH_INTERFACE: 'default', YHWH_CONFIG_HOME: path.join(temp, 'config'),
      YHWH_SYSTEM_CONFIG: path.join(temp, 'system'), YHWH_DATA_DIR: path.join(temp, 'profile'),
      YHWH_NO_SHELL_RC: '1', YHWH_NODE: process.execPath, yhwh_terminal: 'false',
      PREFIX: path.join(temp, 'missing'), PREFIXES: extra, IMAGE_PATH: '$PWD/image-path', IMAGE_PATH_IS_RECURSIVE: '1',
      ...(process.platform !== 'win32' && { YHWH_SHELL: 'bash' }),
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

    await open(sketch);
    const liveHeadings = content.locator('.live-heading');
    assert.deepEqual(await liveHeadings.allTextContents(), headings);
    for (let i = 0; i < headings.length; i++) {
      await page.evaluate(line => {
        const editor = window.YHWH.getEditor(), position = editor.state.doc.line(line).from;
        editor.dispatch({ selection: { anchor: position + 1 } });
      }, 3 + 2 * i);
      assert.deepEqual(await liveHeadings.allTextContents(), headings.map((heading, j) =>
        i === j ? '#'.repeat(j + 1) + ' ' + heading : heading));
    }
    const headingStyle = heading => heading.evaluate(element => {
      const style = getComputedStyle(element);
      return [style.fontSize, style.color];
    });
    const liveStyles = await Promise.all(headings.map((_, i) => headingStyle(liveHeadings.nth(i))));
    async function assertCentered(embedding) {
      for (const name of ['by-path.svg', 'by-prefix.svg']) {
        const image = embedding.locator(`img[alt="${name}"]`);
        await page.waitForFunction(element => element.complete && element.naturalWidth === 20, await image.elementHandle());
        assert.ok(await image.evaluate(image => {
          const target = image.getBoundingClientRect(), parent = image.parentElement.getBoundingClientRect();
          return Math.abs(target.x + target.width / 2 - parent.x - parent.width / 2) <= 1;
        }));
      }
    }
    await assertCentered(content);
    await page.locator('#view-mode').click();
    assert.equal(await mode(), 'reading');
    const reading = page.locator('.reading-view:visible');
    assert.deepEqual(await reading.locator('h1,h2,h3').allTextContents(), headings);
    assert.deepEqual(liveStyles, await Promise.all(headings.map((_, i) => headingStyle(reading.locator(`h${i + 1}`)))));
    await assertCentered(reading);
    const terminalRun = source => page.evaluate(source => window.yhwh.call('terminal:run', window.YHWH.active().id, source), source);
    if (process.platform !== 'win32') {
      await terminalRun("export IMAGE_PATH='$PWD/alternate'");
      const image = reading.locator('img[alt="by-path.svg"]');
      await page.waitForFunction(element => element.complete && element.naturalWidth === 30, await image.elementHandle());
    }
    await page.locator('#view-mode').click();
    assert.equal(await mode(), 'live');
    await page.locator('#markdown-views').click();
    await page.locator('dialog[open] [data-mode="source"]').click();
    assert.equal(await mode(), 'source');
    assert.deepEqual(await content.locator('.source-heading').allTextContents(),
      headings.map((heading, i) => '#'.repeat(i + 1) + ' ' + heading));
    assert.equal(await content.locator('img').count(), 0);
    assert.equal(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), example);
    await run('markdown-source');
    console.log('✓ caret syntax, heading parity, Source, and centered images through both configured roots');

    if (process.platform !== 'win32') {
      for (const [input, directory] of [
        ['$(pwd)/navigation', 'navigation'],
        ['$PWD/"quoted space"', 'navigation/quoted space'],
        ['literal space', 'navigation/quoted space/literal space'],
        ['"../.."', 'navigation'],
        ...(process.platform === 'linux' ? [['$(realpath ..)', '']] : []),
      ]) {
        await run('location');
        await page.locator('#location').fill(input);
        await page.locator('#location').press('Enter');
        await page.waitForFunction(expected => window.YHWH.active().cwd === expected, path.join(temp, directory));
      }
      console.log('✓ Files location uses the shell for PWD, substitution and quoting and preserves literal spaces');
    }
    await run('settings');
    const questions = page.locator('dialog[open] [data-category="questions"]');
    await questions.getByText('Hey You! Click Me. ⚠️', { exact: true }).waitFor();
    await questions.click();
    await page.getByText('Do nothing', { exact: true }).click();
    await run('settings');
    await questions.click();
    if (process.platform !== 'win32') {
      await page.getByText('Set it to somewhere else', { exact: true }).click();
      await page.getByLabel('Directory path', { exact: true }).fill(JSON.stringify(extra));
      await page.getByLabel('Directory path', { exact: true }).press('Enter');
      await page.getByText('No questions right now.', { exact: true }).waitFor();
      await page.keyboard.press('Escape');
      await terminalRun(`export PREFIX=${JSON.stringify(env.PREFIX)}`);
      await page.waitForFunction(async missing =>
        await window.yhwh.call('shell:prefix', window.YHWH.active().id, 'image-warning') === missing, env.PREFIX);
      await run('settings');
      await questions.click();
    }
    await page.getByText('Set it to ~/.global', { exact: true }).click();
    await page.getByText('No questions right now.', { exact: true }).waitFor();
    assert.match(await fs.readFile(path.join(temp, '.global/etc/rc'), 'utf8'), /^export PREFIX=/m);
    await page.keyboard.press('Escape');
    console.log('✓ settings detects invalid PREFIX, preserves it on dismissal, and repairs it on request');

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
    await checkLamb({ page, content, open, mode, run, temp, documentation: path.dirname(target) });
  } finally {
    if (app) {
      await app.evaluate(({ app }) => app.exit()).catch(() => {});
      await app.close().catch(() => {});
    }
    await fs.rm(temp, { recursive: true, force: true, maxRetries: 5 });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
