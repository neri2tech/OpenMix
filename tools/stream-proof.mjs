#!/usr/bin/env node
/**
 * Streaming proof.
 *
 * Configures the stream destination in the UI, starts streaming, waits, stops,
 * and reports what happened. Pair with a local RTMP sink to verify end to end.
 *
 * Usage: node tools/stream-proof.mjs [seconds] [port]
 */

const seconds = Number(process.argv[2] ?? '8')
const port = Number(process.argv[3] ?? '9222')
const url = process.argv[4] ?? 'rtmp://127.0.0.1:1936/live'
const key = process.argv[5] ?? 'openmix'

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
await new Promise((resolve, reject) => {
  ws.addEventListener('open', resolve)
  ws.addEventListener('error', () => reject(new Error('ws error')))
})

function send(method, params = {}) {
  const id = nextId++
  return new Promise((resolve, reject) => {
    pending.set(id, { resolve, reject })
    ws.send(JSON.stringify({ id, method, params }))
    setTimeout(() => {
      if (pending.delete(id)) reject(new Error(`${method} timed out`))
    }, 60000)
  })
}

async function evaluate(expression) {
  const result = await send('Runtime.evaluate', {
    expression,
    returnByValue: true,
    awaitPromise: true
  })
  if (result.exceptionDetails) throw new Error(result.exceptionDetails.text)
  if (result.result?.subtype === 'error') throw new Error(result.result.description)
  return result.result?.value
}

console.log(`destination: ${url} key=${key}`)

/* Configure the destination through React state by typing into the fields. */
const configured = JSON.parse(
  await evaluate(`(() => {
    const setValue = (el, value) => {
      const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set
      setter.call(el, value)
      el.dispatchEvent(new Event('input', { bubbles: true }))
    }
    // Make sure the Output tab is open.
    const tab = [...document.querySelectorAll('.panel-tabs button')].find((b) => b.textContent.trim() === 'Output')
    tab?.click()
    return JSON.stringify({ tabClicked: Boolean(tab) })
  })()`)
)
console.log(`output tab: ${configured.tabClicked}`)
await new Promise((r) => setTimeout(r, 800))

const fields = JSON.parse(
  await evaluate(`(() => {
    const inputs = [...document.querySelectorAll('.panel input')]
    const labels = [...document.querySelectorAll('.panel .field')].map((f) => ({
      label: f.querySelector('label')?.textContent ?? '',
      value: f.querySelector('input')?.value ?? ''
    }))
    return JSON.stringify({ labels })
  })()`)
)
console.log('visible output fields:', JSON.stringify(fields.labels.slice(0, 12)))

/* Set URL and key using React's value setter so state updates. */
const set = await evaluate(`(() => {
  const setValue = (el, value) => {
    const proto = el instanceof HTMLTextAreaElement ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype
    const setter = Object.getOwnPropertyDescriptor(proto, 'value').set
    setter.call(el, value)
    el.dispatchEvent(new Event('input', { bubbles: true }))
  }
  const findField = (labelText) => {
    const field = [...document.querySelectorAll('.panel .field')]
      .find((f) => (f.querySelector('label')?.textContent ?? '').toLowerCase().includes(labelText))
    return field?.querySelector('input') ?? null
  }
  const urlInput = findField('server url')
  const keyInput = findField('stream key')
  if (urlInput) setValue(urlInput, ${JSON.stringify(url)})
  if (keyInput) setValue(keyInput, ${JSON.stringify(key)})
  return JSON.stringify({ urlSet: Boolean(urlInput), keySet: Boolean(keyInput) })
})()`)
console.log('configured fields:', set)
await new Promise((r) => setTimeout(r, 600))

/* Start streaming. */
const started = JSON.parse(
  await evaluate(`(() => {
    const button = [...document.querySelectorAll('button')].find((b) => /Stop stream|Stream/.test(b.textContent.trim()))
    if (!button) return JSON.stringify({ error: 'no stream button' })
    if (button.disabled) return JSON.stringify({ error: 'disabled: ' + button.title })
    button.click()
    return JSON.stringify({ clicked: true })
  })()`)
)
console.log('start:', JSON.stringify(started))

await new Promise((r) => setTimeout(r, 2500))
const state = JSON.parse(
  await evaluate(`(() => {
    const stop = [...document.querySelectorAll('button')].some((b) => b.textContent.includes('Stop stream'))
    const notices = [...document.querySelectorAll('.notice')].map((n) => n.textContent.trim().slice(0, 200))
    return JSON.stringify({ stopVisible: stop, notices })
  })()`)
)
console.log(`running: ${state.stopVisible}`)
if (state.notices.length) console.log('notices:', JSON.stringify(state.notices))

if (!state.stopVisible) {
  console.error('\nSTREAM PROOF FAILED: streaming never started')
  ws.close()
  process.exit(1)
}

console.log(`streaming for ${seconds}s…`)
await new Promise((r) => setTimeout(r, seconds * 1000))

const stopped = await evaluate(`(() => {
  const button = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Stop stream'))
  if (!button) return 'no stop button'
  button.click()
  return 'clicked'
})()`)
console.log(`stop: ${stopped}`)
await new Promise((r) => setTimeout(r, 3000))

console.log('STREAM PROOF: UI run completed')
ws.close()
