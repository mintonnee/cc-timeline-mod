import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  HEIGHT,
  countLines,
  describeEnd,
  expansion,
  folderName,
  formatAgo,
  formatDuration,
  isOnFocusButton,
  jumpTarget,
  noticeLabel,
  parseHead,
  parsePointer,
  parseTimeline,
  resumeCommand,
  sortHeads,
  toRows,
} from '../herdr/timeline/mods/agent-timeline/model.js'

const timeline = {
  version: 1,
  sessionId: 's1',
  events: [
    { kind: 'prompt', id: 'turn-1', at: 1, text: 'fix it' },
    { kind: 'tool', id: 'a', at: 2, tool: 'Bash', summary: 'ls', state: 'done', ms: 12 },
    { kind: 'tool', id: 'a', at: 3, tool: 'Bash', summary: 'ls', state: 'done', ms: 12 },
    { kind: 'end', id: 'turn-1:end', at: 4, reason: 'answer', ms: 4000, answer: 'Fixed.' },
  ],
}

test('a half-written or foreign file parses as nothing', () => {
  const text = JSON.stringify(timeline)

  assert.deepEqual(parseTimeline(text), timeline)
  assert.equal(parseTimeline(text.slice(0, 30)), null)
  assert.equal(parseTimeline(JSON.stringify({ ...timeline, version: 2 })), null)
  assert.equal(parseTimeline(null), null)
})

test('a pointer names a session only by a plain id', () => {
  assert.equal(parsePointer('{"sessionId":"abc-123","at":1}')?.sessionId, 'abc-123')
  assert.equal(parsePointer('{"sessionId":"../../etc"}'), null)
  assert.equal(parsePointer('{'), null)
})

test('a run of tool calls is one row until it is opened', () => {
  const rows = toRows(timeline)

  assert.deepEqual(rows.map((row) => row.kind), ['prompt', 'tools', 'end'])
  assert.deepEqual(rows.map((row) => row.height), [HEIGHT.prompt, HEIGHT.tools, HEIGHT.end])
  assert.equal(rows[1].count, 2)
  assert.equal(rows[1].names, 'Bash 2')
  assert.equal(rows[1].ms, 24)
  assert.equal(rows[1].running, null)

  const open = toRows(timeline, new Set([rows[1].key]))
  assert.deepEqual(open.map((row) => row.kind), ['prompt', 'tools', 'tool', 'tool', 'end'])
  assert.equal(new Set(open.map((row) => row.key)).size, open.length)
  assert.deepEqual(toRows(null), [])
})

test('a run of tool calls says what is running and what failed', () => {
  const [group] = toRows({ events: [
    { kind: 'tool', id: 'a', at: 1, tool: 'Read', summary: 'a.ts', state: 'error', ms: 5 },
    { kind: 'tool', id: 'b', at: 2, tool: 'Bash', summary: 'pnpm test', state: 'running' },
  ] })

  assert.equal(group.running.summary, 'pnpm test')
  assert.equal(group.failed, 1)
  assert.equal(group.names, 'Read · Bash')
})

test('durations read short', () => {
  assert.equal(formatDuration(850), '850ms')
  assert.equal(formatDuration(12_400), '12s')
  assert.equal(formatDuration(185_000), '3m 05s')
  assert.equal(formatDuration(3_720_000), '1h 02m')
  assert.equal(formatDuration(undefined), '')
})

test('a turn end reads by its reason', () => {
  assert.deepEqual(describeEnd({ reason: 'answer', answer: 'Fixed.' }), { mark: '✓', text: 'Fixed.', failed: false })
  assert.equal(describeEnd({ reason: 'aborted', answer: '' }).text, 'Interrupted')
  assert.equal(describeEnd({ reason: 'error', answer: '' }).failed, true)
})

test('a notice is named by its origin and has its own height', () => {
  assert.equal(noticeLabel('task-notification'), 'Background task')
  assert.equal(noticeLabel('something-new'), 'Notification')
  assert.equal(toRows({ events: [{ kind: 'notice', id: 'n', at: 1, origin: 'peer', text: '' }] })[0].height, HEIGHT.notice)
})

