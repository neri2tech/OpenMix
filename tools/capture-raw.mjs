#!/usr/bin/env node
/**
 * Capture the real MediaRecorder byte stream to a file.
 *
 * Used to obtain a faithful input sample for remux experiments: Chromium emits
 * H.264-in-WebM, which ffmpeg can read but cannot write, so a synthetic sample
 * cannot be produced with ffmpeg itself.
 *
 * Usage: node tools/capture-raw.mjs <outFile> [seconds] [port]
 */

import { writeFile } from 'node:fs/promises'

const outFile = process.argv[2]
const seconds = Number(process.argv[3] ?? '8')
const port = Number(process.argv[4] ?? '9222')
if (!outFile) {
  console.error('usage: node tools/capture-raw.mjs <outFile> [seconds] [port]')
  process.exit(1)
}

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
    }, 120000)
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

console.log('recording the program canvas with MediaRecorder…')
const info = JSON.parse(
  await evaluate(`(async () => {
    const canvas = document.querySelector('.monitor--program canvas')
    if (!canvas) return JSON.stringify({ error: 'no program canvas' })
    const stream = canvas.captureStream(60)
    const types = [
      'video/webm;codecs=h264,opus',
      'video/webm;codecs=h264',
      'video/webm;codecs=vp9,opus',
      'video/webm;codecs=vp8,opus',
      'video/webm'
    ]
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported(t)) ?? ''
    const recorder = new MediaRecorder(stream, { mimeType })
    const chunks = []
    recorder.ondataavailable = (e) => { if (e.data.size) chunks.push(e.data) }
    recorder.start(1000)
    await new Promise((r) => setTimeout(r, ${seconds * 1000}))
    await new Promise((resolve) => { recorder.onstop = resolve; recorder.stop() })
    const blob = new Blob(chunks, { type: mimeType })
    const buffer = await blob.arrayBuffer()
    const bytes = new Uint8Array(buffer)
    let binary = ''
    const chunkSize = 0x8000
    for (let i = 0; i < bytes.length; i += chunkSize) {
      binary += String.fromCharCode.apply(null, bytes.subarray(i, i + chunkSize))
    }
    return JSON.stringify({
      mimeType,
      size: bytes.length,
      chunkCount: chunks.length,
      base64: btoa(binary)
    })
  })()`)
)

if (info.error) {
  console.error(info.error)
  process.exit(1)
}

console.log(`mimeType:  ${info.mimeType}`)
console.log(`chunks:    ${info.chunkCount}`)
console.log(`bytes:     ${info.size}`)

const bytes = Buffer.from(info.base64, 'base64')
await writeFile(outFile, bytes)
console.log(`written:   ${outFile} (${bytes.length} bytes)`)
ws.close()
