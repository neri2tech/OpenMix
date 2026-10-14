#!/usr/bin/env node
/** Capture renderer console errors and any uncaught exceptions. */

const port = Number(process.argv[2] ?? '9222')

const res = await fetch(`http://127.0.0.1:${port}/json`)
const targets = await res.json()
console.log(
  'targets:',
  targets.map((t) => `${t.type}:${t.title}`).join(', ')
)
const page = targets.find((t) => t.type === 'page')
if (!page) {
  console.error('no page target')
  process.exit(1)
}
console.log('url:', page.url)

const ws = new WebSocket(page.webSocketDebuggerUrl)
let id = 1
const pending = new Map()

function send(method, params = {}) {
  const requestId = id++
  return new Promise((resolve, reject) => {
    pending.set(requestId, { resolve, reject })
    ws.send(JSON.stringify({ id: requestId, method, params }))
    setTimeout(() => {
      if (pending.delete(requestId)) reject(new Error(`${method} timed out`))
    }, 15000)
  })
}

ws.addEventListener('message', (event) => {
  const msg = JSON.parse(event.data)
  if (msg.method === 'Runtime.consoleAPICalled') {
    const args = (msg.params.args ?? []).map((a) => a.value ?? a.description ?? '').join(' ')
    console.log(`[console.${msg.params.type}] ${args}`)
    return
  }
  if (msg.method === 'Runtime.exceptionThrown') {
    const details = msg.params.exceptionDetails
    console.log('[exception]', details.text, details.exception?.description ?? '')
    return
  }
  if (msg.id === undefined) return
  const entry = pending.get(msg.id)
  if (!entry) return
  pending.delete(msg.id)
  msg.error ? entry.reject(new Error(JSON.stringify(msg.error))) : entry.resolve(msg.result)
})

await new Promise((resolve) => ws.addEventListener('open', resolve))
await send('Runtime.enable')
await send('Page.enable')

// Give the page a moment to replay startup errors, then re-run a probe.
await new Promise((r) => setTimeout(r, 1500))

const probe = await send('Runtime.evaluate', {
  expression: `(() => {
    const root = document.getElementById('root')
    return JSON.stringify({
      readyState: document.readyState,
      hasRoot: Boolean(root),
      rootChildren: root ? root.children.length : -1,
      rootHtml: root ? root.innerHTML.slice(0, 400) : null,
      bodyText: (document.body?.innerText || '').slice(0, 300),
      scripts: [...document.querySelectorAll('script')].map((s) => s.src || '(inline)')
    })
  })()`,
  returnByValue: true
})
console.log('--- probe ---')
console.log(probe.result?.value)

ws.close()
