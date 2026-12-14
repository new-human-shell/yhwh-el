const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: delay } = require('node:timers/promises');
const test = require('node:test');
const { createExodusAuthorization } = require('../app/exodus-sudo.cjs');
const { quote } = require('../../lib/shell.cjs');

test('Exodus checks a fresh sudo password on stdin and keeps the grant in the app', {
  skip: !['linux', 'darwin'].includes(process.platform),
  timeout: 5000,
}, async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-sudo-fixture-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'sudo');
  const calls = path.join(directory, 'calls');
  const waiting = path.join(directory, 'waiting');

  await fs.writeFile(filename, [
    '#!/bin/sh',
    'test ! -t 0 || exit 3',
    `printf '%s\\n' "$*" >> ${quote(calls)}`,
    'test "$*" = "-k -S -v" || exit 4',
    'IFS= read -r answer || exit 1',
    'case "$answer" in',
    '  "fixture password") exit 0 ;;',
    `  "pending password") touch ${quote(waiting)}; exec sleep 30 ;;`,
    '  *) printf "%s\\n" "$answer" >&2; exit 1 ;;',
    'esac',
    '',
  ].join('\n'), { mode: 0o700 });

  const authorization = createExodusAuthorization({ sudo: () => filename });
  const { request, revoke } = authorization;
  t.after(() => revoke());

  assert.deepEqual(await request('first', 'status'), { state: 'idle' });
  await assert.rejects(request('first', 'authenticate', 'two\nlines'), /single line/);
  assert.equal((await request('first', 'authenticate', 'wrong password')).state, 'denied');
  assert.deepEqual(await request('first', 'status'), { state: 'idle' });
  assert.deepEqual(await request('first', 'authenticate', 'fixture password'), { state: 'ready' });
  assert.deepEqual(await request('first', 'status'), { state: 'ready' });
  assert.deepEqual(await request('second', 'status'), { state: 'idle' });
  assert.deepEqual(await request('second', 'revoke'), { state: 'idle' });
  assert.deepEqual(await request('first', 'status'), { state: 'ready' });
  assert.deepEqual(await request('first', 'revoke'), { state: 'idle' });
  assert.deepEqual(await request('first', 'status'), { state: 'idle' });

  const pending = request('first', 'authenticate', 'pending password');
  for (let i = 0; i < 50 && !await fs.stat(waiting).catch(() => false); i++) await delay(20);
  assert.ok(await fs.stat(waiting), 'fake sudo received the password');
  assert.equal((await request('second', 'authenticate', 'fixture password')).state, 'unavailable');
  assert.deepEqual(await request('first', 'revoke'), { state: 'idle' });
  assert.deepEqual(await pending, { state: 'idle' });
  assert.deepEqual(await request('first', 'status'), { state: 'idle' });

  assert.deepEqual(await request('first', 'authenticate', 'fixture password'), { state: 'ready' });
  revoke();
  assert.deepEqual(await request('first', 'status'), { state: 'idle' });
  assert.deepEqual((await fs.readFile(calls, 'utf8')).trim().split('\n'), Array(4).fill('-k -S -v'));
});

test('a canceled validation cannot grant Exodus when sudo replies late', async () => {
  const { promise, resolve } = Promise.withResolvers();
  const { request, revoke } = createExodusAuthorization({
    sudo: () => '/unused',
    validate: () => promise,
  });
  const pending = request('first', 'authenticate', 'fixture password');
  revoke('first');
  resolve({ state: 'ready' });
  assert.deepEqual(await pending, { state: 'idle' });
  assert.deepEqual(await request('first', 'status'), { state: 'idle' });
});

test('Exodus reports that system sudo is unavailable', async () => {
  const { request } = createExodusAuthorization({ sudo: () => null });
  assert.equal((await request('first', 'authenticate', 'fixture password')).state, 'unavailable');
});
