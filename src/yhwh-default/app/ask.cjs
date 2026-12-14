const { execFile } = require('node:child_process');
const { isUtf8 } = require('node:buffer');
const { createHash, randomUUID } = require('node:crypto');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const agent = require('./ask-agent.cjs');
const { proposal: format, editedProposal, approvedStatements, addProposal } = require('./ask-format.cjs');

const git = promisify(execFile);
const sha = text => createHash('sha256').update(text).digest('hex');
const rejectedKey = (target, sentence) => JSON.stringify([target, sentence]);
const host = os.hostname();

function missing(error) {
  if (error.code !== 'ENOENT') throw error;
  return null;
}

async function workspace(start) {
  let nearest;
  for (let dir = await fs.realpath(start); ; dir = path.dirname(dir)) {
    if (await fs.stat(path.join(dir, '.git')).catch(missing)) {
      nearest ??= dir;
      if (await fs.stat(path.join(dir, 'bin', 'ask')).catch(missing) &&
          (await fs.stat(path.join(dir, 'src')).catch(missing))?.isDirectory()) return dir;
    }
    if (dir === path.dirname(dir)) return nearest;
  }
}

async function directories(dir) {
  const entries = await fs.readdir(dir, { withFileTypes: true }).catch(missing) ?? [];
  return entries.filter(entry => entry.isDirectory() && !entry.name.startsWith('.')).map(entry => entry.name).sort();
}

async function inventoryAt(root) {
  const source = path.join(root, 'src');
  const orgs = (await directories(source)).filter(name => name !== 'yhwhs-sacred-landfill');
  const groups = await Promise.all(orgs.map(async org => {
    const candidates = await directories(path.join(source, org));
    const repos = await Promise.all(candidates.map(async repo =>
      await fs.stat(path.join(source, org, repo, '.git')).catch(missing) ? org + '/' + repo : null));
    return { org, repos: repos.filter(Boolean) };
  }));
  const populated = groups.filter(group => group.repos.length);
  return { orgs: populated.map(group => group.org), repos: populated.flatMap(group => group.repos) };
}

async function resolveFilename(filename) {
  const existing = await fs.realpath(filename).catch(missing);
  if (existing) return existing;
  if (await fs.lstat(filename).catch(missing)) throw new Error(`Choose a filename with a reachable destination: ${filename}`);
  return path.join(await resolveFilename(path.dirname(filename)), path.basename(filename));
}

async function atomicWrite(filename, text, previous) {
  const parent = path.dirname(filename);
  await fs.mkdir(parent, { recursive: true });
  const staging = await fs.mkdtemp(path.join(parent, '.yhwh-ask-'));
  try {
    const draft = path.join(staging, 'draft');
    await fs.writeFile(draft, text, { mode: 0o600 });
    if (previous?.info) await fs.chmod(draft, previous.info.mode & 0o777);
    if (!previous) await fs.rename(draft, filename);
    else if (!previous.info) await fs.link(draft, filename);
    else {
      const latest = await readOutput(filename);
      if (!latest.info || latest.info.ino !== previous.info.ino || latest.info.dev !== previous.info.dev ||
          latest.info.ctimeMs !== previous.info.ctimeMs || latest.source !== previous.source) {
        throw new Error('The output changed on disk. Review the proposal again.');
      }
      await fs.rename(draft, filename);
    }
  } finally {
    await fs.rm(staging, { recursive: true, force: true });
  }
}

async function readOutput(filename) {
  const info = await fs.lstat(filename).catch(missing);
  if (!info) return { info, source: '' };
  if (!info.isFile()) throw new Error('Choose a regular text file for the output.');
  const bytes = await fs.readFile(filename);
  if (!isUtf8(bytes) || bytes.includes(0)) throw new Error('Choose a UTF-8 text file for the output.');
  return { info, source: bytes.toString('utf8') };
}

function processExists(pid) {
  try { process.kill(pid, 0); return true; }
  catch (error) {
    if (error.code === 'ESRCH') return false;
    if (error.code === 'EPERM') return true;
    throw error;
  }
}

async function releaseLock(lock, owner) {
  // A new session can rename its prepared lock here as soon as the directory is empty.
  const removed = await fs.unlink(path.join(lock, owner)).then(() => true).catch(missing);
  if (removed) await fs.rmdir(lock).catch(error => {
    if (!['ENOENT', 'ENOTEMPTY'].includes(error.code)) throw error;
  });
}

