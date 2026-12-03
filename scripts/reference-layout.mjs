// Writes herdr/timeline/layouts/main-timeline.json, the layout the shareable
// folder carries: Herdr's `main` as this machine's Herdr ships it, patched.
// Run it after a Herdr update changed `main`, and commit the result.
import { readFile, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

import { LAYOUT, patchLayout } from './timeline-layout.mjs'

const appHome = process.env.HERDR_APP_HOME ?? join(homedir(), '.config', 'herdr-app')
const main = JSON.parse(await readFile(join(appHome, 'layouts', 'main.json'), 'utf8'))
const out = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'herdr', 'timeline', 'layouts', `${LAYOUT}.json`)
await writeFile(out, `${JSON.stringify(patchLayout(main), null, 2)}\n`)
console.log(`${LAYOUT}: ${out}`)
