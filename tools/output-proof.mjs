#!/usr/bin/env node
/**
 * Output proof: recording and streaming, verified against the files and
 * packets that actually come out.
 *
 * Recording is the part of OpenMix where "it looked like it worked" is worth
 * nothing: the UI can show REC and a timer while ffmpeg writes a container the
 * operator cannot open, or writes it in a folder they never chose. So every case
 * here is judged on the artefact:
 *
 *   - the container, streams and codecs that `ffmpeg -i` reports,
 *   - a decoded frame that is not black,
 *   - an audio level that is not digital silence,
 *   - a clean full decode (no errors),
 *   - and, for location cases, the folder the file actually landed in.
 *
 * Formats are exercised on the operator's own path where that is scriptable
 * (Record Setup modal + the Record button) and through the same IPC the UI uses
 * for the cases the UI cannot express (video-only, separate audio) — each case
 * says which layer it used.
 *
 * Usage: node tools/output-proof.mjs [port] [seconds]
 * Requires the app to be running with --remote-debugging-port=9222.
 */

import { execFile } from 'node:child_process'
import { existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { promisify } from 'node:util'
import { check, connect, SEL, summarise } from './lib/cdp.mjs'

const port = Number(process.argv[2] ?? '9222')
const seconds = Number(process.argv[3] ?? '4')
const run = promisify(execFile)

const cdp = await connect(port)
// One case records for several seconds plus the recorder's stop timeout; the
// shared default of 30 s is too short for the slower containers (WMV).
cdp.timeoutMs = 180000
const checks = []
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const json = async (expression) => JSON.parse(await cdp.evaluate(expression))

/* ------------------------------------------------------------ ffmpeg probes */

const ffmpegPath = process.env.OPENMIX_FFMPEG ?? 'ffmpeg'

/** `ffmpeg -i` writes the stream listing to stderr and exits non-zero. */
async function inspect(file) {
  try {
    const { stdout, stderr } = await run(ffmpegPath, ['-hide_banner', '-i', file], { timeout: 30000 })
    return `${stdout}\n${stderr}`
  } catch (error) {
    return `${error.stdout ?? ''}\n${error.stderr ?? ''}`
  }
}

async function decodeErrors(file) {
  try {
    const { stderr } = await run(ffmpegPath, ['-v', 'error', '-i', file, '-f', 'null', '-'], { timeout: 60000 })
    return stderr.trim()
  } catch (error) {
    return (error.stderr ?? String(error)).trim()
  }
}

/** Mean luminance of the first decoded frame, so "has picture" is measured. */
async function meanLuma(file) {
  try {
    const { stdout } = await run(
      ffmpegPath,
      ['-v', 'error', '-i', file, '-frames:v', '1', '-vf', 'scale=32:18', '-f', 'rawvideo', '-pix_fmt', 'rgb24', '-'],
      { timeout: 60000, maxBuffer: 10 * 1024 * 1024, encoding: 'buffer' }
    )
    const buffer = Buffer.from(stdout)
    if (buffer.length < 3) return null
    let sum = 0
    for (let i = 0; i < buffer.length; i++) sum += buffer[i]
    return +(sum / buffer.length).toFixed(1)
  } catch {
    return null
  }
}

/** mean_volume in dBFS; digital silence reports around -91 or -inf. */
async function meanVolume(file) {
  try {
    const { stderr } = await run(
      ffmpegPath,
      ['-v', 'info', '-i', file, '-af', 'volumedetect', '-f', 'null', '-'],
      { timeout: 60000 }
    )
    const match = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(stderr)
    return match ? match[1] : null
  } catch (error) {
    const text = (error.stderr ?? '').toString()
    const match = /mean_volume:\s*(-?[\d.]+|-inf) dB/.exec(text)
    return match ? match[1] : null
  }
}

function durationSeconds(listing) {
  const match = /Duration:\s*(\d+):(\d+):(\d+(?:\.\d+)?)/.exec(listing)
  if (!match) return null
  return Number(match[1]) * 3600 + Number(match[2]) * 60 + Number(match[3])
}

function has(listing, expression) {
  return expression.test(listing)
}

/* ------------------------------------------------------------ page helpers */

/** Add a file input through the app's own Add Input dialog. */
const addFileInput = (filePath, name) => `(async () => {
  const setValue = (input, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const before = new Set((window.__openmixState?.().inputs ?? []).map((i) => i.id))
  const addButton = [...document.querySelectorAll('button')].find((b) =>
    b.textContent.replace(/\\s+/g, ' ').trim().includes('Add Input'))
  if (!addButton) return JSON.stringify({ error: 'no Add Input button' })
  addButton.click()
  await sleep(600)
  const dialog = document.querySelector('.vmix-modal-window--add-input') ??
    [...document.querySelectorAll('[class*="modal"]')].find((n) => /Input Select/.test(n.textContent))
  if (!dialog) return JSON.stringify({ error: 'the Input Select dialog did not open' })

  // Select the Video (file) category, then find the path field by its label. Picking
  // fields by position is how an earlier version of this tool silently created
  // *camera* inputs whose name was a file path — and then "proved" playback with a
  // webcam. The kind is asserted at the end for the same reason.
  const tile = [...dialog.querySelectorAll('button, [role="button"], [class*="categor"]')].find((n) =>
    n.textContent.replace(/\\s+/g, ' ').trim() === 'Video')
  if (!tile) return JSON.stringify({ error: 'no Video category in the dialog' })
  tile.click()
  await sleep(400)

  const label = [...dialog.querySelectorAll('label')].find((l) => /file path or url/i.test(l.textContent))
  const pathInput = label ? label.parentElement?.querySelector('input[type="text"]') : null
  if (!pathInput) return JSON.stringify({ error: 'no "File Path or URL" field — wrong category selected?' })
  setValue(pathInput, ${JSON.stringify(filePath)})
  await sleep(300)

  const nameLabel = [...dialog.querySelectorAll('label')].find((l) => /^\\s*name\\s*$/i.test(l.textContent))
  const nameInput = nameLabel ? nameLabel.parentElement?.querySelector('input[type="text"]') : null
  if (nameInput) { setValue(nameInput, ${JSON.stringify(name)}); await sleep(150) }

  const ok = dialog.querySelector('.vmix-dialog-btn--ok')
  if (!ok) return JSON.stringify({ error: 'no OK button in the dialog' })
  ok.click()
  await sleep(800)
  const added = (window.__openmixState?.().inputs ?? []).find((input) => !before.has(input.id))
  return JSON.stringify({
    ok: Boolean(added) && added.kind === 'file',
    kind: added?.kind ?? null,
    id: added?.id ?? null,
    name: added?.name ?? null,
    error: added ? (added.kind === 'file' ? undefined : 'the dialog created a ' + added.kind + ' input') : 'no input was created'
  })
})()`

/** Remove an input again through the card's own context menu. */
const closeInput = (name) => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const card = [...document.querySelectorAll(${JSON.stringify(SEL.inputCard)})]
    .find((node) => node.textContent.includes(${JSON.stringify(name)}))
  if (!card) return JSON.stringify({ removed: true, note: 'already gone' })
  const rect = card.getBoundingClientRect()
  card.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true, cancelable: true, clientX: rect.left + 20, clientY: rect.top + 20
  }))
  await sleep(300)
  const close = [...document.querySelectorAll('button')].find((b) => /close input/i.test(b.textContent))
  if (!close) return JSON.stringify({ removed: false, error: 'no Close Input item' })
  close.click()
  await sleep(400)
  return JSON.stringify({ removed: true })
})()`

/** Cut an input to air and make sure it is really playing. */
const cutToAir = (name) => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const card = [...document.querySelectorAll(${JSON.stringify(SEL.inputCard)})]
    .find((node) => node.textContent.includes(${JSON.stringify(name)}))
  if (!card) return JSON.stringify({ error: 'card not found' })
  const cut = [...card.querySelectorAll('button')].find((b) => /^cut$/i.test(b.textContent.trim()))
  if (cut) cut.click()
  await sleep(900)
  for (let i = 0; i < 6; i++) {
    if (card.textContent.includes('PAUSED')) {
      const play = [...card.querySelectorAll('button')].find((b) => /^play$/i.test(b.textContent.trim()))
      play?.click()
    }
    await sleep(500)
  }
  const canvas = document.querySelector(${JSON.stringify(SEL.programCanvas)})
  const probe = document.createElement('canvas')
  probe.width = 32; probe.height = 18
  const ctx = probe.getContext('2d')
  ctx.drawImage(canvas, 0, 0, 32, 18)
  const data = ctx.getImageData(0, 0, 32, 18).data
  let luma = 0
  for (let i = 0; i < data.length; i += 4) luma += data[i] + data[i+1] + data[i+2]
  return JSON.stringify({ meanLuma: +(luma / (data.length / 4) / 3).toFixed(1) })
})()`

