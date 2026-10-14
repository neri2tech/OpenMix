#!/usr/bin/env node
/** Listen for console output from the renderer while the app runs. */

const port = Number(process.argv[2] ?? '9222')
const seconds = Number(process.argv[3] ?? '6')

const res = await fetch(`http://127.0.0.1:${port}/json`)
const page = (await res.json()).find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)
let nextId = 1
const pending = new Map()

ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data)
  if (msg.method === 'Runtime.consoleAPICalled') {
    const args = (msg.params.args ?? [])
      .map((a) => a.value ?? a.description ?? JSON.stringify(a.preview ?? ''))
      .join(' ')
    console.log(`[${msg.params.type}] ${args}`)
    return
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    console.log('[exception]', msg.params.exceptionDetails.exception?.description ?? msg.params.exceptionDetails.text)
    return
  }
  const entry = pending.get(msg.id)
  if (!entry) return
  pending.delete(msg.id)
  entry.resolve(msg.result)
})

await new Promise((r) => ws.addEventListener('open', r))
function send(method, params = {}) {
  const id = nextId++
  return new Promise((resolve) => {
    pending.set(id, { resolve })
    ws.send(JSON.stringify({ id, method, params }))
  })
}

await send('Runtime.enable')
console.log(`listening for ${seconds}s (reloading the page to catch startup)…`)
await send('Page.enable')
await send('Page.reload', { ignoreCache: true })
await new Promise((r) => setTimeout(r, seconds * 1000))
console.log('done')
ws.close()
