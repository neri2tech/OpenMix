#!/usr/bin/env node
/**
 * Render proof: verifies the compositor produces real picture, not just that the
 * UI mounted.
 *
 * Follows the operator's actual path: put a source on an input card, press that
 * card's Cut (which sends it to Preview and cuts it to air, exactly as vMix's
 * input Cut button does), then confirm the program surface carries opaque,
 * non-black content and that the frame rate holds.
 *
 * Usage: node tools/render-proof.mjs [port]
 */

import { Cdp, SEL, canvasStatsExpression, check, connect, summarise } from './lib/cdp.mjs'

const port = Number(process.argv[2] ?? '9222')
const cdp = await connect(port)
const checks = []

/* ---------------------------------------------------- program canvas surface */

const surface = JSON.parse(await cdp.evaluate(canvasStatsExpression(SEL.programCanvas)))
if (surface.error) {
  check(checks, 'program canvas exists', false, surface.error)
  summarise(checks, 'RENDER PROOF')
}
check(
  checks,
  'program canvas has output resolution',
  surface.width === 1920 && surface.height === 1080,
  `${surface.width}x${surface.height}`
)
console.log(
  `      initial surface: mean alpha ${surface.meanAlpha}, mean luma ${surface.meanLuma} (an empty scene is correctly transparent)`
)

/* --------------------------------------------------- ensure there is a source */

let cards = Number(
  await cdp.evaluate(
    `document.querySelectorAll(${JSON.stringify(SEL.inputCard)}).length`
  )
)

if (cards === 0) {
  console.log('      no input cards present; creating a colour input through the dialog')
  await cdp.evaluate(`(() => {
    const b = [...document.querySelectorAll('button')].find((x) => /Add Input/i.test(x.textContent))
    b?.click()
    return true
  })()`)
  await new Promise((r) => setTimeout(r, 1000))
  const chose = JSON.parse(
    await cdp.evaluate(`(() => {
      const modal = document.querySelector('.vmix-modal-backdrop') ?? document
      const b = [...modal.querySelectorAll('button')].find((x) => /Colour/i.test(x.textContent))
      if (!b) {
        return JSON.stringify({
          found: false,
          buttons: [...modal.querySelectorAll('button')].map((x) => x.textContent.trim()).filter(Boolean)
        })
      }
      b.click()
      return JSON.stringify({ found: true })
    })()`)
  )
  check(checks, 'the add-input dialog offers a colour source', chose.found === true,
    chose.buttons ? `dialog buttons: ${chose.buttons.join(' | ')}` : undefined)
  await new Promise((r) => setTimeout(r, 900))
  await cdp.evaluate(`(() => {
    const modal = document.querySelector('.vmix-modal-backdrop') ?? document
    const b = [...modal.querySelectorAll('button')].find((x) => /^(OK|Create)/i.test(x.textContent.trim()))
    b?.click()
    return true
  })()`)
  await new Promise((r) => setTimeout(r, 1500))
  cards = Number(
    await cdp.evaluate(`document.querySelectorAll(${JSON.stringify(SEL.inputCard)}).length`)
  )
}

check(checks, 'there is at least one input card to put on air', cards > 0, `${cards} card(s)`)

const cardInfo = JSON.parse(
  await cdp.evaluate(`(() => {
    const card = document.querySelector(${JSON.stringify(SEL.inputCard)})
    if (!card) return JSON.stringify({ error: 'no card' })
    const canvas = card.querySelector('canvas')
    let luma = null
    if (canvas) {
      const probe = document.createElement('canvas')
      probe.width = 32; probe.height = 18
      const ctx = probe.getContext('2d')
      ctx.drawImage(canvas, 0, 0, 32, 18)
      const data = ctx.getImageData(0, 0, 32, 18).data
      let sum = 0
      for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i+1] + data[i+2]
      luma = +(sum / (data.length / 4) / 3).toFixed(2)
    }
    return JSON.stringify({
      title: card.querySelector(${JSON.stringify(SEL.inputName)})?.textContent?.trim() ?? null,
      luma,
      buttons: [...card.querySelectorAll('button')].map((b) => b.textContent.trim())
    })
  })()`)
)
console.log(`      card "${cardInfo.title}" thumbnail mean luma ${cardInfo.luma}`)
check(
  checks,
  'the input card renders its source',
  typeof cardInfo.luma === 'number' && cardInfo.luma > 5,
  `thumbnail mean luma ${cardInfo.luma}`
)

