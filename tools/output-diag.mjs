#!/usr/bin/env node
/** Inspect the output controls (Record / Stream) and any state around them. */

import { connect } from './lib/cdp.mjs'

const cdp = await connect(Number(process.argv[2] ?? '9222'))

const report = await cdp.evaluate(`(() => {
  const buttons = [...document.querySelectorAll('button')].map((b) => ({
    text: b.textContent.replace(/\\s+/g,' ').trim(),
    cls: b.className,
    title: b.title,
    disabled: b.disabled
  }))
  const relevant = buttons.filter((b) =>
    /record|stream|external|multi|playlist|overlay|capture/i.test(b.text + ' ' + b.title + ' ' + b.cls)
  )
  const banners = [...document.querySelectorAll('.vmix-banner, .notice')].map((n) => ({
    cls: n.className,
    text: n.textContent.replace(/\\s+/g,' ').trim().slice(0, 200)
  }))
  return JSON.stringify({ relevant, banners, totalButtons: buttons.length }, null, 1)
})()`)

console.log(report)
cdp.close()
