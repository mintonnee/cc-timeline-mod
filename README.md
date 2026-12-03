# cc-timeline-mod

[한국어](README.ko.md)

An agent session timeline for [Claude Code](https://claude.com/claude-code) and the [Herdr](https://herdr.dev) desktop app: each prompt, the tool calls under it and how the turn ended, beside the conversation.

## Features

**In Claude Code** (`claude/agent-timeline/`, a Claude Code mod)

- A **Timeline** pane beside the transcript: prompts, notices, runs of tool calls folded into one row (`⚙ 3 tools · Bash 2 · Read`) and turn ends.
- Click a row to open its whole text, or a row per tool call; `↗` scrolls the transcript to that row.
- `/timeline` shows or hides the pane. On the desktop app it opens among the side panes; in the terminal it docks beside the fullscreen transcript.
- Records every session to `~/.claude/agent-timeline/`, which the Herdr panel reads.

**In Herdr** (`herdr/agent-timeline/`, a Herdr mod)

- A panel with the timeline of the focused agent, following focus from terminal to terminal.
- A **Timeline** toggle in the tab bar, beside Files and Changes.
- **Sessions** lists recorded sessions, newest first; pick one to read it, **Resume** it in a new tab, or **Go to** its terminal while it still runs.
- The focus button of a row scrolls the agent's own transcript to it (it types `/timeline-jump <row id>` into the agent's terminal).
- `herdr-app do agent-timeline.sessions`, `agent-timeline.expand` and `agent-timeline.collapse`, bindable in `keys.json`.

The Herdr panel shows Claude Code sessions started inside Herdr with the Claude Code mod installed.

## Installation

### Claude Code mod

At a Claude Code prompt:

```
/plugin install agent-timeline --marketplace mintonnee/cc-timeline-mod
```

Answer `y` to add the marketplace, then pick a scope.

### Herdr mod

Needs [mise](https://mise.jdx.dev) (or Node 26 and pnpm 12) and Herdr installed.

```sh
git clone https://github.com/mintonnee/cc-timeline-mod.git
cd cc-timeline-mod
mise install
pnpm install
pnpm sync:herdr
herdr-app do layout.switch '{"name":"main-timeline"}'
```

`pnpm sync:herdr` copies the mod into `~/.config/herdr-app/mods` and adds the tab bar toggle.
Herdr's own mods and layouts are read-only, so it derives clones of the ones the app ships: the `tabs-timeline` mod (Herdr's `tabs` with the Timeline button) and the `main-timeline` layout (Herdr's `main`, using that mod, with the timeline in the right panel).
Run it again after a Herdr update to pick up its changes; it stops with an error if Herdr's `tabs` mod no longer looks as expected.

Without the layout, open the panel as a pane beside the focused terminal:

```sh
herdr-app do pane.split '{"direction":"right","mod":"agent-timeline"}'
```

`node scripts/sync-herdr.mjs --remove` deletes everything the script installed; `herdr-app do layout.switch '{"name":"main"}'` returns to Herdr's layout.

## How it fits together

| Part | Folder | What it does |
| --- | --- | --- |
| Claude Code mod | `claude/agent-timeline/` | Records turns and tool calls to `~/.claude/agent-timeline/` and draws the Timeline pane |
| Herdr mod | `herdr/agent-timeline/` | Watches that folder and draws the timeline of the focused agent |
| Sync script | `scripts/` | Copies the Herdr mod and derives the tab bar toggle |

The two mods share only files:

- `sessions/<sessionId>.json` holds one session's timeline (the newest 400 events), rewritten whole on each change.
- `heads/<sessionId>.json` is what the session list shows of a session: its folder, first and newest prompt, and whether a turn is running.
- `terminals/<address>.json` says which session a Herdr terminal (`HC_TERMINAL_ID`) is running.

## Development

```sh
mise install
pnpm install
claude --plugin-dir "$PWD/claude/agent-timeline"   # a session with the Claude Code mod loaded from here; it reloads on save
pnpm dev:herdr      # re-copy the Herdr mod on every save; the app hot-reloads it
pnpm test           # unit tests of the pure logic on both sides
pnpm verify         # tests, `claude plugin validate` and `herdr-app check`
pnpm typecheck      # needs the types Claude Code lays beside the mod once it has loaded it
```

The Herdr app does not hot-reload a symlinked mod folder, which is why the mod is copied.

The Herdr mod's editor types (`gpui-kit.d.ts`) are not committed: Herdr writes them for the running version into a mod folder each time it loads it.
`herdr-app check herdr/agent-timeline` writes them into this repository's folder.

## License

[MIT](LICENSE)
