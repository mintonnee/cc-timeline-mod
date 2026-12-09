# Agent Timeline

A **Timeline** button beside Files and Changes in Herdr's tab bar, all three drawn like tabs, opens the right panel on the focused Claude Code agent's session: each prompt, the tool calls under it folded into one row, and how the turn ended. It follows focus from terminal to terminal, lists every recorded session, and scrolls the agent's own transcript to a row.

![Agent Timeline](preview.png)

## What you see

- **Tab bar, 46px.** Herdr's tab bar (`sheet-tabs`) with its panel buttons drawn like its tabs: Files, Changes and Timeline (a timeline icon), each 35px high at the bottom of the bar, 13px sides, 12.5px text, rounded top (9px). The one whose page shows takes the panel's `background`, medium weight and the tabs' feet into the sheet; the others are `muted` with a `hover` background.
- **Right panel, 368px.** Herdr's panel stack (`panel-body`) with a third page, `timeline`, beside `files` and `changes`. Bare like them (`props: {bare: true}`): no card, a 32px header with `Timeline` in medium weight, the session's folder and first prompt, a dot (`working` while a turn runs, `done` otherwise) and a `Sessions` button. Without `bare` it is a card (10px radius, `border` color) with a 42px header.
- **Rows.** A prompt is a raised 46px row with its time at the right; the tool calls after it fold into one dim row (`21 tool calls · Bash 20 · Skill`, the run's duration at the right, red chevron when one failed); the turn's end is a row with a check and the first line of the answer and the turn's duration. A notice (a background task's, a schedule's) is a 34px row. A `↓ Latest` pill shows while the list is not at its end.
- **Sessions.** The recorded sessions, newest first, 50px rows: folder, first and newest prompt, age; a dot marks the ones a terminal runs now.

## How it behaves

- Follows the focused terminal's agent, and stays on the last one when focus leaves agents. After `/resume`, `/clear` or `/branch` in that terminal it shows the session the terminal runs now.
- Updates as the files under `~/.claude/agent-timeline/` change (a folder watch, and a 10s timer until the folder exists).
- Click a folded tool row to get a row per call; click any other row to open its whole text, again to close it.
- The focus button left of a row's time scrolls the agent's transcript to that row: it types `/timeline-jump <row id>` into the agent's terminal with `hc send`. Claude Code scrolls only in its fullscreen layout, and text already typed at the agent's prompt is submitted with the command.
- `Sessions` toggles the list. A picked session is shown in place of the focused agent's: **Go to** focuses its terminal while one runs it, **Resume** opens a new tab running `claude --resume <id>` in its folder, **Follow focus** returns.
- The Timeline button opens the panel on the timeline page, or closes the panel when that page shows, as Files and Changes do; each space remembers its page in the tab bar's own store.
- Commands, bindable in `keys.json`: `agent-timeline.sessions`, `agent-timeline.expand`, `agent-timeline.collapse`.

## Built from

- `layouts/main-timeline.json`: Herdr's `main` with two changes. The `tabs` block's mod is `sheet-tabs-timeline`. The `panel-body` stack gets the child `{ "id": "timeline", "type": "block", "content": { "mod": "agent-timeline", "props": { "bare": true } } }`.
- `mods/sheet-tabs-timeline/`: not in this folder, since it is Herdr's code. Copy this Herdr's `mods/sheet-tabs` and change only its panel buttons in `main.js`, as `scripts/sheet-tabs.mjs` in the repository does: draw them like the tabs (above), add Timeline after Changes while the layout's `panel-body` has a `timeline` child (icon `mods/agent-timeline/timeline.svg`), widen the room the buttons take to match, and keep the last button's feet off the sheet's rounded corner (19px right padding without window buttons). Running `node scripts/sync-herdr.mjs` from a clone of the repository does all of this.
- `mods/agent-timeline/`: the panel. `main.js` draws, `model.js` turns the files into rows (no Herdr imports). It reads `~/.claude/agent-timeline/` (`readTextFile`, `watchFolder`, `exec("/bin/ls")` to list sessions newest first), and runs `hc send` for the focus button. It needs nothing on the network.
- The data comes from the Claude Code mod in the same repository, `agent-timeline`, which each Claude Code session must have loaded: `sessions/<id>.json` (a session's newest 400 events), `heads/<id>.json` (what the list shows), `terminals/<HC_TERMINAL_ID>.json` (which session a terminal runs).

## Watch out

- **Install the Claude Code mod too**, or the panel stays empty: the person types `/plugin install agent-timeline --marketplace mintonnee/cc-timeline-mod` at a Claude Code prompt. Only sessions started inside Herdr follow focus; others are in the Sessions list.
- `layouts/main-timeline.json` is built from the `main` of the Herdr version it was committed with. When this Herdr's `main` differs, build the layout from this Herdr's `layouts/main.json` with the two changes above instead of copying the file; keep every other node as this Herdr ships it.
- Tell the person before adding: the panel reads files outside its folder (`~/.claude/agent-timeline/`) and runs programs (`/bin/ls`, `hc send`).
- The tab bar clone is made from the Herdr it runs on: after a Herdr update, make it again, not by hand-merging an older copy.
- Herdr's `main` itself is read-only: the layout must be a separate file.

## Done when

- `herdr-app check` passes for `mods/agent-timeline` and `mods/sheet-tabs-timeline`.
- After `layout.switch {"name":"main-timeline"}` the tab bar shows Files, Changes and Timeline, and Timeline opens and closes the panel on the timeline page.
- With a Claude Code session running the Claude Code mod in a Herdr terminal, focusing that terminal shows its prompts and tool calls, and a new prompt appears within a second or two.
- Switching spaces brings back the page each space had open, the timeline included.
