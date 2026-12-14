const assert = require('node:assert/strict');
const { levelAt } = require('../lib/levels.cjs');
const { submitExodusPassword } = require('../yhwh-default/test/exodus-fixture.cjs');

module.exports = async function checkLevels(page, screenshot, openedLinks) {
  const run = command => page.evaluate(command => window.YHWH.run(command), command);
  const level = id => page.waitForFunction(id => document.body.dataset.level === id, id);
  const welcome = page.locator('.document-content:visible .welcome');
  const genesisInscription = page.locator('.document-content:visible > .genesis-cuneiform');
  const inscriptions = page.locator('.document-content:visible > .wadi-el-hol');
  const sinai = page.locator('.document-content:visible > .exodus-sinai');
  const zarathustra = page.locator('.document-content:visible > .zarathustra-background');
  const heading = welcome.locator('h1');
  const upgrade = page.locator('#upgrade-button'), dialog = page.locator('#dialog');
  const slider = page.locator('#energy');
  const levelButton = page.locator('#energy-button');
  const openUpgrade = async () => { await levelButton.click(); await upgrade.click(); };
  const layout = () => page.evaluate(() => {
    const selectors = [
      '.titlebar .brand', '.titlebar .ld-mark', '.window-title', '#energy-button',
      '#mode-name', '#energy', '#mode-song', '#upgrade-button', '#var-button',
      '#files', '#file-list', '.document-toolbar', '.document-toolbar > div', '#documents',
      '.document-content:not([hidden]) .welcome .logo-signature', '.document-content:not([hidden]) .welcome h1',
      '.document-content:not([hidden]) .welcome-intro', '.document-content:not([hidden]) .welcome-actions',
      '.document-content:not([hidden]) .level-copy', '#divine-footnote',
    ];
    return Object.fromEntries(selectors.map(selector => {
      const element = document.querySelector(selector), { x, y, width, height } = element.getBoundingClientRect();
      const { backgroundColor, fontFamily } = getComputedStyle(element);
      return [selector, { x, y, width, height, backgroundColor, fontFamily }];
    }));
  });
  const unsteal = dialog.getByRole('button', { name: 'Unsteal Upgrade' });
  const steal = dialog.getByRole('button', { name: 'Steal Upgrade' });
  const defaultWelcome = async () => {
    const text = await welcome.innerText();
    assert.match(text, /Welcome to We\.[\s\S]*Where are you\?[\s\S]*Hey Abe, can I stay with you for a bit\?/);
    assert.doesNotMatch(text, /YHWH level YHWH|four letter word/i);
    assert.equal(await inscriptions.count(), 1);
  };
  const checkAbout = async notes => {
    await page.locator('.titlebar [data-command="about"]').click();
    const text = await dialog.innerText();
    for (const note of notes) assert.ok(text.includes(note), note);
    assert.equal(await dialog.getByRole('button', { name: 'LD / LM', exact: true }).count(), 0);
    await dialog.getByRole('button', { name: 'Close dialog' }).click();
  };
  const choose = async (energy, id) => {
    await page.locator('#mode-name').click();
    await dialog.getByRole('heading', { name: '/root', exact: true }).waitFor();
    await dialog.locator(`[data-energy="${energy}"]`).click();
    if (id === 'exodus') await submitExodusPassword(page);
    await level(id);
    assert.equal(await heading.innerText(), 'Welcome to We.');
    assert.equal(await genesisInscription.count(), 0);
    assert.equal(await inscriptions.count(), id === 'genesis' ? 1 : 0);
    assert.equal(await sinai.count(), id === 'exodus' ? 1 : 0);
    assert.doesNotMatch(await welcome.innerText(), /YHWH level/i);
    assert.equal(await page.getByRole('button', { name: `Play ${levelAt(energy).label} YHWH song` }).isVisible(), true);
  };
  await run('new-tab'); await run('focus-document');
  const oldTheme = await page.evaluate(async () => {
    const previous = window.YHWH.active().config.values.theme;
    await window.yhwh.call('settings:save', { theme: 'light' }, '/');
    await window.YHWH.refresh();
    return previous;
  });
  await choose(100, 'genesis');
  await page.evaluate(() => document.fonts.ready);
  assert.equal(await page.locator('body').evaluate(body => body.classList.contains('theme-light')), true);
  await run('settings');
  const background = dialog.getByLabel('Genesis background', { exact: false });
  assert.equal(await background.inputValue(), 'wadi-el-hol');
  await background.selectOption('cuneiform');
  await dialog.getByRole('button', { name: 'Save settings' }).click();
  await genesisInscription.waitFor();
  assert.equal(await genesisInscription.getAttribute('aria-hidden'), 'true');
  assert.equal(await inscriptions.count(), 0);
  await run('settings');
  await background.selectOption('wadi-el-hol');
  await dialog.getByRole('button', { name: 'Save settings' }).click();
  await inscriptions.waitFor();
  await inscriptions.evaluate(async layer => {
    const image = new Image();
    image.src = getComputedStyle(layer, '::before').backgroundImage.slice(5, -2);
    await image.decode();
  });
  await run('settings');
  await dialog.getByRole('button', { name: 'presence', exact: true }).click();
  const translation = dialog.locator('.genesis-inscription > p');
  assert.equal(await translation.isVisible(), false);
  await dialog.getByText('Genesis inscription', { exact: true }).click();
  assert.equal(await translation.isVisible(), true);
  assert.match(await translation.textContent(), /^And the big dark terror said to him:\n[\s\S]*\nSincerely, YHWH\.\nP\.S\. I exist\.$/);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  const originalLayout = await layout();
  const titlebar = page.locator('.titlebar');
  const brand = titlebar.getByRole('button', { name: 'About YHWH' });
  const publisher = titlebar.getByRole('button', { name: 'LD', exact: true });
  const [barBounds, titleBounds] = await Promise.all([titlebar.boundingBox(), brand.boundingBox()]);
  assert.ok(Math.abs(barBounds.x + barBounds.width / 2 - titleBounds.x - titleBounds.width / 2) < 1);
  assert.equal(await publisher.evaluate(button => button.nextElementSibling?.className), 'window-title');
  await publisher.click();
  await dialog.getByRole('heading', { name: 'Want to see a website?', exact: true }).waitFor();
  assert.deepEqual(await dialog.locator('button[data-url]').allTextContents(), ['thedynamiclinker.com', 'wethenameless.com']);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  const logo = welcome.locator('.logo-signature');
  const originalLogo = await logo.boundingBox();
  const originalHeading = await heading.boundingBox();
  const paleo = logo.locator('.paleo');
  const originalPaleo = await paleo.boundingBox();
  assert.equal(await logo.locator('.edition-mark .ld-mark').isVisible(), true);
  assert.equal(await logo.locator('.separate-mark').isVisible(), true);
  await choose(0, 'dawkins');
  assert.equal(await welcome.locator('.welcome-intro > p').innerText(), 'God is a meme.');
  assert.equal(await welcome.locator('.level-copy > :last-child').innerText(), 'The old testament god is the most unpleasant character in all fiction.');
  assert.equal(await welcome.getByRole('link', { name: 'Help poor children in Uganda', exact: true }).getAttribute('href'), 'https://www.kuwasha.net/');
  assert.equal(await logo.isVisible(), true);
  assert.equal(await slider.evaluate(input => input.labels[0].textContent), 'YHWH level');
  assert.equal(await levelButton.textContent(), '𐤉');
  assert.equal(await slider.isVisible(), false);
  assert.equal(await page.locator('.titlebar .shan-san-mark').count(), 0);
  assert.deepEqual(await layout(), originalLayout);
  assert.equal(await page.evaluate(() => window.YHWH.commands.has('circus')), false);
  assert.equal(await page.evaluate(() => window.YHWH.commands.has('chat')), false);
  await choose(50, 'nietzsche');
  assert.equal(await zarathustra.locator('blockquote').innerText(), 'When Zarathustra was thirty years old, he left his home and the lake of his home, and went into the mountains. 山');
  assert.equal(await zarathustra.locator('.zarathustra-mountain').innerText(), '山');
  assert.deepEqual(await layout(), originalLayout);
  assert.match(await welcome.innerText(), /God is dead\.[\s\S]*It's Over Man\.™/);
  assert.doesNotMatch(await welcome.innerText(), /four letter word/);
  assert.ok(Math.abs((await logo.boundingBox()).x - originalLogo.x) < 1);
  await checkAbout(['Lord is a four letter word.']);
  const widget = page.getByRole('region', { name: 'Nietzsche Family Circus' });
  await run('circus');
  await widget.waitFor();
  assert.deepEqual(await layout(), originalLayout);
  assert.equal(await widget.locator('xpath=..').getAttribute('id'), 'document');
  const workspace = await page.locator('#document').boundingBox(), panel = await widget.boundingBox();
  assert.ok(Math.abs(panel.x + panel.width - workspace.x - workspace.width) < 1);
  assert.ok(panel.width <= 19 * 24);
  assert.ok(Math.abs((await heading.boundingBox()).x - originalHeading.x) < 1);
  const toggle = page.getByRole('button', { name: 'Nietzsche Family Circus', exact: true });
  await toggle.click();
  assert.equal(await widget.isVisible(), false);
  assert.equal(await toggle.getAttribute('aria-expanded'), 'false');
  await run('circus');
  assert.equal(await widget.isVisible(), true);
  assert.equal(await toggle.getAttribute('aria-expanded'), 'true');
  await page.locator('#mode-name').click();
  assert.equal(await dialog.locator('[data-command="circus"]').isVisible(), true);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await run('palette');
  await dialog.locator('#palette-search').fill('Nietzsche Family Circus');
  assert.equal(await dialog.locator('[data-palette-command="circus"]').count(), 1);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await page.evaluate(() => {
    window.YHWH.active().samuel = true;
    return window.YHWH.run('focus-document');
  });
  await level('samuel');
  assert.deepEqual(await layout(), originalLayout);
  assert.match(await welcome.innerText(), /Dave.*box/i);
  assert.equal(await slider.isDisabled(), true);
  assert.equal(await upgrade.isVisible(), false);
  await page.locator('#mode-name').click();
  await dialog.getByRole('heading', { name: 'Samuel mode' }).waitFor();
  assert.equal(await dialog.locator('[data-energy]').count(), 0);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  const uzzahQuote = 'Dave. Step away from the lid. Ask Uzzah.';
  assert.equal(await page.getByText(uzzahQuote, { exact: true }).count(), 0);
  await checkAbout([uzzahQuote]);
  await page.evaluate(() => {
    window.YHWH.active().samuel = false;
    return window.YHWH.run('focus-document');
  });
  await level('nietzsche');
  assert.equal(await slider.isEnabled(), true);
  await choose(120, 'exodus');
  await welcome.getByText(/No Other ΓoꞀs Before Me, No Mo!/).waitFor();
  await sinai.evaluate(element => {
    const image = new Image();
    image.src = /url\("([^"]+)"\)/.exec(getComputedStyle(element).backgroundImage)[1];
    return image.decode();
  });
  assert.equal(await inscriptions.count(), 0);
  const exodusLayout = await layout(), footnote = '#divine-footnote';
  assert.ok(exodusLayout[footnote].width <= originalLayout[footnote].width);
  // The newly authorized /mnt/sinai button takes more room in the footer.
  exodusLayout[footnote].width = originalLayout[footnote].width;
  assert.deepEqual(exodusLayout, originalLayout);
  assert.match(await welcome.innerText(), /Mo.*b\*sh is burning/i);
  assert.equal(await welcome.locator('pre').count(), 0);
  await page.locator('.titlebar [data-command="about"]').click();
  const aboutCopy = dialog.locator('.about-copy');
  assert.equal(await aboutCopy.locator('.character-copy').innerText(), "Mo, come see where I work now! First job I've had that's not bu**sh**!");
  assert.doesNotMatch(await aboutCopy.innerText(), /God is a four letter word\./);
  assert.equal(await dialog.getByRole('button', { name: 'LD / LM', exact: true }).count(), 0);
  const workplace = aboutCopy.getByRole('link', { name: 'ld0.org', exact: true });
  await workplace.click();
  assert.equal((await openedLinks()).at(-1), 'https://ld0.org/');
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  assert.doesNotMatch(await slider.getAttribute('aria-valuetext'), /Free/i);
  await logo.locator('.edition-mark .ld-mark').waitFor();
  await logo.locator('.separate-mark').waitFor();
  assert.deepEqual(await paleo.boundingBox(), originalPaleo);
  assert.equal(await upgrade.innerText(), '曰');
  await choose(100, 'genesis');
  await defaultWelcome();
  await checkAbout(['God is a four letter word.', 'LD is a four letter word.']);
  await run('new-tab'); await run('focus-document');
  await defaultWelcome();
  await page.locator('#mode-name').click();
  assert.equal((await dialog.locator('[data-energy="120"]').innerText()).trim(), 'Exodus');
  assert.equal(await dialog.locator('[data-energy="80"]').count(), 0);
  assert.equal(await dialog.locator('[data-energy="140"]').count(), 0);
  assert.equal(await dialog.locator('[data-command="circus"]').isVisible(), false);
  assert.equal(await unsteal.count(), 0);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();
  await run('palette');
  await dialog.locator('#palette-search').fill('Nietzsche Family Circus');
  assert.equal(await dialog.locator('[data-palette-command="circus"]').count(), 0);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();

  assert.equal(await upgrade.innerText(), '曰');
  assert.equal(await slider.getAttribute('max'), '3');
  await openUpgrade();
  await dialog.getByRole('heading', { name: 'Upgrade to YHWH Pro!' }).waitFor();
  await dialog.getByText('Set up Stripe', { exact: true }).click();
  assert.equal(await dialog.getByRole('link', { name: /Create Payment Links/ }).isVisible(), true);
  await steal.click();
  await level('yue');
  assert.equal(await inscriptions.count(), 0);
  assert.deepEqual(await layout(), originalLayout);
  assert.equal(await upgrade.isVisible(), false);
  assert.equal(await page.locator('#mode-song').isVisible(), false);
  assert.match(await welcome.innerText(), /Welcome to We\.[\s\S]*Welcome to 山三[\s\S]*Hey Josh/i);
  assert.doesNotMatch(await welcome.innerText(), /YHWH level/i);
  assert.deepEqual(await welcome.locator('pre').allTextContents(), [levelAt(140).poem]);
  assert.equal(await slider.getAttribute('max'), '4');
  const poemStyles = await welcome.locator('pre code').evaluateAll(async blocks => {
    const font = `16px ${getComputedStyle(blocks[0]).fontFamily}`;
    const faces = await document.fonts.load(font);
    const ctx = document.createElement('canvas').getContext('2d');
    ctx.font = font;
    const width = ctx.measureText(' ').width;
    const glyphs = [...new Set(blocks.flatMap(block => [...block.textContent]).filter(char => char.trim()))];
    const han = glyphs.filter(char => /\p{Script=Han}/u.test(char));
    const other = glyphs.filter(char => !han.includes(char));
    const near = (actual, expected) => Math.abs(actual - expected) < .01;
    return {
      loaded: faces.some(face => face.family.includes('Mono for YHWH')),
      fixedWidth: other.every(char => near(ctx.measureText(char).width, width)),
      hanWidth: han.length > 0 && han.every(char => near(3 * ctx.measureText(char).width, 5 * width)),
      styles: blocks.map(block => {
        const { fontFamily, tabSize, whiteSpace } = getComputedStyle(block);
        return { mono: fontFamily.startsWith('"Mono for YHWH"'), tabSize, whiteSpace };
      }),
    };
  });
  assert.equal(poemStyles.loaded, true);
  assert.equal(poemStyles.fixedWidth, true);
  assert.equal(poemStyles.hanWidth, true);
  assert.deepEqual(poemStyles.styles, [{ mono: true, tabSize: '4', whiteSpace: 'pre' }]);
  await levelButton.click();
  const sliderBounds = await slider.boundingBox();
  assert.ok(sliderBounds.width > sliderBounds.height * 4);
  await slider.press('Home');
  await level('dawkins');
  await slider.press('End');
  await level('yue');
  await page.evaluate(async theme => {
    await window.yhwh.call('settings:save', { theme }, '/');
    await window.YHWH.refresh();
  }, oldTheme);
  await slider.press('ArrowLeft');
  await submitExodusPassword(page);
  await level('exodus');
  await page.waitForFunction(() => window.YHWH.active().config.values.mode === 'exodus');
  if (await slider.isHidden()) await levelButton.click();
  await slider.press('ArrowLeft');
  await level('genesis');
  assert.equal(await slider.inputValue(), '2');
  await defaultWelcome();
  await slider.press('End');
  await level('yue');
  await slider.press('Escape');
  await slider.waitFor({ state: 'hidden' });
  if (screenshot) await page.screenshot({ path: screenshot });

  await page.locator('#mode-name').click();
  await unsteal.click();
  await level('exodus');
  assert.equal(await slider.getAttribute('max'), '3');
  assert.equal(await upgrade.innerText(), '曰');
  await page.locator('#mode-name').click();
  assert.equal(await dialog.locator('[data-energy="140"]').count(), 0);
  assert.equal(await unsteal.count(), 0);
  await dialog.getByRole('button', { name: 'Close dialog' }).click();

  await openUpgrade(); await steal.click(); await level('yue');
};
