// The timeline file's shape and the pure functions that build it. No engine
// calls here, so the same file runs under `node --test`.
//
// Files, under ~/.claude/agent-timeline/:
//   sessions/<sessionId>.json   one Timeline, rewritten whole on every change
//   heads/<sessionId>.json      one Head: what a list of sessions shows of it,
//                               rewritten when a turn starts or ends
//   terminals/<address>.json    { sessionId, at }: which session a Herdr
//                               terminal (HC_TERMINAL_ID) is running now

export const VERSION = 1
export const MAX_EVENTS = 400
// Long enough to be worth opening in the panel, short enough that MAX_EVENTS
// of them stay well under the 1 MiB the Herdr mod reads.
const TEXT_LIMIT = 1200
const SUMMARY_LIMIT = 600
const HEAD_LIMIT = 200

export type ToolState = 'running' | 'done' | 'error' | 'denied'

export type PromptEvent = {
  kind: 'prompt'
  /** The turn's id. */
  id: string
  at: number
  text: string
  /** The transcript row to scroll to: the row's id, as `$.ui.scroll` takes it. */
  target?: string
}

/** A turn or delivery nobody typed: a background task's notification, a schedule, another agent. */
export type NoticeEvent = {
  kind: 'notice'
  /** The turn's id when it started one, else an id of its own. */
  id: string
  at: number
  /** The submission's origin kind, as the engine names it (`task-notification`, ...). */
  origin: string
  text: string
  target?: string
}

export type ToolEvent = {
  kind: 'tool'
  /** The call's tool_use_id. */
  id: string
  at: number
  tool: string
  summary: string
  state: ToolState
  ms?: number
  /** Called from a subagent's loop, not the main one. */
  isSubagent?: true
}

export type EndEvent = {
  kind: 'end'
  id: string
  at: number
  reason: string
  ms: number
  answer: string
  /** The last row of the answer. */
  target?: string
}

export type TimelineEvent = PromptEvent | NoticeEvent | ToolEvent | EndEvent

export type Timeline = {
  version: typeof VERSION
  sessionId: string
  terminal: string | null
  cwd: string
  startedAt: number
  updatedAt: number
  /** The first prompt, kept here once the event itself has aged out. */
  title?: string
  events: TimelineEvent[]
}

/** A session as a list of sessions shows it, small enough to read many of. */
export type Head = {
  version: typeof VERSION
  sessionId: string
  terminal: string | null
  cwd: string
  startedAt: number
  updatedAt: number
  /** The first prompt, and the newest. */
  title: string
  last: string
  /** A turn is running. */
  isWorking: boolean
}

export function head(timeline: Timeline): Head {
  const prompts = timeline.events.filter(one => one.kind === 'prompt')
  const newest = timeline.events.findLast(
    one => one.kind === 'prompt' || one.kind === 'notice' || one.kind === 'end',
  )
  return {
    version: VERSION,
    sessionId: timeline.sessionId,
    terminal: timeline.terminal,
    cwd: timeline.cwd,
    startedAt: timeline.startedAt,
    updatedAt: timeline.updatedAt,
    title: timeline.title ?? clip(prompts[0]?.text ?? '', HEAD_LIMIT),
    last: clip(prompts.at(-1)?.text ?? '', HEAD_LIMIT),
    isWorking: newest !== undefined && newest.kind !== 'end',
  }
}

export function create(
  sessionId: string,
  cwd: string,
  terminal: string | null,
  now: number,
): Timeline {
  return {
    version: VERSION,
    sessionId,
    terminal,
    cwd,
    startedAt: now,
    updatedAt: now,
    events: [],
  }
}

/** Reads back what an earlier load of the mod stored; undefined if unusable. */
export function parse(
  text: string | undefined,
  sessionId: string,
): Timeline | undefined {
  if (!text) return undefined
  try {
    const value = JSON.parse(text) as Partial<Timeline>
    const isUsable =
      value.version === VERSION &&
      value.sessionId === sessionId &&
      Array.isArray(value.events)
    return isUsable ? (value as Timeline) : undefined
  } catch {
    return undefined
  }
}

