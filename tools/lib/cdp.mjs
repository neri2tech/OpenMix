/**
 * Shared CDP helpers for the verification tools.
 *
 * Selectors are centralised here so a UI re-skin needs one place updated. Each
 * selector tries the current vMix-style class first and then the earlier generic
 * one, so the tools keep working across the re-skin.
 */

export class Cdp {
  constructor(wsUrl) {
    this.wsUrl = wsUrl
    this.nextId = 1
    this.pending = new Map()
    this.timeoutMs = 30000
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
      }, this.timeoutMs)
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

  /** Dispatch a real key press, so the app's own shortcut handler runs. */
  async key(key, code, keyCode) {
    for (const type of ['keyDown', 'keyUp']) {
      await this.send('Input.dispatchKeyEvent', {
        type,
        key,
        code,
        windowsVirtualKeyCode: keyCode,
        nativeVirtualKeyCode: keyCode
      })
    }
  }

  close() {
    this.ws?.close()
  }
}

export async function findPage(port = 9222, timeoutMs = 30000) {
  const deadline = Date.now() + timeoutMs
  let lastErr = null
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`http://127.0.0.1:${port}/json`)
      const page = (await res.json()).find((t) => t.type === 'page' && t.webSocketDebuggerUrl)
      if (page) return page
      lastErr = new Error('no page target yet')
    } catch (error) {
      lastErr = error
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error(`no renderer on port ${port}: ${lastErr?.message}`)
}

export async function connect(port = 9222) {
  const page = await findPage(port)
  const cdp = new Cdp(page.webSocketDebuggerUrl)
  await cdp.connect()
  return cdp
}

/** Selector fragments that work against both UI revisions. */
export const SEL = {
  programCanvas: '[class*="vmix-monitor--program"] canvas, .monitor--program canvas',
  previewCanvas: '[class*="vmix-monitor--preview"] canvas, .monitor--preview canvas',
  // The vMix-style rework names these "vmix-card"; the earlier UI used
  // "inputtile". Both are matched so the tools survive either layout.
  inputCard: '.vmix-card, [class*="vmix-input-card"], .inputtile',
  inputName:
    '[class*="vmix-card__title"], [class*="vmix-card__name"], [class*="vmix-input-card__title"], .inputtile__name'
}

/** Average luminance and opacity of a canvas, by drawing it into a 2D surface. */
export function canvasStatsExpression(canvasSelector, width = 64, height = 36) {
  return `(() => {
    const canvas = document.querySelector(${JSON.stringify(canvasSelector)})
    if (!canvas) return JSON.stringify({ error: 'canvas not found' })
    const probe = document.createElement('canvas')
    probe.width = ${width}; probe.height = ${height}
    const ctx = probe.getContext('2d')
    ctx.drawImage(canvas, 0, 0, probe.width, probe.height)
    const data = ctx.getImageData(0, 0, probe.width, probe.height).data
    let luma = 0, alpha = 0, nonBlack = 0
    const pixels = data.length / 4
    for (let i = 0; i < data.length; i += 4) {
      const sum = data[i] + data[i+1] + data[i+2]
      luma += sum
      alpha += data[i+3]
      if (sum > 12) nonBlack++
    }
    return JSON.stringify({
      width: canvas.width,
      height: canvas.height,
      meanLuma: +(luma / pixels / 3).toFixed(2),
      meanAlpha: +(alpha / pixels).toFixed(1),
      nonBlack
    })
  })()`
}

/** Click a button by its visible text. Returns whether one was found. */
export function clickByTextExpression(text, { exact = false, root = 'document' } = {}) {
  return `(() => {
    const wanted = ${JSON.stringify(text)}
    const buttons = [...${root}.querySelectorAll('button')]
    const match = buttons.find((b) => {
      const label = b.textContent.replace(/\\s+/g, ' ').trim()
      return ${exact ? 'label === wanted' : 'label.includes(wanted)'}
    })
    if (!match) return JSON.stringify({ found: false, candidates: buttons.map((b) => b.textContent.trim()).filter(Boolean).slice(0, 40) })
    if (match.disabled) return JSON.stringify({ found: true, disabled: true, title: match.title })
    match.click()
    return JSON.stringify({ found: true, clicked: true })
  })()`
}

export function check(checks, name, ok, detail) {
  checks.push({ name, ok })
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${detail ? ` — ${detail}` : ''}`)
}

export function summarise(checks, label) {
  const failed = checks.filter((c) => !c.ok)
  console.log(`\n${checks.length - failed.length}/${checks.length} checks passed`)
  if (failed.length > 0) {
    console.error(`${label} FAILED`)
    process.exit(1)
  }
  console.log(`${label} PASSED`)
}
