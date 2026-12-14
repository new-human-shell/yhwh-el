const { _electron: electron } = require('playwright');
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const { output } = require('../../lib/paths.cjs');

async function waitForJSON(filename, predicate = Boolean) {
  for (let i = 0; i < 100; i++) {
    try {
      const value = JSON.parse(await fs.readFile(filename, 'utf8'));
      if (predicate(value)) return value;
    } catch (error) {
      if (error.code !== 'ENOENT') throw error;
    }
    await delay(50);
  }
  assert.fail(`Timed out waiting for ${path.basename(filename)}`);
}

async function main() {
  if (process.platform !== 'linux') return;
  const qde = process.env.YHWH_TEST_QDE;
  const temp = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-desktop-tabs-'));
  const bridge = path.join(temp, 'bridge');
  const runtime = path.join(temp, 'runtime');
  const windowsFile = path.join(bridge, 'windows.json');
  const actionsFile = path.join(bridge, 'actions.json');
  const layoutFile = path.join(bridge, 'layout.json');
  const windows = [{ id: 'mpv', title: 'mpv' }, { id: 'vlc', title: 'VLC' }];
  async function publish(state) {
    await fs.writeFile(`${windowsFile}.tmp`, JSON.stringify({ active: null, windows, ...state }));
    await fs.rename(`${windowsFile}.tmp`, windowsFile);
  }
  async function nextAction() {
    const action = await waitForJSON(actionsFile);
    await fs.unlink(actionsFile);
    return action;
  }
  let app;
  try {
    await fs.mkdir(bridge);
    await fs.mkdir(runtime, { mode: 0o700 });
    await publish({});
    const env = {
      ...process.env, HOME: temp, YHWH_CONFIG_HOME: path.join(temp, 'config'),
      YHWH_SYSTEM_CONFIG: path.join(temp, 'system'), YHWH_DATA_DIR: path.join(temp, 'profile'),
      YHWH_BINNAMON_BRIDGE_DIR: bridge, YHWH_NO_SHELL_RC: '1', XDG_RUNTIME_DIR: runtime,
    };
    delete env.ELECTRON_RUN_AS_NODE;
    delete env.YHWH_NATIVE_TERMINAL_DIR;
    const entry = path.resolve(__dirname, '..');
    if (qde) {
      delete env.YHWH_BINNAMON_BRIDGE_DIR;
      Object.assign(env, { QDE_SESSION: bridge, QDE_YHWH_APP: entry });
    } else {
      // Installed Binnamon launchers may still request a native terminal.
      env.YHWH_NATIVE_TERMINAL_DIR = bridge;
    }
    app = await electron.launch({ executablePath: require('../../lib/electron.cjs')(),
      args: [qde || entry, '--disable-gpu', '--cwd', temp], env });
    const page = await app.firstWindow();
    await page.waitForFunction(() => window.YHWH?.active());
    if (!qde) {
      const terminal = page.locator('#terminal-panel');
      await terminal.waitFor({ state: 'hidden' });
      await page.keyboard.press('Control+b');
      await terminal.locator('.xterm').waitFor({ timeout: 5000 });
      const input = terminal.locator('.xterm-helper-textarea');
      await input.focus();
      await page.keyboard.insertText("printf 'BINNAMON_%s\\n' PTY_OK");
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => {
        const buffer = window.YHWH.active().terminal.buffer.active;
        return Array.from({ length: buffer.length }, (_, index) => buffer.getLine(index)?.translateToString(true)).includes('BINNAMON_PTY_OK');
      });
      await page.keyboard.press('Control+b');
      await page.waitForFunction(() => window.YHWH.active().expanded === 'terminal');
      await page.keyboard.press('Control+b');
      await terminal.waitFor({ state: 'hidden' });
    }
    await page.evaluate(async () => {
      for (let i = 0; i < 4; i++) await window.YHWH.newTab();
      for (const [index, title] of ['Welcome', 'Notes', 'Shell', 'Inbox', 'Draft'].entries())
        window.YHWH.tabs[index].customTitle = title;
      await window.YHWH.run('expand-files');
    });
    const tab = id => page.locator(`:is(#tabs, #binnamon-tabs) [data-tab-id="${id}"]`);
    const mpv = tab('mpv');
    const order = () => page.locator(':is(#tabs, #binnamon-tabs) [data-tab-id]').evaluateAll(tabs => tabs.map(tab => tab.dataset.tabId));
    const workspace = await page.evaluate(() => window.YHWH.tabs.map(tab => tab.id));
    await mpv.waitFor();
    const cursor = locator => locator.evaluate(element => getComputedStyle(element).cursor);
    for (const surface of [tab(workspace[0]), mpv]) {
      const label = surface.locator('span');
      await label.hover();
      assert.equal(await cursor(surface), 'default');
      assert.equal(await cursor(label), 'default');
      assert.equal(await cursor(surface.locator('button')), 'default');
    }
    assert.equal(await cursor(page.getByRole('button', { name: 'New tab', exact: true })), 'default');
    assert.equal(await page.locator('#focus-area').isHidden(), true);
    await waitForJSON(layoutFile, layout => layout.width > 0 && layout.tabKeySerial === 0);
    await page.keyboard.press('Control+6');
    assert.deepEqual(await nextAction(), qde ? { action: 'activate', id: 'mpv', serial: 1 } : { action: 'activate', id: 'mpv' });

    await publish({ active: 'mpv', tabKeys: [{ serial: 1, combo: 'alt/7' }, { serial: 2, combo: 'ctrl/9' }] });
    await waitForJSON(layoutFile, layout => layout.tabKeySerial === 2);
    assert.deepEqual(await nextAction(), qde ? { action: 'activate', id: 'vlc', serial: 2 } : { action: 'activate', id: 'vlc' });
    await publish({ active: 'vlc', tabKeys: [{ serial: 2, combo: 'ctrl/9' }, { serial: 3, combo: 'alt/2' }] });
    await page.waitForFunction(() => window.YHWH.active() === window.YHWH.tabs[1]);
    assert.equal((await nextAction()).action, 'home');

    if (!qde) {
      await publish({ desktop: true, tabKeys: [{ serial: 4, combo: 'ctrl/6' }, { serial: 5, combo: 'alt/7' }] });
      await waitForJSON(layoutFile, layout => layout.tabKeySerial === 5);
      assert.deepEqual(await nextAction(), { action: 'activate', id: 'mpv' });
      await tab('desktop').waitFor();
    }

    async function dragTo(from, to, fraction) {
      const source = await tab(from).boundingBox(), target = await tab(to).boundingBox();
      await page.mouse.move(source.x + source.width * .4, source.y + source.height / 2);
      await page.mouse.down();
      await page.mouse.move(target.x + target.width * fraction, target.y + target.height / 2, { steps: 5 });
    }
    async function expectDrop(id, side) {
      await tab(id).and(page.locator(`[data-tab-drop="${side}"]`)).waitFor();
      assert.equal(await page.locator('.tab-drag-preview').count(), 1);
    }
    if (!qde) {
      assert.equal(await tab('desktop').evaluate(element => element.parentElement.id), 'binnamon-tabs');
      assert.equal(await tab(workspace[0]).evaluate(element => element.parentElement.id), 'tabs');
      await dragTo('mpv', workspace[0], .2);
      await page.mouse.up();
      assert.equal((await order())[0], workspace[0]);
      await publish({ active: 'vlc' });
      await tab('desktop').waitFor({ state: 'hidden' });
    }
    await publish({ active: 'vlc' });
    await tab('vlc').and(page.locator('[aria-selected="true"]')).waitFor();
    await dragTo('mpv', qde ? workspace[0] : 'vlc', qde ? .2 : .9);
    if (qde) await expectDrop(workspace[0], 'before');
    else await expectDrop('vlc', 'after');
    assert.equal(await cursor(mpv.locator('span')), 'grabbing');
    assert.deepEqual(await order(), [...workspace, 'mpv', 'vlc']);
    assert.equal(await mpv.evaluate(tab => tab.classList.contains('tab-drag-source')), true);
    if (!qde) await page.screenshot({ path: output('default/screenshots/tab-drop.png') });
    await page.mouse.up();
    assert.equal(await cursor(mpv.locator('span')), 'default');
    assert.deepEqual(await order(), qde ? ['mpv', ...workspace, 'vlc'] : [...workspace, 'vlc', 'mpv']);
    assert.equal(await tab('vlc').getAttribute('aria-selected'), 'true');
    await waitForJSON(layoutFile, layout => layout.tabOrder?.[qde ? 0 : workspace.length]?.id === (qde ? 'mpv' : 'vlc'));
    const yhwh = (...args) => execFileSync(path.resolve(__dirname, '../../../bin/yhwh'), args, { env, encoding: 'utf8' }).trim();
    assert.deepEqual(yhwh('ps').split('\n').slice(1).map(row => row.split('\t')[1]), qde ? ['2', '3', '4', '5', '6'] : ['1', '2', '3', '4', '5']);
    assert.equal(yhwh('get', 'at', '1', qde ? '2' : '1'), temp);

    await dragTo('mpv', 'vlc', qde ? .72 : .25);
    await expectDrop('vlc', qde ? 'after' : 'before');
    await page.keyboard.press('Escape');
    await page.mouse.up();
    assert.equal(await page.locator('.tab-drag-preview, [data-tab-drop]').count(), 0);
    assert.equal((await order())[0], qde ? 'mpv' : workspace[0]);

    if (qde) {
      await dragTo('mpv', 'vlc', .72);
      await expectDrop('vlc', 'after');
      await page.mouse.up();
    }
    assert.deepEqual(await order(), [...workspace, 'vlc', 'mpv']);
    await page.keyboard.press('Alt+6');
    assert.equal((await nextAction()).id, 'vlc');

    const list = page.locator('#tabs');
    await list.evaluate(element => { element.style.maxWidth = '380px'; });
    const bounds = await list.boundingBox(), first = await tab(workspace[0]).boundingBox();
    await page.mouse.move(first.x + 20, first.y + first.height / 2);
    await page.mouse.down();
    await page.mouse.move(bounds.x + bounds.width - 3, bounds.y + bounds.height / 2, { steps: 5 });
    await page.waitForFunction(() => document.querySelector('#tabs').scrollLeft > 200);
    await page.mouse.move(bounds.x + 20, bounds.y + bounds.height + 20);
    await page.mouse.up();
    assert.deepEqual(await order(), [...workspace, 'vlc', 'mpv']);
    assert.equal(await page.locator('.tab-drag-preview, [data-tab-drop], .tab-drag-source').count(), 0);
    if (!qde) {
      const close = tab('mpv').getByRole('button', { name: 'Close mpv' });
      const bounds = await close.boundingBox();
      await page.mouse.move(bounds.x + bounds.width / 2, bounds.y + bounds.height / 2);
      await page.mouse.down();
      await close.evaluate(button => { button.dataset.originalCloseButton = ''; });
      await publish({ active: 'vlc', windows: [windows[0], { ...windows[1], title: 'VLC playing' }] });
      await tab('vlc').getByRole('button', { name: 'Close VLC playing' }).waitFor();
      assert.equal(await close.getAttribute('data-original-close-button'), '');
      // The title update can change the strip width, so release over the same button.
      const updated = await close.boundingBox();
      await page.mouse.move(updated.x + updated.width / 2, updated.y + updated.height / 2);
      await page.mouse.up();
      assert.deepEqual(await nextAction(), { action: 'close', id: 'mpv' });
      assert.equal(await tab('vlc').getAttribute('aria-selected'), 'true');

      await publish({ active: null });
      await page.locator('#binnamon-tabs [aria-selected="true"]').waitFor({ state: 'hidden' });
      const lastWorkspace = tab(workspace.at(-1));
      await lastWorkspace.locator('span').click();
      assert.equal((await nextAction()).action, 'home');
      await lastWorkspace.locator('button').click();
      assert.deepEqual(await nextAction(), { action: 'activate', id: 'vlc' });
      assert.deepEqual(await order(), [...workspace.slice(0, -1), 'vlc', 'mpv']);

      await publish({ active: null, request: { serial: 1, command: 'close-tab' } });
      await tab(workspace.at(-2)).waitFor({ state: 'hidden' });
      assert.deepEqual(await order(), [...workspace.slice(0, -2), 'vlc', 'mpv']);
      await waitForJSON(layoutFile, layout => layout.requestSerial === 1);
    }
    const files = page.locator('#navigation-area');
    const workspaceLayout = page.locator('#workspace');
    await publish({ active: 'vlc', tabKeys: [6, 7].map(serial => ({ serial, combo: 'ctrl/shift/left' })) });
    await waitForJSON(layoutFile, layout => layout.tabKeySerial === 7);
    await files.waitFor({ state: 'hidden' });
    async function forwardKey(serial, combo) {
      await publish({ active: 'vlc', tabKeys: [{ serial, combo }] });
      await waitForJSON(layoutFile, layout => layout.tabKeySerial === serial);
      assert.equal(await tab('vlc').getAttribute('aria-selected'), 'true');
    }
    await forwardKey(8, 'alt/shift/right');
    assert.equal(await files.isHidden(), true);
    await forwardKey(9, 'ctrl/f');
    await files.waitFor();
    assert.equal(await workspaceLayout.getAttribute('data-expanded'), '');
    const width = (await files.boundingBox()).width;
    await forwardKey(10, 'alt/shift/right');
    assert.equal((await files.boundingBox()).width, width + 24);
    await forwardKey(11, 'alt/shift/left');
    assert.equal((await files.boundingBox()).width, width);
    await forwardKey(12, 'ctrl/shift/e');
    assert.equal(await workspaceLayout.getAttribute('data-expanded'), 'files');
    await forwardKey(13, 'ctrl/shift/e');
    await files.waitFor({ state: 'hidden' });
    console.log(`✓ ${qde ? 'QDE shared' : 'Binnamon workspace and native'} tabs, drag, and layout shortcuts`);
  } finally {
    if (app) await app.close();
    await fs.rm(temp, { recursive: true, force: true });
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
