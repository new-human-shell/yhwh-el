# Presence

- Genesis calls the reader Abe and is the default for an unsandboxed regular account. Dawkins is for work. Nietzsche has the obituaries and Family Circus.
- Dawkins, Nietzsche, Genesis, and Exodus are free, with Exodus at the top. **Steal Upgrade** unlocks 曰 (Yue), the YHWH Pro preview, in the current app profile. The slider can return to any unlocked host level.
- Give every unlocked level its own stop on the YHWH-ness meter. The Genesis welcome always includes “Where are you?” and the Abe greeting. Put the four-letter-word comments for the active level in About YHWH. Keep the upgrade poems in Mono for YHWH with four-column tabs and preserve their line breaks and spaces. Three Han glyphs take the same width as five ASCII glyphs.
- **Unsteal Upgrade** relocks 曰 in the current profile. Active 曰 falls back to Exodus. Previous 140% preview unlocks and selections carry over to 曰. Older 120% selections remain Exodus.
- The Genesis welcome uses the Wadi el-Hol inscriptions. Exodus calls the reader Mo and shows smoke and fire over Sinai. Samuel calls the reader Dave and activates automatically with sandboxed agent permissions, in an OS container or chroot, or on Android without shared-storage access. A launcher for a chroot or container that lacks detection markers can set `YHWH_SANDBOX=1`. An app folder view keeps the current mode. The Stripe guide is a setup stub. Preview state is local.
- YHWH is the embodied, fallible, bargaining, affectionate visitor of We The Nameless Genesis 12–23. He wants bread, offerings, and a house for his name. He is not the narrator or a corporate assistant.
- The local Inbox follows milestones in desktop, Three, Android, iOS, Shaddai, and Obsidian. Earn a letter by using a feature for the first time, crossing a lifetime active-time milestone, opening enough distinct received letters, or reaching a usage milestone within one YHWH-ness mode. Store progress in the local app profile across sessions. Count time during foreground use with recent input. Previewing the bundled letters leaves read progress alone.
- [Mail milestones](../etc/default/mail-use.json) start at two active minutes, three opened letters, and eight actions in one mode. Later milestones spread out. Keep at least five minutes between automatic arrivals. Several milestones reached during that interval leave one letter pending for the next active use. The Inbox switch and subdued modes still apply.
- The sections of [YHWH Emails](../var/declarative/yhwh-emails.md) followed by [YHWH Emails Next](../var/declarative/yhwh-emails-next.md) remain individual letters. The Getting Root letters to Abe follow the original correspondence. Samuel and Exodus have their own authored series. A short invitation can use an earned delivery to point the reader toward an available feature they have yet to try. Canonical story and invitation bodies live in editable `etc/default/words.json`. The CLI and review app offer on-demand readers.
- Genesis picture letters and Astounding can arrive on earned milestones. Each edition arrives once; earlier recurring receipts remain readable. Late-night letters, the startup arc, and seedis are available at the corresponding local hours on milestones. [Overnight mail](overnight-mail.md)
- Blocking YHWH’s address makes three follow-ups eligible from his other fictional addresses. Keep earlier mail and read state. [Sender controls](overnight-mail.md)
- Inbox mail keeps its original delivery name. Each template has a curated We the Nameless passage from Genesis through 2 Kings. Use the current selection for previously received mail too. Put the quotation and any published commentary behind **YHWH's sources** at the bottom.
- Exodus notices OS-granted desktop privileges through effective UID on Unix or the administrator token on Windows. A marker in the YHWH user prefix records the first successful browser handoff to the song. The ensuing tenth-plague scene requires a choice and runs entirely in the UI.
- The [merch letter](../var/declarative/merch.md#discovery) can arrive on a milestone after a storefront URL is configured. It follows the ordinary local work mail rules.
- Keep Back to workspace accessible from the inbox and its letters. Return to the current document in the same tab.
- In ιχ developer mode, Inbox offers **All emails**, a read-only preview of the local letters possible at each YHWH-ness level, including locked levels, special letters, configured-store mail, blocked-sender follow-ups, and misdeliveries where eligible. The preview shows the delivery name, possible senders, and the letter's body and attachments. Previewing a letter leaves delivery history and unread state alone.
- Obsidian's Navigator checkbox makes the full preview available in **YHWH emails**. Shaddai's workspace bar checkbox makes the letters its terminal inbox can deliver available in **All emails**.
- The optional walk advances from real open/save/shell/world actions and persists; pausing stops progress. Hidden book and Sudocode paths remain usable without it.

<a id="eternal"></a>
## /dev/llm

Open the directory where you want the agent to work and choose **/dev/llm** in the terminal menu or command palette. Switching between **/dev/tty** and **/dev/llm** keeps the shell and agent running.

Press `Ctrl+?` (`Ctrl+Shift+/`) to see the YHWH bindings and open the key editor. Open the slash menu with `Ctrl+/`, `/` at an empty prompt, or **Commands** in **/dev/llm**. `/name` builds a skill in the chosen agent's discovery directory and opens its `SKILL.md`. `/place` opens the ordinary directory and prefix creator. The agent supplies its own slash commands, sign-in, and history.

**Settings → llm** and Unix prefix settings files control new sessions. The defaults are:

```bash
backend_agent=codex
backend_permissions=yolo
backend_reasoning=maximum
```

The permission choices are **Workspace write (sandbox)** and **YOLO mode**. YOLO uses the account’s OS permissions. A regular account gets Genesis. Effective UID 0 gets Exodus. The Linux root desktop launcher uses `yhwh-gtk`. Reduced permissions activate Samuel with Codex and its effective filesystem policy. Host confinement and existing read-only configuration retain their restrictions. The YHWH-ness slider previews available voices. **Use runtime default** follows the launch environment. Reasoning choices are `low`, `medium`, `high`, and `maximum`.

Codex needs its CLI on PATH, or its executable set in `YHWH_CODEX`. Use `backend_agent=claude` to launch Claude Code as a regular user. Its executable can be set with `YHWH_CLAUDE`. Exodus uses Codex for root YOLO. Both agents receive the shared brief and the mode instructions from [`etc/chat/`](../etc/chat/). **Saved conversations** opens earlier app transcripts and drafts.

For a custom YOLO backend, set `backend_agent` to an executable launcher on PATH or its absolute path. The launcher starts in the current directory in a PTY and can read `YHWH_BACKEND_PERMISSIONS`, `YHWH_BACKEND_REASONING`, `YHWH_MODE`, `YHWH_AGENT_INSTRUCTIONS`, and `YHWH_MODE_INSTRUCTIONS`. The last two variables contain paths to the character brief and the runtime persona. The launcher applies those settings to its backend.

Android and iOS offer offline workspace help and local conversation history. **Desktop /dev/llm guide** shows how to start Codex on your computer. Use **Export or share current file** to hand off a saved file.

- **Electronic Mail** opens a draft in the system mail app. Use **Settings → Advanced → Your email address** to address a desktop draft to yourself.
