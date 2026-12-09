// Puts the agent-timeline mod in a layout's right panel, with a Timeline button
// beside Files and Changes, by patching the layout. The tab bar is the
// sheet-tabs clone this repo derives (see sheet-tabs.mjs), which draws the
// button. The patch only adds what is missing, so it runs again on its own
// output, and takes back the button block an earlier version put beside the
// tab bar.

import { SHEET_TABS, TABS_CLONE } from './sheet-tabs.mjs'

export const LAYOUT = 'main-timeline'
const PAGE = 'timeline'
// What earlier versions of this script installed: a clone of Herdr's older
// `tabs`, then a button block beside the tab bar.
export const OLD_TABS = 'tabs-timeline'
export const OLD_BUTTON = 'timeline-button'

function find(node, id) {
  if (node?.id === id) return node
  for (const child of node?.children ?? []) {
    const found = find(child, id)
    if (found) return found
  }
  return null
}

function findParent(node, id) {
  for (const child of node?.children ?? []) {
    if (child.id === id) return node
    const found = findParent(child, id)
    if (found) return found
  }
  return null
}

/** Takes the old button block out, and the tab-bar row it made when nothing else is left in it. */
function dropButton(layout) {
  const bar = findParent(layout, OLD_BUTTON)
  if (!bar) return
  bar.children = bar.children.filter(child => child.id !== OLD_BUTTON)
  if (bar.id !== 'tab-bar' || bar.children.length !== 1 || bar.children[0].id !== 'tabs') return
  const parent = findParent(layout, 'tab-bar')
  const tabs = bar.children[0]
  if (bar.size !== undefined) tabs.size = bar.size
  parent.children[parent.children.findIndex(child => child.id === 'tab-bar')] = tabs
}

/** The layout with the Timeline button and page; throws where Herdr's layout changed. */
export function patchLayout(source) {
  const layout = structuredClone(source)
  for (const id of ['tabs', 'panel', 'panel-body']) {
    if (!find(layout, id)) throw new Error(`the layout has no '${id}' node, so it can't be patched`)
  }
  const tabs = find(layout, 'tabs')
  const mod = tabs.content?.mod
  if (mod !== SHEET_TABS && mod !== TABS_CLONE) {
    throw new Error(`the layout's tab bar is '${mod}', not Herdr's ${SHEET_TABS}; make it again from this Herdr's main (--rebuild)`)
  }
  tabs.content.mod = TABS_CLONE
  dropButton(layout)

  const body = find(layout, 'panel-body')
  if (body.type !== 'stack' || !Array.isArray(body.children)) {
    throw new Error("the layout's panel-body is not a stack")
  }
  let page = body.children.find(child => child.id === PAGE)
  if (!page) {
    page = { id: PAGE, type: 'block', content: { mod: 'agent-timeline' } }
    body.children.push(page)
  }
  // Bare like Herdr's own pages beside it, which the sheet draws without a card.
  if (body.children.some(child => child.content?.props?.bare === true) && page.content?.props === undefined) {
    page.content.props = { bare: true }
  }
  return layout
}

/** Whether this script's patch is in the layout (so it may rewrite the file). */
export function isPatched(layout) {
  return Boolean(find(layout, OLD_BUTTON)) || [TABS_CLONE, OLD_TABS].some(mod => JSON.stringify(layout).includes(`"${mod}"`))
}
