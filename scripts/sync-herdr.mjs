// Copies this repo's Herdr mods into the Herdr app's mods folder. The app
// hot-reloads a mod on save only when its folder is a real one: it loads a
// symlinked folder once and never sees later saves.
//   node scripts/sync-herdr.mjs            copy once
//   node scripts/sync-herdr.mjs --watch    copy, then again on every save
//   node scripts/sync-herdr.mjs --remove   delete the copies this script made
// It also derives the tab bar from Herdr's sheet-tabs (see sheet-tabs.mjs), with
// a Timeline button beside Files and Changes, and points the `main-timeline`
// layout at it and the timeline page (see timeline-layout.mjs), making the layout
// from Herdr's `main` when missing. Run it again after a Herdr update:
//   --layout <name>   patch that layout of yours instead (not one Herdr ships)
//   --rebuild         make the layout again from Herdr's current `main`
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { watch } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { SHEET_TABS, TABS_CLONE, patchTabs } from './sheet-tabs.mjs'
import { LAYOUT, OLD_BUTTON, OLD_TABS, isPatched, patchLayout } from './timeline-layout.mjs'

// The shareable folder, laid out like Herdr's home (see herdr/timeline/RECIPE.md).
const source = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'herdr', 'timeline', 'mods')
const appHome = process.env.HERDR_APP_HOME ?? join(homedir(), '.config', 'herdr-app')
const target = join(appHome, 'mods')
// Marks a copy as this script's, so it never overwrites someone else's mod.
const MARKER = '.status-pane-mod'
// What the app itself writes into a mod folder it loads.
const APP_WRITTEN = new Set(['gpui-kit.d.ts', 'jsconfig.json'])

const exists = path => stat(path).then(() => true, () => false)

async function mods() {
  const entries = await readdir(source, { withFileTypes: true })
  return entries.filter(entry => entry.isDirectory()).map(entry => entry.name)
}

async function isOurs(to) {
  return !(await exists(to)) || (await exists(join(to, MARKER)))
}

async function sync(name) {
  const from = join(source, name)
  const to = join(target, name)
  if (!(await isOurs(to))) {
    console.error(`skipped ${to}: it exists and this script did not make it`)
    process.exitCode = 1
    return
  }
  await mkdir(to, { recursive: true })
  await writeFile(join(to, MARKER), `${from}\n`)
  const files = (await readdir(from, { withFileTypes: true })).filter(
    entry => entry.isFile() && !entry.name.startsWith('.') && !APP_WRITTEN.has(entry.name),
  )
  for (const file of files) await copyFile(join(from, file.name), join(to, file.name))
  console.log(`${name}: ${files.length} files -> ${to}`)
}

/** Writes the tab bar clone, patched from the sheet-tabs this Herdr ships. */
async function deriveTabs() {
  const from = join(target, SHEET_TABS)
  const to = join(target, TABS_CLONE)
  if (!(await isOurs(to))) throw new Error(`${to} exists and this script did not make it`)
  const main = patchTabs(await readFile(join(from, 'main.js'), 'utf8'))
  await mkdir(to, { recursive: true })
  await writeFile(join(to, MARKER), `derived from ${from}\n`)
  const files = (await readdir(from, { withFileTypes: true })).filter(
    entry => entry.isFile() && !entry.name.startsWith('.') && !APP_WRITTEN.has(entry.name) && entry.name !== 'main.js',
  )
  for (const file of files) await copyFile(join(from, file.name), join(to, file.name))
  await writeFile(join(to, 'main.js'), main)
  console.log(`${TABS_CLONE}: derived from Herdr's ${SHEET_TABS} -> ${to}`)
}

async function remove(name) {
  const to = join(target, name)
  if (!(await exists(join(to, MARKER)))) {
    console.log(`${name}: nothing of this script's at ${to}`)
    return
  }
  await rm(to, { recursive: true })
  console.log(`${name}: removed ${to}`)
}

const flag = name => {
  const at = process.argv.indexOf(name)
  return at < 0 ? undefined : process.argv[at + 1]
}
const layoutName = flag('--layout') ?? LAYOUT
const layoutPath = join(appHome, 'layouts', `${layoutName}.json`)

/** The layouts Herdr ships, which it replaces on every start. */
async function shippedLayouts() {
  const installed = JSON.parse(await readFile(join(appHome, 'installed.json'), 'utf8').catch(() => '{}'))
  return new Set(Object.keys(installed).filter(key => key.startsWith('layout:')).map(key => key.slice(7)))
}

async function syncToggle() {
  if (!/^[\w.-]+$/.test(layoutName)) throw new Error(`not a layout name: ${layoutName}`)
  if ((await shippedLayouts()).has(layoutName)) {
    throw new Error(`${layoutName} is one of Herdr's own layouts, which it restores on every start; clone it first (herdr-app do layout.clone '{"name":"${layoutName}","as":"my-layout"}') and pass --layout my-layout`)
  }
  const isRebuild = process.argv.includes('--rebuild') || !(await exists(layoutPath))
  const base = JSON.parse(await readFile(isRebuild ? join(appHome, 'layouts', 'main.json') : layoutPath, 'utf8'))
  if (!isRebuild && flag('--layout') === undefined && !isPatched(base)) {
    throw new Error(`${layoutPath} exists and this script did not make it; pass --layout ${LAYOUT} to patch it anyway`)
  }
  const layout = patchLayout(base)
  await deriveTabs()
  await writeFile(layoutPath, `${JSON.stringify(layout, null, 2)}\n`)
  console.log(`${layoutName}: ${isRebuild ? "made from Herdr's main" : 'patched'} -> ${layoutPath}`)
  // What earlier versions installed, which the layout no longer uses.
  await remove(OLD_TABS)
  await remove(OLD_BUTTON)
  console.log(`switch to it: herdr-app do layout.switch '{"name":"${layoutName}"}'`)
}

async function removeToggle() {
  await remove(OLD_TABS)
  await remove(OLD_BUTTON)
  await remove(TABS_CLONE)
  if (layoutName === LAYOUT && (await exists(layoutPath)) && isPatched(JSON.parse(await readFile(layoutPath, 'utf8')))) {
    await rm(layoutPath)
    console.log(`${layoutName}: removed ${layoutPath}`)
  }
}

const names = await mods()
if (process.argv.includes('--remove')) {
  for (const name of names) await remove(name)
  await removeToggle()
} else {
  for (const name of names) await sync(name)
  await syncToggle().catch(error => {
    console.error(`timeline toggle: ${error.message}`)
    process.exitCode = 1
  })
  if (process.argv.includes('--watch')) {
    console.log('watching herdr/ for saves (ctrl+c stops)')
    let pending
    watch(source, { recursive: true }, (_event, file) => {
      const name = String(file ?? '').split(/[\\/]/)[0]
      if (!names.includes(name)) return
      clearTimeout(pending)
      pending = setTimeout(() => sync(name).catch(console.error), 100)
    })
  }
}
