/**
 * Programme recorder and streamer.
 *
 * Both take the program canvas's MediaStream and push encoded chunks into an
 * ffmpeg process owned by the main process. The renderer never touches the file
 * system or spawns anything directly.
 */

import type { CodecChoice } from '@shared/bridge'

export type OutputState = 'idle' | 'starting' | 'running' | 'stopping' | 'failed'

export interface OutputStatus {
  state: OutputState
  error?: string
  /** When recording/streaming began. */
  startedAt?: number
  /** Path of the current recording, once known. */
  outputPath?: string
}

/**
 * Preference order for MediaRecorder codecs.
 *
 * Measured, not assumed: `video/webm;codecs=h264,opus` is reported as supported
 * by `MediaRecorder.isTypeSupported`, and the recorder even runs — but the audio
 * it produces is **silent** (decoding the recorded blob gives a peak of exactly 0,
 * against 0.22 for VP8/Opus on the same mixer signal). Chromium silently switches
 * that combination to `video/x-matroska;codecs=avc1,opus`, whose muxer drops the
 * audio. Every recording and every stream therefore came out with no sound at all
 * while the UI reported success, so H.264-in-WebM is no longer requested.
 *
 * An extra video re-encode in ffmpeg (VP8/VP9 in, H.264 out) is the price of a
 * take that actually carries sound.
 */
const PREFERRED_MIME_TYPES = [
  'video/webm;codecs=vp8,opus',
  'video/webm;codecs=vp9,opus',
  'video/webm;codecs=vp8',
  'video/webm'
]

export interface RecorderPlan {
  mimeType: string
  /** True when the chosen codec is H.264, so ffmpeg can copy rather than encode. */
  videoIsH264: boolean
}

/** Pick the best supported container/codec pair. */
export function planRecorder(
  isTypeSupported: (type: string) => boolean = (type) =>
    typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported(type)
): RecorderPlan {
  for (const mimeType of PREFERRED_MIME_TYPES) {
    if (isTypeSupported(mimeType)) {
      return { mimeType, videoIsH264: mimeType.includes('h264') }
    }
  }
  // MediaRecorder with an empty type string uses the implementation default.
  return { mimeType: '', videoIsH264: false }
}

export interface StartOptions {
  stream: MediaStream
  /** Bits per second for the recorder itself. */
  videoBitsPerSecond: number
  audioBitsPerSecond: number
  /** Sink for encoded chunks. */
  onChunk: (chunk: Uint8Array) => void | Promise<void>
  onError: (error: Error) => void
}

/**
 * Wraps a MediaRecorder so chunk writes are serialised.
 *
 * MediaRecorder fires dataavailable faster than ffmpeg can always drain it.
 * Writing concurrently would interleave partial chunks and corrupt the stream,
 * so writes are chained.
 */
export class ProgramRecorder {
  private recorder: MediaRecorder | null = null
  private writeChain: Promise<void> = Promise.resolve()
  private status: OutputStatus = { state: 'idle' }
  private plan: RecorderPlan = { mimeType: '', videoIsH264: false }

  get currentStatus(): OutputStatus {
    return { ...this.status }
  }

  get codec(): RecorderPlan {
    return { ...this.plan }
  }

  get isRecording(): boolean {
    return this.recorder?.state === 'recording'
  }

  static isSupported(): boolean {
    return typeof MediaRecorder !== 'undefined'
  }

  start(options: StartOptions): RecorderPlan {
    if (this.recorder) throw new Error('A recording is already in progress.')
    if (!ProgramRecorder.isSupported()) {
      throw new Error('MediaRecorder is unavailable in this build of Electron.')
    }

    this.plan = planRecorder()
    const recorder = new MediaRecorder(options.stream, {
      ...(this.plan.mimeType ? { mimeType: this.plan.mimeType } : {}),
      videoBitsPerSecond: options.videoBitsPerSecond,
      audioBitsPerSecond: options.audioBitsPerSecond
    })

    // Ask the recorder what it actually chose. isTypeSupported() is a claim about
    // the build; `mimeType` is the stream that will really arrive at ffmpeg, and
    // the main process decides from it whether a copy is safe.
    const effective = recorder.mimeType || this.plan.mimeType
    if (effective && effective !== this.plan.mimeType) {
      console.warn(`[recorder] asked for "${this.plan.mimeType}", got "${effective}"`)
    }
    this.plan = {
      mimeType: effective,
      videoIsH264: /(avc1|h264)/i.test(effective)
    }

    recorder.ondataavailable = (event: BlobEvent) => {
      if (event.data.size === 0) return
      // Serialise writes: chaining keeps chunk order and applies backpressure.
      this.writeChain = this.writeChain
        .then(async () => {
          const buffer = new Uint8Array(await event.data.arrayBuffer())
          await options.onChunk(buffer)
        })
        .catch((error: unknown) => {
          options.onError(error instanceof Error ? error : new Error(String(error)))
        })
    }

    recorder.onerror = () => {
      const error = new Error('The encoder reported an error and recording stopped.')
      this.status = { state: 'failed', error: error.message }
      options.onError(error)
    }

    // A 250ms timeslice keeps latency low, delivers headers promptly, and bounds memory.
    recorder.start(250)
    this.recorder = recorder
    this.status = { state: 'running', startedAt: Date.now() }
    return this.plan
  }

  /**
   * Stop and wait for the final chunk to be flushed to the sink.
   *
   * The wait on `onstop` is bounded. MediaRecorder fires `onstop` only when it
   * was actually recording; if it already stopped itself (the captured track
   * ended, or an internal error occurred) that event never arrives and an
   * unbounded await would hang forever — leaving the UI stuck showing
   * "recording" with no way to stop it.
   */
  async stop(timeoutMs = 5000): Promise<void> {
    const recorder = this.recorder
    if (!recorder) return
    this.status = { ...this.status, state: 'stopping' }

    if (recorder.state !== 'inactive') {
      try {
        // Request immediate flush of buffered frames so the final chunk is not lost
        if (typeof (recorder as { requestData?: () => void }).requestData === 'function' && recorder.state === 'recording') {
          recorder.requestData()
        }
      } catch {
        // Ignored if recorder state changed concurrently
      }

      await Promise.race([
        new Promise<void>((resolve) => {
          recorder.onstop = () => resolve()
          try {
            recorder.stop()
          } catch {
            // Already stopping or stopped.
            resolve()
          }
        }),
        new Promise<void>((resolve) => setTimeout(resolve, timeoutMs))
      ])
    }

    // Let any in-flight chunk writes finish before ffmpeg is told to close.
    await this.writeChain.catch(() => undefined)
    this.recorder = null
  }

  markStopped(outputPath?: string): void {
    this.status = { state: 'idle', ...(outputPath ? { outputPath } : {}) }
  }

  markFailed(error: string): void {
    this.status = { state: 'failed', error }
  }
}

/** Offer the codec choice to the UI so an operator can override detection. */
export function describeCodec(plan: RecorderPlan): CodecChoice {
  return {
    mimeType: plan.mimeType || 'implementation default',
    videoIsH264: plan.videoIsH264,
    note: plan.videoIsH264
      ? 'H.264 in WebM: ffmpeg will remux without re-encoding (low CPU).'
      : 'WebM (VP8/VP9 + Opus): ffmpeg re-encodes to the recording format. Chosen because the H.264-in-WebM path records silent audio in this Chromium build.'
  }
}
