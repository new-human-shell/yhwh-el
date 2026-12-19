// Exercise the same bundled dialog and main-process service using fixture IPC.
// Run with node src/yhwh-default/test/clouds-ui.cjs and Playwright Chromium.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { chromium } = require('playwright');
const { build } = require('esbuild');
const { createClouds } = require('../app/clouds.cjs');

async function main() {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-el-cloud-ui-'));
  const tools = path.join(home, 'sync-helper');
  let browser, clouds;
  try {
    await fs.writeFile(tools, `#!/usr/bin/env node
process.stdin.resume();
process.stdin.on('end',()=>{
  console.log(JSON.stringify({state:'synced',message:'Up to date'}));
  setInterval(()=>{},1000);
});\n`, { mode: 0o700 });
    const fetch = async (url, options) => {
      if (options.method === 'GET') return new Response('<!-- remote -->\n# Preview <input>\n');
      if (options.headers.authorization !== 'Basic ' + Buffer.from('Abe:test').toString('base64'))
        return new Response('', { status: 401 });
      const dir = url.endsWith('/dav/');
      return new Response(`<multistatus xmlns="DAV:"><response><href>${dir ? '/dav/Notes/' : '/dav/Notes/readme.md'}</href>
        <propstat><prop><resourcetype>${dir ? '<collection/>' : ''}</resourcetype><getcontentlength>12</getcontentlength></prop>
        <status>HTTP/1.1 200 OK</status></propstat></response></multistatus>`, { status: 207 });
    };
    clouds = createClouds(path.join(home, 'profile'), { isEncryptionAvailable: () => false }, {
      fetch, home, horeb: path.join(home, 'mount'), executable: tools,
    });
    await build({ entryPoints: [path.join(__dirname, '../src/clouds.js')], outfile: path.join(home, 'clouds.js'),
      format: 'iife', globalName: 'ui', bundle: true });
    browser = await chromium.launch({ executablePath: process.env.YHWH_CHROMIUM });
    const page = await browser.newPage({ viewport: { width: 1000, height: 740 } });
    page.setDefaultTimeout(6000);
    const errors = [];
    page.on('pageerror', e => errors.push(e));
    let opened, website;
    await page.exposeFunction('request', clouds.call);
    await page.exposeFunction('openWebsite', url => { website = url; });
    await page.exposeFunction('openLocal', local => { opened = local; });
    await page.exposeFunction('pick', () => path.join(home, 'picked'));
    await fs.mkdir(path.join(home, 'picked'));
    await page.setContent('<body class="theme-dark"><button id="open">Cloud</button><dialog id="dialog"></dialog></body>');
    await page.addStyleTag({ path: path.join(__dirname, '../../../etc/default/style.css') });
    await page.addStyleTag({ path: path.join(home, 'clouds.css') });
    await page.addScriptTag({ path: path.join(home, 'clouds.js') });
    await page.evaluate(() => {
      const modal = (title, body) => {
        const dialog = document.querySelector('dialog');
        // Reproduce opening the command from the palette's shared dialog.
        dialog.showModal();
        dialog.close();
        dialog.innerHTML = '<header class="dialog-header"><h2>' + title + '</h2></header><div class="dialog-body">' + body + '</div>';
        dialog.showModal();
        return dialog;
      };
      const escape = value => {
        const span = document.createElement('span');
        span.textContent = value;
        return span.innerHTML;
      };
      document.querySelector('#open').onclick = () => ui.showClouds({
        modal, escape, request, openLocal, openWebsite, pick, humanSize: n => n + ' bytes',
      });
    });
    const click = name => page.getByRole('button', { name, exact: typeof name === 'string' }).first().click();
    const login = async host => {
      await page.getByLabel('Server or WebDAV folder').fill(host);
      await page.getByLabel('Username').fill('Abe');
      await page.getByLabel('Password').fill('test');
      await click('Connect');
    };
    await click('Cloud');
    assert.equal(await page.getByLabel('Server or WebDAV folder').inputValue(), 'https://yhwhs.cloud');
    await page.getByLabel('Server or WebDAV folder').fill('notes.example');
    await page.getByLabel('Username').fill('Abe');
    await page.getByLabel('Password').fill('wrong');
    await click('Connect');
    await page.getByRole('alert').getByText(/Sign in again/).waitFor();
    await login('notes.example');
    await click('Notes');
    await click(/readme.md/);
    await page.getByText(/Preview <input>/).waitFor();
    assert.equal(await page.locator('input').count(), 0);
    await click('‹ Back');
    await click('Sync this folder');
    await page.getByText(/Horeb/).waitFor();
    await click('Choose folder…');
    await click('Start sync');
    await page.getByText('Up to date').waitFor();
    await click('Pause');
    await page.getByText('Paused').waitFor();
    await click('Resume');
    await click('Add a cloud');
    await login('other.example');
    await click('‹ Clouds');
    await page.locator('.cloud-entry').nth(1).waitFor();
    await click('Website');
    assert.equal(website, 'https://notes.example/.dashboard/');
    if (process.env.YHWH_TEST_SCREENSHOT) await page.screenshot({ path: process.env.YHWH_TEST_SCREENSHOT });
    await click(/picked/);
    await page.locator('dialog').waitFor({ state: 'hidden' });
    assert.equal(opened, path.join(home, 'picked'));
    await click('Cloud');
    await click('Forget');
    await click('Forget cloud');
    await page.getByRole('button', { name: /other.example/ }).waitFor();
    assert.equal(await page.locator('.cloud-entry').count(), 1);
    assert.deepEqual(errors, []);
    console.log('WebDAV login, preview, local folder picker, pause/resume, two clouds and forget passed.');
  } finally {
    await browser?.close();
    clouds?.close();
    await fs.rm(home, { recursive: true, force: true, maxRetries: 3 });
  }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
