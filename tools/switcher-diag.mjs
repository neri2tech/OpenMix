#!/usr/bin/env node
/** Inspect switcher-facing UI state: monitor headers, card tallies, scene lists. */

import { connect, SEL } from './lib/cdp.mjs'

const cdp = await connect(Number(process.argv[2] ?? '9222'))

const report = await cdp.evaluate(`(() => {
  const text = (el) => (el?.textContent ?? '').replace(/\\s+/g, ' ').trim()
  const out = {}

  out.previewHeader = text(document.querySelector('[class*="vmix-monitor--preview"] [class*="__title"]'))
  out.programHeader = text(document.querySelector('[class*="vmix-monitor--program"] [class*="__title"]'))

  out.cards = [...document.querySelectorAll(${JSON.stringify(SEL.inputCard)})].map((c) => ({
    title: text(c.querySelector(${JSON.stringify(SEL.inputName)})),
    cls: c.className,
    hasPgmMark: /program/i.test(c.className),
    hasPvwMark: /preview/i.test(c.className)
  }))

  // Centre transition column state
  const centre = document.querySelector('[class*="vmix-transition"], [class*="centre"], [class*="center"]')
  out.centreText = text(centre).slice(0, 160)

  // Any scene list visible?
  out.sceneTexts = [...document.querySelectorAll('[class*="scene"]')]
    .map((n) => text(n)).filter(Boolean).slice(0, 12)

  return JSON.stringify(out, null, 1)
})()`)

console.log(report)
cdp.close()
