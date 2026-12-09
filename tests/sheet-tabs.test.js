import assert from 'node:assert/strict'
import { test } from 'node:test'

import { patchTabs } from '../scripts/sheet-tabs.mjs'

// The lines of Herdr's sheet-tabs the patch replaces, between lines it keeps.
const source = [
  'export default class Tabs extends View {',
  '    const enabled = shared("workspace.panels") ?? ["files", "changes"];',
  '    const right = compact ? 4 : 12;',
  '    const panelWidths = (enabled.includes("files") ? 64 : 0) + (enabled.includes("changes") ? 86 : 0);',
  '    const iconWidths = enabled.filter(panel => panel === "files" || panel === "changes").length * 32;',
  '    const panelButton = (id, label, icon) => {',
  '      const on = panel && !panel.hidden && body?.active === id;',
  '      return h_flex().id(`panel-${id}`).h(28).px(9).gap(6).flex_none().items_center().rounded(7)',
  '        .accessibility_label(label).when(!panelLabels, el => el.tooltip(label))',
  '        .text_size(12.5).when(on, el => el.bg(t.selected)).text_color(on ? t.foreground : t.muted)',
  '        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)',
  '        .on_click((_e, cx) => this.choosePanel(space, on ? null : id, cx)).child(svg(icon).size(14)).when(panelLabels, el => el.child(label));',
  '    };',
  '      .child(h_flex().h(TAB_HEIGHT).self_end().flex_none().items_center()',
  '        .when(panelIcons && enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))',
  '        .when(panelIcons && enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))',
  '        .when(w?.buttons, el => el)',
].join('\n')

test('panel buttons are drawn like tabs, with Timeline among them', () => {
  const out = patchTabs(source)
  assert.match(out, /\.h\(TAB_HEIGHT\)\.px\(13\)\.gap\(7\)\.rounded_t\(9\)/)
  assert.match(out, /panelFoot\("left"\)/)
  assert.match(out, /"timeline", "Timeline", "mods\/agent-timeline\/timeline.svg"/)
  assert.match(out, /const enabled = panelsOf\(root, /)
  assert.match(out, /el\.children\(panelButtons\.map/)
  assert.doesNotMatch(out, /bg\(t\.selected\)/)
  assert.ok(out.endsWith('        .when(w?.buttons, el => el)'))
})

test('a Herdr whose code moved on is refused, not guessed at', () => {
  assert.throws(() => patchTabs(source.replace('rounded(7)', 'rounded(8)')), /sheet-tabs changed \(missing/)
  assert.throws(() => patchTabs(`${source}\n${'    const right = compact ? 4 : 12;'}`), /repeated/)
})
