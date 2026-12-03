import { atom, read, update } from 'claude-code'
import type { EngineInterface, Register } from 'claude-code'

import {
  append,
  clip,
  create,
  formatClock,
  formatMs,
  head,
  isPersonOrigin,
  isRowId,
  noticeText,
  paneRows,
  parse,
  restore,
  settleTool,
  summarize,
  targetOpenTurn,
  terminalName,
} from './timeline.ts'
import type { PaneRow, Timeline, ToolState } from './timeline.ts'

const FOLDER = '.claude/agent-timeline'
const PANE = 'timeline'
const TITLE = 'Timeline'

// The pane reads `revision` to redraw when the timeline changes; the rows
// themselves are the module's timeline, read back after a reload.
const revision = atom({ plugin: 'agent-timeline', key: 'revision' } as const, 0)
const expanded = atom(
  { plugin: 'agent-timeline', key: 'expanded' } as const,
  [],
  { shape: 'expanded-1' },
)

type Open = {
  sessionId: string
  path: string
  headPath: string
  ready: Promise<Timeline>
}

// Module variables start over on a reload; the session's file is read back.
let open: Open | undefined
// The origin of a submission that is about to start a turn, when not the person's.
let pendingOrigin: string | undefined
// The transcript rows a turn's prompt and answer were stored as, for scrolling
// to them: the prompt's until its turn starts, the answer's last until it ends.
let promptRow: string | undefined
let answerRow: string | undefined
let isWriteQueued = false
let writes: Promise<void> = Promise.resolve()

async function load(
  $: EngineInterface,
  sessionId: string,
  root: string,
  path: string,
): Promise<Timeline> {
  const now = await $.clock.now()
  const terminal = terminalName(await $.env.get('HC_TERMINAL_ID'))
  const stored = await $.fs.read(path).catch(() => undefined)
  const timeline =
    parse(stored, sessionId) ??
    create(sessionId, await $.session.cwd(), terminal, now)
  timeline.terminal = terminal
  if (terminal !== null) {
    await $.fs.write(
      `${root}/terminals/${terminal}.json`,
      JSON.stringify({ sessionId, at: now }),
    )
  }
  return timeline
}

/** The running session's timeline; a /clear or a resume opens another. */
async function current($: EngineInterface): Promise<Open> {
  const sessionId = await $.session.id()
  if (open?.sessionId === sessionId) return open
  const home = await $.env.get('HOME')
  if (home === undefined) throw new Error('HOME is not set')
  const root = `${home}/${FOLDER}`
  const path = `${root}/sessions/${sessionId}.json`
  open = {
    sessionId,
    path,
    headPath: `${root}/heads/${sessionId}.json`,
    ready: load($, sessionId, root, path),
  }
  return open
}

/** Writes the file, one write standing for every change made before it runs. */
function save($: EngineInterface, target: Open): Promise<void> {
  if (isWriteQueued) return writes
  isWriteQueued = true
  writes = writes
    .then(async () => {
      isWriteQueued = false
      await $.fs.write(target.path, JSON.stringify(await target.ready))
    })
    .catch(() => undefined)
  return writes
}

// The newest transcript rows a restore reads.
const RESTORE_ROWS = 400

/**
 * After /resume, /clear or /branch the process runs another session: the
 * timeline, the Herdr terminal's pointer and the pane follow it. A session the
 * mod never recorded is rebuilt from its transcript.
 */
async function follow($: EngineInterface): Promise<void> {
  open = undefined
  pendingOrigin = undefined
  promptRow = undefined
  answerRow = undefined
  try {
    const timeline = await (await current($)).ready
    if (timeline.events.length === 0) {
      const rows = await $.session.messages({ last: RESTORE_ROWS })
      if (Array.isArray(rows) && rows.length > 0) {
        await record($, (target, now) => restore(target, rows, now), true)
        return
      }
    }
  } catch (error) {
    $.ui.log(`agent-timeline: not restored: ${String(error)}`, { to: 'debug' })
  }
  await record($, () => undefined, true)
}

/**
 * Recording never gets in the way of the event it records. `isTurnEdge` also
 * rewrites the session's head, which changes only where a turn starts or ends.
 */
