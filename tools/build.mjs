#!/usr/bin/env node
import { spawnSync } from 'node:child_process'
import { existsSync, mkdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import os from 'node:os'

const target = process.argv[2] || 'all'
const root = resolve('.')
const buildDir = process.env.OPENMIX_BUILD_DIR
  ? resolve(process.env.OPENMIX_BUILD_DIR)
  : join(os.homedir(), 'openmix-build')

mkdirSync(buildDir, { recursive: true })
mkdirSync(join(buildDir, 'main'), { recursive: true })
mkdirSync(join(buildDir, 'preload'), { recursive: true })
mkdirSync(join(buildDir, 'renderer'), { recursive: true })

process.env.OPENMIX_BUILD_DIR = buildDir

function run(cmd, args) {
  const result = spawnSync(cmd, args, {
    stdio: 'inherit',
    shell: true,
    env: { ...process.env, OPENMIX_BUILD_DIR: buildDir }
  })
  if (result.status !== 0) {
    process.exit(result.status || 1)
  }
}

if (target === 'main' || target === 'all') {
  console.log(`[Build] Building main -> ${join(buildDir, 'main/index.js')}`)
  run('npx', [
    'esbuild',
    'src/main/index.ts',
    '--bundle',
    '--platform=node',
    '--target=node20',
    '--format=cjs',
    `--outfile=${join(buildDir, 'main/index.js')}`,
    '--external:electron',
    '--external:ffmpeg-static',
    '--alias:@shared=./src/shared',
    '--alias:@engine=./src/engine'
  ])
}

if (target === 'preload' || target === 'all') {
  console.log(`[Build] Building preload -> ${join(buildDir, 'preload/index.js')}`)
  run('npx', [
    'esbuild',
    'src/preload/index.ts',
    '--bundle',
    '--platform=node',
    '--target=node20',
    '--format=cjs',
    `--outfile=${join(buildDir, 'preload/index.js')}`,
    '--external:electron',
    '--alias:@shared=./src/shared'
  ])
}

if (target === 'renderer' || target === 'all') {
  console.log(`[Build] Building renderer -> ${join(buildDir, 'renderer')}`)
  run('npx', ['vite', 'build', '--config', 'vite.renderer.config.cjs'])
}

if (target === 'stamp' || target === 'all') {
  run('node', ['tools/write-build-stamp.mjs', buildDir])
}

if (target === 'launch') {
  const electronPath = process.platform === 'win32'
    ? join(root, 'node_modules/electron/dist/electron.exe')
    : join(root, 'node_modules/.bin/electron')
  const entry = join(buildDir, 'main/index.js')
  console.log(`[Launch] Starting ${electronPath} ${entry}`)
  run(electronPath, [entry])
}
