#!/usr/bin/env node
/**
 * Media playback proof.
 *
 * Verifies the promise the playback pipeline makes — "any file ffmpeg can read
 * plays, with its sound" — inside the running app rather than in a unit test.
 *
 * Phase 1 (matrix): every sample file goes through `window.openmix.prepareMedia`,
 * the app's own entry point, and the resulting plan is printed. The prepared URL
 * is then given to a real media element and decoded, so each row states what the
 * built-in player actually did with it: dimensions, a frame's luminance, the
 * duration it reports and whether audio really decoded (a track with no decoder
 * produces no error — only silence — which is the failure this whole pipeline
 * exists to prevent).
 *
 * Phase 2 (operator path): representative files are added through the real Add
 * Input dialog, cut to air, and checked on the program canvas and on the mixer's
 * master bus. That path exercises registry → producer → IPC → conversion →
 * loopback server → media element → WebGL compositor → audio graph.
 *
 * Usage: node tools/media-proof.mjs [port] [samplesDir]
 * Default samples directory: %TEMP%/openmix-media-samples
 */

import { existsSync, readdirSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { extname, join } from 'node:path'
import { check, connect, SEL, summarise } from './lib/cdp.mjs'

const port = Number(process.argv[2] ?? '9222')
const samplesDir = process.argv[3] ?? join(tmpdir(), 'openmix-media-samples')

const EXTENSIONS = ['.avi', '.mkv', '.mp4', '.mov', '.wmv', '.ts', '.mpeg', '.mpg', '.flv', '.webm', '.flac', '.wma', '.aac', '.ogg', '.mp3']

/** Files added through the dialog in phase 2, by name. */
const OPERATOR_PATH = [
  'clip-h264-aac.mp4',
  'clip-mpeg2-avi.avi',
  'clip-h264-ac3.mp4',
  'clip-audio.wma',
  'clip-hevc-flac.mkv',
  'clip-interlaced.ts',
  // Album art must not turn a music file into a video that gets converted (and,
  // for PNG artwork, failed) — the regression this list guards against.
  'clip-mp3-cover.mp3'
]

const cdp = await connect(port)
const checks = []

const json = async (expression) => JSON.parse(await cdp.evaluate(expression))

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms))

function findSamples() {
  if (!existsSync(samplesDir)) return []
  return readdirSync(samplesDir)
    .filter((name) => EXTENSIONS.includes(extname(name).toLowerCase()))
    .sort()
    .map((name) => ({ name, path: join(samplesDir, name) }))
}

const samples = findSamples()
if (samples.length === 0) {
  console.error(`No sample files in ${samplesDir}.`)
  console.error('Generate them with ffmpeg, or pass a directory: node tools/media-proof.mjs 9222 <dir>')
  process.exit(1)
}

console.log(`Media playback proof — ${samples.length} sample(s) from ${samplesDir}\n`)

/* ------------------------------------------------------- phase 1: the matrix */

/** Prepare, wait for any conversion, then really decode the prepared URL. */
const matrixExpression = (file) => `(async () => {
  const prep = await window.openmix.prepareMedia({ filePath: ${JSON.stringify(file)} })
  if (!prep.ok || !prep.preparation) return JSON.stringify({ ok: false, error: prep.error })
  const p = prep.preparation
  const record = {
    ok: true, mode: p.mode, converted: p.converted, hasVideo: p.hasVideo, hasAudio: p.hasAudio,
    url: p.url, probeDuration: p.durationSeconds ?? null, probeWidth: p.width ?? null,
    probeHeight: p.height ?? null, codecs: p.probe.streams.map((s) => s.codec + ':' + s.kind).join(' ')
  }
  const waited = await window.openmix.waitForMedia(p.mediaId)
  record.waited = waited.ok
  if (!waited.ok) {
    record.error = waited.error
    await window.openmix.releaseMedia(p.mediaId).catch(() => undefined)
    return JSON.stringify(record)
  }
  const el = document.createElement('video')
  el.crossOrigin = 'anonymous'
  el.muted = false
  el.volume = 0.0005
  el.src = p.url
  const loaded = await new Promise((resolve) => {
    const timer = setTimeout(() => resolve('timeout'), 25000)
    el.addEventListener('loadedmetadata', () => { clearTimeout(timer); resolve('ok') }, { once: true })
    el.addEventListener('error', () => { clearTimeout(timer); resolve('error:' + (el.error ? el.error.code : '?')) }, { once: true })
  })
  record.loaded = loaded
  if (loaded === 'ok') {
    record.elementWidth = el.videoWidth
    record.elementHeight = el.videoHeight
    record.elementDuration = Number.isFinite(el.duration) ? +el.duration.toFixed(3) : null
    await el.play().catch(() => undefined)
    await new Promise((r) => setTimeout(r, 1600))
    record.playedTo = +el.currentTime.toFixed(2)
    if (el.videoWidth > 0) {
      const canvas = document.createElement('canvas')
      canvas.width = 64; canvas.height = 36
      const ctx = canvas.getContext('2d')
      ctx.drawImage(el, 0, 0, 64, 36)
      const data = ctx.getImageData(0, 0, 64, 36).data
      let luma = 0, nonBlack = 0
      for (let i = 0; i < data.length; i += 4) {
        const sum = data[i] + data[i+1] + data[i+2]
        luma += sum
        if (sum > 24) nonBlack++
      }
      record.meanLuma = +(luma / (data.length / 4) / 3).toFixed(1)
      record.nonBlack = nonBlack
    }
    record.audioDecodedBytes =
      typeof el.webkitAudioDecodedByteCount === 'number' ? el.webkitAudioDecodedByteCount : null
  }
  el.pause()
  el.removeAttribute('src')
  el.load()
  await window.openmix.releaseMedia(p.mediaId).catch(() => undefined)
  return JSON.stringify(record)
})()`

