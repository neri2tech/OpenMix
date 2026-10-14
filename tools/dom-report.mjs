#!/usr/bin/env node
/**
 * Report the DOM structure the test tools need to drive.
 *
 * The UI has been re-skinned to a vMix-style layout, so selectors that were
 * written against the earlier markup no longer match. This prints the live
 * structure instead of guessing at class names.
 */

const port = Number(process.argv[2] ?? '9222')
const res = await fetch(`http://127.0.0.1:${port}/json`)
const page = (await res.json()).find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
let nextId = 1
const pending = new Map()
ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data)
  const entry = pending.get(msg.id)
  if (!entry) return
  pending.delete(msg.id)
  msg.error ? entry.reject(new Error(JSON.stringify(msg.error))) : entry.resolve(msg.result)
})
await new Promise((r) => ws.addEventListener('open', r))
function send(method, params = {}) {
  const id = nextId++
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
    setTimeout(() => {
      if (pending.delete(id)) reject(new Error('timeout'))
    }, 30000)
  })
}

const result = await send('Runtime.evaluate', {
  expression: `(() => {
    const classes = (el) => el.className && typeof el.className === 'string' ? el.className : ''
    const out = {}
    out.canvases = [...document.querySelectorAll('canvas')].map((c) => ({
      class: classes(c), w: c.width, h: c.height,
      parent: classes(c.parentElement)
    }))
    out.buttons = [...document.querySelectorAll('button')].map((b) => b.textContent.trim()).filter(Boolean)
    out.selects = [...document.querySelectorAll('select')].map((s) => classes(s))
    // Anything that looks like an input tile / card
    out.cards = [...document.querySelectorAll('[class*="input-card"], [class*="inputcard"], [class*="InputCard"]')]
      .map((el) => classes(el))
    // Top-level layout containers
    out.layout = [...document.querySelectorAll('#root > div > div')].map((el) => classes(el))
    // Monitor wrappers: find elements whose class mentions monitor
    out.monitors = [...document.querySelectorAll('[class*="monitor"], [class*="Monitor"]')]
      .map((el) => classes(el)).slice(0, 20)
    return JSON.stringify(out, null, 1)
  })()`,
  returnByValue: true
})
console.log(result.result?.value)
ws.close()
