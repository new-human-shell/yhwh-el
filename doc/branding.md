# The Dynamic Linker

- Use the LD mark from the neighboring vaults' `include/ld.png`. Its bundled vector is `share/yhwh/assets/ld.svg`; keep the two open corners and the original proportions. The palette comes from `We The Nameless/.obsidian/snippets/ld.css`: dark `#2f383e`, light `#eeeeee`.
- The centered About button uses the hand-lettered WE / Shan San mark (山三) from `share/yhwh/assets/shan-san.svg`. The welcome and About YHWH signatures pair it with the LD and Paleo-Hebrew marks. Decorative marks inherit the interface’s colors and are hidden from assistive technology.
- Both desktop launchers use the same 山三 outline in white on a dark circle with transparent corners. Run `node src/tools/icons.cjs` with ImageMagick to regenerate the launcher SVGs and matching Electron PNGs.
- The desktop entries and themed icons ship from `share/applications` and `share/icons`. Rerun `make world-develop` or `make world-install` to refresh the corresponding desktop launcher and icon cache. The installer preserves manually modified desktop files.