console.log('phase 1 — planning and real decoding of every sample')
console.log('  file                        plan              loaded  size       luma   audio(bytes)  duration')
const results = []
for (const sample of samples) {
  const result = await json(matrixExpression(sample.path))
  results.push({ ...sample, result })

  if (!result.ok) {
    console.log(`  ${sample.name.padEnd(27)} ${String(result.error).slice(0, 60)}`)
    check(checks, `${sample.name} is planned`, false, result.error)
    continue
  }

  const size = result.elementWidth ? `${result.elementWidth}x${result.elementHeight}` : '—'
  console.log(
    `  ${sample.name.padEnd(27)} ${String(result.mode).padEnd(16)} ${String(result.loaded).padEnd(7)} ` +
      `${size.padEnd(10)} ${String(result.meanLuma ?? '—').padEnd(6)} ${String(result.audioDecodedBytes ?? '—').padEnd(13)} ${result.elementDuration ?? '—'}`
  )

  check(
    checks,
    `${sample.name}: prepared and decoded`,
    result.loaded === 'ok',
    result.error ?? (result.loaded === 'ok' ? result.mode : undefined)
  )
  check(
    checks,
    `${sample.name}: conversion finished before playback`,
    result.waited === true && (result.converted ? result.elementDuration !== null : true),
    result.converted ? `converted (${result.mode})` : 'served as-is'
  )
  if (result.hasVideo) {
    check(
      checks,
      `${sample.name}: picture is real, not black`,
      result.nonBlack > 0 && result.meanLuma > 1,
      `mean luma ${result.meanLuma}, ${result.nonBlack}/2304 samples lit`
    )
    check(
      checks,
      `${sample.name}: geometry and duration match the source`,
      result.elementWidth === result.probeWidth &&
        result.elementHeight === result.probeHeight &&
        (result.probeDuration === null || Math.abs(result.elementDuration - result.probeDuration) < 0.4),
      `${result.elementWidth}x${result.elementHeight} for ${result.probeDuration?.toFixed(2)}s`
    )
  }
  if (result.hasAudio) {
    check(
      checks,
      `${sample.name}: audio decoded (not silent)`,
      result.audioDecodedBytes === null || result.audioDecodedBytes > 0,
      result.audioDecodedBytes === null ? 'decoded-byte counter unavailable' : `${result.audioDecodedBytes} bytes`
    )
  }
}

/* ------------------------------------------- phase 2: the operator's own path */

/**
 * Add a file input the way an operator does: Input Select → Video → path → OK.
 * The React state setter is invoked through the native input setter so the
 * component sees a normal change event.
 */
