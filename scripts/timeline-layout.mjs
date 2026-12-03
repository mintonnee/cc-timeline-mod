// Puts a Timeline button beside Herdr's tab bar and the agent-timeline mod in
// its right panel, by patching a layout. Herdr's own `tabs` block stays as it
// ships: it moves into a `tab-bar` row with the button block after it, so the
// tab bar keeps updating with Herdr. The patch only adds what is missing, so
// it runs again on its own output, and on a layout another mod patched the
// same way (a `tab-bar` row is reused, not nested).

export const LAYOUT = 'main-timeline'
export const BUTTON = 'timeline-button'
const PAGE = 'timeline'
// What an earlier version of this script installed in place of Herdr's tabs.
export const OLD_TABS = 'tabs-timeline'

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

function renameMod(node, from, to) {
  if (node?.content?.mod === from) node.content.mod = to
  for (const child of node?.children ?? []) renameMod(child, from, to)
}

/** The layout with the Timeline button and page; throws where Herdr's layout changed. */
export function patchLayout(source) {
  const layout = structuredClone(source)
  for (const id of ['tabs', 'panel', 'panel-body']) {
    if (!find(layout, id)) throw new Error(`the layout has no '${id}' node, so it can't be patched`)
  }
  renameMod(layout, OLD_TABS, 'tabs')

  let bar = findParent(layout, 'tabs')
  if (bar?.id !== 'tab-bar') {
    const parent = bar
    if (!parent) throw new Error("the 'tabs' node has no parent to hold a tab-bar row")
    const index = parent.children.findIndex(child => child.id === 'tabs')
    const tabs = parent.children[index]
    bar = { id: 'tab-bar', type: 'row' }
    if (tabs.size !== undefined) {
      bar.size = tabs.size
      delete tabs.size
    }
    bar.resizable = false
    bar.children = [tabs]
    parent.children[index] = bar
  }
  if (!find(bar, BUTTON)) {
    bar.children.push({
      id: BUTTON,
      type: 'block',
      size: { px: 100 },
      window_drag: true,
      content: { mod: BUTTON },
    })
  }

  const body = find(layout, 'panel-body')
  if (body.type !== 'stack' || !Array.isArray(body.children)) {
    throw new Error("the layout's panel-body is not a stack")
  }
  if (!body.children.some(child => child.id === PAGE)) {
    body.children.push({ id: PAGE, type: 'block', content: { mod: 'agent-timeline' } })
  }
  return layout
}

/** Whether this script's patch is in the layout (so it may rewrite the file). */
export function isPatched(layout) {
  return Boolean(find(layout, BUTTON)) || JSON.stringify(layout).includes(`"${OLD_TABS}"`)
}
