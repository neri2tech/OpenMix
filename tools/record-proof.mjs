#!/usr/bin/env node
/**
 * End-to-end recording proof.
 *
 * Drives the real UI: adds a source, sends it to air, presses Record, lets the
 * compositor produce frames, stops, then reports the path ffmpeg wrote so the
 * file can be probed independently.
 *
 * Usage: node tools/record-proof.mjs [seconds] [port]
 */

const seconds = Number(process.argv[2] ?? '6')
const port = Number(process.argv[3] ?? '9222')
const timeoutMs = 30000

async function findPage() {
  const res = await fetch(`http://127.0.0.1:${port}/json`)
  const page = (await res.json()).find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
  if (!page) throw new Error('no page target')
  return page
}

class Cdp {
  constructor(url) {
    this.url = url
    this.id = 1
    this.pending = new Map()
  }
  connect() {
    return new Promise((resolve, reject) => {
      const ws = new WebSocket(this.url)
      ws.addEventListener('open', () => {
        this.ws = ws
        resolve()
      })
      ws.addEventListener('error', () => reject(new Error('ws error')))
      ws.addEventListener('message', (event) => {
        const msg = JSON.parse(event.data)
        const entry = this.pending.get(msg.id)
        if (!entry) return
        this.pending.delete(msg.id)
        msg.error ? entry.reject(new Error(JSON.stringify(msg.error))) : entry.resolve(msg.result)
      })
    })
  }
  send(method, params = {}) {
    const id = this.id++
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
    if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
    if (result.result?.subtype === 'error') throw new Error(result.result.description)
    return result.result?.value
  }
  close() {
    this.ws?.close()
  }
}

const checks = []
function check(name, ok, detail) {
  checks.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

const page = await findPage()
const cdp = new Cdp(page.webSocketDebuggerUrl)
await cdp.connect()

/* Make sure there is a visible, non-black source on air before recording. */
await cdp.evaluate(`(() => {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Add input'))
  button?.click()
  return true
})()`)
await new Promise((r) => setTimeout(r, 500))
await cdp.evaluate(`(() => {
  const option = [...document.querySelectorAll('.shortcut-ref__box button')]
    .find((b) => b.textContent.trim().toLowerCase().startsWith('colour'))
  option?.click()
  return true
})()`)
await new Promise((r) => setTimeout(r, 400))
await cdp.evaluate(`(() => {
  const create = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Create input')
  create?.click()
  return true
})()`)
await new Promise((r) => setTimeout(r, 900))

// Send the newest tile to Preview, then cut it to air.
await cdp.evaluate(`(() => {
  const tiles = document.querySelectorAll('.inputtile')
  const tile = tiles[tiles.length - 1]
  const pvw = [...tile.querySelectorAll('button')].find((b) => b.textContent.trim() === 'PVW')
  pvw?.click()
  return true
})()`)
await new Promise((r) => setTimeout(r, 900))
await cdp.evaluate(`(() => {
  const cut = [...document.querySelectorAll('button')].find((b) => b.textContent.trim() === 'Cut')
  cut?.click()
  return true
})()`)
await new Promise((r) => setTimeout(r, 700))

const onAir = JSON.parse(
  await cdp.evaluate(`(() => {
    const canvas = document.querySelector('.monitor--program canvas')
    const probe = document.createElement('canvas')
    probe.width = 48; probe.height = 27
    const ctx = probe.getContext('2d')
    ctx.drawImage(canvas, 0, 0, 48, 27)
    const data = ctx.getImageData(0, 0, 48, 27).data
    let sum = 0
    for (let i = 0; i < data.length; i += 4) sum += data[i] + data[i+1] + data[i+2]
    return JSON.stringify({ meanLuma: +(sum / (data.length/4) / 3).toFixed(2) })
  })()`)
)
check('a source is on air before recording', onAir.meanLuma > 8, `program mean luma ${onAir.meanLuma}`)

/* Start recording through the UI button. */
const started = JSON.parse(
  await cdp.evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find((b) => /Stop recording|Record/.test(b.textContent))
    if (!button) return JSON.stringify({ error: 'no record button' })
    if (button.disabled) return JSON.stringify({ error: 'record button disabled: ' + button.title })
    button.click()
    return JSON.stringify({ clicked: true })
  })()`)
)
check('record button is available and clicked', !started.error, started.error)

await new Promise((r) => setTimeout(r, 2000))

const running = JSON.parse(
  await cdp.evaluate(`(() => {
    const text = document.body.innerText
    const stop = [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Stop recording'))
    const notice = [...document.querySelectorAll('.notice--error')].map((n) => n.textContent.trim()).join(' | ')
    const timing = [...document.querySelectorAll('.topper__status')].map((s) => s.textContent)
    return JSON.stringify({ stopVisible: stop, notice, timing, hasRunningText: /\\d+:\\d\\d/.test(text) })
  })()`)
)
check('recording is running', running.stopVisible === true, running.notice || 'elapsed shown')
if (running.notice) console.log(`      renderer notice: ${running.notice}`)

console.log(`      letting it record for ${seconds}s…`)
await new Promise((r) => setTimeout(r, seconds * 1000))

const stopped = JSON.parse(
  await cdp.evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Stop recording'))
    if (!button) return JSON.stringify({ error: 'no stop button' })
    button.click()
    return JSON.stringify({ clicked: true })
  })()`)
)
check('stop recording is clicked', !stopped.error, stopped.error)

await new Promise((r) => setTimeout(r, 4000))

const outcome = JSON.parse(
  await cdp.evaluate(`(async () => {
    const paths = await window.openmix.getAppPaths()
    return JSON.stringify({ recordings: paths.recordings, snapshots: paths.snapshots })
  })()`)
)
console.log(`      recordings folder: ${outcome.recordings}`)

cdp.close()

if (checks.some((c) => !c.ok)) {
  console.error('\nRECORD PROOF: UI steps failed')
  process.exit(1)
}
console.log('\nRECORD PROOF: UI reported success; now probe the file it wrote.')
