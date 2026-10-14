#!/usr/bin/env node
/**
 * Deterministic audio path proof orchestrator.
 *
 * Runs the whole sequence with verification at each step, because the app
 * autosaves its state on exit and a naive "kill, seed, launch" races with that
 * save and silently discards the seeded project.
 *
 * Steps: kill app → seed project → verify seed on disk → launch → verify the
 * input loaded → record → stop → report the file for independent measurement.
 *
 * Usage: node tools/audio-e2e.mjs <mediaFile> [seconds]
 */

import { spawn, execFileSync } from 'node:child_process'
import { readFile, writeFile } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import { homedir } from 'node:os'
import { join } from 'node:path'

const mediaFile = process.argv[2]
const seconds = Number(process.argv[3] ?? '12')
if (!mediaFile) {
  console.error('usage: node tools/audio-e2e.mjs <mediaFile> [seconds]')
  process.exit(1)
}

/**
 * Electron resolves userData to %APPDATA%\<appName>. APPDATA is not always set
 * in a non-interactive shell, so fall back to the conventional location rather
 * than silently working in the current directory.
 */
const appDataDir = process.env.APPDATA ?? join(homedir(), 'AppData', 'Roaming')
const PROJECT = join(appDataDir, 'openmix', 'project.json')
const PORT = 9222
const STEPS = []
function step(name, ok, detail) {
  STEPS.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

/* ------------------------------------------------------------ 1. kill app */

function electronPids() {
  try {
    const out = execFileSync(
      'powershell',
      ['-NoProfile', '-Command', "(Get-Process electron -ErrorAction SilentlyContinue).Id -join ','"],
      { encoding: 'utf8' }
    )
    return out.trim().split(',').filter(Boolean)
  } catch {
    return []
  }
}

console.log('stopping any running OpenMix instance…')
for (const pid of electronPids()) {
  try {
    execFileSync('powershell', ['-NoProfile', '-Command', `Stop-Process -Id ${pid} -Force`], {
      stdio: 'ignore'
    })
  } catch {
    // Already gone.
  }
}
// Wait until the processes are really gone, so no autosave can land afterwards.
for (let i = 0; i < 30; i++) {
  if (electronPids().length === 0) break
  await new Promise((r) => setTimeout(r, 500))
}
const remaining = electronPids().length
step('app is stopped before seeding', remaining === 0, `${remaining} process(es) left`)

/* --------------------------------------------------------- 2. seed project */

if (!existsSync(PROJECT)) {
  console.error(`project file not found: ${PROJECT}`)
  process.exit(1)
}

const INPUT_ID = 'in_audioproof'
const project = JSON.parse(await readFile(PROJECT, 'utf8'))
const sceneA = project.scenes[0].id
const sceneB = (project.scenes[1] ?? project.scenes[0]).id

const seeded = {
  ...project,
  inputs: [
    ...project.inputs.filter((i) => i.id !== INPUT_ID),
    {
      id: INPUT_ID,
      kind: 'file',
      name: 'Tone Video',
      source: { filePath: mediaFile },
      createdAt: Date.now(),
      loop: true,
      paused: false
    }
  ],
  scenes: project.scenes.map((scene, index) =>
    index === 0
      ? {
          ...scene,
          layers: [
            {
              id: 'ly_audioproof',
              inputId: INPUT_ID,
              rect: { x: 0, y: 0, width: 1, height: 1 },
              opacity: 1,
              crop: { top: 0, right: 0, bottom: 0, left: 0 },
              blend: 'normal',
              chromaKey: {
                enabled: false,
                keyColour: '#00b140',
                tolerance: 0.18,
                softness: 0.08,
                spill: 0.35
              },
              adjust: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
              visible: true
            }
          ]
        }
      : scene
  ),
  switcher: { ...project.switcher, programSceneId: sceneA, previewSceneId: sceneB, transition: null },
  audio: {
    ...project.audio,
    channels: [
      ...project.audio.channels.filter((c) => c.inputId !== INPUT_ID),
      { inputId: INPUT_ID, gain: 1, muted: false, solo: false, bus: 'M', delayMs: 0 }
    ],
    masterGain: 1,
    masterMuted: false
  }
}

await writeFile(PROJECT, JSON.stringify(seeded, null, 2), 'utf8')

const verify = JSON.parse(await readFile(PROJECT, 'utf8'))
step(
  'project is seeded on disk',
  verify.inputs.some((i) => i.id === INPUT_ID) && verify.scenes[0].layers.length === 1,
  `${verify.inputs.length} input(s), ${verify.scenes[0].layers.length} layer(s) on program scene`
)

/* ------------------------------------------------------------- 3. launch */

console.log('launching OpenMix…')
const electronBin = join(process.cwd(), 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron')
const child = spawn(electronBin, ['.', `--remote-debugging-port=${PORT}`], {
  cwd: process.cwd(),
  shell: process.platform === 'win32',
  detached: true,
  stdio: 'ignore'
})
child.unref()

/* --------------------------------------------------- CDP helper */

async function connect() {
  const deadline = Date.now() + 30000
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json`)
      const page = (await res.json()).find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (page) return page
    } catch {
      // keep waiting
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('could not reach the renderer')
}

const page = await connect()
const ws = new WebSocket(page.webSocketDebuggerUrl)
let nextId = 1
const pending = new Map()
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data)
  const entry = pending.get(msg.id)
  if (!entry) return
  pending.delete(msg.id)
  msg.error ? entry.reject(new Error(JSON.stringify(msg.error))) : entry.resolve(msg.result)
})
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve)
  ws.addEventListener('error', () => reject(new Error('ws error')))
})
function send(method, params = {}) {
  const id = nextId++
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
    setTimeout(() => {
      if (pending.delete(id)) reject(new Error(`${method} timed out`))
    }, 60000)
  })
}
async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
  if (result.result?.subtype === 'error') throw new Error(result.result.description)
  return result.result?.value
}

/* ------------------------------------------- 4. verify the input loaded */

let loaded = { tiles: 0, names: [] }
for (let attempt = 0; attempt < 20; attempt++) {
  await new Promise((r) => setTimeout(r, 1000))
  loaded = JSON.parse(
    await evaluate(`(() => {
      const tiles = document.querySelectorAll('.inputtile')
      return JSON.stringify({
        tiles: tiles.length,
        names: [...tiles].map((t) => t.querySelector('.inputtile__name')?.textContent ?? ''),
        audioReady: Boolean(window.__openmixAudio),
        debug: typeof window.__openmixAudioDebug === 'function' ? window.__openmixAudioDebug() : null
      })
    })()`)
  )
  if (loaded.tiles > 0 && loaded.debug?.connectedCount > 0) break
}
step(
  'the seeded input loaded and its audio channel connected',
  loaded.tiles > 0 && (loaded.debug?.connectedCount ?? 0) > 0,
  `${loaded.tiles} tile(s) [${(loaded.names ?? []).join(', ')}], channels=${loaded.debug?.connectedCount ?? 0}, elementSources=${loaded.debug?.hasAudioElement ?? 0}`
)

/* ------------------------------------------------------- 5. record */

await evaluate(`(async () => { await window.__openmixAudio?.resume(); return true })()`)

const before = JSON.parse(
  await evaluate(`(() => {
    const canvas = document.querySelector('.monitor--program canvas')
    const probe = document.createElement('canvas')
    probe.width = 48; probe.height = 27
    const ctx = probe.getContext('2d')
    ctx.drawImage(canvas, 0, 0, 48, 27)
    const data = ctx.getImageData(0, 0, 48, 27).data
    let sum = 0
    for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i+1] + data[i+2]
    return JSON.stringify({ meanLuma: +(sum / (data.length/4) / 3).toFixed(2) })
  })()`)
)
step('the tone video is visible on program', before.meanLuma > 8, `mean luma ${before.meanLuma}`)

await evaluate(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /Stop recording|Record/.test(x.textContent))
  b?.click()
  return true
})()`)
console.log(`recording for ${seconds}s…`)
await new Promise((r) => setTimeout(r, seconds * 1000))

const levels = JSON.parse(
  await evaluate(`(() => {
    const audio = window.__openmixAudio
    if (!audio) return JSON.stringify({ error: 'no engine' })
    const peaks = [...audio.peaks().entries()].map(([id, p]) => ({ id, peak: +p.toFixed(4) }))
    return JSON.stringify({ peaks, masterPeak: +audio.masterPeak().toFixed(4) })
  })()`)
)
step(
  'audio is flowing through the mixer while recording',
  (levels.masterPeak ?? 0) > 0.01,
  `master peak ${levels.masterPeak}, per-channel ${JSON.stringify(levels.peaks)}`
)

await evaluate(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => x.textContent.includes('Stop recording'))
  b?.click()
  return true
})()`)
await new Promise((r) => setTimeout(r, 5000))

const notices = await evaluate(
  `JSON.stringify([...document.querySelectorAll('.notice--error')].map((n) => n.textContent.trim()))`
)
const errorList = JSON.parse(notices)
step('no errors were reported by the output stages', errorList.length === 0, errorList.join(' | ') || 'clean')

/* --------------------------------------------------------- 6. report */

const paths = JSON.parse(
  await evaluate(`(async () => JSON.stringify(await window.openmix.getAppPaths()))()`)
)
console.log(`\nrecordings folder: ${paths.recordings}`)

ws.close()
const failed = STEPS.filter((s) => !s.ok)
console.log(`\n${STEPS.length - failed.length}/${STEPS.length} steps passed`)
if (failed.length > 0) {
  console.error('AUDIO E2E FAILED')
  process.exit(1)
}
console.log('AUDIO E2E PASSED (measure the newest recording with ffprobe next)')
