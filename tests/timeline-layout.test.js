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
        { id: 'tabs', type: 'block', size: { px: 42 }, content: { mod: 'tabs' } },
        { id: 'panel', type: 'column', hidden: true, children: [
          { id: 'panel-body', type: 'stack', active: 'files', children: [{ id: 'files', type: 'block', content: { mod: 'files' } }] },
        ] },
      ],
    },
  ],
})

test("Herdr's tabs block moves, unchanged, into a tab-bar row with the button after it", () => {
  const out = patchLayout(main())
  const bar = out.children[0].children[0]
  assert.equal(bar.id, 'tab-bar')
  assert.deepEqual(bar.size, { px: 42 })
  assert.deepEqual(bar.children.map(c => c.id), ['tabs', 'timeline-button'])
  assert.deepEqual(bar.children[0], { id: 'tabs', type: 'block', content: { mod: 'tabs' } })
})

test('the timeline page joins the panel stack', () => {
  const body = patchLayout(main()).children[0].children[1].children[0]
  assert.deepEqual(body.children.map(c => c.id), ['files', 'timeline'])
})

test('patching again changes nothing, and leaves the source alone', () => {
  const source = main()
  const once = patchLayout(source)
  assert.deepEqual(patchLayout(once), once)
  assert.equal(source.children[0].children[0].id, 'tabs')
  assert.equal(isPatched(once), true)
  assert.equal(isPatched(source), false)
})

test("another mod's tab-bar row is reused, its buttons kept", () => {
  const source = main()
  const work = source.children[0]
  work.children[0] = { id: 'tab-bar', type: 'row', children: [work.children[0], { id: 'other-button', type: 'block', content: { mod: 'other' } }] }
  const bar = patchLayout(source).children[0].children[0]
  assert.deepEqual(bar.children.map(c => c.id), ['tabs', 'other-button', 'timeline-button'])
})

test("an earlier version's tabs clone goes back to Herdr's tabs", () => {
  const source = main()
  source.children[0].children[0].content.mod = 'tabs-timeline'
  assert.equal(isPatched(source), true)
  const bar = patchLayout(source).children[0].children[0]
  assert.equal(bar.children[0].content.mod, 'tabs')
})

test("a layout without Herdr's tab bar is refused", () => {
  assert.throws(() => patchLayout({ id: 'root', type: 'row', children: [] }), /no 'tabs' node/)
})
