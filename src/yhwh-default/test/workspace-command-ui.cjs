// Run with src/tools/default/headless.cjs. Both desktop interfaces use the same command surface.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

async function verify(interfaceName) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-commands-'));
  const working = path.join(home, 'work');
  const place = path.join(home, 'code-place');
  const life = path.join(home, 'life-files');
  const cdpath = path.join(home, 'search-root');
  const reached = path.join(cdpath, 'from-cdpath');
  const spaced = path.join(home, 'folder with spaces');
  let app;
  try {
    await Promise.all([fs.mkdir(working), fs.mkdir(place), fs.mkdir(life), fs.mkdir(spaced)]);
    await fs.mkdir(path.join(working, 'plain-project'));
    await fs.writeFile(path.join(working, 'plain-project', 'first.view'), 'First saved-view fixture.');
    await fs.writeFile(path.join(working, 'plain-project', 'ignore.txt'), 'Do not include this.');
    await Promise.all(['bin', 'lib', 'etc'].map(name => fs.mkdir(path.join(place, name))));
    await Promise.all(['diary', 'photos'].map(name => fs.mkdir(path.join(life, name))));
    await fs.mkdir(reached, { recursive: true });
    await fs.writeFile(path.join(home, '.bashrc'), `declare -A dirs=([life]='~/life-files')
CDPATH="$HOME/search-root"
sl() {
  [[ -t 1 && $TERM == xterm-256color ]] || return 63
  printf '\\033[?1049h\\033[4;5HLOCOMOTIVE'
  if [[ $1 == -F ]]; then sleep 20; else sleep 2; fi
  printf '\\033[?1049l'
}
`);
    const rootBashrc = path.join(home, 'root-bashrc');
    await fs.writeFile(rootBashrc, '');
    await Promise.all(Array.from({ length: 80 }, (_, index) => fs.writeFile(path.join(life, `page-${String(index).padStart(2, '0')}.txt`), 'fixture\n')));
    const note = path.join(place, 'command-fixture.txt');
    await fs.writeFile(note, 'contents stay in the editor\n');
    const env = { ...process.env, HOME: home, HISTFILE: '/dev/null', XDG_RUNTIME_DIR: home,
      YHWH_INTERFACE: interfaceName, YHWH_CONFIG_HOME: path.join(home, 'config'), YHWH_SYSTEM_CONFIG: path.join(home, 'system'),
      YHWH_DATA_DIR: path.join(home, 'data'), YHWH_THREE_DATA_DIR: path.join(home, 'three'),
      YHWH_NODE: process.execPath, YHWH_SHELL: 'bash', YHWH_NO_SHELL_RC: '0', YHWH_ROOT_BASHRC: rootBashrc,
      YHWH_TAB_ANCHOR: '', yhwh_terminal: 'false', PREFIX: path.join(home, '.global') };
    for (const key of ['ELECTRON_RUN_AS_NODE', 'YHWH_BINNAMON_BRIDGE_DIR', 'YHWH_NATIVE_TERMINAL_DIR', 'PREFIXES', 'PREFIX_FILE']) delete env[key];
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(), args: [path.resolve(__dirname, '..'), '--disable-gpu', '--cwd', working], env });
    const page = await app.firstWindow();
    page.setDefaultTimeout(10000);
    await page.waitForFunction(() => window.YHWH?.nameWorkspaceAction && window.YHWH.definitionFiles);
    const run = name => page.evaluate(name => window.YHWH.run(name), name);
    const command = page.getByRole('combobox', { name: 'Workspace command' });
    const fullscreenShell = page.locator('#workspace[data-shell-fullscreen] #terminal-panel');
    const openPalette = async source => { await run('slash-commands'); await command.fill(source); };
    const output = page.getByRole('region', { name: 'Standard output' });
    const dock = page.locator('#documents .workspace-command-surface[data-docked]');
    const documentPane = page.locator('#documents > .document-content:visible');
    const welcome = documentPane.locator('.welcome');
    const artwork = documentPane.locator('.wadi-el-hol');
    const welcomeText = /Welcome to We\.[\s\S]*Where are you\?[\s\S]*Hey Abe, can I stay with you for a bit\?/;
    assert.match(await welcome.innerText(), welcomeText);
    await artwork.waitFor();
    await run('workspace-shell');
    await fullscreenShell.waitFor();
    await welcome.waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+g');
    await fullscreenShell.waitFor({ state: 'hidden' });
    await welcome.waitFor();
    await artwork.waitFor();

    await run('new-tab');
    await welcome.waitFor();
    assert.match(await welcome.innerText(), welcomeText);
    await run('previous-tab');
    await welcome.waitFor();
    await artwork.waitFor();
    await run('close-tab');
    await run('reopen-tab');
    await welcome.waitFor();
    assert.match(await welcome.innerText(), welcomeText);
    await run('close-tab');

    await page.evaluate(place => window.yhwh.call('prefix:set', window.YHWH.active().id, place, true), place);
    await run('focus-document');

    const topLibrary = page.locator('.tab-strip').getByRole('button', { name: '/lib', exact: true });
    assert.equal(await page.locator('.ribbon [data-command="palette"]').count(), 0);
    assert.equal(await topLibrary.evaluate(button => button === button.parentElement.lastElementChild
      && Math.abs(button.parentElement.getBoundingClientRect().right - button.getBoundingClientRect().right - 8) < 1), true);
    assert.equal(await page.locator('.tab-strip').getByText('/bin', { exact: true }).count(), 0);
    const footer = page.locator('.statusbar');
    for (const [label, position] of [['/home', .28], ['~/.global', .5], ['/mnt', .75]]) {
      const button = footer.getByRole('button', { name: label, exact: true });
      await button.waitFor();
      const fraction = await button.evaluate(element => {
        const bounds = element.getBoundingClientRect(), bar = element.closest('.statusbar').getBoundingClientRect();
        return (bounds.left - bar.left + bounds.width / 2) / bar.width;
      });
      assert.ok(Math.abs(fraction - position) < .06, `${label} is at ${fraction}`);
    }
    assert.equal(await footer.getByRole('button', { name: 'Ready', exact: true }).count(), 0);
    assert.equal(await footer.getByRole('button', { name: '/opt', exact: true }).count(), 0);
    await footer.getByRole('button', { name: '/home', exact: true }).click();
    const support = footer.getByRole('group', { name: '/home', exact: true });
    await support.getByRole('button', { name: 'Seed Funding', exact: true }).waitFor();
    assert.match(await support.locator('#merch-shortcut').textContent(), /yhwh merch!/i);
    await page.keyboard.press('Escape');
    await support.waitFor({ state: 'hidden' });
    await footer.getByRole('button', { name: '/mnt', exact: true }).click();
    await page.getByRole('status').filter({ hasText: 'Permission denied' }).waitFor();
    assert.equal(await page.getByRole('heading', { name: 'Help from a higher power', exact: true }).count(), 0);
    assert.equal(await page.getByRole('navigation', { name: 'Prefix directories' }).count(), 0);
    const etc = page.locator('.ribbon').getByRole('button', { name: '/etc · Settings', exact: true });
    assert.equal(await etc.textContent(), '/etc');
    await etc.click();
    await page.getByRole('heading', { name: '/etc', exact: true }).waitFor();
    await page.getByLabel(/Shell cursor/).selectOption('block');
    await page.getByRole('button', { name: 'Save settings', exact: true }).click();
    await page.locator('#dialog').waitFor({ state: 'hidden' });
    const titlebar = page.locator('.titlebar');
    const media = titlebar.getByRole('button', { name: '/media', exact: true });
    await media.click();
    await page.getByRole('list', { name: 'Playlist' }).waitFor();
    assert.equal(await media.getAttribute('aria-expanded'), 'true');
    await media.click();
    assert.equal(await media.getAttribute('aria-expanded'), 'false');
    assert.equal(await titlebar.getByRole('slider', { name: 'YHWH level', exact: true }).count(), 0);
    const levelButton = page.locator('.statusbar #energy-button');
    assert.equal(await levelButton.textContent(), '𐤉');
    assert.equal(await levelButton.evaluate(button => button.nextElementSibling.id), 'mode-name');
    assert.equal(await titlebar.locator('#mode-name, #upgrade-button').count(), 0);
    await levelButton.click();
    const levelSlider = page.getByRole('slider', { name: 'YHWH level', exact: true });
    await levelSlider.waitFor();
    assert.equal(await page.locator('#energy-level').textContent(), await levelSlider.getAttribute('aria-valuetext'));
    assert.ok(await page.locator('#upgrade-button').evaluate(button => button.getBoundingClientRect().bottom
      <= button.nextElementSibling.getBoundingClientRect().top));
    assert.equal(await levelSlider.evaluate(slider => {
      const bounds = slider.getBoundingClientRect();
      return bounds.width >= 200 && slider.labels[0].getBoundingClientRect().right < bounds.left
        && slider.nextElementSibling.getBoundingClientRect().left > bounds.right;
    }), true);
    assert.equal(await levelButton.getAttribute('aria-expanded'), 'true');
    await levelSlider.press('Escape');
    await levelSlider.waitFor({ state: 'hidden' });
    const varButton = titlebar.getByRole('button', { name: '/var', exact: true });
    assert.equal(await varButton.locator('#inbox-count').count(), 1);
    const varMenu = page.getByRole('menu', { name: '/var', exact: true });
    const varItem = name => varMenu.getByRole('menuitem', { name: `/var/${name}`, exact: true });
    await varButton.click();
    assert.deepEqual(await varMenu.getByRole('menuitem').allTextContents(), ['/var/mail', '/var/cache', '/var/lib', '/var/run', '/var/cups']);
    await varItem('mail').press('ArrowDown');
    await varItem('cache').press('Enter');
    const funding = page.locator('#dialog').filter({ has: page.getByRole('heading', { name: 'Seed funding', exact: true }) });
    await funding.waitFor();
    assert.match(await funding.locator('blockquote').textContent(), /He needs money/);
    assert.equal(await funding.getByRole('link', { name: 'Watch the George Carlin clip on YouTube' }).getAttribute('href'), 'https://www.youtube.com/watch?v=_BFIRgn9OLI&t=77s');
    await page.keyboard.press('Escape');
    await varButton.click();
    await varItem('cups').click();
    await page.getByRole('heading', { name: 'YHWH Merch!', exact: true }).waitFor();
    await page.getByRole('button', { name: 'Set cups listing URL', exact: true }).click();
    await page.getByLabel('YHWH cups URL').waitFor();
    await page.keyboard.press('Escape');
    await app.evaluate(({ shell }) => {
      const original = shell.openExternal;
      globalThis.varLibraryURL = new Promise(resolve => {
        const timeout = setTimeout(() => resolve(null), 3000);
        shell.openExternal = async url => {
          clearTimeout(timeout);
          shell.openExternal = original;
          resolve(url);
        };
      });
    });
    await varButton.click();
    await varItem('lib').click();
    assert.equal(await app.evaluate(() => globalThis.varLibraryURL), 'https://thedynamiclinker.com/');
    await page.route('https://fukkot.com/**', route => route.abort());
    await varButton.click();
    await varItem('run').click();
    await page.locator('.reading-view:visible').getByRole('heading', { name: /Scene 1.*Welcome back/ }).waitFor();
    assert.equal(await page.locator('.reading-view:visible video').count(), 9);
    await page.evaluate(() => window.YHWH.run('close-tab'));
    await varButton.click();
    await varItem('mail').click();
    await page.locator('#inbox-view').waitFor();
    await page.evaluate(() => window.YHWH.run('focus-document'));
    await titlebar.getByRole('button', { name: 'alias · Keyboard shortcuts', exact: true }).click();
    await page.getByRole('heading', { name: 'Hotkeys', exact: true }).waitFor();
    assert.equal(await page.locator('[data-category="hotkeys"]').getAttribute('aria-pressed'), 'true');
    await page.keyboard.press('Escape');
    await page.locator('.statusbar').getByRole('button', { name: '/home', exact: true }).click();
    await support.getByRole('button', { name: 'YHWH needs a house', exact: true }).click();
    await page.getByRole('heading', { name: 'YHWH needs a house', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    await topLibrary.click();
    const libraryHeading = page.getByRole('heading', { name: 'lib', exact: true });
    await libraryHeading.waitFor();
    await page.keyboard.press('Escape');
    await page.keyboard.press('Control+p');
    await libraryHeading.waitFor();
    const actionIndex = () => page.evaluate(() => [...document.querySelectorAll('#palette-results button')].indexOf(document.activeElement));
    await page.keyboard.press('PageDown');
    const laterAction = await actionIndex();
    assert.ok(laterAction > 1);
    await page.keyboard.press('PageUp');
    assert.ok(await actionIndex() < laterAction);
    const search = page.locator('#palette-search');
    await search.fill('edit this interface text');
    for (const [key, target] of Object.entries({ 'edit-fan-mail': 'fan-mail.json', 'edit-sinai': 'sinai', 'edit-horeb': 'horeb', 'edit-help-copy': 'words.json' })) {
      assert.match(await page.locator(`[data-palette-command="${key}"] .action-implementation`).textContent(), new RegExp(target));
    }
    await search.fill('toggleFiles()');
    await page.locator('[data-palette-command="toggle-files"]').focus();
    await page.keyboard.press('Alt+Enter');
    await page.getByRole('heading', { name: 'Name an App action' }).waitFor();
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('files-view');
    assert.equal(await page.getByLabel('App action', { exact: true }).inputValue(), '/usr/bin/toggle-files');
    await page.getByRole('button', { name: 'Save alias' }).click();
    await page.getByText('Saved files-view in ~/.initialrc · Enter runs').waitFor();
    await command.press('Enter');
    await dock.waitFor({ state: 'hidden' });
    const runPipe = async (source, expected) => {
      await page.keyboard.press('Control+Slash');
      await command.fill(source);
      await command.press('Enter');
      await output.getByText(expected, { exact: false }).waitFor();
      await command.press('Escape');
    };
    await runPipe("/pipe echo 'echo hello' | bin pipe-hello", '~/.global/bin/pipe-hello');
    await runPipe("/pipe echo 'message = \"hello\"' | lib python pipe_hello.py", '~/.global/lib/python/pipe_hello.py');
    await runPipe("/pipe echo 'theme=quiet' | etc pipe-demo.conf", '~/.global/etc/pipe-demo.conf');
    const installed = path.join(home, '.global');
    const executable = path.join(installed, 'bin/pipe-hello');
    assert.ok((await fs.stat(executable)).mode & 0o111);
    assert.match(await fs.readFile(executable, 'utf8'), /#!\/usr\/bin\/env bash\necho hello/);
    assert.match(await fs.readFile(path.join(installed, 'lib/python/pipe_hello.py'), 'utf8'), /message = "hello"/);
    assert.match(await fs.readFile(path.join(installed, 'etc/pipe-demo.conf'), 'utf8'), /theme=quiet/);
    assert.equal(await page.locator('.ribbon [data-command="tty"]').textContent(), 'tty');
    assert.equal(await page.locator('.ribbon [data-command="ls"]').textContent(), 'ls');
    const rail = page.getByRole('navigation', { name: 'Workspace modes', exact: true });
    assert.equal(await rail.locator(':is([data-command="margins"], [data-command="inbox"], [data-command="focus-document"])').count(), 0);
    assert.equal(await titlebar.locator('#var-button').count(), 1);
    const typeSize = button => button.evaluate(element => getComputedStyle(element).fontSize);
    const sh = rail.getByRole('button', { name: 'tty', exact: true });
    assert.equal(await typeSize(sh), await typeSize(rail.locator('[data-command="ls"]')));
    await sh.click();
    await fullscreenShell.waitFor();
    assert.equal(await page.locator('#files').isVisible(), false);
    await rail.getByRole('button', { name: 'ls', exact: true }).click();
    await fullscreenShell.waitFor({ state: 'hidden' });
    await openPalette('');
    await dock.waitFor();
    assert.equal(await dock.locator('.workspace-command-prompt').isVisible(), false);
    assert.equal(await command.getAttribute('data-cursor'), 'block');
    assert.equal(await command.evaluate(element => getComputedStyle(element).getPropertyValue('caret-shape')), 'block');
    assert.equal(await command.getAttribute('placeholder'), null);
    assert.equal(await dock.getByRole('button', { name: 'Close shell prompt' }).count(), 0);
    await welcome.waitFor({ state: 'hidden' });
    await command.press('Escape');
    await welcome.waitFor();
    await rail.getByRole('button', { name: 'ed', exact: true }).click();
    assert.match(await welcome.innerText(), welcomeText);
    await rail.getByRole('button', { name: 'ls', exact: true }).click();
    await openPalette('');
    await dock.waitFor();
    await page.evaluate(async () => {
      await window.yhwh.call('settings:save', { genesis_background: 'cuneiform' }, '/');
      await window.YHWH.refresh();
    });
    await dock.waitFor({ state: 'hidden' });
    await welcome.waitFor();
    await page.evaluate(async () => {
      await window.yhwh.call('settings:save', { genesis_background: 'wadi-el-hol' }, '/');
      await window.YHWH.refresh();
    });

    const cd = page.locator('.ribbon').getByRole('button', { name: 'cd', exact: true });
    assert.equal(await cd.evaluate(button => button.previousElementSibling.dataset.command), 'ls');
    await page.evaluate(() => window.YHWH.run('focus-document'));
    await openPalette('clear');
    await command.press('Enter');
    await command.press('Escape');
    if (await page.locator('#files').isVisible()) await page.evaluate(() => window.YHWH.run('toggle-files'));
    await page.evaluate(() => {
      const files = document.querySelector('#files');
      const animate = files.animate.bind(files);
      files.animate = (...args) => {
        files.dataset.pulses = String(Number(files.dataset.pulses || 0) + 1);
        return animate(...args);
      };
    });
    await openPalette('ls');
    await command.press('Enter');
    await page.locator('#files[data-pulses="1"]').waitFor();
    assert.equal(await command.evaluate(input => input === document.activeElement && input.value === ''), true);
    assert.equal(await page.locator('#files').isVisible(), true);
    await command.pressSequentially('ls');
    await command.press('Enter');
    await page.locator('#files[data-pulses="2"]').waitFor();
    assert.equal(await command.evaluate(input => input === document.activeElement && input.value === ''), true);
    assert.equal(await page.locator('#files').isVisible(), true);
    const parent = page.locator('#files').getByRole('button', { name: 'Parent directory', exact: true });
    const hidden = page.locator('#files').getByRole('button', { name: 'Show hidden files', exact: true });
    const centerY = target => target.evaluate(button => {
      const box = button.getBoundingClientRect();
      return box.top + box.height / 2;
    });
    assert.equal(await parent.textContent(), '..');
    assert.equal(await page.locator('#files').getByRole('button', { name: 'Expand file manager', exact: true }).textContent(), '-l');
    assert.ok(Math.abs(await centerY(parent) - await centerY(cd)) < 1);
    assert.ok(Math.abs(await centerY(hidden) - await centerY(rail.locator('[data-command="ls"]'))) < 1);
    assert.equal(await page.locator('#files :is(#files-cwd, [data-command="directory-actions"])').count(), 0);
    assert.equal(await page.locator('#location-form').isVisible(), false);
    assert.equal(await page.getByRole('navigation', { name: 'File transfers' }).count(), 0);
    const fileList = page.getByRole('listbox', { name: 'Directory contents' });
    assert.equal(await fileList.getByRole('option', { name: '..', exact: true }).count(), 0);
    assert.deepEqual(await page.locator('#files .file-parent-row button:not([hidden])').allTextContents(), ['一', '十', '..', '～', '＠', '/']);
    assert.deepEqual(await page.locator('#files .directory-footer button').allTextContents(), ['Set @']);
    assert.equal(await page.locator('#files .file-filter').count(), 0);
    await run('files-view-icons');
    assert.equal(await fileList.getAttribute('data-view'), 'icons');
    await run('files-view-list');
    assert.equal(await fileList.getAttribute('data-view'), 'list');

    // Bookmarks saved by the old Files footer can still be opened and saved.
    const regex = '^\\./plain-project/[^/]+\\.view$';
    await page.evaluate(({ cwd, regex }) => localStorage.setItem('yhwh:files-views:v1',
      JSON.stringify([{ name: 'Previous view', cwd, regex, view: 'icons' }])), { cwd: working, regex });
    await page.evaluate(() => { void window.YHWH.run('open-saved-files-view'); });
    await page.getByRole('button', { name: /^Previous view/ }).click();
    const findRows = page.getByRole('listbox', { name: 'Find results' });
    await findRows.getByRole('option', { name: /plain-project\/first\.view/ }).waitFor();
    assert.equal(await findRows.getByRole('option').count(), 1);
    assert.equal(await findRows.getAttribute('data-view'), 'icons');
    await page.evaluate(() => { void window.YHWH.run('save-files-view'); });
    await page.getByLabel('View name').fill('View files');
    await page.locator('#dialog').getByRole('button', { name: 'Save', exact: true }).click();
    await page.getByText('Saved Files view “View files”.', { exact: true }).waitFor();
    await run('close-tab');
    await fs.writeFile(path.join(working, 'plain-project', 'fresh.view'), 'Added after saving the bookmark.');
    await page.evaluate(() => { void window.YHWH.run('open-saved-files-view'); });
    await page.getByRole('button', { name: /^View files/ }).click();
    await findRows.getByRole('option', { name: /plain-project\/fresh\.view/ }).waitFor();
    assert.equal(await findRows.getByRole('option').count(), 2);
    assert.equal(await findRows.getAttribute('data-view'), 'icons');
    await run('close-tab');
    assert.equal(await findRows.count(), 0);
    const height = await fileList.evaluate(list => list.clientHeight);
    await fileList.click({ button: 'right', position: { x: 12, y: height - 12 } });
    const transfers = page.getByRole('menu', { name: 'File transfers' });
    assert.deepEqual(await transfers.locator('button').allTextContents(), ['cp', 'mv', 'rm']);
    await page.keyboard.press('Escape');
    await page.evaluate(() => window.YHWH.run('toggle-files'));
    await page.locator('#files').waitFor({ state: 'hidden' });
    assert.equal(await transfers.isVisible(), false);
    await cd.click();
    const directoryMode = page.locator('#cd-mode:not([hidden])');
    await directoryMode.getByRole('button', { name: 'plain-project', exact: true }).waitFor();
    await rail.getByRole('button', { name: 'ls', exact: true }).click();
    await directoryMode.waitFor({ state: 'hidden' });
    await page.waitForFunction(async value => (await window.yhwh.call('shell:prefix', window.YHWH.active().id, 'cdpath')).includes(value), cdpath);
    await openPalette('c from-cd');
    assert.equal(await dock.getByRole('option').count(), 0);
    await command.press('Enter');
    await page.waitForFunction(directory => window.YHWH.active().cwd === directory, reached);
    await page.evaluate(dir => window.YHWH.navigate(dir), working);
    await command.press('Escape');
    await openPalette('cd ');
    await command.press('Tab');
    await dock.getByRole('option', { name: /^plain-project / }).waitFor();
    await dock.getByRole('option', { name: /^from-cdpath / }).waitFor();
    assert.equal(await command.inputValue(), 'cd ');
    assert.equal(await command.evaluate(input => input === document.activeElement), true);
    await command.fill('cd life');
    await command.press('Tab');
    await dock.getByRole('status').filter({ hasText: 'No matching directories' }).waitFor();
    assert.equal(await command.evaluate(input => input === document.activeElement), true);
    await command.fill('cd from-cd');
    await command.press('Tab');
    await page.waitForFunction(() => document.querySelector('.workspace-command-input input')?.value === 'cd from-cdpath/');
    await command.press('Enter');
    await page.waitForFunction(directory => window.YHWH.active().cwd === directory, reached);
    await page.evaluate(dir => window.YHWH.navigate(dir), working);
    await command.press('Escape');
    await page.waitForFunction(async () => {
      const names = await window.yhwh.call('shell:prefix', window.YHWH.active().id, 'locations');
      return Object.hasOwn(names, 'life');
    });
    await openPalette('c');
    await dock.waitFor();
    await command.pressSequentially(' lif');
    assert.equal(await dock.getByRole('option').count(), 0);
    await command.press('Tab');
    await page.waitForFunction(() => document.querySelector('.workspace-command-input input')?.value === 'c life');
    assert.equal(await command.evaluate(input => input === document.activeElement), true);
    assert.equal(await dock.getByRole('option').count(), 0);
    await command.press('Tab');
    await page.waitForFunction(() => document.querySelector('.workspace-command-input input')?.value === 'c life/');
    await dock.getByRole('option', { name: /^diary / }).waitFor();
    await command.press('Tab');
    assert.equal(await command.inputValue(), 'c life/');
    await command.fill('c life');
    await command.press('Enter');
    await page.waitForFunction(({ life, working }) => window.YHWH.active().cwd === life && window.YHWH.active().anchor === working, { life, working });
    await page.evaluate(() => window.yhwh.call('terminal:run', window.YHWH.active().id, 'printf "\\nNAMED_CWD:%s\\n" "$PWD"'));
    await page.waitForFunction(life => {
      const buffer = window.YHWH.active().terminal.buffer.active;
      return Array.from({ length: buffer.length }, (_, index) => buffer.getLine(index)?.translateToString(true)).includes('NAMED_CWD:' + life);
    }, life);

    await command.fill('cd --');
    await command.press('Enter');
    await page.waitForFunction(({ home, working }) => window.YHWH.active().cwd === home && window.YHWH.active().anchor === working, { home, working });
    await output.waitFor({ state: 'hidden' });
    await page.evaluate(() => window.yhwh.call('terminal:run', window.YHWH.active().id, 'printf "\\nHOME_CWD:%s\\n" "$PWD"'));
    await page.waitForFunction(home => {
      const buffer = window.YHWH.active().terminal.buffer.active;
      return Array.from({ length: buffer.length }, (_, index) => buffer.getLine(index)?.translateToString(true)).includes('HOME_CWD:' + home);
    }, home);
    await command.fill('cd -- "folder with ');
    await command.press('Tab');
    await page.waitForFunction(() => document.querySelector('.workspace-command-input input')?.value === 'cd -- folder\\ with\\ spaces/');
    await command.fill('cd -- "folder with spaces" && printf "%s" "$PWD"');
    await command.press('Enter');
    await output.getByText(spaced, { exact: true }).waitFor();
    await page.waitForFunction(spaced => window.YHWH.active().cwd === spaced, spaced);
    await command.fill('cd from-cdpath');
    await command.press('Enter');
    await page.waitForFunction(reached => window.YHWH.active().cwd === reached, reached);
    await command.fill('cd -');
    await command.press('Enter');
    await page.waitForFunction(spaced => window.YHWH.active().cwd === spaced, spaced);
    await command.fill('cd /__yhwh_missing_directory__');
    await command.press('Enter');
    await output.locator('.stderr', { hasText: '/__yhwh_missing_directory__' }).waitFor();
    assert.equal(await page.evaluate(() => window.YHWH.active().cwd), spaced);
    await page.evaluate(dir => window.YHWH.navigate(dir), life);

    await page.evaluate(() => window.YHWH.run('focus-files'));
    const fileIndex = () => page.evaluate(() => [...document.querySelectorAll('#file-list [data-path]')].findIndex(row => row.dataset.path === window.YHWH.active().fileCursor));
    await page.keyboard.press('ArrowDown');
    const firstFile = await fileIndex();
    await page.keyboard.press('PageDown');
    const laterFile = await fileIndex();
    assert.ok(laterFile > firstFile + 1);
    await page.keyboard.press('PageUp');
    assert.ok(await fileIndex() < laterFile);
    await page.evaluate(dir => window.YHWH.navigate(dir), working);
    await page.evaluate(() => window.YHWH.run('focus-document'));

    await openPalette('g');
    await dock.waitFor();
    assert.equal(await command.inputValue(), 'g');
    assert.equal(await dock.locator('.workspace-command-hint').textContent(), '');
    assert.equal(await page.locator('.document-toolbar .workspace-command-button').count(), 0);
    if (interfaceName === 'three') assert.equal(await dock.getAttribute('data-mist'), '');
    await command.pressSequentially('re');
    assert.equal(await dock.getByRole('option').count(), 0);
    assert.ok(await command.evaluate(input => parseFloat(getComputedStyle(input).fontSize) >= 26));
    await command.press('Tab');
    await dock.getByRole('option', { name: /^grep / }).waitFor();
    await command.press('Tab');
    assert.equal(await command.inputValue(), 'grep ');

    await command.fill("printf 'first\\n'; sleep 1.5; printf 'second\\n' >&2");
    await command.press('Enter');
    await output.getByText('first', { exact: true }).waitFor();
    assert.equal(await dock.getByRole('button', { name: 'Stop', exact: true }).count(), 0);
    assert.equal(await output.evaluate(area => getComputedStyle(area).outlineStyle), 'none');
    assert.equal(await output.getByText('second', { exact: true }).count(), 0);
    await output.locator('.stderr', { hasText: 'second' }).waitFor();
    assert.equal(await page.locator('#terminal-panel').isVisible(), false);

    await command.fill("for ((i=0; i<160; i++)); do printf 'line %d\\n' \"$i\"; done");
    await command.press('Enter');
    await output.getByText(/line 159/).waitFor();
    assert.equal(await output.evaluate(area => document.activeElement === area && area.scrollTop === 0), true);
    await page.keyboard.press('PageDown');
    assert.ok(await output.evaluate(area => area.scrollTop > 0));
    await page.keyboard.press('PageUp');
    assert.equal(await output.evaluate(area => area.scrollTop), 0);
    await page.keyboard.press('Escape');
    assert.equal(await command.evaluate(input => input === document.activeElement), true);
    await page.keyboard.press('Control+l');
    await output.waitFor({ state: 'hidden' });
    assert.equal(await page.locator('#files').isVisible(), true);
    await page.keyboard.press('Control+l');
    await page.locator('#files').waitFor({ state: 'hidden' });
    await command.fill("printf 'clear fixture\\n'");
    await command.press('Enter');
    await output.getByText('clear fixture', { exact: true }).waitFor();
    await command.fill('clear');
    await command.press('Enter');
    await output.waitFor({ state: 'hidden' });

    await command.fill("printf 'waiting\\n'; sleep 20; printf 'escaped\\n'");
    await command.press('Enter');
    await output.getByText('waiting').waitFor();
    await command.fill('/stop');
    await page.getByRole('option', { name: /\/stop/ }).click();
    await dock.getByRole('status').filter({ hasText: 'Stopped' }).waitFor();
    assert.doesNotMatch(await output.locator('pre').textContent(), /escaped/);

    if (await page.evaluate(() => Boolean(window.YHWH.mountWorkspaceCommandScreen))) {
      const train = output.locator('.workspace-command-screen .xterm-rows');
      await command.fill('sl');
      await command.press('Enter');
      await train.getByText('LOCOMOTIVE', { exact: true }).waitFor();
      assert.equal(await page.locator('#terminal-panel').isVisible(), false);
      await output.waitFor({ state: 'hidden' });
      assert.equal(await command.inputValue(), '');
      await command.fill('sl -F');
      await command.press('Enter');
      await train.getByText('LOCOMOTIVE', { exact: true }).waitFor();
      await output.press('Control+c');
      await dock.getByRole('status').filter({ hasText: 'Stopped' }).waitFor();
      await output.waitFor({ state: 'hidden' });
    }

    await command.fill('@cod');
    assert.equal(await dock.getByRole('option').count(), 0);
    await command.press('Tab');
    await page.getByRole('option', { name: /@code-place/ }).waitFor();
    await command.press('Tab');
    assert.equal(await command.inputValue(), '@code-place');
    assert.equal(await dock.getByRole('option').count(), 0);
    await command.press('Enter');
    await page.waitForFunction(place => window.YHWH.active().cwd === place && window.YHWH.active().anchor === place, place);
    await page.evaluate(dir => window.YHWH.navigate(dir), working);
    await command.fill('@');
    await command.press('Enter');
    await page.waitForFunction(dir => window.YHWH.active().cwd === dir, place);

    await command.press('Escape');
    await openPalette('+');
    await page.getByRole('textbox', { name: 'Name', exact: true }).fill('quick-hello');
    await page.getByLabel('Shell command', { exact: true }).fill("printf '%s\\n' 'from my alias'");
    await page.getByRole('button', { name: 'Save alias', exact: true }).click();
    await dock.getByRole('status').filter({ hasText: 'Saved quick-hello' }).waitFor();
    await command.press('Enter');
    await output.getByText('from my alias', { exact: true }).waitFor();
    assert.equal(await fs.realpath(path.join(home, '.rc')), path.join(home, '.global/etc/rc'));
    assert.match(await fs.readFile(path.join(home, '.rc'), 'utf8'), /^alias quick-hello=.*# yhwh-alias$/m);

    await command.fill('/pipe ls | grep fixture | sort');
    await command.press('Enter');
    await output.getByText('command-fixture.txt', { exact: false }).waitFor();
    await command.fill('/pipe echo toggle-files | alias another-files-view');
    await command.press('Enter');
    await output.getByText('Saved another-files-view', { exact: false }).waitFor();
    assert.match(await fs.readFile(path.join(home, '.initialrc'), 'utf8'), /alias 'another-files-view' 'toggle-files'/);
    await command.fill(`/pipe echo 'theme=quiet | etc ignored' | etc demo.conf`);
    await command.press('Enter');
    await output.getByText('~/.global/etc/demo.conf', { exact: false }).waitFor();
    assert.equal(await fs.readFile(path.join(home, '.global/etc/demo.conf'), 'utf8'), 'theme=quiet | etc ignored');

    await command.fill('/find');
    await command.press('Enter');
    const match = dock.getByRole('option', { name: /command-fixture.txt/ });
    await match.waitFor();
    assert.equal(await page.evaluate(() => window.YHWH.active().file), null);
    await match.click();
    await page.waitForFunction(note => window.YHWH.active().file?.path === note, note);
    await page.keyboard.press('Control+Slash');
    const dropdown = page.getByRole('dialog', { name: 'Shell prompt' });
    await dropdown.waitFor();
    await dropdown.getByRole('option', { name: /\/find/ }).waitFor();
    await command.press('Escape');
    await dropdown.waitFor({ state: 'hidden' });
    assert.equal(await page.evaluate(() => window.YHWH.active().file.name), 'command-fixture.txt');
    await sh.click();
    await fullscreenShell.waitFor();
    assert.equal(await page.evaluate(() => window.YHWH.active().file.name), 'command-fixture.txt');
    console.log(`✓ ${interfaceName}: app actions, c completion and shell cwd, paging, /find defaults, @ places, aliases, and streaming output`);
  } finally {
    if (app) await app.evaluate(({ app }) => app.exit()).catch(() => {});
    await fs.rm(home, { recursive: true, force: true, maxRetries: 5 });
  }
}

(async () => {
  for (const variant of ['default', 'three']) await verify(variant);
})().catch(error => { console.error(error); process.exitCode = 1; });
