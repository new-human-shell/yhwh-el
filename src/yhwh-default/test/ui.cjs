const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const os = require('node:os');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const { modeSongPlaylist } = require('../../lib/levels.cjs');
const { share } = require('../../lib/paths.cjs');
const exec = promisify(execFile);
const variant = process.env.YHWH_TEST_INTERFACE === 'three' ? 'three' : 'default';
const root = path.resolve(__dirname, '..');

async function installSongPlayerFixture(bin) {
  const playlist = modeSongPlaylist('genesis');
  await fs.writeFile(path.join(bin, 'mpv'), `#!/usr/bin/env node
const assert = require('node:assert/strict');
const { Socket } = require('node:net');
const { createInterface } = require('node:readline');
const args = process.argv.slice(2);
assert.ok(args.includes('--vid=no') && args.includes('--input-ipc-client=fd://3'));
const expected = ${JSON.stringify(playlist.map(track => track.asset ? share('assets', 'songs', track.asset) : track.song))};
const songs = args.filter(arg => expected.includes(arg));
assert.ok([expected[0], expected[5]].includes(songs[0]));
assert.deepEqual(new Set(songs), new Set(expected));
const exodus = 'https://www.youtube.com/watch?v=NieC8KA0EvI&t=140s';
assert.equal(args[args.indexOf(exodus) - 1], '--start=140');
const socket = new Socket({ fd: 3 });
const properties = { path: songs[0], pause: false, duration: 240, 'time-pos': 5,
  'loop-playlist': args.includes('--loop-playlist=inf') ? 'inf' : 'no', 'loop-file': 'no' };
function respond(name) {
  socket.write(JSON.stringify({ event: 'property-change', name, data: properties[name] }) + '\\n');
}
createInterface({ input: socket }).on('line', line => {
  const [action, value, data] = JSON.parse(line).command;
  if (action === 'observe_property') return respond(data);
  if (action === 'cycle') { properties[value] = !properties[value]; return respond(value); }
  if (action === 'set_property') { properties[value] = data; return respond(value); }
  if (action === 'playlist-move') {
    assert.ok(value > data);
    songs.splice(data, 0, ...songs.splice(value, 1));
    return;
  }
  if (action !== 'seek') return;
  properties['time-pos'] = value;
  if (value === properties.duration) {
    if (properties['loop-file'] !== 'inf') {
      const next = songs.indexOf(properties.path) + 1;
      if (next === songs.length && properties['loop-playlist'] === 'no') return socket.destroy();
      properties.path = songs[next % songs.length];
    }
    properties['time-pos'] = properties.path === exodus ? 140 : 0;
    respond('path'); respond('duration');
  }
  respond('time-pos');
});
`, { mode: 0o755 });
}

