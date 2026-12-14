# YHWH El

## Links in Markdown

Live Preview and Reading follow a link on click or tap. Ctrl/Cmd-click
opens it in a new tab. Source keeps a plain click for editing the text.
Ctrl/Cmd-click follows in Source, and adding Shift opens a new tab.
Middle-click opens a new tab in all three modes. In Live Preview, Alt-click
or move the caret into the link to reveal the Markdown for editing. Keep
pointer selection and ordinary clicks on revealed syntax available for editing.

Follow local links through the shared resolver. Preserve the view when
following a link in the same tab, including heading links. A new tab uses
its normal default view. Honor the selected folder root, and resolve
document-relative links from the real target of a file shortcut in the
regular filesystem view. Exercise the gestures in the desktop UI tests,
including middle-click on X11.

## Images in Markdown

Render Markdown images and wiki image embeds in Live Preview and Reading.
Resolve existing paths from a shortcut's real document. For an image without
a direct match, read the tab shell's image environment and search
`IMAGE_PATH` in order. Resolve relative entries under `PREFIX` and each
`PREFIXES` entry, or under the tab's working directory if none are set.
Resolve literal `$PWD` and `${PWD}` in configured paths at lookup time.
With `IMAGE_PATH` unset also search `PREFIX/etc`. Search every
`PREFIXES` entry's `etc` recursively. Recursion in `IMAGE_PATH`
defaults to enabled and an explicitly empty `IMAGE_PATH_IS_RECURSIVE`
disables it. Treat note destinations as file names. Center each image on
its own line and keep images within prose inline. The Live
Preview widget keeps the image visible on selection. Enter or Alt-click
reveals the markup for editing, and clicking a selected image opens the
preview dialog. In Source, show the original markup throughout. Run
`node src/tools/default/headless.cjs src/yhwh-default/test/markdown-images-ui.cjs`
after building to exercise the On The Lamb trail and first-line embeds.

Keep invalid `PREFIX` questions under **Hey You! Click Me.** in Settings.
Save a confirmed correction as an ordinary export in the user's `~/.rc`
and apply it to the current tab shell. Send path expressions explicitly
submitted in Files location, Names and Places, the default directory, the
search reference and the prefix repair to the configured shell. Accept
ordinary file paths including spaces in those fields. Keep document lookups
on the filesystem.

Read the working bookmark with Bash's builtin `read` and batch completion
names by kind in the prompt hook. Keep the live inventory available after
every shell command.

## Markdown Live Preview

Use Reading as the visual reference. Keep the document editable in place
and reveal the relevant syntax at the caret or on an explicit edit gesture.
Use the reading renderer's sanitized HTML for standalone media and tables.
Keep native media controls interactive and retain their playback on edits
elsewhere. Fences, rules, and quotes keep their source in the editor; hide
their inactive delimiters and use the same typography and margins as Reading.
