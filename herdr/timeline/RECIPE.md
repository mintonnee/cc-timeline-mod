# Agent Timeline

A **Timeline** button beside Files and Changes in Herdr's tab bar opens the right panel on the focused Claude Code agent's session: each prompt, the tool calls under it folded into one row, and how the turn ended. It follows focus from terminal to terminal, lists every recorded session, and scrolls the agent's own transcript to a row.

![Agent Timeline](preview.png)

## What you see

- **Tab bar, 42px.** Herdr's own tab bar, unchanged, with a 100px block after it holding one button, `Timeline` with a timeline icon, drawn like the tab bar's Files and Changes buttons: 26px high, 6px radius, 12px text, `selected` background while its page shows.
- **Right panel, 368px.** Herdr's panel stack (`panel-body`) with a third page, `timeline`, beside `files` and `changes`. The page is a card (10px radius, `border` color) with a 42px header: `Timeline`, the session's folder and first prompt, a dot (`working` while a turn runs, `done` otherwise) and a `Sessions` button.
- **Rows.** A prompt is a raised 46px row with its time at the right; the tool calls after it fold into one dim row (`21 tool calls · Bash 20 · Skill`, the run's duration at the right, red chevron when one failed); the turn's end is a row with a check and the first line of the answer and the turn's duration. A notice (a background task's, a schedule's) is a 34px row. A `↓ Latest` pill shows while the list is not at its end.
- **Sessions.** The recorded sessions, newest first, 50px rows: folder, first and newest prompt, age; a dot marks the ones a terminal runs now.

## How it behaves

- Follows the focused terminal's agent, and stays on the last one when focus leaves agents. After `/resume`, `/clear` or `/branch` in that terminal it shows the session the terminal runs now.
- Updates as the files under `~/.claude/agent-timeline/` change (a folder watch, and a 10s timer until the folder exists).
- Click a folded tool row to get a row per call; click any other row to open its whole text, again to close it.
- The focus button left of a row's time scrolls the agent's transcript to that row: it types `/timeline-jump <row id>` into the agent's terminal with `hc send`. Claude Code scrolls only in its fullscreen layout, and text already typed at the agent's prompt is submitted with the command.
- `Sessions` toggles the list. A picked session is shown in place of the focused agent's: **Go to** focuses its terminal while one runs it, **Resume** opens a new tab running `claude --resume <id>` in its folder, **Follow focus** returns.
- The button opens the panel on the timeline page, or closes the panel when that page shows. Each space remembers its page: the button adds `timeline` to shared `workspace.panels`, the list Herdr's tab bar restores pages from (it still draws only its own two buttons).
- Commands, bindable in `keys.json`: `agent-timeline.sessions`, `agent-timeline.expand`, `agent-timeline.collapse`.

## Built from

- `layouts/main-timeline.json`: Herdr's `main` with two changes. The `tabs` block, unchanged and without its `size`, moves into a new row `tab-bar` (`size: {px: 42}`, `resizable: false`) followed by the block `timeline-button` (`size: {px: 100}`, `window_drag: true`, mod `timeline-button`). The `panel-body` stack gets the child `{ "id": "timeline", "type": "block", "content": { "mod": "agent-timeline" } }`.
- `mods/timeline-button/`: the button (`layout()`, `run("layout.select" | "layout.show" | "layout.hide")`, `shared` / `setShared("workspace.panels")`).
- `mods/agent-timeline/`: the panel. `main.js` draws, `model.js` turns the files into rows (no Herdr imports). It reads `~/.claude/agent-timeline/` (`readTextFile`, `watchFolder`, `exec("/bin/ls")` to list sessions newest first), and runs `hc send` for the focus button. It needs nothing on the network.
- The data comes from the Claude Code mod in the same repository, `agent-timeline`, which each Claude Code session must have loaded: `sessions/<id>.json` (a session's newest 400 events), `heads/<id>.json` (what the list shows), `terminals/<HC_TERMINAL_ID>.json` (which session a terminal runs).

## Watch out

- **Install the Claude Code mod too**, or the panel stays empty: the person types `/plugin install agent-timeline --marketplace mintonnee/cc-timeline-mod` at a Claude Code prompt. Only sessions started inside Herdr follow focus; others are in the Sessions list.
- `layouts/main-timeline.json` is built from the `main` of the Herdr version it was committed with. When this Herdr's `main` differs, build the layout from this Herdr's `layouts/main.json` with the two changes above instead of copying the file; keep every other node as this Herdr ships it.
- Tell the person before adding: the panel reads files outside its folder (`~/.claude/agent-timeline/`) and runs programs (`/bin/ls`, `hc send`).
- An existing `tab-bar` row (another mod's button) is kept: add the button block to its end rather than nesting a second row.
- Herdr's `main` itself is read-only: the layout must be a separate file.

## Done when

- `herdr-app check` passes for `mods/agent-timeline` and `mods/timeline-button`.
- After `layout.switch {"name":"main-timeline"}` the tab bar shows Files, Changes and Timeline, and Timeline opens and closes the panel on the timeline page.
- With a Claude Code session running the Claude Code mod in a Herdr terminal, focusing that terminal shows its prompts and tool calls, and a new prompt appears within a second or two.
- Switching spaces brings back the page each space had open, the timeline included.
