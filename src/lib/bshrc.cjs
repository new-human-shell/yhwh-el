const os = require('node:os');
const path = require('node:path');
const { readShellFile } = require('./shell-file.cjs');
const managed = require('./managed-rc.cjs');
const { prefixRows } = require('./prefixes.cjs');

async function installUserRc({ home = os.homedir(), prefix, env = process.env }) {
  const environment = { ...env, HOME: home };
  const legacy = await prefixRows(environment);
  const options = { home, prefix: env.PREFIX && path.isAbsolute(env.PREFIX) ? env.PREFIX : prefix,
    cwd: home, env: environment, prefixRows: legacy.rows };
  const current = await managed.load(options);
  if (!current.managed || current.link !== current.alias || !current.aliasInfo) {
    await managed.write({ ...options, expected: current.version, settings: { ...current.settings, prefix: current.prefix } });
  }
  return current.filename;
}

async function userRcStatus(home = os.homedir()) {
  const { filename } = managed.locations(home);
  const source = await readShellFile(filename);
  return { filename, exists: source !== null, installed: source?.startsWith(`${managed.header}\n`) ?? false };
}

module.exports = { installUserRc, userRcStatus };
