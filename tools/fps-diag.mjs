#!/usr/bin/env node
/**
 * Frame-rate diagnostic.
 *
 * Measures requestAnimationFrame frequency directly in the page and reads the
 * app's own FPS readout, so we can tell "rAF is throttled" apart from "the
 * counter is stale/lying".
 */

import { connect } from './lib/cdp.mjs'

const cdp = await connect(Number(process.argv[2] ?? '9222'))

const report = await cdp.evaluate(`(async () => {
  // Measure real rAF cadence over ~1.2s.
  const stamps = []
  await new Promise((resolve) => {
    let count = 0
    const start = performance.now()
    const tick = () => {
      stamps.push(performance.now() - start)
      if (++count < 200 && performance.now() - start < 1200) requestAnimationFrame(tick)
      else resolve()
    }
    requestAnimationFrame(tick)
  })
  const gaps = []
  for (let i = 1; i < stamps.length; i++) gaps.push(stamps[i] - stamps[i-1])
  const mean = gaps.length ? gaps.reduce((a, b) => a + b, 0) / gaps.length : 0
  const max = gaps.length ? Math.max(...gaps) : 0

  // Read every element that mentions FPS / Render Time.
  const readouts = [...document.querySelectorAll('*')]
    .filter((n) => n.children.length === 0 && /FPS|Render Time/i.test(n.textContent || ''))
    .map((n) => n.textContent.trim())

  const programCanvas = document.querySelector(
    '[class*="vmix-monitor--program"] canvas, .monitor--program canvas'
  )

  return JSON.stringify({
    rafFrames: stamps.length,
    meanGapMs: +mean.toFixed(2),
    impliedFps: mean > 0 ? +(1000 / mean).toFixed(1) : 0,
    maxGapMs: +max.toFixed(1),
    documentHidden: document.hidden,
    visibilityState: document.visibilityState,
    hasFocus: document.hasFocus(),
    readouts,
    programCanvasSize: programCanvas ? programCanvas.width + 'x' + programCanvas.height : null,
    videoElements: [...document.querySelectorAll('video')].map((v) => ({
      paused: v.paused,
      readyState: v.readyState,
      w: v.videoWidth,
      h: v.videoHeight,
      currentTime: +v.currentTime.toFixed(2)
    }))
  }, null, 1)
})()`)

console.log(report)
cdp.close()
