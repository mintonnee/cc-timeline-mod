import assert from 'node:assert/strict'
import { test } from 'node:test'

import {
  MAX_EVENTS,
  append,
  clip,
  create,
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
} from '../claude/agent-timeline/hooks/timeline.ts'

test('a stored timeline reads back only for its own session and version', () => {
  const timeline = create('s1', '/repo', 't2', 1000)
  const text = JSON.stringify(timeline)

  assert.deepEqual(parse(text, 's1'), timeline)
  assert.equal(parse(text, 's2'), undefined)
  assert.equal(parse(text.slice(0, 20), 's1'), undefined)
  assert.equal(parse(JSON.stringify({ ...timeline, version: 0 }), 's1'), undefined)
  assert.equal(parse(undefined, 's1'), undefined)
})

test('events are kept up to the newest MAX_EVENTS', () => {
  const timeline = create('s1', '/repo', null, 0)
  for (let i = 0; i < MAX_EVENTS + 5; i++) {
    append(timeline, { kind: 'prompt', id: `turn-${i}`, at: i, text: '' }, i)
  }

  assert.equal(timeline.events.length, MAX_EVENTS)
  assert.equal(timeline.events[0]?.id, 'turn-5')
  assert.equal(timeline.updatedAt, MAX_EVENTS + 4)
})

test('a tool call settles with its state and how long it ran', () => {
  const timeline = create('s1', '/repo', null, 0)
  append(
    timeline,
    { kind: 'tool', id: 'a', at: 100, tool: 'Bash', summary: 'ls', state: 'running' },
    100,
  )

  settleTool(timeline, 'a', 'error', 350)
  settleTool(timeline, 'unknown', 'done', 400)

  assert.deepEqual(timeline.events[0], {
    kind: 'tool',
    id: 'a',
    at: 100,
    tool: 'Bash',
    summary: 'ls',
    state: 'error',
    ms: 250,
  })
  assert.equal(timeline.updatedAt, 350)
})

test('text is clipped to one line', () => {
  assert.equal(clip('  fix\n\n the   bug '), 'fix the bug')
  assert.equal(clip('abcdef', 4), 'abc…')
})

test('a tool call is summarized by its most telling argument', () => {
  assert.equal(summarize({ command: 'pnpm test', description: 'Run tests' }), 'pnpm test')
  assert.equal(summarize({ file_path: '/repo/a.ts', old_string: 'x' }), '/repo/a.ts')
  assert.equal(summarize({ count: 3, command: '   ' }), '')
})

test('only a plain terminal address names a pointer file', () => {
  assert.equal(terminalName('t2'), 't2')
  assert.equal(terminalName('vps/t7'), null)
  assert.equal(terminalName('../x'), null)
  assert.equal(terminalName(undefined), null)
})

test('only the channels a person types in count as a prompt', () => {
  assert.equal(isPersonOrigin('composer'), true)
  assert.equal(isPersonOrigin('bridge'), true)
  assert.equal(isPersonOrigin('task-notification'), false)
  assert.equal(isPersonOrigin('scheduled-trigger'), false)
})

test('a notification reads without its tags', () => {
  assert.equal(
    noticeText('<task-notification>\nThe build <b>finished</b>.\n</task-notification>'),
    'The build finished .',
  )
})

test('a task notification reads as its summary', () => {
  assert.equal(
    noticeText('<task-notification><task-id>b1</task-id><output-file>/tmp/x</output-file><summary>Background command "build" completed (exit code 0)</summary></task-notification>'),
    'Background command "build" completed (exit code 0)',
  )
})

test('a prompt row stored after its turn started is given to that turn alone', () => {
  const timeline = create('s1', '/repo', null, 0)
  append(timeline, { kind: 'prompt', id: 'turn-1', at: 1000, text: 'hi' }, 1000)

  assert.equal(targetOpenTurn(timeline, 'row-1', 1200), true)
  assert.equal(timeline.events[0]?.kind === 'prompt' && timeline.events[0].target, 'row-1')
  assert.equal(targetOpenTurn(timeline, 'row-2', 1300), false)

  append(timeline, { kind: 'prompt', id: 'turn-2', at: 2000, text: 'old' }, 2000)
  assert.equal(targetOpenTurn(timeline, 'row-3', 9000), false)
})

