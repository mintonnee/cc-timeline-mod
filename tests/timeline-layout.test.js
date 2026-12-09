import assert from 'node:assert/strict'
import { test } from 'node:test'

import { isPatched, patchLayout } from '../scripts/timeline-layout.mjs'

const main = () => ({
  id: 'root',
  type: 'row',
  children: [
    {
      id: 'work',
      type: 'column',
      children: [
        { id: 'tabs', type: 'block', size: { px: 46 }, window_drag: true, content: { mod: 'sheet-tabs' } },
        { id: 'panel', type: 'column', hidden: true, children: [
          { id: 'panel-body', type: 'stack', active: 'files', children: [{ id: 'files', type: 'block', content: { mod: 'files' } }] },
        ] },
      ],
    },
  ],
})

test("the tab bar becomes the sheet-tabs clone, in place", () => {
  const tabs = patchLayout(main()).children[0].children[0]
  assert.deepEqual(tabs, { id: 'tabs', type: 'block', size: { px: 46 }, window_drag: true, content: { mod: 'sheet-tabs-timeline' } })
})

test('the timeline page joins the panel stack', () => {
  const body = patchLayout(main()).children[0].children[1].children[0]
  assert.deepEqual(body.children.map(c => c.id), ['files', 'timeline'])
})

test('patching again changes nothing, and leaves the source alone', () => {
  const source = main()
  const once = patchLayout(source)
  assert.deepEqual(patchLayout(once), once)
  assert.equal(source.children[0].children[0].content.mod, 'sheet-tabs')
  assert.equal(isPatched(once), true)
  assert.equal(isPatched(source), false)
})

test("an earlier version's button block goes, and the tab-bar row it made with it", () => {
  const source = main()
  const work = source.children[0]
  const { size, ...tabs } = work.children[0]
  work.children[0] = { id: 'tab-bar', type: 'row', size, resizable: false, children: [tabs, { id: 'timeline-button', type: 'block', size: { px: 100 }, content: { mod: 'timeline-button' } }] }
  assert.equal(isPatched(source), true)
  assert.deepEqual(patchLayout(source), patchLayout(main()))
})

test("another mod's tab-bar row stays, without the old button", () => {
  const source = main()
  const work = source.children[0]
  work.children[0] = { id: 'tab-bar', type: 'row', children: [work.children[0], { id: 'other-button', type: 'block', content: { mod: 'other' } }, { id: 'timeline-button', type: 'block', content: { mod: 'timeline-button' } }] }
  const bar = patchLayout(source).children[0].children[0]
  assert.deepEqual(bar.children.map(c => c.id), ['tabs', 'other-button'])
})

test("a layout from an older Herdr's tab bar is refused", () => {
  const source = main()
  source.children[0].children[0].content.mod = 'tabs'
  assert.throws(() => patchLayout(source), /--rebuild/)
})

test("a layout without Herdr's tab bar is refused", () => {
  assert.throws(() => patchLayout({ id: 'root', type: 'row', children: [] }), /no 'tabs' node/)
})

test('the timeline page is bare when the pages beside it are', () => {
  const source = main()
  source.children[0].children[1].children[0].children[0].content.props = { bare: true }
  const page = patchLayout(source).children[0].children[1].children[0].children[1]
  assert.deepEqual(page.content, { mod: 'agent-timeline', props: { bare: true } })
  assert.deepEqual(patchLayout(patchLayout(main())).children[0].children[1].children[0].children[1].content, { mod: 'agent-timeline' })
})
