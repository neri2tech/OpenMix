#!/usr/bin/env node
/**
 * Write the build stamp that the launcher (run.bat) leaves next to the built app.
 *
 * Why a file instead of a console message or an env var: every launch shows the
 * stamp *inside the running app* — window title and the status strip — so an
 * operator can tell at a glance whether the window they are looking at is the
 * build that was just produced, or a leftover instance running older code. The
 * file is read by the Electron main process at startup and survives however the
 * bundler happened to be invoked.
 *
 * Usage:
 *   node tools/write-build-stamp.mjs [buildDir]
 *
 * buildDir defaults to OPENMIX_BUILD_DIR, then to the folder the package.json
 * build scripts target. It is created if missing so a fresh machine works.
 */

import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import os from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'

const repoRoot = resolve(dirname(fileURLToPath(import.meta.url)), '..')
const buildDir = resolve(
  process.argv[2] ?? process.env.OPENMIX_BUILD_DIR ?? join(os.homedir(), 'openmix-build')
)

const pkg = JSON.parse(readFileSync(join(repoRoot, 'package.json'), 'utf8'))
const now = new Date()
const pad = (value) => String(value).padStart(2, '0')

/** Local, human-readable, and what the app displays — sorts correctly as text too. */
const buildTime = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}`

const info = {
  app: 'OpenMix',
  version: pkg.version,
  buildTime,
  builtAtIso: now.toISOString(),
  sourceDir: repoRoot
}

mkdirSync(buildDir, { recursive: true })
const stampPath = join(buildDir, 'build-info.json')
writeFileSync(stampPath, `${JSON.stringify(info, null, 2)}\n`, 'utf8')

console.log(`Build stamp: ${buildTime} (v${pkg.version}) -> ${stampPath}`)
