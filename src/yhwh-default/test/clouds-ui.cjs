const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { _electron: electron } = require('playwright');

(async () => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-clouds-ui-'));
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
      args:[path.resolve(__dirname,'..'),'--disable-gpu','--cwd',home]});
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
    console.log('El cloud shortcuts and local navigation passed');
  } finally {
    await app?.close();
    await fs.rm(home, {recursive:true,force:true});
  }
})().catch(error => { console.error(error); process.exitCode = 1; });
