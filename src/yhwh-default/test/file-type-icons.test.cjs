const assert = require('node:assert/strict');
const { test } = require('node:test');
const { fileIconType, imageName } = require('../../lib/file-mime.cjs');

test('Files uses its existing media and language data for file icons without reading files', () => {
  const examples = {
    'Photo.PNG': 'image', 'scene.webm': 'video', 'recording.flac': 'audio',
    'report.pdf': 'pdf', 'records.csv': 'spreadsheet', 'planning.ods': 'spreadsheet',
    'Makefile': 'code', 'main.ts': 'code', 'config.toml': 'code', '.rc': 'shell', 'deploy.sh': 'shell',
    'notes.md': 'document', 'letter.docx': 'document', 'slides.pptx': 'presentation',
    'backup.tar.gz': 'archive', 'build.AppImage': 'package', 'README': 'file', 'mystery.notype': 'file',
  };
  for (const [name, icon] of Object.entries(examples)) assert.equal(fileIconType(name), icon, name);
});

test('Known MIME types describe files with missing or misleading extensions', () => {
  assert.equal(fileIconType('camera-file', 'IMAGE/WEBP; param=value'), 'image');
  assert.equal(fileIconType('clip.png', 'video/webm'), 'video');
  assert.equal(fileIconType('bundle', 'application/x-7z-compressed'), 'archive');
  assert.equal(fileIconType('system-theme', 'application/x-debian-binary'), 'package');
  assert.equal(fileIconType('scan.pdf', 'application/octet-stream'), 'pdf');
  assert.equal(fileIconType('mystery', null), 'file');
  assert.equal(fileIconType('logo', '', { viewer: 'image' }), 'image');
  assert.equal(fileIconType('publish', '', { language: 'shell' }), 'shell');
  assert.equal(fileIconType('build', '', { language: 'python' }), 'code');
  assert.equal(fileIconType('inventory', '', { viewer: 'table' }), 'spreadsheet');
  assert.equal(fileIconType('notice', '', { language: 'plain' }), 'file');
  assert.equal(fileIconType('unknown.constructor'), 'file');
  assert.equal(imageName('unknown.constructor'), false);
});
