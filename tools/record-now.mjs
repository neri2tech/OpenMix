#!/usr/bin/env node
/**
 * Record the running program output for N seconds and report the result.
 *
 * Works against both UI revisions by matching the Record / Stop controls by
 * their visible text.
 *
 * Usage: node tools/record-now.mjs [seconds] [port]
 */

import { canvasStatsExpression, check, connect, SEL, summarise } from './lib/cdp.mjs'

const seconds = Number(process.argv[2] ?? '10')
const port = Number(process.argv[3] ?? '9222')
/**
 * Is a recording currently running?
 *
 * The control is a toggle whose label carries the elapsed time ("Record (0:39)")
 * and whose class gains `is-recording`, so the state must be read rather than
 * assumed — clicking while recording stops it.
 */
const RECORD_STATE = `(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /record/i.test(x.title || '') && /ctrl \+ r/i.test(x.title || ''))
    ?? [...document.querySelectorAll('button')].find((x) => /^record/i.test(x.textContent.trim()) && !/settings/i.test(x.title || ''))
  if (!b) return JSON.stringify({ found: false })
  return JSON.stringify({
    found: true,
    running: /is-recording/i.test(b.className),
    text: b.textContent.trim(),
    disabled: b.disabled
  })
})()`

const cdp = await connect(port)
const checks = []

const state = JSON.parse(
  await cdp.evaluate(`(() => {
    const cards = [...document.querySelectorAll(${JSON.stringify(SEL.inputCard)})]
    const audio = window.__openmixAudio
    return JSON.stringify({
      cards: cards.length,
      titles: cards.map((c) => c.querySelector(${JSON.stringify(SEL.inputName)})?.textContent?.trim() ?? '?'),
      hasAudioEngine: Boolean(audio),
      audioState: audio?.state ?? null,
      onProgram: cards.filter((c) => /program/i.test(c.className)).length
    })
  })()`)
)
console.log(`input cards: ${state.cards} [${state.titles.join(', ')}]`)
console.log(`cards showing as on-program: ${state.onProgram}`)
console.log(`audio engine: ${state.hasAudioEngine} (${state.audioState})`)

await cdp.evaluate(`(async () => { await window.__openmixAudio?.resume(); return true })()`)

const before = JSON.parse(await cdp.evaluate(canvasStatsExpression(SEL.programCanvas)))
console.log(`program surface before recording: luma ${before.meanLuma}, alpha ${before.meanAlpha}`)

// Start only if not already running, so the tool is idempotent, and wait for the
// control to become enabled: `busy` disables it briefly while a start/stop is in
// flight, and clicking during that window is silently ignored.
async function waitForControlReady(maxMs = 15000) {
  const deadline = Date.now() + maxMs
  while (Date.now() < deadline) {
    const state = JSON.parse(await cdp.evaluate(RECORD_STATE))
    if (state.found && !state.disabled) return state
    if (state.found && state.disabled) console.log('      record control is busy; waiting…')
    await new Promise((r) => setTimeout(r, 700))
  }
  return JSON.parse(await cdp.evaluate(RECORD_STATE))
}

let control = JSON.parse(await cdp.evaluate(RECORD_STATE))
if (!control.found) {
  check(checks, 'the Record control exists', false, 'no control matched')
  summarise(checks, 'RECORD NOW')
}
if (control.running) {
  console.log(`      a recording was already running (${control.text}); stopping it first`)
  await cdp.evaluate(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /ctrl \+ r/i.test(x.title || ''))
    b?.click()
    return true
  })()`)
  await new Promise((r) => setTimeout(r, 5000))
  await waitForControlReady()
}

control = await waitForControlReady()

const started = JSON.parse(
  await cdp.evaluate(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /ctrl \+ r/i.test(x.title || ''))
    if (!b) return JSON.stringify({ found: false })
    if (b.disabled) return JSON.stringify({ found: true, disabled: true, title: b.title })
    b.click()
    return JSON.stringify({ found: true, clicked: true })
  })()`)
)
check(checks, 'the Record control is available and clicked', started.clicked === true, started.title)

await new Promise((r) => setTimeout(r, 3500))

control = JSON.parse(await cdp.evaluate(RECORD_STATE))
const errorsWhileRunning = JSON.parse(
  await cdp.evaluate(`JSON.stringify([...document.querySelectorAll('.vmix-banner--error, .notice--error')].map((n) => n.textContent.trim()))`)
)
check(
  checks,
  'recording is running',
  control.running === true,
  `${control.text}${errorsWhileRunning.length ? ` | ${errorsWhileRunning.join(' | ')}` : ''}`
)

console.log(`letting it record for ${seconds}s…`)
await new Promise((r) => setTimeout(r, seconds * 1000))

const levels = JSON.parse(
  await cdp.evaluate(`(() => {
    const audio = window.__openmixAudio
    if (!audio) return JSON.stringify({ error: 'no engine' })
    return JSON.stringify({
      masterPeak: +audio.masterPeak().toFixed(4),
      peaks: [...audio.peaks().entries()].map(([id, p]) => ({ id, peak: +p.toFixed(4) }))
    })
  })()`)
)
console.log(`levels while recording: ${JSON.stringify(levels)}`)

// Click the control again to stop, then confirm the toggle state actually changed.
await cdp.evaluate(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /ctrl \+ r/i.test(x.title || ''))
  b?.click()
  return true
})()`)
await new Promise((r) => setTimeout(r, 5000))

control = JSON.parse(await cdp.evaluate(RECORD_STATE))
check(checks, 'recording stopped cleanly', control.running === false, `now: ${control.text}`)

const errors = JSON.parse(
  await cdp.evaluate(`JSON.stringify([...document.querySelectorAll('.vmix-banner--error, .notice--error')].map((n) => n.textContent.trim()))`)
)
check(checks, 'no errors reported by the output stages', errors.length === 0, errors.join(' | '))

const paths = JSON.parse(
  await cdp.evaluate(`(async () => JSON.stringify(await window.openmix.getAppPaths()))()`)
)
console.log(`recordings folder: ${paths.recordings}`)

cdp.close()
summarise(checks, 'RECORD NOW')
