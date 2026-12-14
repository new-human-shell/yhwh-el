#!/usr/bin/env node
// Export the checked-in launcher artwork. ImageMagick is needed only to
// regenerate these assets, never to build, install or run YHWH.
const fs = require('node:fs');
const path = require('node:path');
const { spawnSync } = require('node:child_process');
const { root, share } = require('../lib/paths.cjs');

const assets = share('assets');
const source = path.join(assets, 'icon.svg');
const png = path.join(assets, 'icon.png');
const result = spawnSync('magick', ['-background', 'none', `MSVG:${source}`, '-resize', '512x512', '-strip', '-depth', '8', `PNG32:${png}`], { stdio: 'inherit' });
if (result.error) throw new Error('Install ImageMagick to regenerate launcher assets: ' + result.error.message);
if (result.status !== 0) throw new Error(`Could not render ${png}`);

for (const id of ['yhwh', 'yhwh-development']) {
  fs.copyFileSync(source, path.join(root, 'share/icons/hicolor/scalable/apps', `${id}.svg`));
}
fs.copyFileSync(source, path.join(assets, 'icon-development.svg'));
fs.copyFileSync(png, path.join(assets, 'icon-development.png'));
console.log('Exported the desktop launcher SVGs and PNGs.');
