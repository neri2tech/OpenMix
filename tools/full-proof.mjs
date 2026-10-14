#!/usr/bin/env node
/**
 * Full end-to-end proof against a freshly seeded project.
 *
 * Sequence (each step verified): launch → add a colour input → cut it to air →
 * confirm the program surface carries content → record for N seconds → stop →
 * report the recording for independent ffprobe measurement.
 *
 * A colour input is used deliberately: it needs no hardware, so the run is
 * deterministic and does not depend on a camera being free.
 *
 * Usage: node tools/full-proof.mjs [seconds]
 */

import { spawn } from 'node:child_process'
import { join } from 'node:path'
import { connect, SEL, canvasStatsExpression, check, summarise } from './lib/cdp.mjs'

const seconds = Number(process.argv[2] ?? '10')
const PORT = 9222
const checks = []

/* ------------------------------------------------------------------ launch */

console.log('launching OpenMix…')
const electronBin = join(
  process.cwd(),
  'node_modules',
  '.bin',
  process.platform === 'win32' ? 'electron.cmd' : 'electron'
)
const child = spawn(electronBin, ['.', `--remote-debugging-port=${PORT}`], {
  cwd: process.cwd(),
  detached: true,
  stdio: 'ignore',
  shell: process.platform === 'win32'
})
child.unref()

const cdp = await connect(PORT)
console.log('connected to the renderer')

/* -------------------------------------------------- wait for the app to settle */

for (let i = 0; i < 30; i++) {
  const ready = await cdp.evaluate(`Boolean(window.__openmixState && window.__openmixAudio)`)
  if (ready) break
  await new Promise((r) => setTimeout(r, 1000))
}

/* ------------------------------------------------------ add a colour input */

const cardsBefore = Number(
  await cdp.evaluate(`document.querySelectorAll(${JSON.stringify(SEL.inputCard)}).length`)
)

if (cardsBefore === 0) {
  await cdp.evaluate(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /Add Input/i.test(x.textContent))
    b?.click(); return true
  })()`)
  await new Promise((r) => setTimeout(r, 1000))
  const modal = `document.querySelector('.vmix-modal-backdrop') ?? document`
  await cdp.evaluate(`(() => {
    const m = ${modal}
    const b = [...m.querySelectorAll('button')].find((x) => /Colour/i.test(x.textContent))
    b?.click(); return true
  })()`)
  await new Promise((r) => setTimeout(r, 900))
  await cdp.evaluate(`(() => {
    const m = ${modal}
    const b = [...m.querySelectorAll('button')].find((x) => /^(OK|Create)/i.test(x.textContent.trim()))
    b?.click(); return true
  })()`)
  await new Promise((r) => setTimeout(r, 1800))
}

const cards = Number(
  await cdp.evaluate(`document.querySelectorAll(${JSON.stringify(SEL.inputCard)}).length`)
)
check(checks, 'an input card exists to put on air', cards > 0, `${cards} card(s)`)

/* ----------------------------------------------------------- cut it to air */

const cut = JSON.parse(
  await cdp.evaluate(`(() => {
    const card = document.querySelector(${JSON.stringify(SEL.inputCard)})
    const b = card ? [...card.querySelectorAll('button')].find((x) => /^Cut$/i.test(x.textContent.trim())) : null
    if (!b) return JSON.stringify({ ok: false })
    b.click()
    return JSON.stringify({ ok: true })
  })()`)
)
check(checks, "the card's Cut button is clicked", cut.ok === true)

await new Promise((r) => setTimeout(r, 2500))

const state = JSON.parse(await cdp.evaluate(`JSON.stringify(window.__openmixState())`))
const programScene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
check(
  checks,
  'the switched scene is on Program with the input on it',
  Boolean(programScene && programScene.layers.length > 0),
  `program="${programScene?.name}" layers=${programScene?.layers.length ?? 0}`
)

const surface = JSON.parse(await cdp.evaluate(canvasStatsExpression(SEL.programCanvas)))
check(
  checks,
  'the program surface carries content (non-black, opaque)',
  surface.meanLuma > 5 && surface.meanAlpha > 250,
  `luma ${surface.meanLuma}, alpha ${surface.meanAlpha}`
)

/* ---------------------------------------------------------------- record */

// The record control is disabled while a start/stop is in flight, so wait.
async function recordControl() {
  return JSON.parse(
    await cdp.evaluate(`(() => {
      const b = [...document.querySelectorAll('button')].find((x) => /ctrl \\+ r/i.test(x.title || ''))
      if (!b) return JSON.stringify({ found: false })
      return JSON.stringify({ found: true, running: /is-recording/i.test(b.className), disabled: b.disabled, text: b.textContent.trim() })
    })()`)
  )
}

let control = await recordControl()
for (let i = 0; i < 20 && control.found && control.disabled; i++) {
  await new Promise((r) => setTimeout(r, 700))
  control = await recordControl()
}
check(checks, 'the Record control exists and is enabled', control.found && !control.disabled, control.text)

await cdp.evaluate(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /ctrl \\+ r/i.test(x.title || ''))
  b?.click(); return true
})()`)

await new Promise((r) => setTimeout(r, 3500))
control = await recordControl()
const errors = JSON.parse(
  await cdp.evaluate(`JSON.stringify([...document.querySelectorAll('.vmix-banner--error, .notice--error')].map((n) => n.textContent.trim()))`)
)
check(
  checks,
  'recording started',
  control.running === true,
  `${control.text}${errors.length ? ` | ${errors.join(' | ')}` : ''}`
)

console.log(`recording for ${seconds}s…`)
await new Promise((r) => setTimeout(r, seconds * 1000))

const midRecord = JSON.parse(await cdp.evaluate(canvasStatsExpression(SEL.programCanvas)))
console.log(`      program surface mid-recording: luma ${midRecord.meanLuma}, alpha ${midRecord.meanAlpha}`)

// Stop and confirm the toggle returns.
await cdp.evaluate(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /ctrl \\+ r/i.test(x.title || ''))
  b?.click(); return true
})()`)
for (let i = 0; i < 25; i++) {
  await new Promise((r) => setTimeout(r, 700))
  control = await recordControl()
  if (control.found && !control.running) break
}
check(checks, 'recording stopped cleanly (the control returned to idle)', control.running === false, control.text)

const finalErrors = JSON.parse(
  await cdp.evaluate(`JSON.stringify([...document.querySelectorAll('.vmix-banner--error, .notice--error')].map((n) => n.textContent.trim()))`)
)
check(checks, 'no output errors were reported', finalErrors.length === 0, finalErrors.join(' | '))

const paths = JSON.parse(
  await cdp.evaluate(`(async () => JSON.stringify(await window.openmix.getAppPaths()))()`)
)
console.log(`recordings folder: ${paths.recordings}`)

cdp.close()
summarise(checks, 'FULL PROOF')