export function append(
  timeline: Timeline,
  event: TimelineEvent,
  now: number,
): void {
  timeline.events.push(event)
  if (timeline.events.length > MAX_EVENTS) {
    timeline.events.splice(0, timeline.events.length - MAX_EVENTS)
  }
  timeline.updatedAt = now
}

export function settleTool(
  timeline: Timeline,
  id: string,
  state: ToolState,
  now: number,
): void {
  const event = timeline.events.findLast(
    one => one.kind === 'tool' && one.id === id,
  )
  if (event?.kind !== 'tool') return
  event.state = state
  event.ms = Math.max(0, now - event.at)
  timeline.updatedAt = now
}

/** One line, whitespace collapsed, cut with an ellipsis. */
export function clip(text: string, limit = TEXT_LIMIT): string {
  const line = text.replace(/\s+/g, ' ').trim()
  return line.length > limit ? `${line.slice(0, limit - 1)}…` : line
}

const PERSON_ORIGINS = new Set(['composer', 'bridge', 'sdk', 'unclassified'])

/** Whether a submission of this origin kind is the person's own prompt. */
export function isPersonOrigin(kind: string): boolean {
  return PERSON_ORIGINS.has(kind)
}

/**
 * A notification's words: its `<summary>` when it carries one (a task's does,
 * beside ids and paths nobody reads), else the text without its tags.
 */
export function noticeText(text: string): string {
  const summary = /<summary>([\s\S]*?)<\/summary>/.exec(text)?.[1]
  return clip((summary ?? text).replace(/<\/?[\w-]+>/g, ' '))
}

const SUMMARY_FIELDS = [
  'command',
  'file_path',
  'notebook_path',
  'pattern',
  'description',
  'query',
  'url',
  'skill',
  'prompt',
] as const

/** The most telling string argument of a tool call, as one short line. */
export function summarize(input: Readonly<Record<string, unknown>>): string {
  for (const field of SUMMARY_FIELDS) {
    const value = input[field]
    if (typeof value === 'string' && value.trim() !== '') {
      return clip(value, SUMMARY_LIMIT)
    }
  }
  return ''
}

/** A terminal address safe to use as a file name, else null. */
export function terminalName(address: string | undefined): string | null {
  return address !== undefined && /^[\w.-]{1,64}$/.test(address)
    ? address
    : null
}

const ROW_ID = /^[\w-]{1,128}$/

/** Whether `id` can name a transcript row (it is typed into a slash command). */
export function isRowId(id: string): boolean {
  return ROW_ID.test(id)
}

/**
 * Gives the turn that just opened the row its prompt was stored as, when that
 * row is appended after the turn started. True when a turn took it.
 */
export function targetOpenTurn(
  timeline: Timeline,
  target: string,
  now: number,
): boolean {
  const event = timeline.events.findLast(
    one => one.kind === 'prompt' || one.kind === 'notice',
  )
  const isOpen =
    event !== undefined &&
    event.target === undefined &&
    now - event.at < 5000 &&
    timeline.events.at(-1) === event
  if (!isOpen) return false
  event.target = target
  timeline.updatedAt = now
  return true
}

/** One line of the Claude Code pane: a prompt, a notice, a run of tool calls or a turn's end. */
export type PaneRow =
  | { kind: 'prompt' | 'notice'; id: string; at: number; text: string; origin?: string; target?: string }
  | { kind: 'tools'; id: string; at: number; tools: ToolEvent[]; names: string; isRunning: boolean; failed: number }
  | { kind: 'end'; id: string; at: number; text: string; reason: string; ms: number; target?: string }

