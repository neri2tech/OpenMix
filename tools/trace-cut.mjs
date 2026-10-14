#!/usr/bin/env node
/**
 * Trace what the switcher does when a card's Cut is pressed.
 *
 * Prints the project state before, then performs the exact click sequence the
 * card handler performs, then prints after — so we can tell whether the reducer
 * ignored the action, or the input was never added to a scene at all.
 */

import { connect, SEL } from './lib/cdp.mjs'

const cdp = await connect(Number(process.argv[2] ?? '9222'))
const snapshot = `JSON.stringify(window.__openmixState ? window.__openmixState() : { error: 'no state seam' }, null, 1)`

console.log('--- BEFORE ---')
console.log(await cdp.evaluate(snapshot))

// Add a colour input through the dialog.
await cdp.evaluate(`(() => {
  const b = [...document.querySelectorAll('button')].find((x) => /Add Input/i.test(x.textContent))
  b?.click(); return true
})()`)
await new Promise((r) => setTimeout(r, 900))
await cdp.evaluate(`(() => {
  const modal = document.querySelector('.vmix-modal-backdrop') ?? document
  const b = [...modal.querySelectorAll('button')].find((x) => /Colour/i.test(x.textContent))
  b?.click(); return true
})()`)
await new Promise((r) => setTimeout(r, 800))
await cdp.evaluate(`(() => {
  const modal = document.querySelector('.vmix-modal-backdrop') ?? document
  const b = [...modal.querySelectorAll('button')].find((x) => /^(OK|Create)/i.test(x.textContent.trim()))
  b?.click(); return true
})()`)
await new Promise((r) => setTimeout(r, 1500))

console.log('\n--- AFTER ADDING INPUT ---')
console.log(await cdp.evaluate(snapshot))

console.log('\n--- PRESSING THE CARD CUT BUTTON ---')
const cut = await cdp.evaluate(`(() => {
  const card = document.querySelector(${JSON.stringify(SEL.inputCard)})
  if (!card) return JSON.stringify({ error: 'no card' })
  const button = [...card.querySelectorAll('button')].find((b) => /^Cut$/i.test(b.textContent.trim()))
  if (!button) return JSON.stringify({ error: 'no cut', buttons: [...card.querySelectorAll('button')].map((b) => b.textContent.trim()) })
  button.click()
  return JSON.stringify({ clicked: true })
})()`)
console.log(cut)

await new Promise((r) => setTimeout(r, 1500))

console.log('\n--- AFTER CUT ---')
console.log(await cdp.evaluate(snapshot))

cdp.close()
