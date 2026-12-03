// Copies this repo's Herdr mods into the Herdr app's mods folder. The app
// hot-reloads a mod on save only when its folder is a real one: it loads a
// symlinked folder once and never sees later saves.
//   node scripts/sync-herdr.mjs            copy once
//   node scripts/sync-herdr.mjs --watch    copy, then again on every save
//   node scripts/sync-herdr.mjs --remove   delete the copies this script made
// It also derives the `tabs-timeline` mod and `main-timeline` layout from
// Herdr's own (see timeline-layout.mjs): the Timeline toggle in the tab bar.
import { copyFile, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { watch } from 'node:fs'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { LAYOUT, TABS, isOurLayout, patchLayout, patchTabs } from './timeline-layout.mjs'

const source = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'herdr')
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

async function remove(name) {
  const to = join(target, name)
  if (!(await exists(join(to, MARKER)))) {
    console.log(`${name}: nothing of this script's at ${to}`)
    return
  }
  await rm(to, { recursive: true })
  console.log(`${name}: removed ${to}`)
}

const layoutPath = join(appHome, 'layouts', `${LAYOUT}.json`)

async function syncToggle() {
  const tabsFrom = join(target, 'tabs')
  const tabsTo = join(target, TABS)
  if (!(await isOurs(tabsTo))) {
    console.error(`skipped ${tabsTo}: it exists and this script did not make it`)
    process.exitCode = 1
    return
  }
  const main = patchTabs(await readFile(join(tabsFrom, 'main.js'), 'utf8'))
  const layout = patchLayout(JSON.parse(await readFile(join(appHome, 'layouts', 'main.json'), 'utf8')))
  if (await exists(layoutPath)) {
    const current = JSON.parse(await readFile(layoutPath, 'utf8'))
    if (!isOurLayout(current)) {
      console.error(`skipped ${layoutPath}: it exists and this script did not make it`)
      process.exitCode = 1
      return
    }
  }
  await mkdir(tabsTo, { recursive: true })
  await writeFile(join(tabsTo, MARKER), `derived from ${tabsFrom}\n`)
  const files = (await readdir(tabsFrom, { withFileTypes: true })).filter(
    entry => entry.isFile() && !entry.name.startsWith('.') && !APP_WRITTEN.has(entry.name) && entry.name !== 'main.js',
  )
  for (const file of files) await copyFile(join(tabsFrom, file.name), join(tabsTo, file.name))
  await writeFile(join(tabsTo, 'main.js'), main)
  await writeFile(layoutPath, `${JSON.stringify(layout, null, 2)}\n`)
  console.log(`${TABS}: derived from Herdr's tabs -> ${tabsTo}`)
  console.log(`${LAYOUT}: layout -> ${layoutPath} (herdr-app do layout.switch '{"name":"${LAYOUT}"}')`)
}

async function removeToggle() {
  await remove(TABS)
  if (await exists(layoutPath) && isOurLayout(JSON.parse(await readFile(layoutPath, 'utf8')))) {
    await rm(layoutPath)
    console.log(`${LAYOUT}: removed ${layoutPath}`)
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