/**
 * Configure the format in Record Setup and save it — without starting a
 * recording, so the caller can snapshot the destination folder first.
 * Returns the destination the modal advertises.
 */
const configureViaUi = (format) => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const cog = [...document.querySelectorAll('button')].find((b) =>
    (b.title ?? '').startsWith('Record Settings'))
  if (!cog) return JSON.stringify({ error: 'no Record Settings cog' })
  cog.click()
  await sleep(700)
  // Find the modal by walking up from its OK button to the ancestor carrying the
  // Recording Setup title: class names here are not a stable contract.
  const okButton = [...document.querySelectorAll('.vmix-dialog-btn--ok')].pop()
  if (!okButton) return JSON.stringify({ error: 'Record Setup modal did not open' })
  let modal = okButton
  while (modal && modal !== document.body) {
    if (/Recording Setup/.test(modal.textContent) && modal.querySelectorAll('button').length > 8) break
    modal = modal.parentElement
  }
  if (!modal || modal === document.body) return JSON.stringify({ error: 'Record Setup modal not found' })
  const option = [...modal.querySelectorAll('button')].find((b) =>
    b.textContent.replace(/\\s+/g, ' ').trim() === ${JSON.stringify(format)})
  if (!option) return JSON.stringify({ error: 'no ' + ${JSON.stringify(format)} + ' option in the modal' })
  option.click()
  await sleep(200)
  okButton.click()
  await sleep(400)
  // What the modal says the file will be called, and therefore where it goes:
  // the read-only destination row. The recording must land exactly there.
  const preview = [...modal.querySelectorAll('input[type="text"]')]
    .map((input) => input.value)
    .find((value) => /^[A-Za-z]:\\\\/.test(value)) ?? null
  return JSON.stringify({ configured: true, preview })
})()`

/** Press the real Record button in the bottom bar. */
const pressRecord = () => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const record = [...document.querySelectorAll('button')].find((b) =>
    /^Record \\[/.test(b.textContent.trim()))
  if (!record) return JSON.stringify({ error: 'no Record button' })
  if (record.disabled) return JSON.stringify({ error: 'Record button disabled: ' + record.title })
  record.click()
  await sleep(1200)
  const running = [...document.querySelectorAll('button')].some((b) => /^REC \\(/.test(b.textContent.trim()))
  const notice = [...document.querySelectorAll('[class*="notice"], [class*="toast"]')]
    .map((n) => n.textContent.trim()).join(' | ').slice(0, 300)
  return JSON.stringify({ clicked: true, running, notice })
})()`

