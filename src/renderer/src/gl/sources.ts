/**
 * Media registry: every live source (camera, screen, file, image, colour) is
 * represented by a GL source plus its current natural size.
 *
 * The registry owns acquisition and release; compositors only ask for a source
 * by input id and draw it. Keeping the two apart means a compositor has no idea
 * whether it is drawing a webcam, a PNG or a solid colour.
 *
 * Sources expose a monotonically increasing `version` rather than a boolean
 * "needs upload" flag, because more than one compositor (the program output and
 * the preview monitor) uploads the same source independently.
 */

import type { InputDefinition, InputId } from '@shared/types'

export interface VideoSource {
  /** Increments whenever new pixels are available. */
  version: number
  /** Natural size of the source. */
  width: number
  height: number
  /** Element handed to texImage2D. */
  element?: TexImageSource
  /**
   * Audio stream belonging to this source, if any (camera, screen, microphone).
   *
   * The runtime connects this to the mixer graph with
   * `createMediaStreamSource`, deliberately rather than routing the element's own
   * audio: the element is muted to stop local monitoring doubling the sound, and
   * a muted element would silence a MediaElementAudioSourceNode too.
   */
  audioStream?: MediaStream
  /**
   * For file playback the element itself carries the audio, so it is used as a
   * MediaElementAudioSourceNode instead of a stream.
   */
  audioElement?: HTMLMediaElement
  /**
   * Settles once the source is fully ready.
   *
   * A file input registers immediately with a preparation card and only hands
   * over its real media element later, once the main process has converted it if
   * that was needed. The engine waits on this before re-applying playback state
   * and audio routing, so a source that arrives late is still wired up correctly.
   */
  pending?: Promise<void>
  dispose(): void
}

export type SourceFactory = (input: InputDefinition) => Promise<VideoSource>

export interface RegisteredSource {
  inputId: InputId
  source: VideoSource
  /** Set when acquisition failed; the source then renders as black. */
  lastError?: string
}

/** Creates the `version` bookkeeping shared by every producer. */
export function createSourceBase(
  element: TexImageSource,
  width: number,
  height: number,
  dispose: () => void
): VideoSource {
  let version = 0
  return {
    element,
    width,
    height,
    get version(): number {
      return version
    },
    /** Bump the version so every compositor picks up the new frame. */
    markDirty(): void {
      version += 1
    },
    dispose
  } as VideoSource & { markDirty(): void }
}

export function markDirty(source: VideoSource): void {
  const target = source as VideoSource & { markDirty?: () => void }
  if (typeof target.markDirty === 'function') target.markDirty()
  else source.version += 1
}

export class SourceRegistry {
  private readonly sources = new Map<InputId, RegisteredSource>()
  private readonly factory: SourceFactory

  constructor(factory: SourceFactory) {
    this.factory = factory
  }

  get(inputId: InputId): VideoSource | undefined {
    return this.sources.get(inputId)?.source
  }

  getError(inputId: InputId): string | undefined {
    return this.sources.get(inputId)?.lastError
  }

  has(inputId: InputId): boolean {
    return this.sources.has(inputId)
  }

  entries(): RegisteredSource[] {
    return [...this.sources.values()]
  }

  /**
   * Iterate the registered sources without allocating a snapshot array.
   *
   * The compositor walks the registry for every layer of every scene on every
   * frame of every output, so the copy `entries()` makes is pure garbage.
   */
  forEachSource(callback: (entry: RegisteredSource) => void): void {
    for (const entry of this.sources.values()) callback(entry)
  }

  /** Inputs that failed to acquire, for the error strip in the UI. */
  failures(): Array<{ inputId: InputId; message: string }> {
    return this.entries()
      .filter((entry) => entry.lastError)
      .map((entry) => ({ inputId: entry.inputId, message: entry.lastError! }))
  }

  /**
   * Acquire a source for an input. Re-registering an existing input is a no-op
   * so the UI can call this idempotently.
   */
  async register(input: InputDefinition): Promise<VideoSource | undefined> {
    const existing = this.sources.get(input.id)
    if (existing) return existing.source

    try {
      const source = await this.factory(input)
      this.sources.set(input.id, { inputId: input.id, source })
      return source
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      // Record the failure against the input rather than throwing: one dead
      // camera must not stop the rest of the production from loading.
      this.sources.set(input.id, {
        inputId: input.id,
        source: createFailedSource(),
        lastError: message
      })
      return this.sources.get(input.id)?.source
    }
  }

  /** Release a source and its underlying device. */
  unregister(inputId: InputId): void {
    const entry = this.sources.get(inputId)
    if (!entry) return
    try {
      entry.source.dispose()
    } catch {
      // Releasing a dead track is not worth surfacing.
    }
    this.sources.delete(inputId)
  }

  disposeAll(): void {
    for (const inputId of [...this.sources.keys()]) this.unregister(inputId)
  }
}

/** Placeholder used when acquisition fails, so the layer still draws black. */
export function createFailedSource(): VideoSource {
  return { version: 1, width: 1920, height: 1080, dispose: () => undefined }
}
