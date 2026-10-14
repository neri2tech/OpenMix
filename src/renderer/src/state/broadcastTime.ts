/**
 * Production Clocks state manager according to vMix User Guide (p. 21-22).
 * Clock 1: Recording / Streaming elapsed duration (or countdown).
 * Clock 2: System Time of Day (HH:MM:SS format).
 */

type Listener = () => void

let recordStartedAt: number | null = null
let streamStartedAt: number | null = null
const listeners: Set<Listener> = new Set()

export function setRecordActive(active: boolean): void {
  recordStartedAt = active ? Date.now() : null
  notify()
}

export function setStreamActive(active: boolean): void {
  streamStartedAt = active ? Date.now() : null
  notify()
}

export function subscribeBroadcastTime(listener: Listener): () => void {
  listeners.add(listener)
  return () => {
    listeners.delete(listener)
  }
}

function notify(): void {
  listeners.forEach((fn) => {
    try {
      fn()
    } catch {
      // ignore
    }
  })
}

export function getRecordStartedAt(): number | null {
  return recordStartedAt
}

export function getStreamStartedAt(): number | null {
  return streamStartedAt
}

export function formatDuration(secondsTotal: number): string {
  const s = Math.max(0, Math.floor(secondsTotal))
  const hrs = Math.floor(s / 3600)
  const mins = Math.floor((s % 3600) / 60)
  const secs = s % 60
  const pad = (n: number) => String(n).padStart(2, '0')
  return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`
}

export function formatSystemTime(date: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  const hrs = pad(date.getHours())
  const mins = pad(date.getMinutes())
  const secs = pad(date.getSeconds())
  return `${hrs}:${mins}:${secs}`
}
