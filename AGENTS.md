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

Render Markdown images and file-relative wiki image embeds in Live Preview
and Reading. Resolve images from a shortcut's real document. The Live
Preview widget keeps the image visible on selection. Enter or Alt-click
reveals the markup for editing, and clicking a selected image opens the
preview dialog. In Source, show the original markup throughout. Run
`node src/tools/default/headless.cjs src/yhwh-default/test/markdown-images-ui.cjs`
after building to exercise the On The Lamb trail and first-line embeds.

## Markdown Live Preview

Use Reading as the visual reference. Keep the document editable in place
and reveal the relevant syntax at the caret or on an explicit edit gesture.
Use the reading renderer's sanitized HTML for standalone media and tables.
Keep native media controls interactive and retain their playback on edits
elsewhere. Fences, rules, and quotes keep their source in the editor; hide
their inactive delimiters and use the same typography and margins as Reading.
