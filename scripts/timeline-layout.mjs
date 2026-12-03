// Builds a Timeline toggle into Herdr's tab bar. Herdr's own mods and layouts
// are read-only (replaced on every start), so this derives clones of them from
// what the app ships: `tabs` -> `tabs-timeline`, with a Timeline button beside
// Files and Changes, and layout `main` -> `main-timeline`, whose right panel
// stacks the agent-timeline mod beside the files and changes ones.

export const TABS = 'tabs-timeline'
export const LAYOUT = 'main-timeline'
const PANEL_ID = 'timeline'

const ENABLED = 'const enabled = shared("workspace.panels") ?? ["files", "changes"];'
const CHANGES_BUTTON =
  '.when(enabled.includes("changes"), el => el.child(panelButton("changes", "Changes", "mods/changes/changes.svg")))'

/** The tabs mod's main.js with the Timeline button; throws where Herdr's code moved. */
export function patchTabs(source) {
  for (const anchor of [ENABLED, CHANGES_BUTTON]) {
    if (!source.includes(anchor)) {
      throw new Error(`Herdr's tabs mod changed: "${anchor.slice(0, 60)}…" is not in it`)
    }
  }
  return source
    .replaceAll('mods/tabs/', `mods/${TABS}/`)
    .replace(ENABLED, ENABLED.replace(/;$/, `.concat("${PANEL_ID}");`))
    .replace(
      CHANGES_BUTTON,
      `${CHANGES_BUTTON}\n      .child(panelButton("${PANEL_ID}", "Timeline", "mods/agent-timeline/timeline.svg"))`,
    )
}

function find(node, id) {
  if (node?.id === id) return node
  for (const child of node?.children ?? []) {
    const found = find(child, id)
    if (found) return found
  }
  return null
}

function renameMod(node, from, to) {
  if (node?.content?.mod === from) node.content.mod = to
  for (const child of node?.children ?? []) renameMod(child, from, to)
}

/** Layout `main` with the clone of tabs and a timeline block in the right panel. */
export function patchLayout(main) {
  const layout = structuredClone(main)
  const body = find(layout, 'panel-body')
  if (body?.type !== 'stack' || !Array.isArray(body.children)) {
    throw new Error("Herdr's main layout changed: it has no panel-body stack")
  }
  renameMod(layout, 'tabs', TABS)
  if (!body.children.some(child => child.id === PANEL_ID)) {
    body.children.push({ id: PANEL_ID, type: 'block', content: { mod: 'agent-timeline' } })
  }
  return layout
}

/** Whether a layout file is one this script wrote (so it may be rewritten). */
export function isOurLayout(layout) {
  return find(layout, 'panel-body')?.children?.some(child => child.id === PANEL_ID) === true
}
