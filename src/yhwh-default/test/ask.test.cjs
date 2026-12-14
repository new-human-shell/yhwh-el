const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { createAsk } = require('../app/ask.cjs');

async function workspace(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh ask '));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  const repo = path.join(root, 'src', 'new-human-school', 'the-alphabet');
  const archive = path.join(root, 'src', 'yhwhs-sacred-landfill', 'the-alphabet');
  await Promise.all([repo, archive, path.join(root, 'bin')].map(dir => fs.mkdir(dir, { recursive: true })));
  for (const dir of [root, repo, archive]) execFileSync('git', ['init', '-q', dir]);
  await fs.writeFile(path.join(root, 'bin', 'ask'), '#!/bin/sh\n', { mode: 0o755 });
  return { root, repo };
}

test('Ask shares a cached batch across sessions and applies only approved text', async t => {
  const { root, repo } = await workspace(t);
  const output = path.join(root, 'HUMANS.md');
  const existing = '# Human decisions\n\nnew-human-school:\n\n    Keep the lessons accessible.\n';
  await fs.writeFile(output, existing);
  let generations = 0;
  const generate = async context => {
    generations++;
    assert.equal(context.root, root);
    assert.equal(context.output, output);
    return { proposals: [
      { path: 'root', statements: ['Keep the enterprise source readable.'] },
      { path: 'new-human-school', statements: ['Give each lesson a video.'] },
      { path: 'the-alphabet', statements: ['Give each letter a recording.', 'Put the exercises on a separate page.'] },
    ] };
  };
  const ask = await createAsk({ cwd: repo, output, generate });
  assert.equal((await ask.peek()).proposal, null);
  assert.equal(generations, 0);
  const first = await ask.next();
  assert.equal(generations, 1);
  assert.equal(first.root, root);
  assert.equal(first.output, output);
  assert.equal(first.proposal.path, 'root');
  assert.match(first.proposal.text, /^root:\n\s+Keep the enterprise source readable\./);
  assert.equal(await fs.readFile(output, 'utf8'), existing);

  const reopened = await createAsk({ cwd: root, output, generate });
  assert.equal((await reopened.next()).proposal.id, first.proposal.id);
  const second = await reopened.review(first.proposal.id, 'accept');
  assert.equal(second.proposal.path, 'new-human-school');
  await assert.rejects(ask.review(first.proposal.id, 'reject'));
  const third = await ask.review(second.proposal.id, 'reject');
  assert.equal(third.proposal.path, 'new-human-school/the-alphabet');
  assert.match(third.proposal.text, /^new-human-school:\n\n?[ \t]+the-alphabet:\n\n?[ \t]+Give each letter a recording\./);

  const edited = 'the-alphabet:\n    Give readers a recording of each letter.';
  assert.equal((await reopened.review(third.proposal.id, 'edit', edited)).proposal, null);
  assert.equal((await ask.peek()).proposal, null);
  assert.equal(generations, 1);
  const saved = await fs.readFile(output, 'utf8');
  assert.ok(saved.startsWith('# Human decisions\n'));
  assert.match(saved, /Keep the lessons accessible\./);
  assert.match(saved, /Keep the enterprise source readable\./);
  assert.match(saved, /Give readers a recording of each letter\./);
  assert.equal(saved.match(/^new-human-school:$/gm).length, 1);
  assert.doesNotMatch(saved, /Give each lesson a video|Give each letter a recording|separate page/);
  assert.equal(execFileSync('git', ['-C', root, 'diff', '--cached', '--name-only'], { encoding: 'utf8' }), '');
});