const stopViaUi = () => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const button = [...document.querySelectorAll('button')].find((b) => /^REC \\(/.test(b.textContent.trim()))
  if (!button) return JSON.stringify({ error: 'no running record button' })
  button.click()
  await sleep(3500)
  const notice = [...document.querySelectorAll('[class*="notice"], [class*="toast"]')]
    .map((n) => n.textContent.trim()).join(' | ').slice(0, 400)
  return JSON.stringify({ stopped: true, notice })
})()`

/**
 * Record through the same IPC the UI uses, for cases the UI cannot express.
 * Chunks come from a MediaRecorder fed by the program canvas and the mixer's
 * master stream, exactly as VMixBottomBar does it.
 */
const recordViaIpc = (options, seconds) => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const canvas = window.__openmixGetProgramCanvas ? window.__openmixGetProgramCanvas() : null
  if (!canvas) return JSON.stringify({ error: 'no program canvas' })
  const stream = canvas.captureStream(30)
  const audio = window.__openmixAudioStream ? window.__openmixAudioStream() : null
  if (audio) for (const track of audio.getAudioTracks()) stream.addTrack(track)

  const options = ${JSON.stringify(options)}
  const started = await window.openmix.recordStart(options)
  if (!started.ok) {
    for (const track of stream.getTracks()) track.stop()
    return JSON.stringify({ error: started.error })
  }

  // Only the canvas video track may be stopped when this case ends: the audio
  // track belongs to the mixer and is shared with every other recorder (and the
  // speakers). Stopping it would leave every later case silently audio-less —
  // which is exactly the kind of false result this tool exists to avoid.
  const videoTracks = stream.getVideoTracks()

  const mime = 'video/webm;codecs=vp8,opus'
  const recorder = new MediaRecorder(stream, {
    // vp8/opus is the combination that measurably carries audio in this
    // Chromium; h264-in-webm looks supported and records silence.
    mimeType: 'video/webm;codecs=vp8,opus',
    videoBitsPerSecond: 4000000,
    audioBitsPerSecond: 192000
  })
  let chain = Promise.resolve()
  recorder.ondataavailable = (event) => {
    if (event.data.size === 0) return
    chain = chain.then(async () => {
      const buffer = new Uint8Array(await event.data.arrayBuffer())
      await window.openmix.recordChunk(buffer, options.slotId ?? 'master')
    }).catch(() => undefined)
  }
  const stopped = new Promise((resolve) => { recorder.onstop = () => resolve(undefined) })
  recorder.start(250)
  await sleep(${seconds} * 1000)
  try { recorder.requestData() } catch {}
  recorder.stop()
  await stopped
  await chain
  await sleep(600)
  const stop = await window.openmix.recordStop(options.slotId ?? 'master')
  for (const track of videoTracks) track.stop()
  return JSON.stringify({ started, stop, mime })
})()`