const addInputExpression = (filePath, name) => `(async () => {
  const setInputValue = (input, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set
    setter.call(input, value)
    input.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

  const addButton = [...document.querySelectorAll('button')].find((b) =>
    b.textContent.replace(/\\s+/g, ' ').trim().includes('Add Input')
  )
  if (!addButton) return JSON.stringify({ error: 'no Add Input button' })
  addButton.click()
  await sleep(400)

  const dialog = document.querySelector('.vmix-modal-window--add-input') ??
    [...document.querySelectorAll('[class*="modal"]')].find((n) => /Input Select/.test(n.textContent))
  if (!dialog) return JSON.stringify({ error: 'the Input Select dialog did not open' })

  // Category tile: the vMix picker lists "Video" (kind file) and "Audio File".
  const tile = [...dialog.querySelectorAll('button, [role="button"], [class*="categor"]')].find((node) =>
    node.textContent.replace(/\\s+/g, ' ').trim() === ${JSON.stringify('Video')}
  )
  if (tile) {
    tile.click()
    await sleep(250)
  }

  const texts = [...dialog.querySelectorAll('input[type="text"]')]
  const pathInput = texts.find((input) => /path|url/i.test(input.closest('.vmix-file-row') ? 'path' : input.getAttribute('placeholder') ?? '') ) ?? texts[0]
  if (!pathInput) return JSON.stringify({ error: 'no file path field in the dialog' })
  setInputValue(pathInput, ${JSON.stringify(filePath)})
  await sleep(150)

  const nameInput = texts.find((input) => input !== pathInput && !input.closest('.vmix-file-row')) ?? texts[1]
  if (nameInput) {
    setInputValue(nameInput, ${JSON.stringify(name)})
    await sleep(120)
  }

  const ok = dialog.querySelector('.vmix-dialog-btn--ok') ??
    [...dialog.querySelectorAll('button')].find((b) => b.textContent.trim() === 'OK')
  if (!ok) return JSON.stringify({ error: 'no OK button in the dialog' })
  ok.click()
  return JSON.stringify({ ok: true })
})()`

/**
 * Put the new input on air, keep it playing, and measure picture and sound while
 * it runs.
 *
 * Timing matters: these samples are a couple of seconds long and inputs are
 * created with looping off, so a measurement taken after the file ended would
 * read zeros and prove nothing. The card's own Play button is pressed whenever
 * the input reports PAUSED, and both the canvas and the mixer meters are sampled
 * across the window, keeping the best frame and the loudest peak seen.
 */
