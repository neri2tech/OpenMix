#!/usr/bin/env node
/** Inspect the audio graph wiring for the running app. */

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
await new Promise((r) => (ws.addEventListener('open', r), ws.addEventListener('error', () => {})))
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
    const audio = window.__openmixAudio
    const out = {
      hasEngine: Boolean(audio),
      channels: audio ? audio.connectedCount : null,
      connectedInputIds: audio ? audio.connectedInputIds() : null,
      peaksEntries: audio ? audio.peaks().size : null,
      hasPeaksProbe: typeof window.__openmixAudioPeaks === 'function',
      hasStreamProbe: typeof window.__openmixAudioStream === 'function',
      debug: typeof window.__openmixAudioDebug === 'function' ? window.__openmixAudioDebug() : null
    }
    // Media elements present in the document tell us whether the file opened.
    const videos = [...document.querySelectorAll('video')]
    out.videoCount = videos.length
    out.videos = videos.map((v) => ({
      src: (v.currentSrc || v.src || '').slice(-40),
      paused: v.paused,
      muted: v.muted,
      volume: v.volume,
      readyState: v.readyState,
      currentTime: +v.currentTime.toFixed(2),
      hasAudioTrack: Boolean(v.srcObject && v.srcObject.getAudioTracks().length)
    }))
    return JSON.stringify(out, null, 1)
  })()`,
  returnByValue: true
})
console.log(result.result?.value)
ws.close()
