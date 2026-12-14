const fixturePassword = 'fixture password';

async function submitExodusPassword(page) {
  const password = page.locator('#exodus-password');
  await password.fill(fixturePassword);
  await password.press('Enter');
  await password.waitFor({ state: 'hidden' });
}

if (process.type === 'browser') {
  const { ipcMain } = require('electron');
  const handle = ipcMain.handle.bind(ipcMain);
  const requests = globalThis.exodusRequests = [];
  globalThis.exodusTerminalStarts = 0;
  let owner;
  ipcMain.handle = (channel, callback) => {
    if (channel === 'bootstrap') {
      return handle(channel, async (...args) => ({ ...await callback(...args), exodusSudo: true }));
    }
    if (channel === 'terminal:open') {
      return handle(channel, (...args) => {
        globalThis.exodusTerminalStarts++;
        return callback(...args);
      });
    }
    if (channel === 'shell:exodus') {
      return handle(channel, (_event, id, action, password) => {
        requests.push({ id, action });
        if (action === 'authenticate') {
          if (password !== fixturePassword) return { state: 'denied', message: 'Incorrect password.' };
          owner = id;
        } else if (action === 'revoke' && id === owner) {
          owner = undefined;
        }
        return { state: id === owner ? 'ready' : 'idle' };
      });
    }
    return handle(channel, callback);
  };
  require('../app/main.cjs');
}

module.exports = { fixturePassword, submitExodusPassword };
