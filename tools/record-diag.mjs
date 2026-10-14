#!/usr/bin/env node
/** Report the Record/Stream controls' exact state and any output errors. */

import { connect } from './lib/cdp.mjs'

const cdp = await connect(Number(process.argv[2] ?? '9222'))

const report = await cdp.evaluate(`(() => {
  const buttons = [...document.querySelectorAll('button')]
    .filter((b) => /ctrl \\+ r|ctrl \\+ s/i.test(b.title || ''))
    .map((b) => ({
      title: b.title,
      text: b.textContent.replace(/\\s+/g, ' ').trim(),
      cls: b.className,
      disabled: b.disabled
    }))
  const banners = [...document.querySelectorAll('.vmix-banner, .notice, [class*="error"]')]
    .map((n) => ({ cls: n.className, text: n.textContent.replace(/\\s+/g, ' ').trim().slice(0, 220) }))
    .filter((b) => b.text)
  const recordSettings = typeof window.__openmixState === 'function' ? window.__openmixState() : null
  return JSON.stringify({ buttons, banners, recordSettings }, null, 1)
})()`)

console.log(report)

// Ask the main process what it thinks the recorder state is.
const procStatus = await cdp.evaluate(
  `(async () => JSON.stringify(await window.openmix.recordStatus()))()`
)
console.log('recordStatus from main:', procStatus)

cdp.close()
