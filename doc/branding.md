# The Dynamic Linker

- Use the LD mark from the neighboring vaults' `include/ld.png`. Its bundled vector is `share/yhwh/assets/ld.svg`; keep the two open corners and the original proportions. The palette comes from `We The Nameless/.obsidian/snippets/ld.css`: dark `#2f383e`, light `#eeeeee`.
- The welcome and About YHWH signatures pair the WE / Shan San mark (山三) from `share/yhwh/assets/shan-san.svg` with the LD and Paleo-Hebrew marks. Decorative marks inherit the interface’s colors and are hidden from assistive technology. The title bar uses `𐤉𐤄𐤅𐤄` in the bundled Phoenician typeface.
- The desktop launcher uses white `𐤉𐤄` on a dark circle. The editable SVG in `share/yhwh/assets/icon.svg` uses outlines from the bundled `Phoenician.ttf` so the desktop can draw it without installing the font. Run `node src/tools/icons.cjs` with ImageMagick to regenerate the launcher SVGs and matching Electron PNGs.
- The desktop entries and themed icons ship from `share/applications` and `share/icons`. Rerun `make world-develop` or `make world-install` to refresh the corresponding desktop launcher and icon cache. The installer preserves manually modified desktop files.