async function record(
  $: EngineInterface,
  change: (timeline: Timeline, now: number) => void,
  isTurnEdge = false,
): Promise<void> {
  try {
    const target = await current($)
    const timeline = await target.ready
    change(timeline, await $.clock.now())
    await update($, revision, n => (n ?? 0) + 1)
    await save($, target)
    if (isTurnEdge) {
      const summary = head(timeline)
      if (summary.title !== '') timeline.title = summary.title
      await $.fs.write(target.headPath, JSON.stringify(summary))
    }
  } catch (error) {
    $.ui.log(`agent-timeline: not recorded: ${String(error)}`, { to: 'debug' })
  }
}

export const register: Register = on => {
  on('session.start', async ($, e, next) => {
    await record($, () => undefined, true)
    // Typed into this terminal by the Herdr panel's focus button (`hc send`).
    await $.command.register({
      name: 'timeline-jump',
      description: 'Scrolls the transcript to a row of the agent timeline',
      argumentHint: '<row id>',
      immediate: true,
    })
    await $.command.register({
      name: 'timeline',
      description: 'Shows or hides the Timeline pane',
      immediate: true,
    })
    // Unasked, so the surface seats it only where there is room for a sidebar;
    // on the desktop app it joins the panes beside Files and Changes.
    void $.ui.open({ id: PANE, title: TITLE })
    return next(e)
  })

  // Follows the swap, never holds it up: a failure here still lets it run.
  on('session.load', async ($, e, next) => {
    const loaded = await next(e)
    if (loaded.id !== undefined) await follow($)
    return loaded
  }).catch(($, e, next) => next(e))

  on('command.run', { command: 'timeline' }, async $ => {
    const isOpen = (await $.ui.panes()).some(pane => pane.id === PANE)
    if (isOpen) {
      await $.ui.close({ id: PANE })
      return {}
    }
    await $.ui.open({ id: PANE, title: TITLE })
    return {}
  })

  on('ui.render', { component: 'Pane', requestId: PANE }, async ($, e) => {
    const { Box, Text, Button } = $.ui.resolve(e)
    await read($, revision)
    const opened = new Set(await read($, expanded))
    const timeline = open === undefined ? undefined : await open.ready
    const rows = timeline === undefined ? [] : paneRows(timeline)
    const width = Math.max(20, e.props.bodyColumns)

    const toggle = (id: string) =>
      update($, expanded, list =>
        list.includes(id) ? list.filter(one => one !== id) : [...list, id].slice(-200),
      )
    const jump = (target: string) => {
      void $.ui.scroll({ to: { requestId: target }, block: 'start' })
    }

    if (rows.length === 0) {
      return (
        <Box flexDirection="column">
          <Text dimColor>No turns yet in this session.</Text>
        </Box>
      )
    }

    if (e.props.placement === 'widget') {
      const last = rows.findLast(row => row.kind === 'prompt')
      const isWorking = rows.at(-1)?.kind !== 'end'
      return (
        <Box flexDirection="column">
          <Text bold>{isWorking ? '● working' : '○ idle'} · {rows.length} rows</Text>
          {last !== undefined && last.kind === 'prompt' && (
            <Text dimColor maxLines={2}>{last.text}</Text>
          )}
        </Box>
      )
    }

    const mark = (row: PaneRow): string => {
      switch (row.kind) {
        case 'prompt':
          return '›'
        case 'notice':
          return '◆'
        case 'tools':
          return row.isRunning ? '◌' : row.failed > 0 ? '✗' : '⚙'
        case 'end':
          return row.reason === 'answer' ? '✓' : '■'
      }
    }

    const label = (row: PaneRow): string => {
      switch (row.kind) {
        case 'prompt':
          return row.text
        case 'notice':
          return `${row.origin ?? 'notice'}: ${row.text}`
        case 'tools':
          return `${row.tools.length} tool${row.tools.length === 1 ? '' : 's'} · ${row.names}${row.failed > 0 ? ` · ${row.failed} failed` : ''}`
        case 'end':
          return row.text === '' ? `${row.reason} · ${formatMs(row.ms)}` : row.text
      }
    }

    return (
      <Box flexDirection="column" width={width}>
        {rows.map(row => {
          const isOpen = opened.has(row.id)
          const target = row.kind === 'tools' ? undefined : row.target
          return (
            <Box key={row.id} flexDirection="column" marginBottom={row.kind === 'end' ? 1 : 0}>
              <Box flexDirection="row">
                <Text dimColor>{formatClock(row.at)} </Text>
                {target !== undefined ? (
                  <Button key={`${row.id}:jump`} label="↗" plain dimColor onPress={() => jump(target)} />
                ) : (
                  <Text> </Text>
                )}
                <Text> </Text>
                <Button
                  key={row.id}
                  plain
                  dimColor={row.kind === 'tools'}
                  onPress={() => toggle(row.id)}
                >
                  <Text bold={row.kind === 'prompt'}>{mark(row)} </Text>
                  <Text>{isOpen && row.kind !== 'tools' ? label(row) : label(row).slice(0, Math.max(10, width - 12))}</Text>
                </Button>
              </Box>
              {isOpen && row.kind === 'tools' && (
                <Box flexDirection="column" paddingLeft={8}>
                  {row.tools.map(tool => (
                    <Text key={tool.id} dimColor={tool.state === 'done'} maxLines={1}>
                      {tool.state === 'running' ? '◌' : tool.state === 'done' ? '·' : '✗'} {tool.tool}
                      {tool.isSubagent ? ' (sub)' : ''} {tool.summary}
                      {tool.ms === undefined ? '' : ` ${formatMs(tool.ms)}`}
                    </Text>
                  ))}
                </Box>
              )}
            </Box>
          )
        })}
      </Box>
    )
  })

  on('command.run', { command: 'timeline-jump' }, async ($, e) => {
    const id = e.args.trim()
    if (!isRowId(id)) return { text: 'Usage: /timeline-jump <row id>' }
    const moved = await $.ui.scroll({ to: { requestId: id }, block: 'start' })
    return moved.deny === undefined
      ? {}
      : { text: `agent-timeline: could not scroll there: ${moved.deny}` }
  })

  on('session.append', { door: 'prompt' }, async ($, e, next) => {
    if (e.agentId === undefined) {
      let isTaken = false
      await record($, (timeline, now) => {
        isTaken = targetOpenTurn(timeline, e.uuid, now)
      })
      promptRow = isTaken ? undefined : e.uuid
    }
    return next(e)
  })

  on('session.append', { door: 'response' }, ($, e, next) => {
    if (e.agentId === undefined) answerRow = e.uuid
    return next(e)
  })

  on('prompt.submit', async ($, e, next) => {
    const origin = e.origin.kind
    if (isPersonOrigin(origin)) {
      if (e.turnId === undefined) pendingOrigin = undefined
    } else if (e.turnId === undefined) {
      pendingOrigin = origin
    } else {
      // Delivered into the running turn: it starts none, so it is recorded here.
      await record($, (timeline, now) =>
        append(
          timeline,
          {
            kind: 'notice',
            id: `${e.turnId}:notice:${now}`,
            at: now,
            origin,
            text: noticeText(e.text),
          },
          now,
        ),
      )
    }
    return next(e)
  })

  on('turn.start', async ($, e, next) => {
    if (e.agentId === undefined) {
      const origin = pendingOrigin
      const target = promptRow === undefined ? {} : { target: promptRow }
      pendingOrigin = undefined
      promptRow = undefined
      answerRow = undefined
      await record($, (timeline, now) =>
        append(
          timeline,
          origin === undefined
            ? {
                kind: 'prompt',
                id: e.turnId,
                at: now,
                text: clip(e.text),
                ...target,
              }
            : {
                kind: 'notice',
                id: e.turnId,
                at: now,
                origin,
                text: noticeText(e.text),
                ...target,
              },
          now,
        ),
        true,
      )
    }
    return next(e)
  })

  on('tool.call', async ($, e, next) => {
    const id = e.tool_use_id
    await record($, (timeline, now) =>
      append(
        timeline,
        {
          kind: 'tool',
          id,
          at: now,
          tool: String(e.tool),
          summary: summarize(e as unknown as Record<string, unknown>),
          state: 'running',
          ...(e.agentId === undefined ? {} : { isSubagent: true as const }),
        },
        now,
      ),
    )
    let state: ToolState = 'error'
    try {
      const ran = await next(e)
      if (ran.deny !== undefined) state = 'denied'
      else if (ran.isError !== true) state = 'done'
      return ran
    } finally {
      await record($, (timeline, now) => settleTool(timeline, id, state, now))
    }
  })

  on('turn.complete', async ($, e, next) => {
    if (e.agentId === undefined) {
      await record($, (timeline, now) =>
        append(
          timeline,
          {
            kind: 'end',
            id: `${e.turnId}:end`,
            at: now,
            reason: e.reason,
            ms: e.durationMs,
            answer: clip(e.answer),
            ...(answerRow === undefined ? {} : { target: answerRow }),
          },
          now,
        ),
        true,
      )
    }
    return next(e)
  })
}