/** Tool calls between two other events fold into one row, named by their tools, most used first. */
export function paneRows(timeline: Timeline): PaneRow[] {
  const rows: PaneRow[] = []
  let run: ToolEvent[] = []
  const flush = () => {
    const first = run[0]
    if (first === undefined) return
    const counts = new Map<string, number>()
    for (const one of run) counts.set(one.tool, (counts.get(one.tool) ?? 0) + 1)
    const names = [...counts]
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => (count > 1 ? `${name} ${count}` : name))
      .join(' · ')
    rows.push({
      kind: 'tools',
      id: `${first.id}:tools`,
      at: first.at,
      tools: run,
      names,
      isRunning: run.some(one => one.state === 'running'),
      failed: run.filter(one => one.state === 'error' || one.state === 'denied').length,
    })
    run = []
  }
  for (const event of timeline.events) {
    if (event.kind === 'tool') {
      run.push(event)
      continue
    }
    flush()
    if (event.kind === 'end') {
      rows.push({
        kind: 'end',
        id: event.id,
        at: event.at,
        text: event.answer,
        reason: event.reason,
        ms: event.ms,
        ...(event.target === undefined ? {} : { target: event.target }),
      })
    } else {
      rows.push({
        kind: event.kind,
        id: event.id,
        at: event.at,
        text: event.text,
        ...(event.kind === 'notice' ? { origin: event.origin } : {}),
        ...(event.target === undefined ? {} : { target: event.target }),
      })
    }
  }
  flush()
  return rows
}

/** "850ms", "12s", "3m 4s". */
export function formatMs(ms: number): string {
  if (ms < 1000) return `${Math.round(ms)}ms`
  const seconds = Math.round(ms / 1000)
  if (seconds < 60) return `${seconds}s`
  return `${Math.floor(seconds / 60)}m ${seconds % 60}s`
}

/** The local time of day, "14:05". */
export function formatClock(at: number): string {
  const date = new Date(at)
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`
}

/** A transcript row as `$.session.messages({ last })` reads it: the parts a restore uses. */
export type TranscriptRow = {
  role: 'user' | 'assistant'
  text: string
  uuid?: string
  toolUses: readonly { tool_use_id: string; tool: string; input: Readonly<Record<string, unknown>>; text?: string; isError?: boolean }[]
  toolResults?: readonly unknown[]
}

/**
 * Rebuilds the events of a session the mod never recorded (one from before it
 * was installed, resumed with /resume) from its transcript. The transcript
 * holds no times, so every event gets `now` and turns no duration.
 */
export function restore(timeline: Timeline, rows: readonly TranscriptRow[], now: number): void {
  let answer: { text: string; uuid?: string } | undefined
  let isTurnOpen = false
  const endTurn = () => {
    if (!isTurnOpen) return
    append(timeline, {
      kind: 'end',
      id: `${answer?.uuid ?? `restored-${timeline.events.length}`}:end`,
      at: now,
      reason: 'answer',
      ms: 0,
      answer: clip(answer?.text ?? ''),
      ...(answer?.uuid === undefined ? {} : { target: answer.uuid }),
    }, now)
    answer = undefined
    isTurnOpen = false
  }
  for (const row of rows) {
    if (row.role === 'user') {
      // A row of tool results, or an empty one, is part of the turn.
      if (row.text.trim() === '' || (row.toolResults?.length ?? 0) > 0) continue
      endTurn()
      const id = row.uuid ?? `restored-${timeline.events.length}`
      const target = row.uuid === undefined ? {} : { target: row.uuid }
      const isNotice = /^\s*<[\w-]+>/.test(row.text)
      append(timeline, isNotice
        ? { kind: 'notice', id, at: now, origin: 'restored', text: noticeText(row.text), ...target }
        : { kind: 'prompt', id, at: now, text: clip(row.text), ...target }, now)
      isTurnOpen = true
      continue
    }
    for (const use of row.toolUses) {
      append(timeline, {
        kind: 'tool',
        id: use.tool_use_id,
        at: now,
        tool: use.tool,
        summary: summarize(use.input),
        state: use.isError === true ? 'error' : 'done',
      }, now)
    }
    if (row.text.trim() !== '') answer = { text: row.text, ...(row.uuid === undefined ? {} : { uuid: row.uuid }) }
  }
  endTurn()
}
