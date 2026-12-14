const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { highlightTree, tagHighlighter, tags } = require('@lezer/highlight');
const { description } = require('../../lib/editor-language.mjs');
const { fileType } = require('../../lib/file-type.cjs');
const files = require('../../lib/files.cjs');

const detect = (content, filename = 'extensionless', mime = 'text/plain', rules = '') => (
  fileType(filename, Buffer.from(content), {}, mime, rules).language
);

test('interpreter names and env wrappers identify extensionless scripts', () => {
  for (const [line, language] of [
    ['#!/usr/bin/env python', 'python'],
    ['#!/usr/bin/env python3', 'python'],
    ['#!/bin/python', 'python'],
    ['#!/bin/python3', 'python'],
    ['#! /opt/bin/python3.14 -I', 'python'],
    ['#!/usr/bin/env -S python3 -I', 'python'],
    ['#!/usr/bin/env -S -i -u LANG LABEL="two words" /opt/bin/pypy3', 'python'],
    ['#!/usr/bin/env --split-string=bash -eu', 'shell'],
    ['#!/bin/ash', 'shell'],
    ['#!/usr/bin/env node', 'javascript'],
    ['#!/usr/bin/env luajit', 'lua'],
  ]) assert.equal(detect(line + '\r\n'), language, line);
  assert.equal(detect('#!/usr/bin/env pytho'), 'plain');
  assert.equal(detect('#!/usr/bin/env pytho\n\nprint(\'hello syntax\')'), 'python');
});

test('content clues identify files without a familiar name or MIME type', () => {
  for (const [content, language] of [
    ['- [ ] Open file\n- [x] Test link\n', 'markdown'],
    ['# Meeting notes\n\nBring the budget to the meeting.\n', 'markdown'],
    ['# Meeting notes\n\nBring the budget\n', 'markdown'],
    ['```python\nimport os\ndef call():\n    print(1)\n```', 'markdown'],
    ['if [[ -n "$name" ]]; then\n  echo "$name"\nfi\n', 'shell'],
    ['echo hello\n', 'shell'],
    ['echo hello\nexit 0\n', 'shell'],
    ['echo hello world\nexit 0\n', 'shell'],
    ['cd /tmp\nls\n', 'shell'],
    ['export WORKSPACE=/tmp\n', 'shell'],
    ['from pathlib import Path\n\nprint(Path.cwd())\n', 'python'],
    ['import os, sys\n', 'python'],
    ['print \'hello\'\n', 'python'],
    ['{"project": "YHWH", "active": true}', 'json'],
    ['{"project": "' + 'x'.repeat(10000) + '"}', 'json'],
    ['[server]\nport = 8000\nenabled = true\n', 'toml'],
    ['#include <stdio.h>\n', 'c'],
    ['#include <iostream>\nint main() { std::cout << "hi"; }', 'c++'],
    ['<section class="content">hello</section>', 'html'],
    ['This is an ordinary note.\n', 'plain'],
    ['# One comment\n', 'plain'],
    ['the_answer = 42\n', 'plain'],
    ['- [ ] binary\x00\x10', 'plain'],
    ['echo "$unrelated"\nprint(1)\nimport sys\npass', 'python'],
    ['echo "unrelated"\nprint(1)', 'plain'],
  ]) assert.equal(detect(content, 'sample.unrecognized'), language, content.slice(0, 80));
});

test('a recognized filename, strong header or user choice can settle language', () => {
  assert.equal(detect('Just prose', 'note.MD'), 'markdown');
  assert.equal(detect('import os', 'note.md'), 'markdown');
  assert.equal(detect('#!/usr/bin/python3', 'script.sh', 'application/x-shellscript'), 'python');
  assert.equal(detect('- [ ] Example', 'note', 'text/plain', 'filename\tnote\tplain'), 'plain');
  assert.equal(detect('<?xml version="1.0"?><tileset />', 'tiles.tsx', 'application/x-tiled-tsx'), 'xml');
});

test('project files with conventional names use the available grammar', () => {
  for (const [filename, language] of [
    ['Cargo.lock', 'toml'], ['flake.lock', 'json'], ['.envrc', 'shell'],
    ['.clang-format', 'yaml'], ['Vagrantfile', 'ruby'], ['config.nix', 'nix'],
  ]) assert.equal(detect('', filename), language, filename);
});

test('desktop entries recognize a suffix, desktop MIME or the opening group and color their fields', async () => {
  const content = '# Wnix\n[Desktop Entry]\nName[en]=Wnix Installer\n';
  const language = detect(content);
  assert.equal(language, 'desktop entry');
  assert.equal(detect('', 'wnix-installer.desktop'), language);
  assert.equal(detect('', 'launcher', 'application/x-desktop'), language);
  assert.equal(detect('A reference follows.\n[Desktop Entry]\n'), 'plain');

  const { language: grammar } = await description(language).load();
  const highlighter = tagHighlighter([
    { tag: tags.documentMeta, class: 'group' }, { tag: tags.propertyName, class: 'key' },
    { tag: tags.string, class: 'value' }, { tag: tags.comment, class: 'comment' },
  ]);
  const tokens = [];
  highlightTree(grammar.parser.parse(content), highlighter, (from, to, type) => tokens.push([content.slice(from, to), type]));
  assert.deepEqual(tokens, [
    ['# Wnix', 'comment'], ['[Desktop Entry]', 'group'], ['Name[en]', 'key'], ['Wnix Installer', 'value'],
  ]);
});

test('Nix uses its CodeMirror grammar for keywords and strings', async () => {
  const content = 'let name = "world"; in name';
  const language = detect(content, 'custom', 'text/x-nix');
  assert.equal(language, 'nix');
  const { language: grammar } = await description(language).load();
  const highlighter = tagHighlighter([{ tag: tags.keyword, class: 'keyword' }, { tag: tags.string, class: 'string' }]);
  const tokens = [];
  highlightTree(grammar.parser.parse(content), highlighter, (from, to, type) => tokens.push([content.slice(from, to), type]));
  assert.deepEqual(tokens, [['let', 'keyword'], ['"world"', 'string'], ['in', 'keyword']]);
});

test('opening extensionless tasks uses Markdown in the normal file read path', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'yhwh-content-language-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const filename = path.join(directory, 'THE-TWELVE');
  const content = '- [ ] Open file\n- [x] Test link\n';
  await fs.writeFile(filename, content);
  const opened = await files.read(filename);
  assert.equal(opened.language, 'markdown');
  assert.equal(opened.kind, 'text');
  assert.equal(opened.content, content);
});
