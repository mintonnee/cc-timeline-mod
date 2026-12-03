import assert from 'node:assert/strict'
import { test } from 'node:test'

import { isOurLayout, patchLayout, patchTabs } from '../scripts/timeline-layout.mjs'

const TABS = `const enabled = shared("workspace.panels") ?? ["files", "changes"];
svg("mods/tabs/win-min.svg")
      .when(enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))
`

test('the tabs clone gets a Timeline button after Changes and its own asset paths', () => {
  const out = patchTabs(TABS)
  assert.match(out, /\["files", "changes"\]\.concat\("timeline"\);/)
  assert.match(out, /mods\/tabs-timeline\/win-min\.svg/)
  assert.ok(out.indexOf('"Timeline"') > out.indexOf('"Changes"'))
})

test('a changed tabs mod is refused rather than patched wrong', () => {
  assert.throws(() => patchTabs('export default class Tabs {}'), /tabs mod changed/)
})

test('the layout clone stacks the timeline in the right panel once', () => {
  const main = {
    id: 'root', type: 'row',
    children: [
      { id: 'tabs', type: 'block', content: { mod: 'tabs' } },
      { id: 'panel-body', type: 'stack', active: 'files', children: [{ id: 'files', type: 'block', content: { mod: 'files' } }] },
    ],
  }
  const out = patchLayout(main)
  assert.equal(out.children[0].content.mod, 'tabs-timeline')
  assert.deepEqual(out.children[1].children.map(c => c.id), ['files', 'timeline'])
  assert.equal(isOurLayout(out), true)
  assert.equal(isOurLayout(main), false)
  assert.equal(main.children[0].content.mod, 'tabs')
  assert.deepEqual(patchLayout(out), out)
})
