const { spawn } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const paths = require('../../lib/paths.cjs');

const schema = {
  type: 'object', required: ['proposals'], additionalProperties: false,
  properties: {
    proposals: {
      type: 'array',
      items: {
        type: 'object', required: ['path', 'statements'], additionalProperties: false,
        properties: { path: { type: 'string' }, statements: { type: 'array', items: { type: 'string' } } },
      },
    },
  },
};

async function generate({ root, output, inventory, rejected }) {
  const instructions = await fs.readFile(paths.etc('workflow', 'ask.txt'), 'utf8');
  const input = instructions + '\n' + JSON.stringify({
    workspace: root,
    destination: output,
    organizations: inventory.orgs,
    projects: inventory.repos,
    rejected: rejected.slice(-100),
  }, null, 2);
  const temporary = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-ask-'));
  try {
    const schemaFile = path.join(temporary, 'schema.json');
    const resultFile = path.join(temporary, 'response.json');
    await fs.writeFile(schemaFile, JSON.stringify(schema));
    await runCodex(root, input, schemaFile, resultFile);
    try { return JSON.parse(await fs.readFile(resultFile, 'utf8')); }
    catch { throw new Error('Codex did not return a readable proposal list. Try generating again.'); }
  } finally {
    await fs.rm(temporary, { recursive: true, force: true });
  }
}

function runCodex(root, input, schemaFile, resultFile) {
  const executable = process.env.ASK_CODEX || process.env.YHWH_CODEX || 'codex';
  const args = ['--ask-for-approval', 'never', 'exec', '--sandbox', 'read-only', '--ephemeral', '--color', 'never',
    '--output-schema', schemaFile, '--output-last-message', resultFile, '-'];
  const env = { ...process.env };
  delete env.ELECTRON_RUN_AS_NODE;
  delete env.GIT_DIR;
  delete env.GIT_WORK_TREE;
  return new Promise((resolve, reject) => {
    const child = spawn(executable, args, { cwd: root, env, stdio: ['pipe', 'ignore', 'pipe'] });
    let stderr = '';
    let timedOut = false;
    const timeout = setTimeout(() => { timedOut = true; child.kill('SIGKILL'); }, 5 * 60_000);
    child.stderr.setEncoding('utf8').on('data', chunk => { stderr = (stderr + chunk).slice(-4000); });
    child.once('error', error => {
      clearTimeout(timeout);
      reject(new Error(`Could not launch Codex: ${error.message}`));
    });
    child.once('close', (code, signal) => {
      clearTimeout(timeout);
      if (timedOut) reject(new Error('Codex timed out while drafting proposals. Try generating again.'));
      else if (code === 0) resolve();
      else reject(new Error(`Codex could not draft proposals: ${stderr.trim().split('\n').at(-1) || signal || code}`));
    });
    child.stdin.on('error', () => {});
    child.stdin.end(input);
  });
}

module.exports = { generate };