test('Ask skips authored and rejected sentences when refilling the same output', async t => {
  const oldOutput = process.env.ASK_OUTPUT;
  delete process.env.ASK_OUTPUT;
  t.after(() => { if (oldOutput !== undefined) process.env.ASK_OUTPUT = oldOutput; });
  const { root } = await workspace(t);
  const output = path.join(root, 'project notes.md');
  await fs.writeFile(output, 'new-human-school:\n    the-alphabet:\n        Preserve the character names.\n');
  const rejected = 'Make every exercise timed.';
  const fresh = 'Let learners repeat an exercise.';
  let calls = 0;
  const generate = async () => ({ proposals: ++calls === 1 ? [
    { path: 'the-alphabet', statements: [rejected] },
  ] : [
    { path: 'new-human-school/the-alphabet', statements: ['Preserve the character names.', rejected, fresh] },
  ] });
  const first = await createAsk({ cwd: root, output: 'project notes.md', generate });
  const { proposal } = await first.next();
  assert.equal((await first.review(proposal.id, 'reject')).proposal, null);
  const second = await createAsk({ cwd: root, output, generate });
  const next = (await second.next()).proposal;
  assert.deepEqual(next.statements, [fresh]);
  await second.review(next.id, 'accept');
  const saved = await fs.readFile(output, 'utf8');
  assert.equal(saved.match(/^[ \t]+the-alphabet:$/gm).length, 1);
  assert.match(saved, /Preserve the character names\.[\s]+Let learners repeat an exercise\./);
  assert.equal(calls, 2);

  const defaultQueue = await createAsk({ cwd: root, generate: async () => ({ proposals: [
    { path: 'the-alphabet', statements: [rejected] },
  ] }) });
  assert.deepEqual((await defaultQueue.next()).proposal.statements, [rejected]);
  const defaultOutput = path.join(root, 'HUMANS.md');
  assert.equal((await defaultQueue.peek()).output, defaultOutput);
  await assert.rejects(fs.access(defaultOutput), { code: 'ENOENT' });
});

test('Ask preserves the current proposal when an edit is invalid', async t => {
  const { root } = await workspace(t);
  const output = path.join(root, 'HUMANS.md');
  const ask = await createAsk({ cwd: root, output, generate: async () => ({ proposals: [
    { path: 'root', statements: ['Keep repairs within reach.'] },
  ] }) });
  const { proposal } = await ask.next();
  const unicode = '𐤀'.repeat(155) + '.';
  await assert.rejects(ask.review(proposal.id, 'edit', `root:\n    ${unicode}a`));
  await assert.rejects(ask.review(proposal.id, 'edit', 'root:\nMissing indentation.'));
  await assert.rejects(fs.access(output), { code: 'ENOENT' });
  assert.equal((await ask.peek()).proposal.id, proposal.id);
  await ask.review(proposal.id, 'edit', `root:\n    ${unicode}`);
  const saved = await fs.readFile(output, 'utf8');
  const line = saved.split('\n').find(line => line.includes(unicode));
  assert.equal(Array.from(line).length, 160);
  assert.equal((await ask.peek()).proposal, null);
});

test('Ask can retry generation and a write after transient failures', async t => {
  const { root } = await workspace(t);
  const output = path.join(root, 'HUMANS.md');
  let attempts = 0;
  const ask = await createAsk({ cwd: root, output, generate: async () => {
    if (++attempts === 1) throw new Error('Agent unavailable');
    return { proposals: [{ path: 'root', statements: ['Keep everything needed to rebuild close at hand.'] }] };
  } });
  await assert.rejects(ask.next(), /Agent unavailable/);
  await assert.rejects(fs.access(output), { code: 'ENOENT' });
  const { proposal } = await ask.next();
  await fs.mkdir(output);
  await assert.rejects(ask.review(proposal.id, 'accept'));
  await fs.rmdir(output);
  assert.equal((await ask.peek()).proposal.id, proposal.id);
  await ask.review(proposal.id, 'accept');
  assert.match(await fs.readFile(output, 'utf8'), /Keep everything needed to rebuild close at hand\./);
  assert.equal(attempts, 2);
});

test('Concurrent Ask sessions share one refill and record a proposal once', async t => {
  const { root } = await workspace(t);
  const output = path.join(root, 'HUMANS.md');
  const entered = Promise.withResolvers();
  const release = Promise.withResolvers();
  let calls = 0;
  const generate = async () => {
    calls++;
    entered.resolve();
    await release.promise;
    return { proposals: [{ path: 'root', statements: ['Keep changes easy to review.'] }] };
  };
  const a = await createAsk({ cwd: root, output, generate });
  const b = await createAsk({ cwd: root, output, generate });
  const refill = a.next();
  await entered.promise;
  try {
    await assert.rejects(b.next(), /Another Ask session/);
    assert.equal((await b.peek()).proposal, null);
  } finally {
    release.resolve();
  }
  const { proposal } = await refill;
  assert.equal((await b.next()).proposal.id, proposal.id);
  assert.equal(calls, 1);

  const decisions = await Promise.allSettled([a.review(proposal.id, 'accept'), b.review(proposal.id, 'accept')]);
  assert.equal(decisions.filter(result => result.status === 'fulfilled').length, 1);
  assert.equal((await a.peek()).proposal, null);
  const saved = await fs.readFile(output, 'utf8');
  assert.equal(saved.match(/Keep changes easy to review\./g).length, 1);
});
