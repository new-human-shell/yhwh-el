const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

(async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-clouds-ui-'));
  const remote = await require('./cloud-server.cjs').cloudServer();
  let app;
  try {
    const folder = path.join(home, 'Notes');
    const config = path.join(home,'.config/yhwh-cloud');
    await fs.mkdir(folder);
    await fs.mkdir(config, {recursive:true});
    await fs.writeFile(path.join(folder,'First.md'), '# First\n');
    await fs.writeFile(path.join(config,'boxes'),'id\t' + folder + '\n');
    await fs.writeFile(path.join(config,'clouds'),'id\thttps://example.org/dav/first/\treader\n');
    const env = { ...process.env, HOME:home, HISTFILE:'/dev/null', XDG_RUNTIME_DIR:home,
      YHWH_INTERFACE:'default', YHWH_CONFIG_HOME:path.join(home,'config'),
      YHWH_SYSTEM_CONFIG:path.join(home,'system'), YHWH_DATA_DIR:path.join(home,'data'),
      YHWH_NODE:process.execPath, YHWH_SHELL:'bash', YHWH_NO_SHELL_RC:'1', YHWH_TAB_ANCHOR:'',
      YHWH_ED_ROOT:home, yhwh_terminal:'false' };
    for (const key of ['PREFIX','PREFIXES','ELECTRON_RUN_AS_NODE','YHWH_BINNAMON_BRIDGE_DIR','YHWH_NATIVE_TERMINAL_DIR','YHWH_USER_PREFIX']) delete env[key];
    app = await electron.launch({executablePath:require('../../lib/electron.cjs')(),env,
      args:[path.resolve(__dirname,'..'),'--disable-gpu','--password-store=basic','--cwd',home], timeout:90000});
    const page = await app.firstWindow();
    page.setDefaultTimeout(30000);
    const button = name => page.getByRole('button',{name,exact:true});
    await button('Connect to a cloud').click();
    await page.getByLabel('WebDAV address').fill('other.example.org/dav/second');
    await button('Add cloud').click();
    await page.getByText('other.example.org/dav/second/').waitFor();
    assert.equal(await button('Browse WebDAV').count(), 2);
    await button('Local files').click();
    await page.locator('#file-list').getByText('First.md').waitFor();
    await button('Connect to a cloud').click();
    await button('Forget shortcut').click();
    await page.getByText('other.example.org/dav/second/').waitFor({state:'hidden'});
    assert.equal(await button('Browse WebDAV').count(),1);
    const local = path.join(home, 'My synced files');
    await fs.mkdir(local);
    await fs.writeFile(path.join(local, 'Existing.dat'), Buffer.from([255, 0, 3]));
    await app.evaluate(({dialog}, directory) => {
      dialog.showOpenDialog = async () => ({ canceled:false, filePaths:[directory] });
    }, local);
    remote.files.set('Remote note.txt', Buffer.from('From WebDAV'));
    remote.files.set('Media/cover.png', await fs.readFile(path.join(__dirname, '../../../share/yhwh/assets/icon.png')));
    remote.files.set('Media/clip.webm', await fs.readFile(path.join(__dirname, '../../test/fixtures/preview.webm')));
    remote.files.set('Media/document.pdf', require('../../test/viewer-fixtures.cjs')()['preview.pdf']);

    // Start at the server root, then choose the collection to keep offline.
    await page.getByLabel('WebDAV address').fill(new URL(remote.url).origin);
    await button('Add cloud').click();
    const cloud = page.locator('.clouds');
    const server = cloud.locator('article').filter({ hasText:new URL(remote.url).host });
    await server.getByText('Browse WebDAV').click();
    await cloud.getByLabel('Username').fill('editor');
    await cloud.getByLabel('Password').fill('wrong');
    await button('Sign in').click();
    await cloud.getByRole('alert').getByText(/username and password/).waitFor();
    assert.equal(await cloud.getByLabel('Password').inputValue(), '');
    await cloud.getByLabel('Password').fill('testinglocal');
    await button('Sign in').click();
    await button('main').click();
    await button('Remote note.txt').click();
    await cloud.locator('pre').getByText('From WebDAV').waitFor();
    await button('← Back to folder').click();
    await button('Media').click();
    for (const [name, selector] of [
      ['cover.png', '.image-stage img'],
      ['document.pdf', '.viewer-pdf canvas'],
      ['clip.webm', '.viewer-video video'],
    ]) {
      await button(name).click();
      await cloud.locator(selector).first().waitFor();
      await button('← Back to folder').click();
    }
    await button('Up one folder').click();
    await button('Choose local folder').click();
    await cloud.getByText(local, {exact:true}).waitFor();
    assert.deepEqual(await fs.readdir(local), ['Existing.dat']);
    await button('Start sync').click();
    const pair = cloud.locator('article').filter({hasText:local});
    await pair.getByText(/Up to date/).waitFor();
    assert.deepEqual(remote.files.get('Existing.dat'), Buffer.from([255, 0, 3]));
    assert.deepEqual(await fs.readFile(path.join(local, 'Media/clip.webm')), remote.files.get('Media/clip.webm'));
    await pair.getByText('Browse WebDAV').click();
    await button('Remote note.txt').waitFor();
    await button('← All clouds').click();
    await pair.getByText('Local files').click();
    await page.locator('#file-list').getByText('Remote note.txt').click();
    await page.waitForFunction(() => window.YHWH.active().editor);
    await page.evaluate(async () => {
      const editor = window.YHWH.active().editor;
      editor.dispatch({changes:{from:0, to:editor.state.doc.length, insert:'Edited locally'}});
      await window.YHWH.run('save');
    });
    assert.equal(await fs.readFile(path.join(local, 'Remote note.txt'), 'utf8'), 'Edited locally');
    remote.files.set('Media/another.bin', Buffer.from([22, 0, 99]));
    const deadline = Date.now() + 30000;
    while (Date.now() < deadline) {
      if (remote.files.get('Remote note.txt')?.toString() === 'Edited locally' &&
          await fs.access(path.join(local, 'Media/another.bin')).then(() => true, () => false)) break;
      await new Promise(resolve => setTimeout(resolve, 150));
    }
    assert.equal(remote.files.get('Remote note.txt')?.toString(), 'Edited locally');
    assert.deepEqual(await fs.readFile(path.join(local, 'Media/another.bin')), remote.files.get('Media/another.bin'));
    await button('Connect to a cloud').click();
    await pair.getByText('Disconnect').click();
    await button('Stop sync').click();
    await page.getByLabel('WebDAV address').waitFor();
    assert.equal(await pair.count(), 0);
    assert.equal(await fs.readFile(path.join(local, 'Remote note.txt'), 'utf8'), 'Edited locally');
    assert.equal(remote.files.get('Remote note.txt')?.toString(), 'Edited locally');
    console.log('El WebDAV login, previews, local editing, background sync and disconnect passed');
  } finally {
    remote.close();
    await app?.close();
    await fs.rm(home, {recursive:true,force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