const measureExpression = (name, canvasSelector) => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const cards = [...document.querySelectorAll(${JSON.stringify(SEL.inputCard)})]
  const card = cards.find((node) => node.textContent.includes(${JSON.stringify(name)}))
  if (!card) return JSON.stringify({ error: 'input card not found' })

  const cut = [...card.querySelectorAll('button')].find((b) => /^cut$/i.test(b.textContent.trim()))
  if (cut) cut.click()
  await sleep(600)

  const audio = window.__openmixAudio
  if (audio?.resume) await audio.resume().catch(() => undefined)

  const state = (() => { try { return window.__openmixState ? window.__openmixState() : null } catch { return null } })()
  const input = state?.inputs?.find((i) => i.name === ${JSON.stringify(name)}) ?? null
  const programScene = state?.scenes?.find((scene) => scene.id === state?.switcher?.programSceneId) ?? null
  const onAir = Boolean(programScene && programScene.layers.some((layer) => layer.inputId === input?.id))

  let peakSeen = 0
  let masterSeen = 0
  let bestLuma = 0
  let bestNonBlack = 0
  let playPresses = 0
  const canvas = document.querySelector(${JSON.stringify(canvasSelector)})
  const probe = document.createElement('canvas')
  probe.width = 64; probe.height = 36
  const probeCtx = probe.getContext('2d')

  const deadline = performance.now() + 6000
  while (performance.now() < deadline) {
    // The file may have run to its end (looping is off by default); the card's
    // Play button restarts it, which is exactly what the operator would press.
    // A substring test on purpose: the card's spans run together in textContent
    // ("…PAUSEDPVWCutPlay…"), so a word-boundary match would never fire.
    if (card.textContent.includes('PAUSED') && playPresses < 6) {
      const play = [...card.querySelectorAll('button')].find((b) => /^play$/i.test(b.textContent.trim())) ??
        [...card.querySelectorAll('button')].find((b) => /^play\b/i.test(b.textContent.trim()) && !/once/i.test(b.textContent))
      if (play) { play.click(); playPresses++ }
    }
    const peaks = input && audio?.peaks ? audio.peaks() : null
    const peak = peaks && input ? (peaks.get(input.id) ?? 0) : 0
    if (peak > peakSeen) peakSeen = peak
    const master = audio?.masterPeak ? audio.masterPeak() : 0
    if (master > masterSeen) masterSeen = master
    if (canvas && probeCtx) {
      try {
        probeCtx.drawImage(canvas, 0, 0, 64, 36)
        const data = probeCtx.getImageData(0, 0, 64, 36).data
        let luma = 0, nonBlack = 0
        for (let i = 0; i < data.length; i += 4) {
          const sum = data[i] + data[i+1] + data[i+2]
          luma += sum
          if (sum > 24) nonBlack++
        }
        const mean = luma / (data.length / 4) / 3
        if (mean > bestLuma) { bestLuma = +mean.toFixed(1); bestNonBlack = nonBlack }
      } catch {
        // The canvas may be mid-resize; the next pass will read it.
      }
    }
    await sleep(200)
  }

  const debug = window.__openmixAudioDebug ? window.__openmixAudioDebug() : null
  return JSON.stringify({
    inputId: input?.id ?? null,
    onAir,
    playPresses,
    connected: debug?.connectedInputIds ?? [],
    hasAudioElement: debug?.hasAudioElement ?? null,
    peakForInput: peakSeen,
    masterPeak: masterSeen,
    programLuma: bestLuma,
    programNonBlack: bestNonBlack,
    cardText: card.textContent.replace(/\\s+/g, ' ').trim().slice(0, 200)
  })
})()`

/** Remove the input again through the card's own context menu. */
const closeInputExpression = (name) => `(async () => {
  const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
  const cards = [...document.querySelectorAll(${JSON.stringify(SEL.inputCard)})]
  const card = cards.find((node) => node.textContent.includes(${JSON.stringify(name)}))
  if (!card) return JSON.stringify({ removed: true, note: 'card already gone' })
  const rect = card.getBoundingClientRect()
  card.dispatchEvent(new MouseEvent('contextmenu', {
    bubbles: true, cancelable: true, clientX: rect.left + 20, clientY: rect.top + 20
  }))
  await sleep(300)
  const items = [...document.querySelectorAll('button')]
  const close = items.find((b) => /close input/i.test(b.textContent))
  if (!close) return JSON.stringify({ removed: false, error: 'no Close Input item in the context menu' })
  close.click()
  await sleep(400)
  return JSON.stringify({ removed: true })
})()`

const present = OPERATOR_PATH.map((name) => samples.find((s) => s.name === name)).filter(Boolean)
if (present.length > 0) {
  console.log('\nphase 2 — added through the Add Input dialog, cut to air, measured on the program bus')
  for (const sample of present) {
    const name = `Proof ${sample.name}`
    const added = await json(addInputExpression(sample.path, name))
    if (!added.ok) {
      check(checks, `${sample.name}: added through the dialog`, false, added.error)
      continue
    }
    // A conversion runs during registration; give it room before cutting.
    await sleep(1500)
    const measured = await json(measureExpression(name, SEL.programCanvas))
    if (measured.error) {
      check(checks, `${sample.name}: cut to air`, false, measured.error)
      await cdp.evaluate(closeInputExpression(name))
      continue
    }

    const expectsVideo = !/\.(wma|flac|mp3|aac|ogg)$/i.test(sample.name)
    const peak = measured.peakForInput ?? 0

    console.log(
      `  ${sample.name.padEnd(27)} input ${String(measured.inputId).padEnd(16)} onAir ${String(measured.onAir).padEnd(6)} ` +
        `peak ${String(peak).padEnd(9)} master ${String(measured.masterPeak).padEnd(9)} luma ${String(measured.programLuma).padEnd(6)} ` +
        `play ${measured.playPresses}`
    )

    check(
      checks,
      `${sample.name}: the input registered without an error`,
      Boolean(measured.inputId) && !/could not|failed/i.test(measured.cardText ?? ''),
      measured.cardText?.slice(0, 120)
    )
    check(
      checks,
      `${sample.name}: the input is on air (on the program scene)`,
      measured.onAir === true,
      `program scene layers for ${measured.inputId}`
    )
    if (expectsVideo) {
      check(
        checks,
        `${sample.name}: program output carries picture`,
        measured.programNonBlack > 0 && measured.programLuma > 1,
        `mean luma ${measured.programLuma}, ${measured.programNonBlack} lit samples`
      )
    }
    check(
      checks,
      `${sample.name}: the mixer received its audio`,
      measured.hasAudioElement >= 1 && measured.connected.includes(measured.inputId) && peak > 0.0005,
      `peak ${peak}, master ${measured.masterPeak}`
    )

    const closed = await json(closeInputExpression(name))
    check(checks, `${sample.name}: input closed again`, closed.removed === true, closed.error)
  }
} else {
  console.log('\nphase 2 skipped: none of the expected sample files are present')
}

summarise(checks, 'MEDIA PROOF')
cdp.close()