/* --------------------------------------------------------------- run phases */

const sample = join(tmpdir(), 'openmix-media-samples', 'clip-long-300s.mp4')
if (!existsSync(sample)) {
  console.error(`Missing 5-minute test source: ${sample}`)
  console.error('Generate it first (see docs/recording-and-streaming.md).')
  process.exit(1)
}

/**
 * A recording can only prove something if its source is actually playing: a
 * finished file leaves a frozen frame (still non-black, so the picture check
 * would pass) and silence. Every case therefore checks the mixer level for its
 * source first, and a case whose source is silent is reported as a precondition
 * failure rather than as a silent recording.
 */
const ensureSourceLive = (name) => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const cards = [...document.querySelectorAll(${JSON.stringify(SEL.inputCard)})]
  const card = cards.find((node) => node.textContent.includes(${JSON.stringify(name)}))
  if (!card) return JSON.stringify({ error: 'test source card not found' })
  const state = window.__openmixState?.() ?? { inputs: [] }
  const input = state.inputs.find((i) => i.name === ${JSON.stringify(name)})
  const onAir = (state.scenes ?? []).some((scene) =>
    scene.id === state.switcher?.programSceneId && scene.layers.some((l) => l.inputId === input?.id))
  if (!onAir) {
    const cut = [...card.querySelectorAll('button')].find((b) => /^cut$/i.test(b.textContent.trim()))
    cut?.click()
    await sleep(800)
  }
  for (let attempt = 0; attempt < 6; attempt++) {
    if (card.textContent.includes('PAUSED')) {
      const play = [...card.querySelectorAll('button')].find((b) => /^play$/i.test(b.textContent.trim()))
      play?.click()
    }
    await sleep(700)
    const peaks = window.__openmixAudio?.peaks ? window.__openmixAudio.peaks() : null
    const peak = input && peaks ? (peaks.get(input.id) ?? 0) : 0
    if (peak > 0.0005) return JSON.stringify({ inputId: input.id, peak: +peak.toFixed(4), onAir: true })
  }
  return JSON.stringify({ inputId: input?.id ?? null, peak: 0, error: 'the test source is not passing audio' })
})()`

const workRoot = join(tmpdir(), 'openmix-output-proof')
rmSync(workRoot, { recursive: true, force: true })
mkdirSync(workRoot, { recursive: true })

console.log(`Output proof — ${seconds}s per case, working folder ${workRoot}\n`)

/* Put a real, audible source on air so recordings have picture and tone. */
const added = await json(addFileInput(sample, 'Output Proof Source'))
check(checks, 'the test source was added through the Add Input dialog', added.ok === true, added.error)
if (!added.ok) summarise(checks, 'OUTPUT PROOF')
const sourceName = added.name ?? ''
await sleep(1200)
const onAir = await json(ensureSourceLive(sourceName))
check(checks, 'the source is on air, playing, and passing audio', (onAir.peak ?? 0) > 0.0005, onAir.error ?? `mixer peak ${onAir.peak}`)
if ((onAir.peak ?? 0) <= 0.0005) summarise(checks, 'OUTPUT PROOF')

/* ------------------------------------------------ phase A: the operator path */

const defaultDir = await cdp.evaluate(
  `(async () => (await window.openmix.getAppPaths()).recordings)()`
)
console.log(`default recordings folder: ${defaultDir}`)

const dirnameOf = (path) => path.replace(/[\\/][^\\/]*$/, '')
for (const format of ['MP4', 'WebM']) {
  const live = await json(ensureSourceLive(sourceName))
  if ((live.peak ?? 0) <= 0.0005) {
    check(checks, `${format} (Record Setup → Record button): source is live (precondition)`, false, live.error ?? `peak ${live.peak}`)
    continue
  }
  const configured = await json(configureViaUi(format))
  if (!configured.configured) {
    check(checks, `${format} (Record Setup → Record button) is configurable`, false, configured.error)
    continue
  }
  // The modal shows the destination it will use; the file has to land there.
  const advertisedDir = configured.preview ? dirnameOf(configured.preview) : defaultDir
  const before = new Set(existsSync(advertisedDir) ? readdirSync(advertisedDir) : [])

  const started = await json(pressRecord())
  if (!started.clicked || !started.running) {
    check(checks, `${format} (Record Setup → Record button) starts recording`, false, started.error ?? started.notice)
    continue
  }
  await sleep(seconds * 1000)
  const stopped = await json(stopViaUi())
  await sleep(1500)

  const after = existsSync(advertisedDir) ? readdirSync(advertisedDir) : []
  const produced = after.filter((name) => !before.has(name))
  check(
    checks,
    `${format} (Record Setup → Record button) writes a file where the modal said it would`,
    produced.length === 1,
    produced.join(', ') || `nothing new in ${advertisedDir}`
  )
  if (produced.length !== 1) continue

  const file = join(advertisedDir, produced[0])
  const listing = await inspect(file)
  const expected = format === 'MP4' ? { container: /mov,mp4|isom|mp4/, video: /h264/ } : { container: /matroska|webm/, video: /vp9|h264/ }
  const size = statSync(file).size
  check(checks, `${format}: container is the requested one`, has(listing, expected.container), listing.split('\n')[0]?.trim())
  check(checks, `${format}: has decodable video`, has(listing, expected.video), /Video: [^,]+/.exec(listing)?.[0])
  check(checks, `${format}: has audio`, has(listing, /Audio: /), /Audio: [^,]+/.exec(listing)?.[0])
  check(checks, `${format}: recording is longer than a header`, size > 4096, `${size} bytes`)
  console.log(`      ${format} → ${file} (${size} bytes)`)
}

/* --------------------------------------------------------- phase B: formats */

const cases = [
  { id: 'mkv', request: { format: 'mkv', videoCodec: 'h264' }, container: /matroska/, video: /h264/, audio: /aac/ },
  { id: 'mov', request: { format: 'mov', videoCodec: 'h264', audioCodec: 'pcm_s16le' }, container: /mov|mp4/, video: /h264/, audio: /pcm_s16le/ },
  { id: 'ts', request: { format: 'ts', videoCodec: 'h264' }, container: /mpegts/, video: /h264/, audio: /aac/ },
  { id: 'avi', request: { format: 'avi', videoCodec: 'h264', audioCodec: 'mp3' }, container: /avi/, video: /h264/, audio: /mp3/ },
  { id: 'wmv', request: { format: 'wmv', videoCodec: 'wmv', audioCodec: 'wmav2' }, container: /asf/, video: /wmv/, audio: /wmav/ },
  { id: 'vmix-avi', request: { format: 'avi', videoCodec: 'h264', audioCodec: 'pcm_s16le' }, container: /avi/, video: /h264/, audio: /pcm_s16le/ },
  { id: 'wav-audio-only', request: { format: 'mp4', trackMode: 'audio_only', audioCodec: 'pcm_s16le' }, container: /wav/, audio: /pcm_s16le/, noVideo: true },
  { id: 'mp4-video-only', request: { format: 'mp4', trackMode: 'video_only' }, container: /mov,mp4|isom|mp4/, video: /h264/, noAudio: true },
  { id: 'mp4-separate-audio', request: { format: 'mp4', trackMode: 'video_audio_separate' }, container: /mov,mp4|isom|mp4/, video: /h264/, companionWav: true }
]

console.log('phase B — every format, recorded through the same IPC the UI uses')
for (const testCase of cases) {
  const dir = join(workRoot, testCase.id)
  mkdirSync(dir, { recursive: true })
  const live = await json(ensureSourceLive(sourceName))
  if (!live.inputId || (live.peak ?? 0) <= 0.0005) {
    check(checks, `${testCase.id}: source is live (precondition)`, false, live.error ?? `peak ${live.peak}`)
    continue
  }
  const result = await json(
    recordViaIpc(
      {
        ...testCase.request,
        outputPath: dir,
        filenamePrefix: testCase.id,
        encoder: 'libx264',
        audioBitrateKbps: 192,
        // The Record Setup modal always sends the project frame rate; the harness
        // mirrors that rather than recording with a different argument set.
        fps: 30
      },
      seconds
    )
  )
  if (result.error) {
    check(checks, `${testCase.id}: recording starts`, false, result.error)
    continue
  }
  await sleep(1200)

  const produced = existsSync(dir) ? readdirSync(dir) : []
  const media = produced.filter((name) => /\.(mp4|mkv|mov|ts|avi|wmv|wav|webm)$/i.test(name))
  check(checks, `${testCase.id}: writes a file in the chosen folder`, media.length >= 1, produced.join(', ') || 'nothing written')
  if (media.length === 0) continue

  const file = join(dir, media[0])
  const listing = await inspect(file)
  const size = statSync(file).size
  const duration = durationSeconds(listing)
  const luma = testCase.noVideo ? null : await meanLuma(file)
  const volume = testCase.noAudio ? null : await meanVolume(file)
  const errors = await decodeErrors(file)

  console.log(
    `      ${testCase.id.padEnd(20)} ${media[0].padEnd(28)} ${String(size).padStart(8)}B  ` +
      `dur ${duration ?? '—'}  luma ${luma ?? '—'}  vol ${volume ?? '—'} dB`
  )

  check(checks, `${testCase.id}: container`, has(listing, testCase.container), /Input #0, [^,]+/.exec(listing)?.[0])
  if (testCase.video) check(checks, `${testCase.id}: video codec`, has(listing, testCase.video), /Video: [^,]+/.exec(listing)?.[0])
  if (testCase.audio) check(checks, `${testCase.id}: audio codec`, has(listing, testCase.audio), /Audio: [^,]+/.exec(listing)?.[0])
  if (testCase.noVideo) check(checks, `${testCase.id}: no video stream`, !has(listing, /Video: /), 'audio-only')
  if (testCase.noAudio) check(checks, `${testCase.id}: no audio stream`, !has(listing, /Audio: /), 'video-only')
  check(checks, `${testCase.id}: duration ≈ ${seconds}s`, duration !== null && duration > seconds - 2.5, `${duration}s`)
  if (!testCase.noVideo) check(checks, `${testCase.id}: picture is not black`, (luma ?? 0) > 5, `mean luma ${luma}`)
  if (!testCase.noAudio) {
    const silent = volume === null || volume === '-inf' || Number(volume) < -60
    check(checks, `${testCase.id}: audio is not silence`, !silent, `${volume} dB`)
  }
  check(checks, `${testCase.id}: decodes without errors`, errors.length === 0, errors.slice(0, 160) || 'clean')
  if (testCase.companionWav) {
    const wav = produced.find((name) => /_Audio\.wav$/i.test(name))
    check(checks, `${testCase.id}: companion WAV written`, Boolean(wav), produced.join(', '))
  }
}

/* -------------------------------------------------------- phase C: location */

console.log('\nphase C — where recordings actually land')
const liveForLocation = await json(ensureSourceLive(sourceName))
check(checks, 'phase C source is live (precondition)', (liveForLocation.peak ?? 0) > 0.0005, liveForLocation.error ?? `peak ${liveForLocation.peak}`)
const nested = join(workRoot, 'nested', 'show-1')
const nestedResult = await json(
  recordViaIpc({ format: 'mp4', outputPath: nested, filenamePrefix: 'nested', encoder: 'libx264' }, 3)
)
await sleep(1200)
check(
  checks,
  'a folder that does not exist yet is created and used',
  !nestedResult.error && existsSync(nested) && readdirSync(nested).length > 0,
  nestedResult.error ?? (existsSync(nested) ? readdirSync(nested).join(', ') : 'folder missing')
)

const explicitFile = join(workRoot, 'explicit-take.mkv')
const fileResult = await json(
  recordViaIpc({ format: 'mkv', outputPath: explicitFile, filenamePrefix: 'ignored', encoder: 'libx264' }, 3)
)
await sleep(1200)
check(
  checks,
  'an explicit file path is written exactly there',
  !fileResult.error && existsSync(explicitFile) && statSync(explicitFile).size > 4096,
  fileResult.error ?? `${existsSync(explicitFile) ? statSync(explicitFile).size : 0} bytes`
)

// A path whose parent is a file cannot be created: the operator must be told,
// not silently redirected.
const blocker = join(workRoot, 'blocker-file')
writeFileSync(blocker, 'not a directory')
const impossible = join(blocker, 'recordings')
const blocked = await json(recordViaIpc({ format: 'mp4', outputPath: impossible, encoder: 'libx264' }, 2))
await sleep(600)
check(
  checks,
  'an unusable folder is reported as an error, not swallowed',
  Boolean(blocked.error),
  blocked.error ?? 'no error was reported'
)

// A folder that exists but cannot be written to (Windows Controlled Folder
// Access, a read-only share): the take must end up somewhere it is reported.
const unwritable = 'C:\\Windows\\System32\\openmix-output-proof'
const redirected = await json(
  recordViaIpc({ format: 'mp4', outputPath: unwritable, filenamePrefix: 'redirected', encoder: 'libx264' }, 3)
)
await sleep(1500)
if (redirected.error) {
  check(checks, 'an unwritable folder fails with an explanation', /writable|folder|permission/i.test(redirected.error), redirected.error)
} else {
  const reported = String(redirected.stop?.path ?? '')
  check(
    checks,
    'an unwritable folder is reported, not silently redirected',
    reported.length > 0 && !reported.toLowerCase().startsWith(unwritable.toLowerCase()),
    reported || 'no path reported'
  )
  const landed = reported.split(' (+ audio: ')[0]
  check(checks, 'the redirected take really exists at the reported path', existsSync(landed), landed)
}

console.log(`\nworking folder kept for inspection: ${workRoot}`)
const closed = await json(closeInput(sourceName))
check(checks, 'the temporary input was removed again', closed.removed === true, closed.error)
summarise(checks, 'OUTPUT PROOF')
cdp.close()
