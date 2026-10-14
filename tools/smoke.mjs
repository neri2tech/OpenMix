#!/usr/bin/env node
/**
 * OpenMix launch smoke test.
 *
 * Connects to a running OpenMix instance over the Chrome DevTools Protocol and
 * asserts that the renderer actually rendered, rather than merely that a process
 * started.
 *
 * Selectors are deliberately adaptive: the UI has been re-skinned once already,
 * so each lookup tries the current vMix-style classes and then the earlier
 * generic ones. A future re-skin needs one place updated, not every tool.
 *
 * Usage:
 *   node tools/smoke.mjs [--port 9222] [--expect OpenMix] [--screenshot out.png]
 */

import { writeFile } from 'node:fs/promises'

const args = process.argv.slice(2)
function arg(name, fallback) {
  const i = args.indexOf(`--${name}`)
  return i >= 0 && args[i + 1] ? args[i + 1] : fallback
}

const port = Number(arg('port', '9222'))
const expectText = arg('expect', 'OpenMix')
const screenshotPath = arg('screenshot', '')
const timeoutMs = Number(arg('timeout', '25000'))

async function findPageTarget() {
  const deadline = Date.now() + timeoutMs
  let lastErr = null
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json`)
      const targets = await res.json()
      const page = targets.find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (page) return page
      lastErr = new Error('no page target with a websocket url yet')
    } catch (err) {
      lastErr = err
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`could not reach DevTools on port ${port}: ${lastErr?.message}`)
}

class Cdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl
    this.nextId = 1
    this.pending = new Map()
  }
  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.wsUrl)
      const timer = setTimeout(() => reject(new Error('CDP connect timed out')), 10000)
      ws.addEventListener('open', () => {
        clearTimeout(timer)
        this.ws = ws
        resolve()
      })
      ws.addEventListener('error', () => {
        clearTimeout(timer)
        reject(new Error('CDP websocket error'))
      })
      ws.addEventListener('message', (event) => {
        const msg = JSON.parse(event.data)
        if (msg.id === undefined) return
        const entry = this.pending.get(msg.id)
        if (!entry) return
        this.pending.delete(msg.id)
        msg.error ? entry.reject(new Error(JSON.stringify(msg.error))) : entry.resolve(msg.result)
      })
    })
  }
  send(method, params = {}) {
    const id = this.nextId++
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject })
      this.ws.send(JSON.stringify({ id, method, params }))
      setTimeout(() => {
        if (this.pending.delete(id)) reject(new Error(`${method} timed out`))
      }, timeoutMs)
    })
  }
  async evaluate(expression) {
    const result = await this.send('Runtime.evaluate', {
      expression,
      returnByValue: true,
      awaitPromise: true
    })
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text ?? 'threw')
    if (result.result?.subtype === 'error') throw new Error(result.result.description ?? 'threw')
    return result.result?.value
  }
  close() {
    this.ws?.close()
  }
}

const page = await findPageTarget()
console.log(`target: ${page.title} (${page.type})`)

const cdp = new Cdp(page.webSocketDebuggerUrl)
await cdp.connect()

const probe = JSON.parse(
  await cdp.evaluate(`(async () => {
     const root = document.getElementById('root')
     const text = (document.body.innerText || '').trim()
     const info = await (window.openmix?.getAppInfo?.() ?? Promise.resolve(null))
     const monitors = document.querySelectorAll('.vmix-monitor, .monitor').length
     const canvases = [...document.querySelectorAll('canvas')]
     const programCanvas = document.querySelector(
       '[class*="vmix-monitor--program"] canvas, .monitor--program canvas'
     )
     const outputMode = document.querySelector('.vmix-monitor--program, .monitor--program')
     return JSON.stringify({
       title: document.title,
       rootChildren: root ? root.children.length : -1,
       textLength: text.length,
       head: text.slice(0, 160),
       hasBridge: typeof window.openmix === 'object' && window.openmix !== null,
       electron: info?.electron ?? null,
       chrome: info?.chrome ?? null,
       monitors,
       canvases: canvases.length,
       programCanvasSize: programCanvas ? programCanvas.width + 'x' + programCanvas.height : null,
       inputTiles: document.querySelectorAll(
         '[class*="vmix-input-card"], .inputtile'
       ).length
     })
   })()`)
)

console.log('--- renderer probe ---')
console.log(`document.title:      ${probe.title}`)
console.log(`#root children:      ${probe.rootChildren}`)
console.log(`body text length:    ${probe.textLength}`)
console.log(`head:                ${probe.head.replace(/\n/g, ' / ')}`)
console.log(`preload bridge:      ${probe.hasBridge}`)
console.log(`electron / chromium: ${probe.electron} / ${probe.chrome}`)
console.log(`monitors:            ${probe.monitors}`)
console.log(`canvas elements:     ${probe.canvases}`)
console.log(`program canvas:      ${probe.programCanvasSize}`)
console.log(`input tiles:         ${probe.inputTiles}`)

const failures = []
if (probe.title !== expectText) failures.push(`title was "${probe.title}", expected "${expectText}"`)
if (probe.rootChildren < 1) failures.push('React did not render into #root')
if (probe.textLength === 0) failures.push('renderer body text is empty')
if (!probe.hasBridge) failures.push('preload bridge window.openmix is missing')
if (probe.electron === null) failures.push('getAppInfo() did not return version data')
if (probe.monitors !== 2) failures.push(`expected 2 monitors, found ${probe.monitors}`)
if (probe.canvases < 2) failures.push(`expected at least 2 canvases, found ${probe.canvases}`)

if (screenshotPath) {
  const shot = await cdp.send('Page.captureScreenshot', { format: 'png' })
  await writeFile(screenshotPath, Buffer.from(shot.data, 'base64'))
  console.log(`screenshot:          ${screenshotPath}`)
}

cdp.close()

if (failures.length > 0) {
  console.error('\nSMOKE TEST FAILED:')
  for (const failure of failures) console.error(` - ${failure}`)
  process.exit(1)
}

console.log('\nSMOKE TEST PASSED')
