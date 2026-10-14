#!/usr/bin/env node
/**
 * Deep render diagnostic.
 *
 * Reads pixels straight out of the compositor's own GL context (getContext
 * returns the existing context) so we can tell "GL never drew" apart from
 * "drew, but the canvas is transparent when copied".
 */

import { connect, SEL } from './lib/cdp.mjs'

const cdp = await connect(Number(process.argv[2] ?? '9222'))

const report = await cdp.evaluate(`(() => {
  const out = {}
  const canvases = [...document.querySelectorAll('canvas')]
  out.canvasCount = canvases.length
  out.canvases = canvases.map((c) => ({
    class: c.className,
    w: c.width,
    h: c.height,
    parentClass: c.parentElement?.className ?? null,
    hasGl: Boolean(c.getContext('webgl2')),
    visible: c.offsetWidth > 0 && c.offsetHeight > 0
  }))

  const program = document.querySelector(${JSON.stringify(SEL.programCanvas)})
  out.programFound = Boolean(program)
  if (program) {
    const gl = program.getContext('webgl2')
    out.drawingBuffer = gl ? gl.drawingBufferWidth + 'x' + gl.drawingBufferHeight : null
    if (gl) {
      const px = new Uint8Array(4 * 16)
      gl.readPixels(0, 0, 4, 4, gl.RGBA, gl.UNSIGNED_BYTE, px)
      out.readPixelsFirst16 = Array.from(px.slice(0, 16))
      const mid = new Uint8Array(4)
      gl.readPixels(Math.floor(gl.drawingBufferWidth/2), Math.floor(gl.drawingBufferHeight/2), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, mid)
      out.readPixelsCenter = Array.from(mid)
    }
    // Also copy through 2D to see what the compositor surfaces to the page.
    const probe = document.createElement('canvas')
    probe.width = 8; probe.height = 8
    const ctx = probe.getContext('2d')
    ctx.drawImage(program, 0, 0, 8, 8)
    const data = ctx.getImageData(0, 0, 8, 8).data
    out.via2dFirst16 = Array.from(data.slice(0, 16))
  }

  // What is in state? Read the visible text of the input area.
  const inputsArea = document.querySelector('.vmix-inputs-area, .inputrow')
  out.inputsAreaClass = inputsArea?.className ?? null
  out.inputsAreaText = (inputsArea?.textContent ?? '').trim().slice(0, 200)
  out.cardLikeElements = [...document.querySelectorAll('[class*="input"]')]
    .map((e) => e.className).slice(0, 25)

  // Find the FPS readout precisely.
  out.fpsTexts = [...document.querySelectorAll('*')]
    .filter((n) => n.children.length === 0 && /FPS/i.test(n.textContent || ''))
    .map((n) => n.textContent.trim())
    .slice(0, 6)

  return JSON.stringify(out, null, 1)
})()`)

console.log(report)
cdp.close()