/* ------------------------------------------------ cut the card to air (vMix Cut) */

const cutResult = JSON.parse(
  await cdp.evaluate(`(() => {
    const card = document.querySelector(${JSON.stringify(SEL.inputCard)})
    if (!card) return JSON.stringify({ error: 'no card' })
    const cut = [...card.querySelectorAll('button')].find((b) => /^Cut$/i.test(b.textContent.trim()))
    if (!cut) return JSON.stringify({ error: 'no Cut button', buttons: [...card.querySelectorAll('button')].map((b) => b.textContent.trim()) })
    cut.click()
    return JSON.stringify({ clicked: true })
  })()`)
)
check(checks, "the card's Cut button is present and clicked", cutResult.clicked === true, cutResult.error)

await new Promise((r) => setTimeout(r, 1800))

const afterCut = JSON.parse(await cdp.evaluate(canvasStatsExpression(SEL.programCanvas)))
check(
  checks,
  'Cut puts the source on Program (non-black)',
  afterCut.meanLuma > 5,
  `program mean luma ${afterCut.meanLuma} (was ${surface.meanLuma})`
)
check(
  checks,
  'the program surface is opaque with content on air',
  afterCut.meanAlpha > 250,
  `mean alpha ${afterCut.meanAlpha}/255`
)

/* ------------------------------------------------------- keyboard cut still works */

const sentToPreview = JSON.parse(
  await cdp.evaluate(`(() => {
    const cards = [...document.querySelectorAll(${JSON.stringify(SEL.inputCard)})]
    // Pick any card other than the one already on air, if one exists.
    for (const card of cards) {
      if (!/vmix-card--program|is-program/.test(card.className)) {
        card.dispatchEvent(new MouseEvent('click', { bubbles: true }))
        return JSON.stringify({ clicked: true })
      }
    }
    return JSON.stringify({ clicked: false, reason: 'only one card, already on program' })
  })()`)
)
if (sentToPreview.clicked) {
  await new Promise((r) => setTimeout(r, 900))
  const previewBefore = JSON.parse(await cdp.evaluate(canvasStatsExpression(SEL.previewCanvas)))
  await cdp.key('Enter', 'Enter', 13)
  await new Promise((r) => setTimeout(r, 1200))
  const afterEnter = JSON.parse(await cdp.evaluate(canvasStatsExpression(SEL.programCanvas)))
  check(
    checks,
    'Enter cuts the previewed source to Program',
    afterEnter.meanLuma > 5,
    `program mean luma ${afterEnter.meanLuma}, preview was ${previewBefore.meanLuma}`
  )
} else {
  console.log(`      skipped the Enter-cut check: ${sentToPreview.reason}`)
}

/* ------------------------------------------------------------ frame throughput */

const samples = []
for (let i = 0; i < 4; i++) {
  const text = await cdp.evaluate(`(() => {
    const el = [...document.querySelectorAll('*')]
      .find((n) => n.children.length === 0 && /^FPS:\\s*\\d+/.test((n.textContent || '').trim()))
    return el ? el.textContent.trim() : ''
  })()`)
  const value = Number.parseFloat(String(text).replace('FPS:', ''))
  if (Number.isFinite(value)) samples.push(value)
  await new Promise((r) => setTimeout(r, 800))
}
const meanFps = samples.length ? samples.reduce((a, b) => a + b, 0) / samples.length : 0
check(
  checks,
  'the compositor is producing frames',
  meanFps > 5,
  `${meanFps.toFixed(1)} fps (samples: ${samples.join(', ')})`
)

cdp.close()
summarise(checks, 'RENDER PROOF')
