const { test } = require('node:test');
const assert = require('node:assert/strict');
const os = require('node:os');
const fs = require('node:fs/promises');
const path = require('node:path');
const { EventEmitter } = require('node:events');
const { createClouds, address } = require('../app/clouds.cjs');

test('clouds are per-collection shortcuts and local folders, not a new workspace root', async t => {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-clouds-'));
  t.after(() => fs.rm(home, {recursive:true, force:true}));
  const directory = path.join(home, 'etc');
  const local = path.join(home, 'my files');
  await fs.mkdir(local);
  const seen = [], started = [];
  const clouds = createClouds({
    directory, home, root:home, env:{YHWH_CLOUD_DESKTOP:'portable'},
    shell:{openExternal:url => seen.push(url)},
    choose:async start => { assert.equal(start,'/mnt/horeb'); return local; },
    spawnApp:(name,args) => {
      started.push([name,...args]);
      const child = new EventEmitter();
      child.unref = () => {};
      queueMicrotask(() => child.emit('spawn'));
      return child;
    },
  });
  assert.throws(() => address('http://example.org'));
  assert.throws(() => address('https://user:secret@example.org'));
  const first = 'https://example.org/dav/one/';
  const second = 'https://example.org/dav/two/';
  assert.equal(address('davs://example.org/dav/one'), first);
  await clouds('save',first);
  assert.equal((await clouds('save',second)).length,2);
  await clouds('browse',first);
  await clouds('website',second);
  assert.deepEqual(seen,['davs://example.org/dav/one/','https://example.org/home']);
  await clouds('choose',first);
  await assert.rejects(clouds('choose',second),/another cloud/);
  assert.deepEqual(started,[['portable','--folder',local,'--connect',first]]);
  const config = path.join(home,'.config/yhwh-cloud');
  await fs.mkdir(config,{recursive:true});
  await fs.writeFile(path.join(config,'boxes'),'id\t' + local + '\n');
  await fs.writeFile(path.join(config,'clouds'),'id\t' + first + '\tuser\n');
  await clouds('sync',first,local);
  assert.deepEqual(started.at(-1),['portable','--folder',local]);
  const after = await clouds('forget',first);
  assert.equal(after.length,2);
  assert.ok(after.some(row => row.url === first && row.connected && !row.saved));
  assert.ok((await fs.stat(local)).isDirectory());
});
