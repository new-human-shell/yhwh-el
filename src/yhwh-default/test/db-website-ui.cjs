const { mkdtemp, writeFile, rm } = require('node:fs/promises');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const assert = require('node:assert/strict');
const { root: repo } = require('../../lib/paths.cjs');
const electronExecutable = require('../../lib/electron.cjs');
const { build } = require('esbuild');
const { _electron } = require('playwright');
const fixture =
  '<!DOCTYPE html><title>Test</title><main><h1 id="title">Before <em>inside</em></h1><p><a id="internal" href="/foo">Next</a> <a id="external" href="https://example.com/">Outside</a></p><input id="tagline" value="Old tagline" style="position:fixed; left:80px; top:200px;"></main>';
const server = http.createServer((req, res) => {
  res.setHeader('Content-type', 'text/html');
  res.setHeader('X-YHWH-Site-Path', req.url === '/foo' ? 'site/foo.html' : 'site/index.html');
  res.end(req.url === '/foo' ? '<h1 id="title">Next page</h1>' : fixture);
});
function listen(server) {
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => resolve('http://127.0.0.1:' + server.address().port));
  });
}

async function main() {
  let app;
  const tmp = await mkdtemp('/tmp/yhwh-db-website-');
  let outsideRequests = 0;
  const outsideServer = () =>
    http.createServer((_request, response) => {
      outsideRequests++;
      response.end('another local service');
    });
  const peer = outsideServer();
  const unrelated = outsideServer();
  try {
    const [origin, peerOrigin, unrelatedOrigin] = await Promise.all([server, peer, unrelated].map(listen));
    const module = path.join(repo, 'src/yhwh-default/src/db-website.js');
    const guest = path.join(repo, 'src/yhwh-default/app/db-website.cjs');
    const csp = fs
      .readFileSync(path.join(repo, 'etc/default/index.html'), 'utf8')
      .match(/<meta http-equiv="Content-Security-Policy"[^>]*>/)[0];
    await writeFile(
      path.join(tmp, 'index.html'),
      `<!doctype html>${csp}<link rel="stylesheet" href="bundle.css"><style>html,body,main{height:100%;margin:0}</style><main></main><script src="bundle.js"></script>`,
    );
    await writeFile(
      path.join(tmp, 'entry.js'),
      `import { createDbWebsite } from ${JSON.stringify(module)};
    window.saved = [];window.note = false;window.openedURL = null;
    window.cleanup = createDbWebsite(document.querySelector('main'), { url: ${JSON.stringify(origin)}, previewPath: 'site/index.html',
      onSave: change => { saved.push(change); }, onNotes: () => { window.note = true; },
      onExternal: url => { window.openedURL = url; },
    });`,
    );
    await writeFile(
      path.join(tmp, 'main.cjs'),
      `const { app, BrowserWindow } = require('electron'); app.whenReady().then(() => {
    const window = new BrowserWindow({width:1200,height:900,webPreferences:{webviewTag:true,contextIsolation:true,sandbox:true}});
    require(${JSON.stringify(guest)}).installDbWebsiteGuests(window.webContents, value => typeof value === 'string' && [${JSON.stringify(origin)}, ${JSON.stringify(peerOrigin)}].some(origin => value.startsWith(origin + '/')));
    window.loadFile(${JSON.stringify(path.join(tmp, 'index.html'))});
  });`,
    );
    await build({ entryPoints: [path.join(tmp, 'entry.js')], bundle: true, outfile: path.join(tmp, 'bundle.js') });
    app = await _electron.launch({
      executablePath: electronExecutable(),
      args: [path.join(tmp, 'main.cjs')],
    });
    const page = await app.firstWindow();
    await page.getByText('Click an element to edit it', { exact: true }).waitFor();
    const web = page.locator('webview');
    const guestJS = (script) =>
      app.evaluate(({ webContents }, expression) => {
        const guest = webContents.getAllWebContents().find((web) => web.getType() === 'webview');
        return guest.executeJavaScript(expression);
      }, script);
    const clickGuest = async (selector) => {
      const bounds = await guestJS(
        `JSON.stringify(document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect())`,
      );
      const r = JSON.parse(bounds);
      const base = await web.boundingBox();
      await page.mouse.click(base.x + r.x + Math.min(r.width - 1, 12), base.y + r.y + r.height / 2);
    };
    assert.equal(await guestJS('typeof require'), 'undefined');
    assert.equal(await guestJS('fetch("/").then(response => response.ok)'), true);
    for (const other of [peerOrigin, unrelatedOrigin]) {
      assert.equal(
        await guestJS(
          `fetch(${JSON.stringify(other)}, { mode: 'no-cors' }).then(() => 'allowed', () => 'blocked')`,
        ),
        'blocked',
      );
    }
    assert.equal(outsideRequests, 0);
    await clickGuest('#title');
    await page.locator('textarea').fill('After ');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.getByText('Draft saved in EDITING-site.json', { exact: true }).waitFor();
    assert.deepEqual(await page.evaluate(() => saved[0]), {
      page: 'site/index.html',
      selector: '#title',
      kind: 'text',
      field: 'text:0',
      before: 'Before ',
      after: 'After ',
    });
    assert.equal(await guestJS('document.querySelector("#title").innerHTML'), 'After <em>inside</em>');
    await page.locator('select[name=kind]').selectOption('prompt');
    await page.locator('textarea').fill('Give it a warmer voice.');
    await page.getByRole('button', { name: 'Save draft' }).click();
    assert.equal(await page.evaluate(() => saved[1].after), 'Give it a warmer voice.');
    assert.equal(await guestJS('document.querySelector("#title").textContent'), 'After inside');
    const geometry = async (action, dx, dy, count) => {
      const r = JSON.parse(
        await guestJS('JSON.stringify(document.querySelector("#title").getBoundingClientRect())'),
      );
      const base = await web.boundingBox();
      const positions = {
        x: [r.right - 4, r.y + r.height / 2 + 5],
        y: [r.x + r.width / 2 + 4, r.bottom - 3],
        xy: [r.right - 4, r.bottom - 3],
        move: [r.x + 80, r.y + 9],
      };
      const [x, y] = positions[action];
      await page.mouse.move(base.x + x, base.y + y);
      await page.mouse.down();
      await page.mouse.move(base.x + x + dx, base.y + y + dy, { steps: 4 });
      await page.mouse.up();
      await page.waitForFunction((count) => saved.length === count, count, { timeout: 2000 });
      const after = JSON.parse(await page.evaluate((count) => saved[count - 1].after, count));
      for (let attempt = 0; attempt < 30; attempt++) {
        const current = JSON.parse(
          await guestJS('JSON.stringify(document.querySelector("#title").getBoundingClientRect())'),
        );
        if ((after.width && current.width !== after.width) || (after.height && current.height !== after.height)) {
          await new Promise((resolve) => setTimeout(resolve, 30));
          continue;
        }
        return { original: r, after };
      }
      throw new Error('Layout draft was not replayed.');
    };
    const wide = await geometry('x', -100, 0, 3);
    assert.equal(wide.after.width, Math.round(wide.original.width) - 100);
    const tall = await geometry('y', 0, 20, 4);
    assert.equal(tall.after.height, Math.round(tall.original.height) + 20);
    const diagonal = await geometry('xy', -50, 10, 5);
    assert.equal(diagonal.after.width, Math.round(diagonal.original.width) - 50);
    assert.equal(diagonal.after.height, Math.round(diagonal.original.height) + 10);
    await geometry('move', 25, 30, 6);
    assert.equal(JSON.parse(await page.evaluate(() => saved[5].after)).dy, 30);
    await page.getByRole('button', { name: 'Discard resize' }).click();
    await page.waitForFunction(() => saved.length === 7);
    assert.equal(await page.evaluate(() => saved[6].after), await page.evaluate(() => saved[6].before));
    await page.getByRole('button', { name: 'Discard move' }).click();
    await page.waitForFunction(() => saved.length === 8);
    await clickGuest('#tagline');
    await page.locator('textarea').fill('New tagline');
    await page.getByRole('button', { name: 'Save draft' }).click();
    await page.waitForFunction(() => saved.length === 9);
    assert.deepEqual(await page.evaluate(() => saved[8]), {
      page: 'site/index.html', selector: '#tagline', kind: 'text',
      field: 'value', before: 'Old tagline', after: 'New tagline',
    });
    for (let attempt = 0; attempt < 10 && await guestJS('document.querySelector("#tagline").value') !== 'New tagline'; attempt++) {
      await new Promise(resolve => setTimeout(resolve, 30));
    }
    assert.equal(await guestJS('document.querySelector("#tagline").value'), 'New tagline');
    await page.getByRole('button', { name: 'Site notes' }).click();
    assert.equal(await page.evaluate(() => note), true);
    await page.getByRole('button', { name: 'Edit elements' }).click();
    await page.getByText('Browse mode', { exact: true }).waitFor();
    await clickGuest('#external');
    assert.equal(await guestJS('location.origin'), origin);
    await page.getByRole('button', { name: 'Open link in browser' }).click();
    assert.equal(await page.evaluate(() => window.openedURL), 'https://example.com/');
    await clickGuest('#internal');
    await page.waitForFunction(() => document.querySelector('webview').getURL().endsWith('/foo'));
    await page.waitForFunction(() => document.querySelector('[role=status]').textContent === 'Browse mode');
    assert.equal(await guestJS('location.pathname'), '/foo');
    await page.getByRole('button', { name: 'Edit elements' }).click();
    await page.getByText('Click an element to edit it', { exact: true }).waitFor();
    await clickGuest('#title');
    assert.match(await page.locator('.db-website-selector').textContent(), /^site\/foo\.html/);
    console.log(
      'Text replacement, retained markup, prompt, notes, drag, three-way resize, navigation and isolation passed.',
    );
  } finally {
    await app?.close();
    for (const active of [server, peer, unrelated]) active.close();
    await rm(tmp, { recursive: true, force: true });
  }
}
main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
