#!/usr/bin/env node
/** One-off diagnostic: report why the compositor is not producing output. */

const port = Number(process.argv[2] ?? '9222')

const res = await fetch(`http://127.0.0.1:${port}/json`)
const page = (await res.json()).find((t) => t.type === 'page')
const ws = new WebSocket(page.webSocketDebuggerUrl)

function evaluate(expression) {
  return new Promise((resolve, reject) => {
    const id = Math.floor(Math.random() * 1e6)
    const onMessage = (event) => {
      const msg = JSON.parse(event.data)
      if (msg.id !== id) return
      ws.removeEventListener('message', onMessage)
      if (msg.error) return reject(new Error(JSON.stringify(msg.error)))
      resolve(msg.result)
    }
    ws.addEventListener('message', onMessage)
    ws.send(
      JSON.stringify({
        id,
        method: 'Runtime.evaluate',
        params: { expression, returnByValue: true, awaitPromise: true }
      })
    )
  })
}

await new Promise((resolve) => ws.addEventListener('open', resolve))

const report = await evaluate(`(() => {
  const out = {}
  const canvas = document.createElement('canvas')
  out.webgl2 = Boolean(canvas.getContext('webgl2'))
  out.webgl1 = Boolean(canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))

  const programCanvas = document.querySelector('.monitor--program canvas')
  const previewCanvas = document.querySelector('.monitor--preview canvas')
  out.programCanvas = programCanvas ? programCanvas.width + 'x' + programCanvas.height : 'missing'
  out.previewCanvas = previewCanvas ? previewCanvas.width + 'x' + previewCanvas.height : 'missing'
  out.canvasCount = document.querySelectorAll('canvas').length
  out.canvasClasses = [...document.querySelectorAll('canvas')].map(
    (c) => c.className + ':' + c.width + 'x' + c.height
  )
  // Can we get a GL context on the program canvas (i.e. is one already held)?
  if (programCanvas) {
    const ctx = programCanvas.getContext('webgl2')
    out.programCanvasHasGl = Boolean(ctx)
    out.drawingBuffer = ctx ? ctx.drawingBufferWidth + 'x' + ctx.drawingBufferHeight : null
  }

  out.notices = [...document.querySelectorAll('.notice')].map((n) => n.textContent.trim().slice(0, 220))
  out.rootHtmlHead = document.getElementById('root')?.innerHTML.slice(0, 300) ?? ''

  // The fps readout lives in the topper status row; list them all.
  out.topperStatus = [...document.querySelectorAll('.topper__status')].map((s) => s.textContent.trim().slice(0, 80))

  // Any element showing an fps figure.
  out.fpsText = [...document.querySelectorAll('.topper__status')]
    .map((s) => s.textContent)
    .filter((t) => t && t.includes('fps'))
  return JSON.stringify(out, null, 1)
})()`)

console.log(report.result?.value ?? JSON.stringify(report, null, 2))
ws.close()
