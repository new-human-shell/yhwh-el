#!/usr/bin/env node
// ImageMagick is needed only to regenerate these assets.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { root, share } = require('../lib/paths.cjs');

const assets = share('assets');
const source = fs.readFileSync(path.join(assets, 'shan-san.svg'), 'utf8');
const [, width, height] = source.match(/viewBox="0 0 (\d+) (\d+)"/);
const [mark] = source.match(/<g\b[\s\S]+<\/g>/);

function launcher(size) {
  const markWidth = 88;
  const scale = markWidth / width;
  const x = (120 - markWidth) / 2, y = (120 - height * scale) / 2;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${size}" height="${size}" viewBox="0 0 120 120">
  <title>YHWH · 山三</title>
  <circle cx="60" cy="60" r="56" fill="#1b1b20"/>
  <g fill="#fff" stroke="#fff" stroke-width="5" stroke-linejoin="round" transform="translate(${x} ${y}) scale(${scale})">
    ${mark}
  </g>
</svg>
`;
}

const png = path.join(assets, 'icon.png');
const result = spawnSync('magick', ['-background', 'none', 'MSVG:-', '-strip', '-depth', '8', png],
  { input: launcher(512), stdio: ['pipe', 'inherit', 'inherit'] });
if (result.error) throw new Error('Install ImageMagick to regenerate launcher assets: ' + result.error.message);
if (result.status !== 0) throw new Error(`Could not render ${png}`);

const desktop = launcher(1024);
for (const id of ['yhwh', 'yhwh-development']) {
  fs.writeFileSync(path.join(root, 'share/icons/hicolor/scalable/apps', `${id}.svg`), desktop);
}
for (const name of ['icon.svg', 'icon-development.svg']) fs.writeFileSync(path.join(assets, name), desktop);
fs.copyFileSync(png, path.join(assets, 'icon-development.png'));
console.log('Exported the desktop launcher SVGs and PNGs.');