(async () => {
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-desktop-test-'));
  const directory = path.join(temp, 'files'), nested = path.join(directory, 'nested');
  const config = path.join(temp, 'config'), artifacts = require('../../lib/paths.cjs').output(variant, 'screenshots');
  await fs.mkdir(nested, { recursive: true }); await fs.mkdir(config); await fs.mkdir(artifacts, { recursive: true });
  await fs.writeFile(path.join(nested, 'child.txt'), 'inside a directory');
  await fs.writeFile(path.join(directory, 'notes.md'), '# A little room for creation\n\nA **real file**. A shell. A door that opens.\n\n## Things to make\n\n- Something useful\n- Something strange\n\n```javascript\nconsole.log("Let there be files");\n```\n');
  await fs.writeFile(path.join(directory, 'data.json'), '{"hello":"world","count":3,"big":9007199254740993,"same":1,"same":2}');
  await fs.writeFile(path.join(directory, 'page.html'), '<html><body><div>hi</div></body></html>');
  await fs.writeFile(path.join(directory, 'boop'), 'a plain file\n');
  const headings = ['First', 'Second', 'Third', 'Fourth', 'Fifth', 'Sixth'];
  const editorFixture = [
    '---', 'cssclasses: [font-mono, large-text]', '---', '',
    ...headings.flatMap((heading, index) => ['#'.repeat(index + 1) + ' ' + heading, '']),
    '- [ ] Check off a task', '  - [ ] Check off a task', '- [ ]', '- Keep a bullet', '',
    '> 1. [X] Quoted task', '', 'move this', 'through here', '',
    '```sh', 'echo "$HOME"', '- [ ] Not a task in a code fence', '```', '',
  ].join('\n');
  await fs.writeFile(path.join(directory, 'editor-fixture.md'), editorFixture);
  await fs.writeFile(path.join(directory, 'Makefile'), 'CC := cc\n.PHONY: all\nall: main.c\n\t@echo "$(CC)"\n');
  await fs.writeFile(path.join(directory, 'links.md'), [
    '# Links', '[Open a note](notes.md)', '[Open the web](https://thedynamiclinker.com)',
    '[[notes|Wiki note]]', '[[notes#Things to make|Jump to a heading]]',
    '[In this note](#section-in-links)', '[Read text](boop)', '## Section in links', '',
  ].join('\n\n'));
  await fs.writeFile(path.join(directory, '.hidden'), 'hidden');
  await fs.writeFile(path.join(config, 'theme.css'), '.statusbar { border-top-color: rgb(90, 70, 120); }');
  await fs.writeFile(path.join(config, 'rc'), "/\n    stylesheet='theme.css'\n", { mode: 0o600 });
  const sourceWords = await fs.readFile(require('../../lib/paths.cjs').etc('default', 'words.json'), 'utf8');
  const wordsFile = path.join(temp, 'words.json'); await fs.writeFile(wordsFile, sourceWords);
  const env = { ...process.env, YHWH_INTERFACE: variant, YHWH_DATA_DIR: path.join(temp, 'profile'), YHWH_THREE_DATA_DIR: path.join(temp, 'profile-three'), YHWH_CONFIG_HOME: config, YHWH_SYSTEM_CONFIG: path.join(temp, 'system'), YHWH_NODE: process.execPath, YHWH_SHELL: require('node:child_process').execFileSync('which', ['bash'], { encoding: 'utf8' }).trim(), YHWH_NO_SHELL_RC: '1', HISTFILE: '/dev/null' };
  env.HOME = path.join(temp, 'home');
  env.SHELL = env.YHWH_SHELL;
  env.YHWH_USER_PREFIX = config;
  await fs.mkdir(env.HOME);
  delete env.YHWH_NO_SHELL_RC;
  await fs.writeFile(path.join(env.HOME, '.bashrc'), "PS1='HOST:\\w$ '\n");
  const bin = path.join(temp, 'bin'); await fs.mkdir(bin);
  await fs.writeFile(path.join(bin, 'ghostty'), `#!${env.YHWH_SHELL}
[[ $1 = +show-config ]] || exit 1
cat <<'CONFIG'
font-family = Noto Sans Mono
font-size = 14
background = #222222
foreground = #cccccc
selection-background = #515151
palette = 1=#f2777a
CONFIG
`, { mode: 0o755 });
  env.PATH = bin + path.delimiter + env.PATH;
  if (process.platform !== 'win32') await installSongPlayerFixture(bin);
  const chatFixture = path.join(temp, 'codex fixture');
  await fs.writeFile(chatFixture, `#!/usr/bin/env node
const fs = require('node:fs');
const assert = require('node:assert/strict');
const args = process.argv.slice(2);
assert.ok(process.stdin.isTTY && process.stdout.isTTY);
assert.equal(args[0], '-c');
assert.match(args[1], /^developer_instructions=.*You are YHWH/s);
assert.deepEqual(args.slice(2, 4), ['-c', 'model_reasoning_effort="max"']);
if (args.includes('--sandbox')) assert.deepEqual(args.slice(4), ['--sandbox', 'read-only', '--ask-for-approval', 'never']);
else assert.deepEqual(args.slice(4), ['--dangerously-bypass-approvals-and-sandbox']);
fs.writeFileSync('chat-test-output.txt', process.cwd());
console.log('CODEX FIXTURE READY');
process.stdin.setRawMode(true);
let prompt = '';
process.stdin.on('data', chunk => {
  for (const byte of chunk.toString()) {
    if (byte === '\\f') console.log('CODEX FIXTURE CTRL-L');
    else if (byte === '\\r') {
      if (prompt === 'exit') process.exit(0);
      console.log('CODEX FIXTURE ANSWER: ' + prompt);
      prompt = '';
    } else prompt += byte;
  }
});
`, { mode: 0o755 });
  env.YHWH_CODEX = chatFixture;
  delete env.ELECTRON_RUN_AS_NODE;
  let app, page;
  const errors = [];
  async function launch() {
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(), args: [root, '--disable-gpu', '--cwd', directory], env, timeout: 60000 });
    await app.evaluate((_electron, { modulePath, wordsFile }) => {
      const paths = process.getBuiltinModule('module').createRequire(modulePath)(modulePath), original = paths.etc;
      paths.etc = (...parts) => parts.length === 2 && parts[0] === 'default' && parts[1] === 'words.json' ? wordsFile : original(...parts);
    }, { modulePath: require.resolve('../../lib/paths.cjs'), wordsFile });
    page = await app.firstWindow(); page.on('pageerror', error => errors.push(error.message));
    await page.waitForFunction(() => window.YHWH?.active());
    // Exercise mode swapping without depending on the remote Circus service.
    await app.evaluate((_electron, filename) => {
      let requests = 0;
      process.getBuiltinModule('module').createRequire(filename)(filename).nextPair = async () => ({
        image: 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
        quote: `A philosophical companion ${++requests}.`,
        permalink: `https://nietzschefamilycircus.com/perm.php?c=${requests}&q=1`,
      });
    }, require.resolve('../../lib/circus.cjs'));
    if (variant === 'three') await page.waitForFunction(() => !!window.YHWH.three);
  }
  const run = name => page.evaluate(name => window.YHWH.run(name), name);
  const open = filename => page.evaluate(filename => window.YHWH.openFile(filename), filename);
  async function quit() {
    const exited = new Promise(resolve => app.process().once('exit', resolve));
    await run('quit').catch(error => { if (!/closed|destroyed/i.test(error.message)) throw error; });
    await exited; app = null;
  }
  try {
    await launch();
    await page.keyboard.press('F1');
    await page.getByText('Help guides', { exact: true }).click();
    const publisherWebsites = ['https://thedynamiclinker.com/', 'https://wethenameless.com/'];
    await app.evaluate(({ shell }) => {
      globalThis.openPublisherLink = shell.openExternal;
      globalThis.publisherLinks = [];
      shell.openExternal = async url => { globalThis.publisherLinks.push(url); };
    });
    try {
      await page.getByRole('button', { name: 'The Dynamic Linker ↗', exact: true }).click();
      await page.getByRole('button', { name: 'We The Nameless ↗', exact: true }).click();
      assert.deepEqual(await app.evaluate(() => globalThis.publisherLinks), publisherWebsites);
    } finally {
      await app.evaluate(({ shell }) => { shell.openExternal = globalThis.openPublisherLink; });
    }
    await page.getByRole('button', { name: 'NSH guide', exact: true }).click();
    await page.locator('.nsh-guide').getByRole('button', { name: 'YHWH', exact: true }).click();
    await page.getByRole('region', { name: 'Word meaning' }).getByRole('heading', { name: 'YHWH', exact: true }).waitFor();
    await page.keyboard.press('Escape');
    assert.equal(await app.evaluate(({ Menu }) => Boolean(Menu.getApplicationMenu())), process.platform === 'darwin');
    assert.equal(await page.locator('.titlebar #higher-help').count(), 0);
    assert.equal(await page.locator('.statusbar #higher-help').textContent(), '/mnt');
    assert.match(await page.locator('.window-title').innerText(), /Toward a pro-human AI apocalypse\./);
    assert.match(await page.locator('.welcome').innerText(), /Welcome to We\./);
    assert.ok((await page.locator('.welcome').textContent()).includes(JSON.parse(sourceWords).welcomeBody));
    assert.equal(await page.locator('.personality').isVisible(), true);
    if (process.platform !== 'win32') {
      const play = page.locator('#mode-song');
      const progress = page.getByRole('slider', { name: 'Song position' });
      const grip = page.getByRole('separator', { name: 'Song player width' });
      const video = page.getByRole('button', { name: 'Open current song video' });
      const repeat = page.locator('#mode-song-repeat');
      const playbackButton = (action, mode) => page.getByRole('button', { name: `${action} ${mode} YHWH song` });
      const originalTab = await page.evaluate(() => window.YHWH.active().id);
      const originalBox = await play.boundingBox();
      await playbackButton('Play', 'Genesis').click();
      await playbackButton('Pause', 'Genesis').waitFor();
      await page.waitForFunction(() => document.querySelector('#mode-song-position').value === '5');
      assert.deepEqual(await play.boundingBox(), originalBox);
      assert.ok((await repeat.boundingBox()).x < (await progress.boundingBox()).x);
      assert.ok((await progress.boundingBox()).x < originalBox.x);
      assert.ok(originalBox.x < (await page.locator('#mode-song-list').boundingBox()).x);
      const originalProgress = await progress.boundingBox();
      const dragGrip = async distance => {
        const { x, y, width, height } = await grip.boundingBox();
        await page.mouse.move(x + width / 2, y + height / 2);
        await page.mouse.down();
        await page.mouse.move(x + width / 2 + distance, y + height / 2, { steps: 4 });
        await page.mouse.up();
      };
      await dragGrip(-80);
      const widened = await progress.boundingBox();
      assert.ok(widened.width > originalProgress.width);
      assert.ok(widened.x < originalProgress.x);
      assert.deepEqual(await play.boundingBox(), originalBox);
      await dragGrip(40);
      const narrowed = await progress.boundingBox();
      assert.ok(narrowed.width < widened.width);
      await grip.press('ArrowLeft');
      assert.ok((await progress.boundingBox()).width > narrowed.width);
      await grip.press('End');
      assert.deepEqual(await play.boundingBox(), originalBox);
      await grip.press('Home');
      assert.ok((await progress.boundingBox()).width < narrowed.width);
      assert.equal(await page.evaluate(() => window.YHWH.tabs.length), 1);
      assert.equal(await page.locator('iframe').count(), 0);
      await run('new-tab');
      await playbackButton('Pause', 'Genesis').click();
      await playbackButton('Resume', 'Genesis').click();
      await playbackButton('Pause', 'Genesis').waitFor();
      await run('close-tab');
      assert.equal(await page.evaluate(() => window.YHWH.active().id), originalTab);
      await progress.press('ArrowRight');
      await page.waitForFunction(() => document.querySelector('#mode-song-position').getAttribute('aria-valuetext') === '0:06 of 4:00');
      const advanceThrough = async modes => {
        for (const mode of modes) {
          await progress.press('End');
          await playbackButton('Pause', mode).waitFor();
          await page.waitForFunction(() => !document.querySelector('#mode-song-position').disabled);
        }
      };
      assert.equal(await repeat.getAttribute('aria-label'), 'Repeat all');
      await advanceThrough(['Exodus']);
      await app.evaluate(({ shell }) => {
        globalThis.openSongLink = shell.openExternal;
        shell.openExternal = async url => { globalThis.songVideo = url; };
      });
      try {
        await video.click();
        assert.equal(await app.evaluate(() => globalThis.songVideo), 'https://www.youtube.com/watch?v=NieC8KA0EvI&t=140s');
        await playbackButton('Pause', 'Exodus').waitFor();
        assert.equal(await progress.inputValue(), '0');
      } finally {
        await app.evaluate(({ shell }) => { shell.openExternal = globalThis.openSongLink; });
      }
      await advanceThrough(['Dawkins', 'Nietzsche', 'Samuel']);
      const playlist = modeSongPlaylist('genesis');
      const extra = playlist[5];
      await progress.press('End');
      await page.getByRole('button', { name: `Pause ${extra.label}`, exact: true }).waitFor();
      await app.evaluate(({ shell }) => {
        globalThis.openSongLink = shell.openExternal;
        shell.openExternal = async url => { globalThis.songVideo = url; };
      });
      try {
        await video.click();
        assert.equal(await app.evaluate(() => globalThis.songVideo), extra.song);
      } finally {
        await app.evaluate(({ shell }) => { shell.openExternal = globalThis.openSongLink; });
      }
      await repeat.click();
      assert.equal(await repeat.getAttribute('aria-label'), 'Repeat one');
      await progress.press('End');
      await page.waitForFunction(() => document.querySelector('#mode-song-position').value === '0');
      await page.getByRole('button', { name: `Pause ${extra.label}`, exact: true }).waitFor();
      await repeat.click();
      assert.equal(await repeat.getAttribute('aria-label'), 'Shuffle');
      assert.equal(await repeat.locator('svg').count(), 1);
      const startingLabel = await play.getAttribute('aria-label');
      const shuffled = [startingLabel];
      for (let index = 1; index < playlist.length; index++) {
        await progress.press('End');
        await page.waitForFunction(previous => {
          const label = document.querySelector('#mode-song').getAttribute('aria-label');
          return label !== previous && !document.querySelector('#mode-song-position').disabled;
        }, shuffled.at(-1));
        shuffled.push(await play.getAttribute('aria-label'));
      }
      assert.equal(new Set(shuffled).size, playlist.length);
      assert.notDeepEqual(shuffled, [...playlist.slice(5), ...playlist.slice(0, 5)].map(({ label }, index) =>
        `Pause ${label}${index >= playlist.length - 5 ? ' YHWH song' : ''}`));
      await progress.press('End');
      await page.getByRole('button', { name: startingLabel, exact: true }).waitFor();
      await repeat.click();
      assert.equal(await repeat.getAttribute('aria-label'), 'Repeat all');
      await progress.press('End');
      await page.getByRole('button', { name: `Pause ${playlist[6].label}`, exact: true }).waitFor();
      await run('stop-mode-songs');
      await playbackButton('Play', 'Genesis').waitFor();
      assert.equal(await progress.isVisible(), false);
      assert.equal(await video.isVisible(), false);
      const playlistButton = page.getByRole('button', { name: '/media', exact: true });
      await playlistButton.click();
      const picker = page.locator('#center-panels').getByRole('list', { name: 'Playlist' });
      await picker.getByRole('button', { name: 'Astounding' }).waitFor();
      assert.equal(await playlistButton.getAttribute('aria-expanded'), 'true');
      await picker.getByRole('button', { name: extra.label, exact: true }).click();
      await page.getByRole('button', { name: `Pause ${extra.label}`, exact: true }).waitFor();
      await page.keyboard.press('End');
      assert.equal(await picker.getByRole('button', { name: /The Lion from the North/ })
        .evaluate(button => document.activeElement === button), true);
      await picker.getByRole('button', { name: 'Astounding', exact: true }).click();
      const clip = page.locator('#center-panels video[aria-label=Astounding]');
      await clip.waitFor();
      await page.waitForFunction(() => document.querySelector('video[aria-label=Astounding]')?.duration > 120);
      await page.getByRole('button', { name: `Resume ${extra.label}`, exact: true }).waitFor();
      await page.keyboard.press('Escape');
      await picker.waitFor();
      await playlistButton.click();
      assert.equal(await playlistButton.getAttribute('aria-expanded'), 'false');
      await run('stop-mode-songs');
    }
    assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isFullScreen()), false);
    const windowManager = require('node:child_process').spawnSync('xprop', ['-root', '_NET_SUPPORTING_WM_CHECK'], { encoding: 'utf8' });
    if (process.platform !== 'linux' || windowManager.stdout?.includes('window id #') || (!process.env.DISPLAY && process.env.WAYLAND_DISPLAY)) {
      assert.equal(await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].isMaximized()), true);
      await app.evaluate(({ BrowserWindow }) => BrowserWindow.getAllWindows()[0].unmaximize());
    }
    await require('../../test/interface-improvements.cjs')({ app, page, run, open, directory, artifacts });
    await run('new-tab');
    await open(path.join(directory, 'editor-fixture.md'));
    const picker = page.locator('#language-picker'), why = page.locator('#language-why');
    const languageSearch = page.getByRole('combobox', { name: 'Search file types' });
    const languageOption = id => page.locator(`#language-options [data-language="${id}"]`);
    async function selectFileType(id) {
      await picker.click();
      await languageOption(id).click();
      await page.waitForFunction(selection => window.YHWH.active().file.languageSelection === selection, id);
      assert.equal(await picker.getAttribute('aria-expanded'), 'false');
    }
    assert.equal(await picker.textContent(), 'Auto · Markdown');
    assert.equal(await why.isVisible(), false);
    const activeDocument = page.locator('.document-content:visible');
    assert.match(await activeDocument.getAttribute('class'), /font-mono large-text/);
    assert.equal(await page.locator('#document').evaluate(element => getComputedStyle(element).backgroundColor), 'rgb(47, 56, 62)');
    const ldColors = ['224, 102, 102', '109, 158, 235', '255, 229, 153', '147, 196, 125', '238, 238, 238', '173, 173, 173'];
    async function verifyHeadingColors(selector) {
      for (const [index, value] of ldColors.entries()) {
        const heading = activeDocument.locator(selector(index + 1)).filter({ hasText: headings[index] });
        assert.equal(await heading.first().evaluate(element => getComputedStyle(element).color), `rgb(${value})`, headings[index]);
      }
    }
    await verifyHeadingColors(level => `.live-h${level}`);
    const editTasks = activeDocument.locator('[data-task-marker]');
    assert.equal(await editTasks.count(), 4);
    assert.equal(await editTasks.first().locator('..').textContent(), 'Check off a task');
    assert.equal(await activeDocument.locator('.cm-line').filter({ hasText: 'Keep a bullet' }).textContent(), '• Keep a bullet');
    await editTasks.first().click();
    assert.match(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), /- \[x\] Check off a task/);
    await run('markdown-source');
    assert.equal(await editTasks.count(), 0);
    assert.equal(await activeDocument.locator('.cm-line').filter({ hasText: 'Check off a task' }).first().textContent(), '- [x] Check off a task');
    await verifyHeadingColors(level => `.cm-header-${level}`);
    await page.evaluate(() => {
      const editor = window.YHWH.getEditor(), from = editor.state.doc.toString().indexOf('move this');
      editor.dispatch({ selection: { anchor: from, head: from + 'move this'.length }, scrollIntoView: true });
    });
    await page.keyboard.press('Control+b');
    assert.match(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), /\*\*move this\*\*/);
    await page.keyboard.press('Control+i');
    assert.match(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), /\*\*\*move this\*\*\*/);
    await page.keyboard.press('Control+i');
    assert.match(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), /\n\*\*move this\*\*\n/);
    await page.keyboard.press('Alt+ArrowDown');
    assert.match(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), /through here\n\*\*move this\*\*/);
    const selection = () => page.evaluate(() => window.YHWH.getEditor().state.selection.toJSON());
    const selectionBeforeHighlighting = await selection();
    await selectFileType('plain');
    await page.waitForFunction(() => window.YHWH.active().file.language === 'plain');
    assert.deepEqual(await selection(), selectionBeforeHighlighting);
    await page.keyboard.press('Control+z');
    assert.match(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), /\*\*move this\*\*\nthrough here/);
    await page.keyboard.press('Control+Shift+Z');
    assert.match(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), /through here\n\*\*move this\*\*/);
    await selectFileType('auto');
    await page.waitForFunction(() => window.YHWH.active().file.language === 'markdown' && window.YHWH.active().file.mode === 'source');
    await page.keyboard.press('F3');
    await activeDocument.locator('.cm-search input').first().fill('move');
    await activeDocument.locator('.cm-search [name=close]').click();
    await run('reading-view');
    await verifyHeadingColors(level => `.reading-view h${level}`);
    assert.doesNotMatch(await activeDocument.locator('.reading-view').textContent(), /cssclasses/);
    const readingTasks = activeDocument.locator('.reading-task');
    assert.deepEqual(await readingTasks.evaluateAll(tasks => tasks.map(task => task.checked)), [true, false, false, true]);
    assert.equal(await readingTasks.first().evaluate(task => getComputedStyle(task.closest('li')).listStyleType), 'none');
    await readingTasks.nth(1).click();
    await readingTasks.nth(2).press('Space');
    await readingTasks.nth(3).click();
    assert.deepEqual(await readingTasks.evaluateAll(tasks => tasks.map(task => task.checked)), [true, true, true, false]);
    const taskSource = await page.evaluate(() => window.YHWH.getEditor().state.doc.toString());
    assert.match(taskSource, /- \[x\] Check off a task\n  - \[x\] Check off a task\n- \[x\]\n- Keep a bullet/);
    assert.match(taskSource, /> 1\. \[ \] Quoted task/);
    assert.match(taskSource, /- \[ \] Not a task in a code fence/);
    await activeDocument.locator('.reading-view pre [class^="syntax-"]').first().waitFor();
    await activeDocument.locator('.reading-view').evaluate(element => { element.scrollTop = 0; });
    await page.screenshot({ path: path.join(artifacts, '18-everforest-reading.png') });
    await run('view-mode');
    await run('save');
    assert.equal(await fs.readFile(path.join(directory, 'editor-fixture.md'), 'utf8'), taskSource);
    await run('close-tab');
    assert.equal(await page.locator('#margin-box').isVisible(), false);
    await run('margins');
    await page.locator('#margin-box .verse-block').waitFor();
    assert.equal(await page.locator('#document').isVisible(), false);
    assert.match(await page.locator('#margin-box .verse-heading').innerText(), /Genesis/);
    await run('focus-document');
    const commentary = 'Ah! There you are.\n\nHey Abe, can I stay with you for a bit?\n<script>plain text</script>';
    await run('verses');
    await page.locator('.verse-browser').waitFor();
    const jump = async reference => {
      await page.locator('#verse-reference').fill(reference); await page.locator('.verse-jump .primary').click();
      await page.waitForFunction(reference => document.querySelector('.verse-selection .verse-heading')?.textContent.trim() === reference, reference);
    };
    await jump('Genesis 18:1');
    const card = page.locator('.verse-selection .verse-block');
    assert.equal(await card.locator('.verse-commentary-text').isVisible(), false);
    assert.equal(await card.locator('.verse-original').getAttribute('dir'), 'rtl');
    assert.equal(await page.locator('[name=book] option').count(), 1);
    assert.match(await card.locator('.verse-original .source-j').first().evaluate(el => getComputedStyle(el).fontFamily), /WTN Paleo J/);
    assert.equal(await card.locator('.verse-original .source-j').first().evaluate(el => getComputedStyle(el).color), 'rgb(148, 192, 145)');
    const englishBox = await card.locator('.verse-english').boundingBox(), originalBox = await card.locator('.verse-original').boundingBox();
    assert.ok(englishBox.x + englishBox.width < originalBox.x);
    await card.locator('[data-edit-commentary]').click();
    assert.equal(await card.locator('details').getAttribute('open'), '');
    assert.match(await card.locator('textarea').inputValue(), /Abe's sitting/);
    await card.locator('textarea').fill(commentary); await card.locator('.primary').click();
    await page.waitForFunction(text => document.querySelector('.verse-selection .verse-commentary-text')?.textContent === text, commentary);
    assert.equal(await card.locator('.verse-commentary-text').innerText(), commentary);
    assert.equal(await card.locator('script').count(), 0);
    await page.screenshot({ path: path.join(artifacts, '11-verse-commentary.png') });
    await page.locator('.verse-navigation [name=chapter]').selectOption('50');
    await page.waitForFunction(() => document.querySelector('.verse-selection .verse-heading')?.textContent.trim() === 'Genesis 50:1');
    await page.locator('.verse-navigation [name=verse]').selectOption({ label: '26' });
    await page.waitForFunction(() => document.querySelector('.verse-selection .verse-heading')?.textContent.trim() === 'Genesis 50:26');
    await jump('Genesis 18:1'); await card.locator('summary').click();
    assert.equal(await card.locator('.verse-commentary-text').textContent(), commentary);
    await jump('Genesis 2:1'); await page.locator('[data-previous-verse]').click();
    await page.waitForFunction(() => document.querySelector('.verse-selection .verse-heading')?.textContent.trim() === 'Genesis 1:31');
    await jump('Genesis 2:25');
    await page.locator('#verse-reference').fill('Genesis 2:7'); await page.locator('.verse-jump .primary').click();
    await page.waitForFunction(() => document.querySelector('.verse-selection .verse-heading')?.textContent.trim() === 'Genesis 2:6-7');
    await page.locator('#verse-reference').fill('Genesis 49:24'); await page.locator('.verse-jump .primary').click();
    await page.waitForFunction(() => document.querySelectorAll('.verse-selection .verse-block').length === 2);
    await page.locator('#verse-reference').fill('Genesis 51:1'); await page.locator('.verse-jump .primary').click();
    await page.locator('.verse-error').waitFor({ state: 'visible' });
    assert.equal(await page.locator('.verse-selection .verse-block').count(), 2);
    await page.locator('#dialog [data-close]').click();
    await page.evaluate(async () => {
      const container = document.createElement('div'); container.id = 'citation-test'; document.querySelector('.welcome').prepend(container);
      container.append(await window.YHWH.createCitation('Genesis 18:1', { commentary: true }), await window.YHWH.createCitation('Genesis 18:1'));
    });
    assert.equal(await page.locator('#citation-test details').nth(0).getAttribute('open'), '');
    assert.equal(await page.locator('#citation-test details').nth(1).getAttribute('open'), null);
    await page.evaluate(() => document.querySelector('#citation-test').remove());
    await page.evaluate(() => window.YHWH.editWords('welcomeBody'));
    await page.locator('#dialog textarea').fill(commentary); await page.locator('#dialog .primary').click();
    await page.locator('#dialog').waitFor({ state: 'hidden' });
    const welcomeBody = page.locator('.welcome p:has([data-edit-word=welcomeBody]) .character-copy');
    assert.equal(await welcomeBody.innerText(), commentary);
    assert.equal(await welcomeBody.evaluate(element => getComputedStyle(element).whiteSpace), 'pre-wrap');
    console.log('✓ verse navigation, book columns, combined/split verses, commentary editing, independent toggles and preserved newlines');
    if (variant === 'three') {
      assert.equal(await page.locator('#three-surface').getAttribute('aria-hidden'), 'true');
      assert.equal(await page.locator('#three-surface').evaluate(el => getComputedStyle(el).pointerEvents), 'none');
      assert.equal(await page.evaluate(() => window.YHWH.three.stats.backend), 'canvas2d');
      await page.waitForTimeout(180);
      await run('three-melt');
      await page.waitForFunction(() => window.YHWH.three.stats.frames > 0);
      await page.waitForTimeout(280);
      await page.screenshot({ path: path.join(artifacts, '00-melting-surface.png') });
      await page.waitForFunction(() => !window.YHWH.three.stats.running);
      const frames = await page.evaluate(() => window.YHWH.three.stats.frames);
      await page.waitForTimeout(220);
      assert.equal(await page.evaluate(() => window.YHWH.three.stats.frames), frames);
      const dimensions = await page.locator('#three-surface').evaluate(el => el.width * el.height);
      assert.ok(dimensions < 903000);
      await page.emulateMedia({ reducedMotion:'reduce' });
      assert.equal(await page.evaluate(() => window.YHWH.three.enabled), false);
      await run('three-melt');
      assert.equal(await page.evaluate(() => window.YHWH.three.stats.frames), frames);
      await page.emulateMedia({ reducedMotion:'no-preference' });
      console.log('Effects diagnostics:', await page.evaluate(() => ({ ...window.YHWH.three.stats })));
      await page.locator('#files > header').click();
      await page.waitForTimeout(110);
      await page.screenshot({ path: path.join(artifacts, '00-elastic-surface.png') });
      await page.waitForFunction(() => !window.YHWH.three.stats.running);
      console.log('✓ canvas effect burst, bounded pixels, zero idle paints, reduced motion and transparent hit testing');
    }
    await run('higher-help');
    assert.equal(await page.locator('#dialog h2').textContent(), 'Help from a higher power');
    assert.equal(await page.locator('#dialog [data-command]').count(), 2);
    assert.deepEqual(await page.locator('#dialog [data-command]').allTextContents(), ['God', 'Man']);
    await page.locator('[data-command="be-root"]').click();
    await page.locator('[data-choice="0"]').click();
    await page.waitForFunction(() => window.YHWH.active().worldRoot?.endsWith('/mnt/roots'));
    await page.waitForFunction(() => document.querySelector('#location').value === '/');
    await page.evaluate(() => window.YHWH.run('parent'));
    assert.equal(await page.locator('#location').inputValue(), '/');
    await run('close-tab');
    await run('higher-help');
    await page.locator('[data-command="be-yhwh"]').click();
    await page.locator('[data-choice="0"]').click();
    await page.waitForFunction(() => window.YHWH.active().worldRoot?.endsWith('/mnt/sinai'));
    await page.waitForFunction(() => document.querySelector('#location').value === '/');
    await page.locator('#file-list .file-row[data-path$="/media"]').dblclick();
    await page.waitForFunction(() => window.YHWH.active().cwd.endsWith('/media'));
    await page.waitForFunction(() => window.YHWH.active().entries.length === 1 && window.YHWH.active().entries[0].name === 'On The Lamb');
    assert.deepEqual(await page.evaluate(() => window.YHWH.active().entries.map(entry => entry.name)), ['On The Lamb']);
    await page.locator('#file-list [data-path]').filter({ hasText: 'On The Lamb' }).dblclick();
    const documentation = path.resolve(root, '../../mnt/sinai/boot/kernel/Documentation');
    await page.waitForFunction(filename => window.YHWH.active().file?.linkPath === filename, path.join(documentation, 'FOLLOWME.md'));
    assert.equal(await page.evaluate(() => window.YHWH.active().file.language), 'markdown');
    assert.equal(await page.evaluate(() => window.YHWH.active().file.path.endsWith('/media/On The Lamb')), true);
    assert.match(await page.locator('#location').inputValue(), /^(?:[~@])?\/media$/);
    const loadedImages = count => page.waitForFunction(count => {
      const images = [...document.querySelectorAll('.reading-view:not([hidden]) img')];
      return images.length === count && images.every(image => image.complete && image.naturalWidth > 0);
    }, count);
    for (const next of ['advanced', 'advanced/religion', 'advanced/religion/for', 'advanced/religion/for/beginners']) {
      await run('reading-view');
      await loadedImages(1);
      await page.locator('.reading-view:visible a').filter({ hasText: /^FOLLOWME$/ }).click();
      await page.waitForFunction(filename => window.YHWH.active().file?.path === filename, path.join(documentation, next, 'FOLLOWME.md'));
      assert.equal(await page.evaluate(() => window.YHWH.active().worldRoot?.endsWith('/mnt/sinai')), true);
    }
    // The imported videos remain online; the local documentation test needs no network.
    await page.route('https://fukkot.com/**', route => route.abort());
    await page.evaluate(() => {
      window.blockedMedia = [];
      document.addEventListener('securitypolicyviolation', event => {
        if (event.effectiveDirective === 'media-src') window.blockedMedia.push(event.blockedURI);
      });
    });
    await run('reading-view');
    await page.locator('.reading-view:visible a').filter({ hasText: 'LꞀ' }).click();
    await page.waitForFunction(() => window.YHWH.active().file?.name === 'On the Lamb.md');
    await run('reading-view');
    await loadedImages(7);
    assert.equal(await page.locator('.reading-view:visible video[controls]').count(), 9);
    assert.deepEqual(await page.evaluate(() => window.blockedMedia), []);
    assert.equal(await page.locator('.reading-view:visible h2').count(), 9);
    async function checkVideoSize(selector) {
      const video = page.locator(selector).first();
      assert.equal(await video.evaluate(el => el.getBoundingClientRect().width), 400);
      await video.click({ position: { x: 40, y: 30 } });
      assert.equal(await video.evaluate(el => el === document.activeElement), true);
      assert.ok(await video.evaluate(el => el.getBoundingClientRect().width > 400));
      await video.evaluate(el => el.blur());
      assert.equal(await video.evaluate(el => el.getBoundingClientRect().width), 400);
    }
    await checkVideoSize('.reading-view:visible video');
    await page.keyboard.press('Control+r');
    await page.waitForFunction(() => window.YHWH.active().file.mode === 'live');
    await page.keyboard.press('Control+r');
    await page.waitForFunction(() => window.YHWH.active().file.mode === 'reading');
    await checkVideoSize('.reading-view:visible video');
    assert.equal(await page.evaluate(() => window.YHWH.active().file.mode), 'reading');
    await run('reading-view');
    assert.equal(await page.evaluate(() => window.YHWH.active().dirty), false);
    await page.screenshot({ path: path.join(artifacts, '12-on-the-lamb.png') });
    await run('close-tab');
    console.log('✓ God world → media shortcut → complete documentation trail; all local images loaded');
    await run('sinai');
    assert.equal(await page.locator('#dialog li').count(), 10);
    assert.equal(await page.locator('#dialog li a').getAttribute('href'), 'https://www.amazon.com/dp/B0HNQ23QKT');
    await run('horeb');
    assert.equal(await page.locator('#dialog li').count(), 10);
    await run('fan-mail');
    assert.equal(await page.locator('#dialog blockquote').count(), 2);
    await run('send-mail');
    assert.equal(await page.locator('#mail-form input[name="subject"]').count(), 1);
    await page.locator('#dialog [data-close]').click();
    console.log('✓ higher-power views, root navigation, both book lists, attributed fan mail, email composer');

    assert.equal(await page.locator('#files').isVisible(), true); assert.equal(await page.locator('#terminal-panel').isVisible(), false);
    const welcomeTitle = page.locator('.welcome p:has([data-edit-word=welcomeTitle]) .character-copy');
    assert.equal(await welcomeTitle.textContent(), JSON.parse(sourceWords).welcomeTitle);
    assert.equal(await page.locator('.file-row').filter({ hasText: '.hidden' }).count(), 0);
    assert.equal(await page.locator('#user-theme').textContent().then(text => text.includes('90, 70, 120')), true);
    await page.screenshot({ path: path.join(artifacts, '01-welcome.png') });
    console.log('✓ compact filesystem layout; hidden running shell; user CSS loaded');

    const parentDirectory = page.getByRole('button', { name: 'Parent directory', exact: true });
    assert.equal(await parentDirectory.textContent(), '..');
    assert.equal(await page.locator('#location').isVisible(), false);
    assert.equal(await page.locator('#file-count').isVisible(), false);
    assert.equal(await page.locator('#files [data-command="places"], #files [data-command="add-name"]').count(), 0);
    const nestedRow = page.locator('#file-list [data-path]').filter({ hasText: 'nested' });
    await nestedRow.locator('[data-expand-folder]').click();
    assert.equal(await page.evaluate(() => window.YHWH.active().cwd), directory);
    assert.equal(await page.evaluate(() => window.YHWH.active().file), null);
    await page.waitForFunction(() => !!document.querySelector('[data-children] .file-name'));
    assert.equal(await nestedRow.getAttribute('aria-expanded'), 'true');
    assert.equal(await page.locator('#file-list .file-name').filter({ hasText: 'child.txt' }).count(), 1);
    await nestedRow.locator('[data-expand-folder]').click();
    assert.equal(await nestedRow.getAttribute('aria-expanded'), 'false');
    await nestedRow.locator('.file-name').click();
    assert.equal(await nestedRow.getAttribute('aria-selected'), 'true');
    assert.equal(await nestedRow.getAttribute('aria-expanded'), 'false');
    await nestedRow.locator('[data-expand-folder]').click();
    await nestedRow.locator('[data-expand-folder][aria-expanded="true"]').waitFor();
    assert.equal(await page.evaluate(() => window.YHWH.active().cwd), directory);
    const filesView = page.getByRole('combobox', { name: 'Files view', exact: true });
    await filesView.selectOption('icons');
    await page.locator('#file-list[data-view="icons"]').waitFor();
    assert.equal(await nestedRow.getAttribute('aria-expanded'), 'true');
    assert.equal(await nestedRow.getAttribute('aria-selected'), 'true');
    await page.locator('#file-list').press('ArrowLeft');
    assert.equal(await nestedRow.getAttribute('aria-expanded'), 'false');
    assert.equal(await nestedRow.getAttribute('aria-selected'), 'true');
    assert.equal(await page.evaluate(() => window.YHWH.active().cwd), directory);
    await filesView.selectOption('list');
    await page.locator('#file-list[data-view="list"]').waitFor();
    await nestedRow.locator('[data-expand-folder]').click();
    await nestedRow.locator('[data-expand-folder][aria-expanded="true"]').waitFor();
    await page.keyboard.press('ArrowLeft');
    assert.equal(await nestedRow.getAttribute('aria-expanded'), 'false');
    assert.equal(await page.locator('#file-list [data-path$="/nested/child.txt"]').count(), 0);
    assert.equal(await page.evaluate(() => window.YHWH.active().cwd), directory);
    await nestedRow.locator('.file-name').dblclick();
    await page.waitForFunction(directory => window.YHWH.active().cwd === directory, nested);
    assert.equal(await page.locator('#files-cwd').count(), 0);
    assert.ok(await page.locator('#location-form').isHidden());
    assert.equal(await page.locator('#location').inputValue(), nested);
    await page.waitForFunction(() => document.activeElement === document.querySelector('#file-list') && document.querySelector('#file-list .file-cursor .file-name')?.textContent === 'child.txt');
    assert.equal(await page.locator('#file-list [aria-selected="true"]').count(), 0);
    await run('toggle-terminal');
    await page.waitForFunction(() => document.activeElement === window.YHWH.active().terminal.textarea);
    await page.keyboard.type("printf 'CLICK:%s\\n' \"$PWD\""); await page.keyboard.press('Enter');
    await page.waitForFunction(directory => { const t = window.YHWH.active().terminal; for (let i = 0; i < t.buffer.active.length; i++) if (t.buffer.active.getLine(i)?.translateToString().includes(`CLICK:${directory}`)) return true; return false; }, nested);
    const terminal = await page.evaluate(() => {
      const { options, buffer: { active: buffer } } = window.YHWH.active().terminal;
      return {
        output: Array.from({ length: buffer.length }, (_, i) => buffer.getLine(i)?.translateToString(true)).join('\n'),
        size: options.fontSize, font: options.fontFamily, theme: options.theme,
        background: getComputedStyle(document.querySelector('#terminals')).backgroundColor,
      };
    });
    assert.match(terminal.output, /HOST:nested\$/);
    assert.doesNotMatch(terminal.output, /cd --/);
    assert.equal(terminal.size, 19);
    assert.match(terminal.font, /Noto Sans Mono/);
    assert.equal(terminal.theme.red, '#f2777a');
    assert.equal(terminal.theme.selectionBackground, '#515151');
    assert.equal(terminal.background, 'rgb(34, 34, 34)');
    await require('../../test/terminal-images.cjs')(page, temp);
    console.log('✓ terminal displays, moves, and clears chunked Kitty graphics');
    await page.locator('#file-filter').focus();
    await page.keyboard.press('Control+l');
    assert.equal(await page.locator('#file-filter').evaluate(el => el === document.activeElement), true);
    await run('focus-terminal');
    await page.waitForFunction(() => document.activeElement === window.YHWH.active().terminal.textarea);
    await page.keyboard.press('Control+l');
    assert.equal(await page.locator('#location').evaluate(el => el === document.activeElement), false);
    await run('toggle-terminal');
    await page.keyboard.press('Alt+o');
    assert.equal(await page.locator('#location').evaluate(el => el === document.activeElement), true);
    await run('expand-files');
    await run('toggle-navigation'); // Hide the remaining file panel, then open both.
    await page.keyboard.press('Control+Shift+d');
    await page.waitForFunction(() => document.activeElement === window.YHWH.active().terminal.textarea);
    await page.keyboard.type("printf 'FOCUS:%s\\n' ready"); await page.keyboard.press('Enter');
    await page.waitForFunction(() => {
      const terminal = window.YHWH.active().terminal;
      for (let i = 0; i < terminal.buffer.active.length; i++)
        if (terminal.buffer.active.getLine(i)?.translateToString().trim() === 'FOCUS:ready') return true;
      return false;
    });
    await run('toggle-terminal');
    await page.locator('#file-filter').fill('no matching files');
    assert.equal(await page.locator('#file-list .file-row').count(), 0);
    await parentDirectory.click();
    await page.waitForFunction(directory => window.YHWH.active().cwd === directory, directory);
    assert.equal(await nestedRow.getAttribute('title'), '…/nested');
    await nestedRow.locator('[data-expand-folder]').click();
    await nestedRow.locator('.file-name').click();
    const childRow = page.locator('#file-list [data-path$="/nested/child.txt"]');
    await childRow.dblclick();
    await page.waitForFunction(() => window.YHWH.active().file?.name === 'child.txt');
    assert.equal(await page.evaluate(() => window.YHWH.active().cwd), directory);
    assert.equal(await page.locator('#document-path').getAttribute('title'), '…/nested');
    const notesRow = page.locator('#file-list [data-path]').filter({ hasText: 'notes.md' });
    await run('expand-files');
    await notesRow.dblclick();
    await page.waitForFunction(() => window.YHWH.active().file?.name === 'notes.md');
    assert.equal(await notesRow.getAttribute('aria-selected'), 'true');
    assert.equal(await page.locator('#document').isVisible(), true);
    console.log('✓ click to select, chevron to expand, double-click to open, and switch views');

    await page.keyboard.press('Control+n');
    await page.waitForFunction(() => window.YHWH.active().file?.name === 'Nameless' && !!window.YHWH.active().editor);
    assert.equal(await fs.readFile(path.join(directory, 'Nameless'), 'utf8'), '');
    await page.keyboard.press('Control+n');
    await page.waitForFunction(() => window.YHWH.active().file?.name === 'Nameless 1' && !!window.YHWH.active().editor);
    assert.equal(await fs.readFile(path.join(directory, 'Nameless 1'), 'utf8'), '');

    await page.keyboard.press('Control+Shift+e');
    await page.waitForFunction(() => document.querySelector('#workspace').dataset.expanded === 'files');
    assert.equal(await page.locator('#document').isVisible(), false);
    assert.equal(await page.locator('#location').isVisible(), false);
    await page.screenshot({ path: path.join(artifacts, '02-file-manager.png') });
    await page.keyboard.press('Control+Shift+e'); await page.locator('#files').waitFor({ state: 'hidden' });
    await page.keyboard.press('Control+f'); await page.locator('#files').waitFor({ state: 'visible' });
    await open(path.join(directory, 'notes.md'));
    assert.equal(await page.evaluate(() => window.YHWH.active().file.mode), 'live');
    await page.waitForSelector('.cm-line.live-heading');
    await page.keyboard.press('Control+e');
    await page.waitForFunction(() => window.YHWH.active().file.mode === 'source');
    assert.equal(await page.locator('.live-heading').count(), 0);
    await page.keyboard.press('Alt+e');
    await page.waitForFunction(() => window.YHWH.active().file.mode === 'live');
    const documentBeforeLinks = await page.evaluate(() => window.YHWH.active().editor.state.doc.toString());
    await page.keyboard.press('Control+r'); assert.equal(await page.locator('.reading-view:visible h2').textContent(), 'Things to make');
    await page.keyboard.press('Control+r');
    assert.equal(await page.evaluate(() => window.YHWH.active().file.mode), 'live');
    assert.equal(await page.evaluate(() => window.YHWH.active().editor.state.doc.toString()), documentBeforeLinks);
    await app.evaluate(({ shell }) => { globalThis.openedLinks = []; shell.openExternal = async url => { globalThis.openedLinks.push(url); }; });
    const linkFile = path.join(directory, 'links.md');
    const link = href => page.locator(`.cm-content:visible [data-live-link="${href}"], .reading-view:visible a[href="${href}"]`);
    const tabID = () => page.evaluate(() => window.YHWH.active().id);
    const linkedFile = (name, mode, id, newTab = false) => page.waitForFunction(({ name, mode, id, newTab }) => {
      const tab = window.YHWH.active();
      return tab.file?.name === name && tab.file.mode === mode && (tab.id !== id) === newTab && !!tab.editor;
    }, { name, mode, id, newTab });
    const caretLine = text => page.waitForFunction(text => {
      const { state } = window.YHWH.active().editor;
      return state.doc.lineAt(state.selection.main.head).text === text;
    }, text);
    const closeLinkedTab = async id => {
      assert.equal(await page.evaluate(id => window.YHWH.tabs.find(tab => tab.id === id).file.name, id), 'links.md');
      await run('close-tab');
      await page.waitForFunction(id => window.YHWH.active().id === id, id);
    };
    const modifier = process.platform === 'darwin' ? 'Meta' : 'Control';
    const web = 'https://thedynamiclinker.com';
    await open(linkFile);
    const linkTab = await tabID();
    const beforeSelection = await page.evaluate(() => window.YHWH.active().editor.state.doc.toString());
    await link(web).click({ modifiers: ['Alt'] });
    await caretLine(`[Open the web](${web})`);
    assert.equal(await link(web).evaluate(element => element.classList.contains('source-link')), true);
    await link(web).click();
    assert.deepEqual(await app.evaluate(() => globalThis.openedLinks), []);
    await page.keyboard.press('Control+Home');
    const { x, y, width, height } = await link(web).boundingBox();
    await page.mouse.move(x + 5, y + height / 2);
    await page.mouse.down();
    await page.mouse.move(x + width - 5, y + height / 2, { steps: 8 });
    await page.mouse.up();
    await page.waitForFunction(() => !window.YHWH.active().editor.state.selection.main.empty);
    assert.deepEqual(await app.evaluate(() => globalThis.openedLinks), []);
    await page.keyboard.press('Control+Home');
    await link(web).click({ modifiers: ['Shift'] });
    await page.waitForFunction(() => !window.YHWH.active().editor.state.selection.main.empty);
    assert.deepEqual(await app.evaluate(() => globalThis.openedLinks), []);
    await page.keyboard.press('Control+Home');
    if (process.platform === 'linux')
      await app.evaluate(({ clipboard }) => clipboard.writeText('Primary selection fixture', 'selection'));
    await link(web).click({ button: 'middle' });
    assert.equal(await page.evaluate(() => window.YHWH.active().editor.state.doc.toString()), beforeSelection);
    assert.deepEqual(await app.evaluate(() => globalThis.openedLinks), [web + '/']);

    await link('#section-in-links').click({ modifiers: [modifier] });
    await linkedFile('links.md', 'live', linkTab, true);
    await caretLine('## Section in links');
    await closeLinkedTab(linkTab);

    for (const mode of ['live', 'source', 'reading']) {
      await open(linkFile);
      const source = mode === 'source';
      if (source) {
        await run('markdown-source');
        await link('notes.md').click();
        await caretLine('[Open a note](notes.md)');
        await page.keyboard.insertText('!');
        assert.notEqual(await page.evaluate(() => window.YHWH.active().editor.state.doc.toString()), beforeSelection);
        await page.keyboard.press(`${modifier}+z`);
        assert.equal(await page.evaluate(() => window.YHWH.active().editor.state.doc.toString()), beforeSelection);
      }
      if (mode === 'reading') await run('reading-view');
      const here = source ? { modifiers: [modifier] } : {};
      const webOpens = await app.evaluate(() => globalThis.openedLinks.length);
      await link(web).click(here);
      assert.equal(await tabID(), linkTab);
      const openedLinks = await app.evaluate(() => globalThis.openedLinks);
      assert.equal(openedLinks.length, webOpens + 1);
      assert.equal(openedLinks.at(-1), web + '/');
      await link('notes').click({ modifiers: source ? [modifier, 'Shift'] : [modifier] });
      await linkedFile('notes.md', 'live', linkTab, true);
      await closeLinkedTab(linkTab);

      if (mode === 'reading') {
        await link('notes').click({ button: 'middle' });
        await linkedFile('notes.md', 'live', linkTab, true);
        await closeLinkedTab(linkTab);
      }
      await link('notes.md').click(here);
      await linkedFile('notes.md', mode, linkTab);
      await open(linkFile);
      if (mode === 'reading') await run('reading-view');
      await link('notes#Things to make').click(here);
      await linkedFile('notes.md', mode, linkTab);
      if (mode !== 'reading') await caretLine('## Things to make');
      if (source) await run('markdown-source');
    }
    await open(linkFile); await run('reading-view');
    await link('boop').click();
    await page.waitForFunction(() => window.YHWH.active().file.name === 'boop');
    await open(path.join(directory, 'notes.md'));
    console.log('✓ Markdown links follow by view, preserve destination mode, and leave text editable');
    await page.locator('.cm-content:visible').click(); await page.keyboard.press('Control+End'); await page.keyboard.insertText('\nSaved from the editor.\n');
    await page.keyboard.press('Control+s'); await page.waitForFunction(() => !window.YHWH.active().dirty);
    assert.match(await fs.readFile(path.join(directory, 'notes.md'), 'utf8'), /Saved from the editor/);
    await page.locator('#file-title').fill('renamed.md'); await page.locator('#document-path').click();
    await page.waitForFunction(() => window.YHWH.active().file.name === 'renamed.md');
    assert.match(await fs.readFile(path.join(directory, 'renamed.md'), 'utf8'), /Saved from the editor/);
    await run('expand-files'); await run('expand-files'); assert.equal(await page.locator('#file-title').inputValue(), 'renamed.md');
    await page.screenshot({ path: path.join(artifacts, '03-markdown-preview.png') });
    console.log('✓ Markdown source/preview; edit/save; heading renames the real file; expansion preserves it');

    await page.locator('#file-list').focus();
    await page.keyboard.press('Control+b'); await page.locator('#terminal-panel').waitFor({ state: 'visible' });
    await page.waitForFunction(() => document.activeElement === window.YHWH.active().terminal.textarea);
    await page.keyboard.type(`cd '${nested}'`); await page.keyboard.press('Enter');
    await page.waitForFunction(directory => window.YHWH.active().cwd === directory, nested);
    await run('focus-files');
    await page.keyboard.press('Alt+Backspace');
    await page.waitForFunction(directory => window.YHWH.active().cwd === directory, directory);
    await page.evaluate(() => window.YHWH.active().terminal.focus());
    await page.keyboard.type("printf 'SYNC:%s\\n' \"$PWD\""); await page.keyboard.press('Enter');
    await page.waitForFunction(directory => { const t = window.YHWH.active().terminal; for (let i = 0; i < t.buffer.active.length; i++) if (t.buffer.active.getLine(i)?.translateToString().includes(`SYNC:${directory}`)) return true; return false; }, directory);
    await page.keyboard.type("yhwh set at nested && printf 'ANCHOR:%s\\n' \"$(yhwh get at)\""); await page.keyboard.press('Enter');
    await page.waitForFunction(({ nested, directory }) => {
      const tab = window.YHWH.active(), buffer = tab.terminal.buffer.active;
      const output = Array.from({ length: buffer.length }, (_, i) => buffer.getLine(i)?.translateToString(true));
      return output.includes(`ANCHOR:${nested}`) && tab.anchor === nested && tab.cwd === directory && tab.systemRoot === '/';
    }, { nested, directory });
    await require('../../test/terminal-layout.cjs')(page, app, path.join(artifacts, '17-terminal-docking.png'));
    console.log('✓ terminal docking, compact sizing, nested drops, hidden ancestors, recovery and real PTY size');
    await page.keyboard.press('Control+Shift+b'); await page.waitForFunction(() => window.YHWH.active().expanded === 'terminal'); assert.equal(await page.locator('#document').isVisible(), false); assert.equal(await page.locator('#files').isVisible(), true);
    await page.keyboard.press('Control+Shift+b');
    await page.keyboard.press('Control+t'); await page.waitForFunction(() => window.YHWH.tabs.length === 2);
    assert.equal(await page.evaluate(() => window.YHWH.active().anchor), directory);
    await page.keyboard.press('Control+Shift+Tab'); await page.waitForFunction(() => window.YHWH.active().file?.name === 'renamed.md');
    assert.equal(await page.evaluate(() => window.YHWH.active().anchor), nested);
    const tab = await page.evaluate(() => window.YHWH.active().id);
    const second = exec(process.execPath, [path.join(root, '../tools/default/cli.cjs'), 'open', path.join(directory, 'boop')], { env: { ...env, YHWH_TAB: tab, YHWH_ELECTRON: require('../../lib/electron.cjs')() } });
    await page.waitForFunction(() => window.YHWH.active().file?.name === 'boop'); await second;
    assert.equal(await page.locator('#tabs [role=tab]').count(), 2);
    await page.screenshot({ path: path.join(artifacts, '04-shell-and-files.png') });
    console.log('✓ bidirectional real shell/file-manager cwd; independent app tabs; CLI routes to its originating tab');

    await open(path.join(directory, 'data.json')); await run('view-mode'); await run('save');
    assert.equal(await picker.textContent(), 'Auto · JSON');
    const syntaxColors = await activeDocument.locator('.cm-line span').evaluateAll(spans => [...new Set(spans.map(span => getComputedStyle(span).color))]);
    assert.ok(syntaxColors.includes('rgb(167, 192, 128)') && syntaxColors.includes('rgb(219, 188, 127)'), syntaxColors);
    assert.match(await fs.readFile(path.join(directory, 'data.json'), 'utf8'), /\n  "hello"/);
    assert.match(await fs.readFile(path.join(directory, 'data.json'), 'utf8'), /9007199254740993/);
    assert.equal((await fs.readFile(path.join(directory, 'data.json'), 'utf8')).match(/"same"/g).length, 2);
    await open(path.join(directory, 'page.html')); await run('view-mode'); await run('save');
    assert.match(await fs.readFile(path.join(directory, 'page.html'), 'utf8'), /\n/);
    await open(path.join(directory, 'Makefile'));
    assert.equal(await picker.textContent(), 'Auto · Makefile');
    assert.equal(await activeDocument.locator('.syntax-function').filter({ hasText: /^all$/ }).count(), 1);
    assert.equal(await activeDocument.locator('.syntax-property').filter({ hasText: /^CC$/ }).count(), 1);
    const recipe = activeDocument.locator('.cm-line').filter({ hasText: '@echo' });
    assert.deepEqual(await recipe.locator('.syntax-string').allTextContents(), ['"', '"']);
    await open(path.join(directory, 'boop'));
    assert.equal(await picker.textContent(), 'Auto · Plain Text');
    await run('language');
    assert.equal(await languageSearch.evaluate(input => document.activeElement === input), true);
    await languageSearch.fill('no matching language');
    assert.equal(await page.locator('#language-empty').isVisible(), true);
    await page.keyboard.press('Escape');
    assert.equal(await picker.getAttribute('aria-expanded'), 'false');
    await picker.click();
    await languageSearch.fill('pyth');
    assert.equal(await languageOption('python').isVisible(), true);
    assert.equal(await languageOption('markdown').isVisible(), false);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => window.YHWH.active().file.language === 'python');
    await why.click();
    await page.locator('#dialog textarea').fill('Discard this explanation');
    await page.keyboard.press('Escape');
    const log = path.join(config, 'var/lib/editor/language-feedback.tsv');
    await assert.rejects(fs.stat(log), { code: 'ENOENT' });
    await picker.click();
    await languageSearch.fill('bash');
    await languageOption('shell').click();
    await page.waitForFunction(() => window.YHWH.active().file.language === 'shell');
    await selectFileType('auto');
    await why.waitFor({ state: 'hidden' });
    await selectFileType('markdown');
    await why.click();
    const reason = 'These notes use Markdown.\nThis line has a tab\tand a backslash: \\.';
    await page.locator('#dialog textarea').fill(reason);
    await page.locator('#dialog select[name=remember]').selectOption('filename');
    await page.screenshot({ path: path.join(artifacts, '19-language-feedback.png') });
    await page.locator('#dialog .primary').click();
    await page.locator('#dialog').waitFor({ state: 'hidden' });
    assert.equal(await fs.readFile(path.join(config, 'etc/editor/languages'), 'utf8'), 'filename\tboop\tmarkdown\n');
    const records = (await fs.readFile(log, 'utf8')).trimEnd().split('\n');
    assert.equal(records.length, 1);
    assert.deepEqual(records[0].split('\t').slice(1), [path.join(directory, 'boop'), 'text/plain', 'plain', 'markdown', 'These notes use Markdown.\\nThis line has a tab\\tand a backslash: \\\\.']);
    assert.equal(await fs.readFile(path.join(directory, 'boop'), 'utf8'), 'a plain file\n');
    await selectFileType('auto');
    await why.waitFor({ state: 'hidden' });
    assert.equal(await picker.textContent(), 'Auto · Markdown');
    await open(path.join(directory, 'page.html'));
    await open(path.join(directory, 'boop'));
    assert.equal(await picker.textContent(), 'Auto · Markdown');
    assert.equal(await why.isVisible(), false);
    console.log('✓ Everforest Markdown modes and editing keys, automatic highlighting, manual override, and flat feedback/rules');

    await page.keyboard.press('Control+p'); await page.locator('#palette-search').fill('Hello, world'); await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelector('#toast').textContent.includes('Hello, world.'));
    await run('hello-panel'); assert.equal(await page.locator('[data-panel=hello-world]').isVisible(), true);
    await page.evaluate(() => window.YHWH.movePanel('hello-world', 'center'));
    assert.equal(await page.locator('#center-panels > [data-panel=hello-world]').count(), 1);
    await run('hello-panel');
    const editorLayout = () => Promise.all(['#file-list', '#document', '#file-title', '#documents'].map(selector => page.locator(selector).boundingBox()));
    const beforeCircus = await editorLayout();
    await run('margins');
    await run('modes'); await page.locator('[data-energy="0"]').click();
    await page.waitForFunction(() => document.body.dataset.level === 'dawkins');
    assert.equal(await page.locator('#margin-box').isVisible(), false);
    await run('modes'); await page.locator('[data-energy="50"]').click(); await page.waitForFunction(() => document.body.dataset.level === 'nietzsche');
    await page.locator('#center-panels > #circus-panel .circus-image').waitFor();
    assert.equal(await page.locator('#margin-box .verse-block').count(), 0);
    await run('focus-document');
    await run('circus');
    const circus = page.locator('#document > #circus-panel');
    await circus.locator('.circus-image').waitFor();
    assert.deepEqual(await editorLayout(), beforeCircus);
    const current = await circus.locator('.circus-quote').textContent();
    const next = circus.getByRole('button', { name: 'Another Circus pairing' });
    await circus.locator('button:enabled').waitFor();
    const swapped = await next.evaluate(button => {
      const panel = button.closest('section');
      button.click();
      return { quote: panel.querySelector('.circus-quote').textContent, decoded: panel.querySelector('img').naturalWidth > 0 };
    });
    const index = Number(current.match(/(\d+)\.$/)[1]);
    assert.deepEqual(swapped, { quote: `A philosophical companion ${index + 1}.`, decoded: true });
    await page.screenshot({ path: path.join(artifacts, '05-nietzsche.png') });
    await run('modes'); await page.locator('[data-energy="0"]').click();
    assert.equal(await page.locator('#circus-panel').isVisible(), false);
    await run('modes'); await page.locator('[data-energy="50"]').click();
    await circus.locator('.circus-image').waitFor();
    await run('margins');
    assert.equal(await page.locator('#document').isVisible(), false);
    await page.locator('#center-panels > #circus-panel .circus-image').waitFor();
    await run('modes'); await page.locator('[data-energy="100"]').click(); await page.waitForFunction(() => document.body.dataset.level === 'genesis');
    await page.locator('#margin-box .verse-block').waitFor();
    assert.equal(await page.locator('#circus-panel .circus-image').count(), 0);
    await run('about'); await page.locator('[data-edit-word=aboutBody]').click(); await page.locator('#dialog textarea').fill('Test edit, written to source.'); await page.locator('#dialog .primary').click();
    await page.locator('#dialog').waitFor({ state: 'hidden' });
    assert.equal(JSON.parse(await fs.readFile(wordsFile, 'utf8')).aboutBody, 'Test edit, written to source.');
    await fs.writeFile(wordsFile, sourceWords);
    await run('burnt'); assert.equal(await page.locator('[data-url="https://dashboard.stripe.com/register"]').count(), 1);
    await page.screenshot({ path: path.join(artifacts, '06-offerings.png') });
    await page.keyboard.press('Escape'); await run('piece'); assert.match(await page.locator('.dialog-body').textContent(), /No file is uploaded/); await page.keyboard.press('Escape');
    await page.getByRole('button', { name: '/home', exact: true }).click();
    await page.getByRole('button', { name: 'Seed Funding', exact: true }).click();
    assert.match(await page.locator('#dialog').innerText(), /No equity, Abe/);
    assert.match(await page.locator('#dialog').innerText(), /George Carlin · You Are All Diseased/);
    assert.equal(await page.locator('#dialog [data-command="pay"]').count(), 0);
    await run('about'); await page.locator('#dialog [data-command="about-us"]').click();
    assert.deepEqual(await page.locator('#dialog [data-url]').evaluateAll(buttons => buttons.map(button => button.dataset.url)), publisherWebsites);
    await page.locator('#dialog [data-command="our-team"]').click();
    assert.match(await page.locator('#dialog').innerText(), /J, R, YHWH/);
    await page.locator('#dialog [data-command="about-us"]').click();
    await page.locator('#dialog [data-command="roadmap"]').click();
    assert.match(await page.locator('.seed-proclamation').innerText(), /giving this land to your seed/);
    await page.screenshot({ path: path.join(artifacts, '10-roadmap.png') });
    await page.keyboard.press('Escape');
    console.log('✓ hello-world plugin command/panel; panel movement; all personality modes; text edits write source; offering stubs');

    const workspaceBeforeInbox = await page.evaluate(() => {
      const { id, cwd, file } = window.YHWH.active();
      return { id, cwd, file: file?.path };
    });
    await run('inbox');
    assert.equal(await page.locator('#inbox-view .mail-message').count(), 0);
    assert.equal(await page.locator('#document').isVisible(), false);
    await page.screenshot({ path: path.join(artifacts, '12-inbox.png') });
    await page.locator('.mail-row').first().click();
    assert.match(await page.locator('#inbox-view').innerText(), /Abe/);
    const sources = page.locator('details.mail-source');
    assert.equal(await sources.evaluate(element => element.open), false);
    await sources.locator('summary').click();
    const bookLink = page.locator('.mail-attribution a');
    const bookLinkStyle = () => bookLink.evaluate(link => ({
      color: getComputedStyle(link).color,
      surrounding: getComputedStyle(link.parentElement).color,
      decoration: getComputedStyle(link).textDecorationLine,
    }));
    const atRest = await bookLinkStyle();
    assert.equal(atRest.color, atRest.surrounding);
    assert.equal(atRest.decoration, 'none');
    await bookLink.hover();
    const hovered = await bookLinkStyle();
    assert.notEqual(hovered.color, hovered.surrounding);
    assert.equal(hovered.decoration, 'none');
    await bookLink.click();
    assert.equal(await app.evaluate(() => globalThis.openedLinks.at(-1)), 'https://www.amazon.com/dp/B0HNQ23QKT');
    await page.screenshot({ path: path.join(artifacts, '13-letter.png') });
    await page.locator('[data-mail-back]').click();
    assert.equal(await page.locator('.mail-row').first().evaluate(el => el.classList.contains('unread')), false);
    await page.getByRole('button', { name: 'Back to workspace' }).click();
    assert.equal(await page.locator('#document').isVisible(), true);
    assert.deepEqual(await page.evaluate(() => {
      const { id, cwd, file } = window.YHWH.active();
      return { id, cwd, file: file?.path };
    }), workspaceBeforeInbox);
    await run('inbox');
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#document').isVisible(), true);
    await run('settings');
    await page.locator('[data-category=presence]').click();
    await page.getByRole('button', { name: 'Continue the walk →' }).click();
    assert.equal(await page.locator('#dialog [data-command="open-file"]').count(), 1);
    await page.locator('#dialog [data-close]').click();
    await page.evaluate(directory => {
      const key = 'yhwh:chat:v1:' + directory;
      localStorage.setItem(key, JSON.stringify([{ role: 'user', content: 'Old work' }, { role: 'assistant', content: 'Your old answer' }]));
      localStorage.setItem(key + ':draft', 'Unsent from the old app');
    }, nested);
    await run('chat-history');
    const history = page.getByRole('navigation', { name: 'Chat history' });
    await history.getByRole('button', { name: 'Old work' }).click();
    assert.equal(await page.locator('[data-chat-directory]').textContent(), nested);
    assert.equal(await page.locator('#yhwh-chat-form textarea').inputValue(), 'Unsent from the old app');
    assert.equal(await page.locator('#yhwh-chat-form textarea').getAttribute('readonly'), '');
    assert.match(await page.locator('.conversation-log').innerText(), /Your old answer/);
    await run('chat-close');
    await run('settings');
    await page.locator('[data-category=eternal]').click();
    assert.equal(await page.locator('[name=backend_agent]').inputValue(), 'codex');
    assert.equal(await page.locator('[name=backend_permissions]').inputValue(), 'yolo');
    assert.equal(await page.locator('[name=backend_reasoning]').inputValue(), 'maximum');
    await page.locator('#dialog [data-close]').click();
    assert.equal(await page.locator('[data-command=chat]').count(), 0);
    await run('terminal-bottom');
    const beforeEternal = await page.evaluate(() => {
      const tab = window.YHWH.active();
      return { id: tab.id, cwd: tab.cwd, shell: tab.terminalId };
    });
    const selector = page.getByRole('combobox', { name: 'Choose terminal interface' });
    assert.deepEqual(await selector.locator('option').allTextContents(), ['/dev/tty', '/dev/llm']);
    const terminalHeight = () => page.locator('#terminal-panel').evaluate(element => element.getBoundingClientRect().height);
    const originalHeight = await terminalHeight();
    const eternalInput = page.locator('#terminal-eternal .xterm-helper-textarea');
    await selector.selectOption('eternal');
    await page.waitForFunction(() => {
      const buffer = window.YHWH.active().eternalSession?.terminal.buffer.active;
      return buffer && Array.from({ length: buffer.length }, (_, index) => buffer.getLine(index).translateToString(true)).join('\n').includes('CODEX FIXTURE READY');
    });
    assert.equal(await page.evaluate(() => window.YHWH.active().id), beforeEternal.id);
    assert.equal(await fs.readFile(path.join(beforeEternal.cwd, 'chat-test-output.txt'), 'utf8'), beforeEternal.cwd);
    assert.equal(await terminalHeight(), originalHeight);
    await page.waitForFunction(() => document.activeElement.matches('#terminal-eternal .xterm-helper-textarea'));
    const eternalId = await page.evaluate(() => window.YHWH.active().eternalSession.id);
    const eternalTab = await page.evaluate(() => window.YHWH.tabs.indexOf(window.YHWH.active()) + 1);
    await run('new-tab');
    const otherTab = await page.evaluate(() => window.YHWH.tabs.indexOf(window.YHWH.active()) + 1);
    await page.keyboard.press(`Control+${eternalTab}`);
    await page.waitForFunction(() => document.activeElement.matches('#terminal-eternal .xterm-helper-textarea'));
    await page.keyboard.press(`Alt+${otherTab}`);
    await page.waitForFunction(position => window.YHWH.active() === window.YHWH.tabs[position - 1], otherTab);
    await page.keyboard.press(`Alt+${eternalTab}`);
    await page.waitForFunction(id => window.YHWH.active().eternalSession?.id === id
      && document.activeElement.matches('#terminal-eternal .xterm-helper-textarea'), eternalId);
    assert.equal(await page.locator('#eternal-agent').textContent(), 'Codex');
    assert.match(await page.locator('#eternal-mode').textContent(), /^(Genesis|Samuel)$/);
    const shellDialog = page.locator('#dialog');
    const codexAnswered = answer => page.waitForFunction(answer => {
      const buffer = window.YHWH.active().eternalSession?.terminal.buffer.active;
      return buffer && Array.from({ length: buffer.length }, (_, index) =>
        buffer.getLine(index).translateToString(true)).includes(answer);
    }, `CODEX FIXTURE ANSWER: ${answer}`);
    await page.keyboard.press('Shift+Slash');
    await page.keyboard.press('Enter');
    await codexAnswered('?');
    await page.keyboard.press('Control+Shift+Slash');
    await shellDialog.getByRole('heading', { name: 'Hotkeys', exact: true }).waitFor();
    await shellDialog.getByRole('button', { name: 'Close dialog' }).click();
    await eternalInput.focus();
    await page.keyboard.press('/');
    const filter = page.getByRole('combobox', { name: 'Workspace command' });
    await filter.pressSequentially('name');
    await filter.press('Enter');
    await shellDialog.getByLabel('Name', { exact: true }).fill('review-changes');
    await shellDialog.getByLabel('When to use this skill').fill('Review patches.');
    await shellDialog.getByRole('button', { name: 'Create' }).click();
    await shellDialog.waitFor({ state: 'hidden' });
    assert.match(await fs.readFile(path.join(beforeEternal.cwd, '.agents/skills/review-changes/SKILL.md'), 'utf8'), /description: "Review patches\."/);
    await eternalInput.focus();
    await page.keyboard.press('/');
    await page.getByRole('option').filter({ hasText: '/place' }).click();
    await shellDialog.getByRole('heading', { name: 'Add place' }).waitFor();
    await shellDialog.getByRole('button', { name: 'Cancel', exact: true }).click();
    await eternalInput.focus();
    await page.keyboard.press('/');
    await filter.pressSequentially('status');
    await page.keyboard.press('Enter');
    await codexAnswered('/status');
    await page.keyboard.press('Control+l');
    await page.waitForFunction(() => {
      const buffer = window.YHWH.active().eternalSession?.terminal.buffer.active;
      return buffer && Array.from({ length: buffer.length }, (_, index) => buffer.getLine(index).translateToString(true)).join('\n').includes('CODEX FIXTURE CTRL-L');
    });
    await page.keyboard.press('Alt+Shift+k');
    const resizedHeight = await terminalHeight();
    assert.ok(resizedHeight > originalHeight);
    await page.getByRole('navigation', { name: 'Shell tools' }).getByRole('button', { name: 'bin', exact: true }).click();
    const bin = page.locator('#dialog');
    await bin.getByRole('heading', { name: 'Find names in bin' }).waitFor();
    assert.equal(await terminalHeight(), resizedHeight);
    assert.equal(await selector.inputValue(), 'eternal');
    await bin.getByRole('button', { name: 'Close dialog' }).click();
    await selector.selectOption('terminal');
    await page.locator('#terminals').waitFor();
    assert.equal(await terminalHeight(), resizedHeight);
    assert.equal(await page.evaluate(() => window.YHWH.active().terminalId), beforeEternal.shell);
    await selector.selectOption('eternal');
    await eternalInput.waitFor();
    assert.equal(await terminalHeight(), resizedHeight);
    assert.equal(await page.evaluate(() => window.YHWH.active().eternalSession.id), eternalId);
    await page.waitForFunction(() => document.activeElement.matches('#terminal-eternal .xterm-helper-textarea'));
    await page.keyboard.type('Hello Abe');
    await page.keyboard.press('Shift+Slash');
    await page.keyboard.press('Control+Slash');
    await filter.waitFor();
    await shellDialog.getByRole('button', { name: 'Close dialog' }).click();
    await eternalInput.focus();
    await page.keyboard.press('Control+Shift+Slash');
    await shellDialog.getByRole('heading', { name: 'Hotkeys', exact: true }).waitFor();
    await shellDialog.getByRole('button', { name: 'Close dialog' }).click();
    await eternalInput.focus();
    await page.keyboard.press('Enter');
    await codexAnswered('Hello Abe?');
    await page.screenshot({ path: path.join(artifacts, '09-conversation.png') });
    await page.keyboard.type('exit');
    await page.keyboard.press('Enter');
    await page.locator('#eternal-status', { hasText: 'Session ended.' }).waitFor();
    assert.equal(await page.evaluate(() => window.YHWH.active().id), beforeEternal.id);
    assert.equal(await terminalHeight(), resizedHeight);
    await selector.selectOption('terminal');
    await run('settings');
    await page.locator('[data-category=files]').click();
    assert.equal(await page.locator('input[name=show_hidden]').getAttribute('role'), 'switch');
    await page.locator('[data-category=presence]').click();
    assert.equal(await page.locator('input[name=energy]').getAttribute('type'), 'range');
    await page.screenshot({ path: path.join(artifacts, '08-presence-settings.png') });
    await page.locator('[data-category=eternal]').click();
    await page.locator('[name=backend_agent]').fill(chatFixture);
    await page.locator('[name=backend_permissions]').selectOption('workspace-write');
    await page.locator('[name=backend_reasoning]').selectOption('high');
    await page.locator('[data-category=appearance]').click();
    await page.locator('#settings-form input[name=ui_font_size]').fill('18');
    await page.locator('#settings-form input[name=font_size]').fill('18'); await page.locator('#settings-form .primary').click(); await page.locator('#dialog').waitFor({ state: 'hidden' });
    const savedRc = path.join(config, 'etc/settings.d', 'rc');
    assert.match(await fs.readFile(savedRc, 'utf8'), /font_size='18'/);
    assert.equal((await exec(env.YHWH_SHELL, ['--noprofile', '--norc', '-c', '. "$1"; printf "%s" "$font_size"', 'bash', savedRc])).stdout, '18');
    assert.equal(await page.locator('html').evaluate(el => getComputedStyle(el).fontSize), '18px');
    console.log('✓ folder tree, native terminal Ctrl+L, quiet help, categorized settings, inbox, walk, saved conversations and interactive Codex');
    const win = await app.browserWindow(page); await win.evaluate(win => win.setSize(900, 650));
    await page.screenshot({ path: path.join(artifacts, '07-compact.png') });
    const documentHeight = await page.locator('#documents').evaluate(element => ({ height: element.getBoundingClientRect().height, minimum: getComputedStyle(element).minHeight }));
    assert.ok(documentHeight.height >= 80, `Compact editor height: ${JSON.stringify(documentHeight)}`);
    await run('margins');
    await page.locator('[data-collapse-margin]').click();
    assert.equal(await page.locator('.margin-content').isVisible(), false);
    await page.locator('[data-collapse-margin]').click();
    assert.equal(await page.locator('.margin-content').isVisible(), true);
    assert.equal(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth), false);
    assert.deepEqual(errors, []);
    assert.equal((await fs.readdir(directory)).includes('.yhwh'), false);
    await quit();
    await launch(); assert.equal(await page.evaluate(() => window.YHWH.active().config.values.font_size), '18');
    const savedBackend = await page.evaluate(() => {
      const { backend_agent, backend_permissions, backend_reasoning } = window.YHWH.active().config.values;
      return [backend_agent, backend_permissions, backend_reasoning];
    });
    assert.deepEqual(savedBackend, [chatFixture, 'workspace-write', 'high']);
    await page.waitForFunction(() => document.body.dataset.level === 'samuel');
    await page.evaluate(async () => {
      await window.yhwh.call('settings:save', { backend_permissions: 'yolo' }, '/');
      await window.YHWH.refresh();
    });
    await page.evaluate(() => window.YHWH.showVerse('Genesis 18:1'));
    await page.locator('.verse-selection summary').click();
    assert.equal(await page.locator('.verse-selection .verse-commentary-text').textContent(), commentary);
    await page.locator('#dialog [data-close]').click();
    await run('chat-history');
    if (await page.getByRole('navigation', { name: 'Chat history' }).isHidden()) await page.getByRole('button', { name: 'History', exact: true }).click();
    await page.getByRole('navigation', { name: 'Chat history' }).getByRole('button', { name: 'Old work' }).click();
    assert.match(await page.locator('.conversation-log').innerText(), /Your old answer/);
    await run('chat-close');
    await require('../../test/mail-preview.cjs')(page, () => app.evaluate(() => globalThis.openedLinks || []));
    await require('../../test/startup-inbox.cjs')(page, Object.fromEntries(['night', 'keyboard', 'settings', 'yahoo'].map(name => [name, path.join(artifacts, `15-startup-${name}.png`)])));
    console.log('✓ Inbox discovery, foreground activity, reading milestones, sender settings and alternate senders');
    await require('../../test/levels-ui.cjs')(page, path.join(artifacts, '17-yue.png'));
    const tierNote = path.join(directory, 'levels-verification.md');
    await fs.writeFile(tierNote, '# A document open during the upgrade\n');
    await open(tierNote);
    const beforeSwitch = await page.evaluate(() => window.YHWH.getEditor().state.doc.toString());
    await page.locator('#mode-name').click(); await page.locator('#dialog [data-energy="120"]').click();
    await page.locator('#mode-name').click();
    await page.locator('#dialog').getByRole('button', { name: 'Unsteal Upgrade' }).click();
    assert.equal(await page.evaluate(() => window.YHWH.getEditor().state.doc.toString()), beforeSwitch);
    assert.match(await page.locator('#divine-footnote').textContent(), /Mo/);
    await quit();
    await launch();
    assert.equal(await page.locator('body').getAttribute('data-level'), 'exodus');
    assert.equal(await page.locator('#upgrade-button').innerText(), '曰');
    console.log('✓ free levels, Samuel runtime, the Exodus background, reversible upgrades, keyboard slider, open document and persistence');
    const merchUI = require('../../test/merch-ui.cjs');
    await merchUI(page, {
      provider: await merchUI.prepareDesktop(app, temp),
      screenshot: path.join(artifacts, '18-merch-setup.png'),
    });
    console.log('✓ embedded merch guides, signup and address autofill, email verification, progress, storefront previews and local Inbox letter');
    const houseUI = require('../../test/house-ui.cjs');
    await app.evaluate(({ shell }) => {
      globalThis.playConsoleLinks = [];
      shell.openExternal = async url => { globalThis.playConsoleLinks.push(url); };
    });
    await houseUI(page, {
      opened: () => app.evaluate(() => globalThis.playConsoleLinks),
      screenshot: path.join(artifacts, '19-house-setup.png'),
    });
    console.log('✓ Google Play walkthrough, signup link, and local checklist progress');
    await require('../../test/file-tools-ui.cjs')(page, { screenshot: path.join(artifacts, '19-sed-preview.png') });
    console.log('✓ internal grep result navigation and F2 bulk rename');
    await quit();
    console.log('✓ settings persist across relaunch; compact layout fits; browsing creates no .yhwh; no renderer errors');
    console.log(`Screenshots: ${artifacts}`);
  } catch (error) {
    if (page && !page.isClosed()) { console.error('UI state:', await page.evaluate(() => ({ toast: document.querySelector('#toast')?.textContent, tabs: window.YHWH?.tabs?.map(tab => ({ cwd: tab.cwd, file: tab.file?.name })), body: document.body.innerText.slice(0, 1200) })).catch(() => ({}))); await page.screenshot({ path: path.join(artifacts, 'failure.png') }).catch(() => {}); }
    throw error;
  } finally {
    if (app) { await app.evaluate(({ app }) => app.exit()).catch(() => {}); await app.close().catch(() => {}); }
    await fs.writeFile(wordsFile, sourceWords);
    await fs.rm(temp, { recursive: true, force: true });
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