async function withLock(file, operation) {
  const directory = path.dirname(file);
  await fs.mkdir(directory, { recursive: true, mode: 0o700 });
  const lock = file + '.lock';
  const staging = await fs.mkdtemp(path.join(directory, 'lock-'));
  const owner = randomUUID();
  let held = false;
  try {
    await fs.writeFile(path.join(staging, owner), JSON.stringify({ pid: process.pid, host }));
    for (let attempt = 0; attempt < 3 && !held; attempt++) {
      try {
        await fs.rename(staging, lock);
        held = true;
      } catch (error) {
        if (!['EEXIST', 'ENOTEMPTY'].includes(error.code)) throw error;
        const [other] = await fs.readdir(lock).catch(missing) ?? [];
        if (!other) continue;
        const stamp = await fs.readFile(path.join(lock, other), 'utf8').catch(missing);
        if (!stamp) continue;
        const record = JSON.parse(stamp);
        if (record.host !== host || processExists(record.pid)) break;
        await releaseLock(lock, other);
      }
    }
    if (!held) throw new Error('Another Ask session is working on this file. Try again in a moment.');
    return await operation();
  } finally {
    if (held) await releaseLock(lock, owner);
    else await fs.rm(staging, { recursive: true, force: true });
  }
}

async function createAsk({ cwd = process.cwd(), output, generate = agent.generate, fallback } = {}) {
  if (typeof cwd !== 'string' || (output !== undefined && typeof output !== 'string')) throw new Error('Choose a workspace and an output filename.');
  const root = await workspace(cwd) ?? (fallback && await workspace(fallback));
  if (!root) throw new Error('Open a Git workspace to use Ask.');
  const filename = await resolveFilename(path.resolve(root, output || process.env.ASK_OUTPUT || 'HUMANS.md'));
  const { stdout } = await git('git', ['-C', root, 'rev-parse', '--absolute-git-dir']);
  const stateFile = path.join(stdout.trim(), 'yhwh-ask', sha(filename) + '.json');
  const inventory = await inventoryAt(root);

  async function state() {
    const saved = await fs.readFile(stateFile, 'utf8').catch(missing);
    return saved ? JSON.parse(saved) : { pending: [], rejected: [] };
  }
  const save = value => atomicWrite(stateFile, JSON.stringify(value, null, 2) + '\n');
  const result = value => ({ root, output: filename, proposal: value.pending[0] ?? null, remaining: value.pending.length });

  async function next() {
    const cached = await state();
    if (cached.pending.length) return result(cached);
    return withLock(stateFile, async () => {
      const current = await state();
      if (current.pending.length) return result(current);
      const { source } = await readOutput(filename);
      const accepted = approvedStatements(source, inventory);
      const rejected = new Set(current.rejected.map(item => rejectedKey(item.path, item.statement)));
      const batch = await generate({ root, output: filename, inventory, rejected: current.rejected });
      if (!Array.isArray(batch?.proposals)) throw new Error('Expected an agent response with a list of proposals.');
      let invalid;
      for (const candidate of batch.proposals.slice(0, 10)) {
        try {
          const draft = format(candidate, inventory);
          const statements = draft.statements.filter(line =>
            !accepted.get(draft.path)?.has(line) && !rejected.has(rejectedKey(draft.path, line)));
          if (!statements.length) continue;
          current.pending.push({ id: randomUUID(), ...format({ path: draft.path, statements }, inventory) });
          for (const line of statements) rejected.add(rejectedKey(draft.path, line));
        } catch (error) { invalid ??= error; }
      }
      if (!current.pending.length && invalid) throw invalid;
      if (current.pending.length) await save(current);
      return result(current);
    });
  }

  async function review(id, action, editedText) {
    if (!['accept', 'reject', 'edit'].includes(action)) throw new Error('Choose Accept, Reject, or Edit.');
    return withLock(stateFile, async () => {
      const current = await state();
      const pending = current.pending[0];
      if (!pending || pending.id !== id) throw new Error('That proposal has already moved on. Reload Ask to see the current one.');
      const addition = action === 'edit' ? editedProposal(editedText, inventory) : pending;
      if (action !== 'reject') {
        const previous = await readOutput(filename);
        const updated = addProposal(previous.source, addition, inventory);
        if (updated !== previous.source) await atomicWrite(filename, updated, previous);
      }
      for (const statement of pending.statements) {
        if (action === 'reject' || addition.path !== pending.path || !addition.statements.includes(statement)) {
          current.rejected.push({ path: pending.path, statement });
        }
      }
      current.pending.shift();
      await save(current);
      return result(current);
    });
  }

  return { peek: async () => result(await state()), next, review };
}

module.exports = { createAsk };