test('wrapped lines are estimated from character widths, wide ones counted wider', () => {
  assert.equal(countLines('short', 300, 7, 13), 1)
  assert.equal(countLines('a'.repeat(100), 300, 7, 13), 3)
  assert.ok(countLines('가'.repeat(100), 300, 7, 13) > countLines('a'.repeat(100), 300, 7, 13))
  assert.equal(countLines('a'.repeat(100_000), 300, 7, 13), 30)
})

test('an expanded row is taller by its wrapped text, and a row with no text does not expand', () => {
  const events = [
    { kind: 'prompt', id: 'p', at: 1, text: 'word '.repeat(60) },
    { kind: 'tool', id: 't', at: 2, tool: 'Bash', summary: 'x'.repeat(300), state: 'done' },
  ]
  const [prompt, group, tool] = toRows({ events }, new Set(['tools-t']))

  assert.equal(expansion(group, 360), null)
  assert.ok(expansion(prompt, 360).height > prompt.height)
  assert.equal(expansion(tool, 360).height, tool.height + expansion(tool, 360).lines * 18 + 6)
  assert.ok(expansion(tool, 200).lines > expansion(tool, 600).lines)
  assert.equal(expansion({ ...tool, summary: '' }, 360), null)
})

test('a row scrolls to its place in the main transcript, when it has one', () => {
  assert.equal(jumpTarget({ kind: 'tool', id: 'toolu_1' }), 'toolu_1')
  assert.equal(jumpTarget({ kind: 'tool', id: 'toolu_2', isSubagent: true }), null)
  assert.equal(jumpTarget({ kind: 'prompt', id: 'turn', target: 'row-1' }), 'row-1')
  assert.equal(jumpTarget({ kind: 'prompt', id: 'turn' }), null)
  assert.equal(jumpTarget({ kind: 'tools', id: 'toolu_1' }), null)
})

test('only a press on the focus button, left of the time column, counts as one', () => {
  // 360 wide: the button spans 274..288.
  assert.equal(isOnFocusButton(281, 360), true)
  assert.equal(isOnFocusButton(120, 360), false)
  assert.equal(isOnFocusButton(320, 360), false)
  assert.equal(isOnFocusButton(undefined, 360), false)
})

test('the session list reads heads, newest first, one per session', () => {
  const head = { version: 1, sessionId: 'abc-1', cwd: '/repo/app', updatedAt: 5, title: 'fix it' }

  assert.deepEqual(parseHead(JSON.stringify(head)), head)
  assert.equal(parseHead(JSON.stringify({ ...head, sessionId: '--x; rm' })), null)
  assert.equal(parseHead(JSON.stringify({ ...head, version: 2 })), null)
  assert.equal(parseHead('{'), null)
  assert.deepEqual(
    sortHeads([head, null, { ...head, sessionId: 'b', updatedAt: 9 }, { ...head, updatedAt: 7 }]).map((one) => [one.sessionId, one.updatedAt]),
    [['b', 9], ['abc-1', 7]],
  )
})

test('a session is taken up again in the folder it ran in', () => {
  assert.deepEqual(resumeCommand({ sessionId: 'abc-1', cwd: '/repo/app' }), { argv: ['claude', '--resume', 'abc-1'], folder: '/repo/app' })
  assert.equal(folderName('/repo/app/'), 'app')
  assert.equal(folderName('/'), '/')
})

test('how long ago reads short', () => {
  const now = Date.UTC(2026, 10, 10, 12)
  assert.equal(formatAgo(now - 20_000, now), 'now')
  assert.equal(formatAgo(now - 5 * 60_000, now), '5m')
  assert.equal(formatAgo(now - 3 * 3_600_000, now), '3h')
  assert.equal(formatAgo(now - 2 * 86_400_000, now), '2d')
})