test('a row id is plain enough to type into a command', () => {
  assert.equal(isRowId('toolu_01XF7bSnX5GFpCVfTKzG6hFj'), true)
  assert.equal(isRowId('7e084662-9aec-4e1b-af17-011662f5e115'), true)
  assert.equal(isRowId('x; rm -rf /'), false)
  assert.equal(isRowId(''), false)
})

test('a head carries the first and newest prompt and whether a turn is running', () => {
  const timeline = create('s1', '/repo', 't2', 0)
  assert.equal(head(timeline).title, '')

  append(timeline, { kind: 'prompt', id: 'turn-1', at: 1, text: 'first' }, 1)
  append(timeline, { kind: 'end', id: 'turn-1:end', at: 2, reason: 'answer', ms: 1, answer: 'ok' }, 2)
  assert.equal(head(timeline).isWorking, false)

  append(timeline, { kind: 'prompt', id: 'turn-2', at: 3, text: 'second' }, 3)
  append(timeline, { kind: 'tool', id: 'a', at: 4, tool: 'Bash', summary: 'ls', state: 'running' }, 4)
  assert.deepEqual(head(timeline), {
    version: 1, sessionId: 's1', terminal: 't2', cwd: '/repo', startedAt: 0, updatedAt: 4,
    title: 'first', last: 'second', isWorking: true,
  })

  timeline.title = 'kept'
  assert.equal(head(timeline).title, 'kept')
})

test('paneRows folds a run of tool calls into one row', () => {
  const timeline = create('s', '/tmp', null, 0)
  append(timeline, { kind: 'prompt', id: 't1', at: 1, text: 'hi' }, 1)
  append(timeline, { kind: 'tool', id: 'a', at: 2, tool: 'Bash', summary: '', state: 'done' }, 2)
  append(timeline, { kind: 'tool', id: 'b', at: 3, tool: 'Read', summary: '', state: 'error' }, 3)
  append(timeline, { kind: 'tool', id: 'c', at: 4, tool: 'Bash', summary: '', state: 'running' }, 4)
  append(timeline, { kind: 'end', id: 't1:end', at: 5, reason: 'answer', ms: 4, answer: 'ok' }, 5)
  const rows = paneRows(timeline)
  assert.deepEqual(rows.map(row => row.kind), ['prompt', 'tools', 'end'])
  const tools = rows[1]
  assert.equal(tools?.kind, 'tools')
  if (tools?.kind !== 'tools') return
  assert.equal(tools.names, 'Bash 2 · Read')
  assert.equal(tools.failed, 1)
  assert.equal(tools.isRunning, true)
})

test('restore rebuilds turns from a transcript the mod never recorded', () => {
  const timeline = create('s', '/tmp', null, 0)
  restore(timeline, [
    { role: 'user', text: 'fix the bug', uuid: 'u1', toolUses: [] },
    { role: 'assistant', text: 'Looking.', uuid: 'a1', toolUses: [
      { tool_use_id: 't1', tool: 'Read', input: { file_path: '/x.ts' } },
      { tool_use_id: 't2', tool: 'Bash', input: { command: 'false' }, isError: true },
    ] },
    { role: 'user', text: '', uuid: 'r1', toolUses: [], toolResults: [{}] },
    { role: 'assistant', text: 'Fixed it.', uuid: 'a2', toolUses: [] },
    { role: 'user', text: '<task-notification><summary>build done</summary></task-notification>', uuid: 'u2', toolUses: [] },
  ], 7)
  assert.deepEqual(timeline.events.map(e => e.kind), ['prompt', 'tool', 'tool', 'end', 'notice', 'end'])
  const [prompt, read, bash, end, notice] = timeline.events
  assert.equal(prompt?.kind === 'prompt' && prompt.target, 'u1')
  assert.equal(read?.kind === 'tool' && read.summary, '/x.ts')
  assert.equal(bash?.kind === 'tool' && bash.state, 'error')
  assert.equal(end?.kind === 'end' && end.answer, 'Fixed it.')
  assert.equal(end?.kind === 'end' && end.target, 'a2')
  assert.equal(notice?.kind === 'notice' && notice.text, 'build done')
  assert.ok(timeline.events.every(e => e.at === 7))
})
