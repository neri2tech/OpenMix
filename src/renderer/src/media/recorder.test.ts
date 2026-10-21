import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ProgramRecorder, planRecorder } from './recorder'

/**
 * A stand-in for the browser MediaRecorder.
 *
 * The real one only fires `onstop` when it was actually recording, which is the
 * exact behaviour that made stop() hang — so the stub can reproduce it.
 */
class FakeMediaRecorder {
  static instances: FakeMediaRecorder[] = []
  /** Claim support for H.264, matching the real Chromium behaviour we rely on. */
  static isTypeSupported(type: string): boolean {
    return type.includes('h264') || type.includes('vp9') || type === 'video/webm'
  }
  state: 'inactive' | 'recording' | 'paused' = 'inactive'
  ondataavailable: ((event: { data: Blob }) => void) | null = null
  onerror: (() => void) | null = null
  onstop: (() => void) | null = null

  constructor(
    public stream: unknown,
    public options?: unknown
  ) {
    FakeMediaRecorder.instances.push(this)
  }

  start(): void {
    this.state = 'recording'
  }

  requestData(): void {
    // MediaRecorder.requestData flushes any buffered frames into ondataavailable
  }

  stop(): void {
    if (this.state === 'inactive') {
      throw new Error('InvalidStateError: recorder is not recording')
    }
    this.state = 'inactive'
    this.onstop?.()
  }
}

const originalMediaRecorder = (globalThis as { MediaRecorder?: unknown }).MediaRecorder

beforeEach(() => {
  FakeMediaRecorder.instances = []
  ;(globalThis as { MediaRecorder?: unknown }).MediaRecorder = FakeMediaRecorder
})

afterEach(() => {
  ;(globalThis as { MediaRecorder?: unknown }).MediaRecorder = originalMediaRecorder
  vi.restoreAllMocks()
})

describe('planRecorder', () => {
  it('prefers VP8 + Opus, the combination that measurably carries audio', () => {
    // Regression: H.264 in WebM used to be preferred "so ffmpeg can remux". It is
    // reported as supported and the recorder runs, but the audio it produces is
    // silent — decoding the recorded blob gives a peak of 0 against 0.22 for
    // VP8/Opus on the same signal — so every recording and stream came out mute.
    const plan = planRecorder((type) => type.includes('h264') || type.includes('vp8'))
    expect(plan.mimeType).toBe('video/webm;codecs=vp8,opus')
    expect(plan.videoIsH264).toBe(false)
  })

  it('never asks for H.264 in WebM, whatever the build claims to support', () => {
    const plan = planRecorder(() => true)
    expect(plan.mimeType).not.toContain('h264')
    expect(plan.videoIsH264).toBe(false)
  })

  it('falls back to VP9 when VP8 is unsupported', () => {
    const plan = planRecorder((type) => type.includes('vp9'))
    expect(plan.mimeType).toBe('video/webm;codecs=vp9,opus')
    expect(plan.videoIsH264).toBe(false)
  })

  it('falls back to an empty type when nothing matches', () => {
    const plan = planRecorder(() => false)
    expect(plan.mimeType).toBe('')
    expect(plan.videoIsH264).toBe(false)
  })
})

describe('ProgramRecorder', () => {
  const stream = {} as MediaStream

  function createRecorder(onChunk: (chunk: Uint8Array) => void = () => undefined): ProgramRecorder {
    const recorder = new ProgramRecorder()
    recorder.start({ stream, videoBitsPerSecond: 1_000_000, audioBitsPerSecond: 100_000, onChunk, onError: () => undefined })
    return recorder
  }

  it('reports running after start', () => {
    const recorder = createRecorder()
    expect(recorder.isRecording).toBe(true)
    expect(recorder.currentStatus.state).toBe('running')
  })

  it('refuses a second start on the same instance', () => {
    const recorder = createRecorder()
    expect(() => recorder.start({ stream, videoBitsPerSecond: 1, audioBitsPerSecond: 1, onChunk: () => undefined, onError: () => undefined })).toThrow()
  })

  it('stops and lets final chunk writes drain', async () => {
    const written: number[] = []
    const recorder = createRecorder((chunk: Uint8Array) => {
      written.push(chunk.length)
    })
    const fake = FakeMediaRecorder.instances.at(-1)!
    fake.ondataavailable?.({ data: new Blob([new Uint8Array([1, 2, 3, 4])]) })

    await recorder.stop()
    expect(recorder.isRecording).toBe(false)
    expect(written).toEqual([4])
  })

  /**
   * Regression: this is the bug that left the UI stuck showing "recording".
   * When the recorder had already become inactive, awaiting `onstop` never
   * resolved and stop() hung forever.
   */
  it('does not hang when the recorder already stopped itself', async () => {
    const recorder = createRecorder()
    const fake = FakeMediaRecorder.instances.at(-1)!
    // Simulate the recorder having stopped on its own (track ended / error).
    fake.state = 'inactive'

    const started = Date.now()
    await recorder.stop(200)
    const elapsed = Date.now() - started

    expect(recorder.isRecording).toBe(false)
    expect(elapsed).toBeLessThan(1500)
  })

  it('gives up waiting after the timeout instead of hanging forever', async () => {
    const recorder = createRecorder()
    const fake = FakeMediaRecorder.instances.at(-1)!
    // A recorder that claims to be recording but never fires onstop.
    fake.state = 'recording'
    fake.stop = (): void => {
      // Deliberately silent.
    }

    const started = Date.now()
    await recorder.stop(250)
    const elapsed = Date.now() - started

    expect(elapsed).toBeGreaterThanOrEqual(200)
    expect(elapsed).toBeLessThan(1500)
  })

  it('reports a failed state', () => {
    const recorder = createRecorder()
    recorder.markFailed('encoder exploded')
    expect(recorder.currentStatus.state).toBe('failed')
  })
})
