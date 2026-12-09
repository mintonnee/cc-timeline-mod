// Derives the tab bar of the `main-timeline` layout from Herdr's own `sheet-tabs`
// mod. Herdr's mods are read-only (it restores them on every start), so the sync
// writes a patched copy. The patch changes only the panel buttons: Files, Changes
// and Timeline are drawn like the tabs (35px, rounded top, feet into the sheet on
// the one showing), and Timeline joins them while the layout has a timeline page.
// Each edit names the exact code it replaces: when a Herdr update changes that
// code the patch throws rather than guess.

export const SHEET_TABS = 'sheet-tabs'
export const TABS_CLONE = 'sheet-tabs-timeline'

const HELPERS = `// [label width, id, label, icon] of the panel buttons, in their order.
const PANEL_BUTTONS = [
  [26, "files", "Files", "mods/files/file.svg"],
  [48, "changes", "Changes", "mods/changes/changes.svg"],
  [50, "timeline", "Timeline", "mods/agent-timeline/timeline.svg"],
];

// The panels whose buttons show: the shared list, and the timeline page while this layout has one.
function panelsOf(root, list) {
  const timeline = findNode(root, "panel-body")?.children?.some(child => child.id === "timeline");
  return timeline && !list.includes("timeline") ? [...list, "timeline"] : list;
}

export default class Tabs extends View {`

const PANEL_BUTTON_OLD = `    const panelButton = (id, label, icon) => {
      const on = panel && !panel.hidden && body?.active === id;
      return h_flex().id(\`panel-\${id}\`).h(28).px(9).gap(6).flex_none().items_center().rounded(7)
        .accessibility_label(label).when(!panelLabels, el => el.tooltip(label))
        .text_size(12.5).when(on, el => el.bg(t.selected)).text_color(on ? t.foreground : t.muted)
        .hover(s => s.bg(t.hover)).on_mouse_down("left", stop)
        .on_click((_e, cx) => this.choosePanel(space, on ? null : id, cx)).child(svg(icon).size(14)).when(panelLabels, el => el.child(label));
    };`

// Drawn like a tab: the one showing takes the panel's color and feet into the sheet.
const PANEL_BUTTON_NEW = `    const panelFoot = side => svg(\`mods/sheet-tabs/foot-\${side}.svg\`).size(9).absolute().bottom(0).text_color(t.background);
    const panelButton = (id, label, icon) => {
      const on = panel && !panel.hidden && body?.active === id;
      return h_flex().id(\`panel-slot-\${id}\`).relative().h(TAB_HEIGHT).items_start().flex_none()
        .when(on && !compact, el => el.px(9))
        .child(h_flex().id(\`panel-\${id}\`).h(TAB_HEIGHT).px(13).gap(7).rounded_t(9).items_center().flex_none().text_size(12.5)
          .accessibility_label(label).when(!panelLabels, el => el.tooltip(label))
          .when(on, el => el.bg(t.background).font_medium()).when(!on, el => el.hover(s => s.bg(t.hover)))
          .text_color(on ? t.foreground : t.muted).on_mouse_down("left", stop)
          .on_click((_e, cx) => this.choosePanel(space, on ? null : id, cx)).child(svg(icon).size(14)).when(panelLabels, el => el.child(label)))
        .when(on && !compact, el => el.child(panelFoot("left").left(0)))
        .when(on && !compact, el => el.child(panelFoot("right").right(0)));
    };`

const EDITS = [
  ['export default class Tabs extends View {', HELPERS],
  [
    '    const enabled = shared("workspace.panels") ?? ["files", "changes"];',
    '    const enabled = panelsOf(root, shared("workspace.panels") ?? ["files", "changes"]);',
  ],
  [
    '    const right = compact ? 4 : 12;',
    // The last button's feet stay clear of the sheet's rounded corner (8px margin, 11px radius).
    '    const right = compact ? 4 : w?.buttons ? 12 : 19;',
  ],
  [
    `    const panelWidths = (enabled.includes("files") ? 64 : 0) + (enabled.includes("changes") ? 86 : 0);
    const iconWidths = enabled.filter(panel => panel === "files" || panel === "changes").length * 32;`,
    // 13px sides and a 14px icon, a 7px gap before a label, and 18px of feet on the one showing.
    `    const panelButtons = PANEL_BUTTONS.filter(([, id]) => enabled.includes(id));
    const panelWidths = panelButtons.reduce((sum, [width]) => sum + 47 + width, 18);
    const iconWidths = panelButtons.length * 40 + 18;`,
  ],
  [PANEL_BUTTON_OLD, PANEL_BUTTON_NEW],
  [
    `        .when(panelIcons && enabled.includes("files"), el => el.child(panelButton("files", "Files", "mods/files/file.svg")))
        .when(panelIcons && enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))`,
    '        .when(panelIcons, el => el.children(panelButtons.map(([, id, label, icon]) => panelButton(id, label, icon))))',
  ],
]

/** Herdr's sheet-tabs main.js with tab-shaped panel buttons and a Timeline one. */
export function patchTabs(source) {
  let out = source
  for (const [from, to] of EDITS) {
    const count = out.split(from).length - 1
    if (count !== 1) {
      throw new Error(`Herdr's ${SHEET_TABS} changed (${count === 0 ? 'missing' : 'repeated'}: ${JSON.stringify(from.split('\n')[0].trim())}); update scripts/sheet-tabs.mjs`)
    }
    out = out.replace(from, () => to)
  }
  return out
}
