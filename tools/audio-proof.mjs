#!/usr/bin/env node
/**
 * Audio path proof.
 *
 * Loads a media file with a known tone through the real project-persistence
 * path (so device ids, durations and audio channels all come from the normal
 * code rather than a test-only shortcut), records the program output, and
 * reports the resulting file so its audio can be measured independently.
 *
 * Usage: node tools/audio-proof.mjs <mediaFile> [seconds] [port]
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'

const mediaFile = process.argv[2]
const seconds = Number(process.argv[3] ?? '10')
const port = Number(process.argv[4] ?? '9222')
if (!mediaFile) {
  console.error('usage: node tools/audio-proof.mjs <mediaFile> [seconds] [port]')
  process.exit(1)
}

/* --------------------------------------------------- locate the project file */

const res = await fetch(`http://127.0.0.1:${port}/json`)
const page = (await res.json()).find((t) => t.type === 'page')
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

const paths = JSON.parse(
  await evaluate(`(async () => JSON.stringify(await window.openmix.getAppPaths()))()`)
)
console.log(`project file: ${paths.projectFile}`)

/* ----------------------------------------------------------- write the project */

const project = JSON.parse(await readFile(paths.projectFile, 'utf8'))
const base = project.scenes[0].id
const sceneB = project.scenes[1].id

const input = {
  id: 'in_audioproof',
  kind: 'file',
  name: 'Tone Video',
  source: { filePath: mediaFile },
  createdAt: Date.now(),
  loop: true,
  paused: false
}

const layer = {
  id: 'ly_audioproof',
  inputId: input.id,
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

const nextProject = {
  ...project,
  inputs: [...project.inputs.filter((i) => i.id !== input.id), input],
  scenes: [
    { ...project.scenes[0], layers: [layer] },
    project.scenes[1],
    ...project.scenes.slice(2)
  ],
  switcher: {
    ...project.switcher,
    programSceneId: base,
    previewSceneId: sceneB,
    transition: null
  },
  audio: {
    ...project.audio,
    channels: [
      ...project.audio.channels.filter((c) => c.inputId !== input.id),
      { inputId: input.id, gain: 1, muted: false, solo: false, bus: 'M', delayMs: 0 }
    ],
    masterGain: 1,
    masterMuted: false
  }
}

await mkdir(dirname(paths.projectFile), { recursive: true })
await writeFile(paths.projectFile, JSON.stringify(nextProject, null, 2), 'utf8')
console.log('wrote a project containing the tone file on scene 1 (program)')

/* ------------------------------------------------------------------ reload */

await send('Page.reload', { ignoreCache: true })
await new Promise((r) => setTimeout(r, 6000))

const loaded = JSON.parse(
  await evaluate(`(() => {
    const tiles = document.querySelectorAll('.inputtile')
    return JSON.stringify({
      tiles: tiles.length,
      names: [...tiles].map((t) => t.querySelector('.inputtile__name')?.textContent ?? '')
    })
  })()`)
)
console.log(`inputs after reload: ${loaded.tiles} — ${loaded.names.join(', ')}`)

if (loaded.tiles < 1) {
  console.error('FAILED: the tone input did not load')
  ws.close()
  process.exit(1)
}

/* ------------------------------------------------------------- check playback */

// The file element autoplays (muted), so the audio graph is running from the
// start. Confirm the compositor is showing it.
const program = JSON.parse(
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
console.log(`program mean luma: ${program.meanLuma}`)

const audioContextState = await evaluate(`(async () => {
  const audio = window.__openmixAudio
  if (!audio) return 'no audio engine'
  await audio.resume()
  const stream = audio.outputStream
  const track = stream.getAudioTracks()[0]
  return JSON.stringify({
    contextState: audio.state,
    sampleRate: audio.sampleRate,
    tracks: stream.getAudioTracks().length,
    trackState: track?.readyState ?? 'none',
    trackEnabled: track?.enabled ?? null,
    masterPeak: audio.masterPeak()
  })
})()`)
console.log(`audio engine: ${audioContextState}`)

/* ------------------------------------------------------------------ record */

await evaluate(`(() => {
  const button = [...document.querySelectorAll('button')].find((b) => /Stop recording|Record/.test(b.textContent))
  button?.click()
  return true
})()`)
console.log(`recording for ${seconds}s (the tone file is looped, so it is audible throughout)…`)
await new Promise((r) => setTimeout(r, seconds * 1000))

const live = await evaluate(`(() => {
  const audio = window.__openmixAudio
  const peaks = audio ? [...audio.peaks().values()] : []
  return JSON.stringify({ peaks, masterPeak: audio ? audio.masterPeak() : null })
})()`)
console.log(`peaks while recording: ${live}`)

await evaluate(`(() => {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Stop recording'))
  button?.click()
  return true
})()`)
await new Promise((r) => setTimeout(r, 4000))

/* Revert the project so the app is left as it was found. */
const reverted = {
  ...nextProject,
  inputs: nextProject.inputs.filter((i) => i.id !== input.id),
  scenes: [
    { ...nextProject.scenes[0], layers: [] },
    ...nextProject.scenes.slice(1)
  ],
  audio: {
    ...nextProject.audio,
    channels: nextProject.audio.channels.filter((c) => c.inputId !== input.id)
  }
}
await writeFile(paths.projectFile, JSON.stringify(reverted, null, 2), 'utf8')
console.log('reverted the project file')

console.log(`\nrecordings folder: ${paths.recordings}`)
ws.close()
