const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { environmentFromShell, pathContext, prefixWarning, findDocumentImage } = require('../app/image-paths.cjs');

test('image roots preserve the ordered configuration and expand PWD at lookup', () => {
  const root = path.resolve('fixture');
  const env = {
    PREFIX: path.join(root, 'prefix'), PREFIXES: path.join(root, 'extra'),
    IMAGE_PATH: '$PWD/images:assets:${PWD}/more', IMAGE_PATH_IS_RECURSIVE: '0',
  };
  for (const name of ['one', 'two']) {
    const cwd = path.join(root, name);
    assert.deepEqual(pathContext(env, cwd, root).roots, [
      [path.join(cwd, 'images'), true], [path.join(root, 'prefix/assets'), true],
      [path.join(root, 'extra/assets'), true], [path.join(cwd, 'more'), true],
      [path.join(root, 'extra/etc'), true],
    ]);
  }
  const live = environmentFromShell(env, ['__yhwh_images=1', '__yhwh_image_PREFIX=' + env.PREFIX,
    '__yhwh_image_PREFIXES=' + env.PREFIXES, '__yhwh_image_IMAGE_PATH_IS_RECURSIVE=']);
  assert.deepEqual(pathContext(live, root, root).roots, [
    [path.join(root, 'prefix/etc'), true], [path.join(root, 'extra/etc'), true],
  ]);
  assert.deepEqual(pathContext({ ...live, IMAGE_PATH: '' }, root, root).roots, [
    [path.join(root, 'extra/etc'), true],
  ]);
  assert.deepEqual(pathContext({ IMAGE_PATH: 'assets', IMAGE_PATH_IS_RECURSIVE: '' }, root, root).roots, [
    [path.join(root, 'assets'), false],
  ]);
});

test('image lookup preserves direct links and uses each configured directory and recursion rule', async t => {
  const base = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-image-paths-'));
  t.after(() => fs.rm(base, { force: true, recursive: true }));
  const doc = path.join(base, 'notes/note.md');
  const image = async name => {
    const filename = path.join(base, name);
    await fs.mkdir(path.dirname(filename), { recursive: true });
    await fs.writeFile(filename, 'fixture');
    return filename;
  };
  const direct = await image('notes/first image.png');
  const nested = await image('first/nested/diagram.png');
  const shallow = await image('second/diagram.png');
  const extra = await image('extra/etc/nested/other.png');
  const fallback = await image('prefix/etc/nested/fallback.png');
  await image('first/first image.png');
  const environment = { PREFIX: path.join(base, 'prefix'), PREFIXES: path.join(base, 'extra'),
    IMAGE_PATH: [path.join(base, 'first'), path.join(base, 'second')].join(':') };
  const context = env => pathContext(env, base, base);
  assert.equal(await findDocumentImage('first%20image.png', doc, context(environment).roots), direct);
  assert.equal(await findDocumentImage('diagram.png', doc, context(environment).roots), nested);
  assert.equal(await findDocumentImage('diagram.png', doc, context({ ...environment, IMAGE_PATH_IS_RECURSIVE: '' }).roots), shallow);
  assert.equal(await findDocumentImage('other.png', doc, context(environment).roots), extra);
  assert.equal(await findDocumentImage('fallback.png', doc, context(environment).roots), null);
  assert.equal(await findDocumentImage('fallback.png', doc, context({ ...environment, IMAGE_PATH: undefined }).roots), fallback);
  assert.equal(await prefixWarning(context(environment), environment.PREFIX), null);
  assert.equal(await prefixWarning(context({ PREFIX: 'missing' }), 'missing'), 'missing');
  assert.equal(await prefixWarning(context({ PREFIX: '' }), ''), '');
});
