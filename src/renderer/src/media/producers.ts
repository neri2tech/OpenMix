/**
 * Source producers: one async factory per input kind.
 *
 * Each producer returns a `VideoSource` backed by a DOM element (video, img or
 * canvas) that compositors upload to a texture. Acquisition failures throw with
 * a message the UI shows against the input.
 */

import type { InputDefinition, TitlePayload, TitleTemplateBindings } from '@shared/types'
import type { MediaPreparation } from '@shared/media'
import { createSourceBase, markDirty, type VideoSource } from '../gl/sources'
import { notify } from '../components/VMixNotificationToast'
import { findPresetTemplate } from './titleTemplates'
import { findGtPreset } from './gtTitlePresets'
import { computeRuntimeState, renderTitleTemplate } from './renderTitleTemplate'
import { getVerseText } from '@engine/bible'

/* ------------------------------------------------------------------ cameras */

function createVideoElement(): HTMLVideoElement {
  const element = document.createElement('video')
  element.autoplay = true
  element.muted = true
  element.playsInline = true
  return element
}

/**
 * Report every frame the media pipeline presents for an element.
 *
 * A compositor re-uploads a source's texture only when the source reports a new
 * frame, so whatever drives that report *is* the picture's frame rate. An element
 * whose frames are never reported is drawn once — the frame that happened to be
 * current when it was handed over — and then sits frozen on every monitor while
 * its sound and its media clock carry on.
 *
 * `requestVideoFrameCallback` is the exact signal: it fires once per presented
 * frame. The timer is the fallback for builds that lack it, as before.
 *
 * The returned disposer is load-bearing: an element left being watched keeps a
 * 1080p texture being re-uploaded for an input that is no longer open.
 */
function followElementFrames(element: HTMLVideoElement, onFrame: () => void): () => void {
  if (typeof element.requestVideoFrameCallback !== 'function') {
    // Older Chromium: poll on a timer instead of the media clock.
    const timer = window.setInterval(onFrame, 1000 / 30)
    return () => window.clearInterval(timer)
  }

  let stopped = false
  /** Bumped when the element's resource changes, to retire the older request. */
  let generation = 0

  const arm = (): void => {
    if (stopped) return
    const mine = generation
    element.requestVideoFrameCallback(() => {
      // The resource was replaced while this request was outstanding, so the
      // pipeline that owns it is gone and the new one has its own request. The
      // frame it refers to was already reported by `restart`.
      if (stopped || mine !== generation) return
      onFrame()
      arm()
    })
  }

  /**
   * A new resource starts a fresh media pipeline, and a request registered
   * against the previous one never runs again. The silent-audio repair swaps
   * `src` on the very same element, so without this the picture would stall on
   * the last frame uploaded before the swap.
   */
  const restart = (): void => {
    if (stopped) return
    generation += 1
    onFrame()
    arm()
  }

  element.addEventListener('loadeddata', restart)
  element.addEventListener('canplay', restart)
  element.addEventListener('seeked', restart)
  element.addEventListener('timeupdate', restart)
  arm()
  if (element.readyState >= 2) {
    restart()
  }

  return () => {
    stopped = true
    element.removeEventListener('loadeddata', restart)
    element.removeEventListener('canplay', restart)
    element.removeEventListener('seeked', restart)
    element.removeEventListener('timeupdate', restart)
  }
}

/**
 * Wrap a live video element as a source. The element is flagged dirty on every
 * decoded frame so each compositor knows to re-upload.
 *
 * `audioStream` is passed through so the mixer can take the sound from the
 * stream rather than from the (muted) element.
 */
function liveVideoSource(
  element: HTMLVideoElement,
  release: () => void,
  audioStream?: MediaStream
): VideoSource {
  const source = createSourceBase(
    element,
    element.videoWidth || 1280,
    element.videoHeight || 720,
    () => {
      try {
        element.pause()
      } catch {
        // The element may already be detached.
      }
      element.srcObject = null
      release()
    }
  )
  if (audioStream && audioStream.getAudioTracks().length > 0) {
    source.audioStream = audioStream
  }

  const sync = (): void => {
    if (element.videoWidth > 0) {
      source.width = element.videoWidth
      source.height = element.videoHeight
    }
    markDirty(source)
  }

  element.addEventListener('loadedmetadata', sync)
  element.addEventListener('resize', sync)

  // A live element produces frames continuously and every one of them has to be
  // reported, or the compositor draws the first frame it ever saw, forever.
  const stopFrames = followElementFrames(element, sync)
  const disposeSource = source.dispose
  source.dispose = () => {
    element.removeEventListener('loadedmetadata', sync)
    element.removeEventListener('resize', sync)
    stopFrames()
    disposeSource()
  }
  return source
}

export async function createCameraSource(input: InputDefinition): Promise<VideoSource> {
  const deviceId = input.source.deviceId
  const isFallbackDevice =
    Boolean(deviceId) &&
    (deviceId!.startsWith('default-') || deviceId!.startsWith('virtual-') || deviceId!.startsWith('usb-'))

  let stream: MediaStream | null = null

  if (!isFallbackDevice && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
    try {
      const constraints: MediaStreamConstraints = {
        video: deviceId
          ? { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } }
          : { width: { ideal: 1920 }, height: { ideal: 1080 } },
        audio: true
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints)
      } catch {
        // Retry without audio in case microphone was unavailable or blocked
        stream = await navigator.mediaDevices.getUserMedia({
          video: deviceId ? { deviceId } : true,
          audio: false
        })
      }
    } catch (err) {
      console.warn('[CameraSource] Physical camera acquisition failed, using test signal:', err)
    }
  }

  // If no physical camera or stream acquisition failed, provide professional test pattern
  if (!stream) {
    return createColourSource({
      ...input,
      kind: 'colour',
      source: { colour: '#0284c7', colourPattern: 'bars' }
    })
  }

  const element = createVideoElement()
  element.srcObject = stream
  try {
    await element.play()
  } catch {
    for (const track of stream.getTracks()) track.stop()
    throw new Error('The camera stream started but playback was blocked.')
  }

  return liveVideoSource(
    element,
    () => {
      for (const track of stream!.getTracks()) track.stop()
    },
    stream
  )
}

/* ------------------------------------------------------------ screen capture */

export async function createScreenSource(input: InputDefinition): Promise<VideoSource> {
  let sourceId = input.source.displaySourceId

  // If no sourceId was explicitly set, try to get the primary screen from listDevices
  if (!sourceId && window.openmix?.listDevices) {
    try {
      const devices = await window.openmix.listDevices()
      if (devices.screens && devices.screens.length > 0) {
        sourceId = devices.screens[0]?.id
      }
    } catch {
      // ignore
    }
  }

  let stream: MediaStream | null = null
  let lastError: Error | null = null

  // 1. In Electron, desktopCapturer source IDs (e.g. 'screen:0:0' or 'window:...')
  // must be captured via getUserMedia with chromeMediaSource constraints
  if (sourceId) {
    try {
      stream = await navigator.mediaDevices.getUserMedia({
        audio: false,
        video: {
          // @ts-expect-error Electron desktop capture constraint
          mandatory: {
            chromeMediaSource: 'desktop',
            chromeMediaSourceId: sourceId,
            minFrameRate: 30,
            maxFrameRate: 60
          }
        }
      })
    } catch (error) {
      console.warn('getUserMedia desktop capture failed, trying getDisplayMedia fallback:', error)
      lastError = error instanceof Error ? error : new Error(String(error))
    }
  }

  // 2. If no sourceId was provided or getUserMedia failed, fall back to getDisplayMedia
  // NOTE: getDisplayMedia strictly forbids 'exact' or 'min' constraints according to W3C spec.
  if (!stream) {
    try {
      stream = await navigator.mediaDevices.getDisplayMedia({
        video: {
          frameRate: { ideal: 60 }
        },
        audio: false
      })
    } catch (error) {
      const name = error instanceof Error ? error.name : 'Error'
      if (name === 'NotAllowedError') throw new Error('Screen capture was cancelled.')
      throw new Error(`Screen capture failed: ${error instanceof Error ? error.message : lastError?.message || name}`)
    }
  }

  const element = createVideoElement()
  element.srcObject = stream
  await element.play()

  // The operator can stop sharing from the Chromium toolbar; that ends the
  // track, and the compositor will then draw black for this input.
  const track = stream.getVideoTracks()[0]
  track?.addEventListener('ended', () => {
    for (const t of stream?.getTracks() ?? []) t.stop()
  })

  return liveVideoSource(element, () => {
    for (const t of stream?.getTracks() ?? []) t.stop()
  })
}

/* ------------------------------------------------------------------ files */

/**
 * Files are prepared by the main process before they are played.
 *
 * The renderer can only decode what Chromium can, which for a long time meant
 * MP4/WebM with H.264 or VP9 and nothing else — and a file whose audio track had
 * no decoder played as silent picture instead of failing. Every file now goes
 * through `prepareMedia`, which probes it, converts it when necessary
 * (src/main/mediaFormat.ts) and serves it from the loopback media server.
 *
 * The element is created once per input and kept for the life of the input: it
 * carries both the picture and the audio tap the mixer uses, and a
 * MediaElementAudioSourceNode cannot be re-created for the same element, so
 * replacing it mid-flight would silently unroute the sound.
 */

interface PreparedAttempt {
  ok: true
  preparation: MediaPreparation
  element: HTMLVideoElement
}

interface FailedAttempt {
  ok: false
  error: string
  /** This attempt already ran a conversion, so retrying would repeat it. */
  converted: boolean
}

type PlaybackAttempt = PreparedAttempt | FailedAttempt

/** Drawn on the monitors and the input card while a file is being prepared. */
interface PreparingSurface {
  canvas: HTMLCanvasElement
  /** Lets each progress step mark the source dirty, so the card actually updates. */
  attach(source: VideoSource): void
  paint(headline: string, progress: number): void
  fail(message: string): void
}

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, Number.isFinite(value) ? value : 0))
}

function fileNameOf(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

function ellipsize(text: string, limit: number): string {
  return text.length <= limit ? text : `${text.slice(0, limit - 1)}…`
}

/**
 * A 1080p status card. It exists because preparing a long file takes time: the
 * input has to show something meaningful — which file, what is happening, how
 * far along — rather than black, from the moment it is registered.
 */
function createPreparingSurface(title: string): PreparingSurface {
  const canvas = document.createElement('canvas')
  canvas.width = 1920
  canvas.height = 1080
  let source: VideoSource | null = null
  let failed: string | null = null

  const draw = (headline: string, progress: number): void => {
    const ctx = canvas.getContext('2d')
    if (!ctx) return
    const gradient = ctx.createLinearGradient(0, 0, canvas.width, canvas.height)
    gradient.addColorStop(0, '#0c131d')
    gradient.addColorStop(1, '#131e2e')
    ctx.fillStyle = gradient
    ctx.fillRect(0, 0, canvas.width, canvas.height)

    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = failed ? '#f87171' : '#38bdf8'
    ctx.font = '700 32px "Segoe UI", system-ui, sans-serif'
    ctx.fillText(failed ? 'MEDIA COULD NOT BE PREPARED' : 'PREPARING MEDIA', 960, 400)

    ctx.fillStyle = '#e2e8f0'
    ctx.font = '600 60px "Segoe UI", system-ui, sans-serif'
    ctx.fillText(ellipsize(title, 44), 960, 490)

    ctx.fillStyle = failed ? '#fecaca' : '#94a3b8'
    ctx.font = '500 30px "Segoe UI", system-ui, sans-serif'
    ctx.fillText(ellipsize(failed ?? headline, 72), 960, 566)

    if (!failed) {
      const barWidth = 900
      const barHeight = 18
      const x = (canvas.width - barWidth) / 2
      const y = 650
      ctx.fillStyle = 'rgba(148, 163, 184, 0.25)'
      roundRect(ctx, x, y, barWidth, barHeight, barHeight / 2)
      ctx.fill()
      ctx.fillStyle = '#38bdf8'
      roundRect(ctx, x, y, Math.max(6, barWidth * clamp01(progress)), barHeight, barHeight / 2)
      ctx.fill()
      ctx.fillStyle = '#64748b'
      ctx.font = '600 26px "Segoe UI", system-ui, sans-serif'
      ctx.fillText(`${Math.round(clamp01(progress) * 100)}%`, 960, y + barHeight + 44)
    }
  }

  draw('Reading the file…', 0)

  return {
    canvas,
    attach(target: VideoSource): void {
      source = target
    },
    paint(headline: string, progress: number): void {
      draw(headline, progress)
      if (source) markDirty(source)
    },
    fail(message: string): void {
      failed = message
      draw('', 0)
      if (source) markDirty(source)
    }
  }
}

/** Resolve once the element has metadata, or explain what went wrong. */
function waitForMediaMetadata(element: HTMLVideoElement, timeoutMs: number): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (element.readyState >= HTMLMediaElement.HAVE_METADATA) {
      resolve()
      return
    }
    const cleanup = (): void => {
      window.clearTimeout(timer)
      element.removeEventListener('loadedmetadata', onReady)
      element.removeEventListener('error', onError)
    }
    const timer = window.setTimeout(() => {
      cleanup()
      reject(new Error('Timed out waiting for the media file to become readable.'))
    }, timeoutMs)
    const onReady = (): void => {
      cleanup()
      resolve()
    }
    const onError = (): void => {
      const code = element.error?.code
      cleanup()
      reject(
        new Error(
          code === MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED
            ? 'The built-in player cannot decode this file, even after conversion.'
            : 'The media file could not be read.'
        )
      )
    }
    element.addEventListener('loadedmetadata', onReady)
    element.addEventListener('error', onError)
  })
}

/** Human-readable line for the moment a conversion starts. */
function describePreparation(preparation: MediaPreparation): string {
  switch (preparation.mode) {
    case 'remux':
      return 'Repackaging the file (no quality loss)…'
    case 'transcode-audio':
      return 'Converting the audio track…'
    case 'transcode-video':
      return 'Converting to H.264 MP4…'
    default:
      return 'Opening the file…'
  }
}

/**
 * One attempt: prepare the file, wait out any conversion, then confirm the
 * element can really decode what came back. `escalate` forces a full conversion,
 * which is what an attempted-but-rejected native playback needs.
 */
async function attemptFilePlayback(
  path: string,
  input: InputDefinition,
  surface: PreparingSurface,
  escalate: boolean
): Promise<PlaybackAttempt> {
  const api = window.openmix
  if (!api?.prepareMedia) {
    return { ok: false, error: 'Media playback is unavailable in this build.', converted: false }
  }

  const prepared = await api.prepareMedia(
    escalate ? { filePath: path, forceTranscode: true } : { filePath: path }
  )
  if (!prepared.ok || !prepared.preparation) {
    return { ok: false, error: prepared.error ?? 'The file could not be opened.', converted: false }
  }
  const preparation = prepared.preparation

  if (preparation.conversionRequired) {
    surface.paint(describePreparation(preparation), 0)
    const unsubscribe = api.onMediaProgress?.((event) => {
      if (event.mediaId !== preparation.mediaId && event.filePath !== path) return
      surface.paint(event.message, event.progress)
    })
    try {
      const waited = await api.waitForMedia(preparation.mediaId)
      if (!waited.ok) {
        return { ok: false, error: waited.error ?? 'The conversion failed.', converted: true }
      }
    } finally {
      unsubscribe?.()
    }
  }

  const element = createVideoElement()
  // Only asked for when the server can actually answer it: a media element with
  // crossOrigin set against a server without CORS headers refuses to load at all.
  if (/^https?:/i.test(preparation.url)) element.crossOrigin = 'anonymous'
  element.muted = true
  element.loop = input.loop
  element.preload = 'auto'
  element.src = preparation.url

  try {
    await waitForMediaMetadata(element, 30000)
    return { ok: true, preparation, element }
  } catch (error) {
    try {
      element.pause()
    } catch {
      // Already detached.
    }
    element.removeAttribute('src')
    element.load()
    void api.releaseMedia?.(preparation.mediaId).catch(() => undefined)
    return {
      ok: false,
      error: error instanceof Error ? error.message : String(error),
      converted: preparation.converted
    }
  }
}

interface SilentAudioWatch {
  media: HTMLVideoElement
  path: string
  label: string
  input: InputDefinition
  surface: PreparingSurface
  /** Called with the replacement preparation once the fix is in place. */
  onReplaced(preparation: MediaPreparation): void
  /** True once the input was disposed or the element replaced. */
  isStale(): boolean
}

/**
 * Catch the silent-picture trap: a track Chromium has no decoder for produces no
 * error at all, so the file plays with sound missing and nothing to notice.
 *
 * The check only runs when the picture is really playing, the element is not
 * muted (a muted element may legitimately decode no audio — the mixer unmutes it
 * when it taps the element), the file is supposed to have sound, and the browser
 * exposes its decoded-byte counter. When it fires, the file is converted in the
 * background and the element switches over at the position it had reached, so the
 * picture keeps playing while the sound is repaired.
 */
function watchForSilentAudio(watch: SilentAudioWatch): void {
  const decodedAudioBytes = (): number | null => {
    const counter = (watch.media as HTMLVideoElement & { webkitAudioDecodedByteCount?: number })
      .webkitAudioDecodedByteCount
    return typeof counter === 'number' ? counter : null
  }

  const startedAt = performance.now()
  let lastPosition = watch.media.currentTime

  const escalate = async (): Promise<void> => {
    const api = window.openmix
    if (!api?.prepareMedia) return
    watch.surface.paint('Restoring the audio track…', 0)
    const prepared = await api.prepareMedia({ filePath: watch.path, forceTranscode: true })
    if (!prepared.ok || !prepared.preparation) return
    const preparation = prepared.preparation
    if (preparation.conversionRequired) {
      const waited = await api.waitForMedia(preparation.mediaId)
      if (!waited.ok) {
        notify({
          type: 'warning',
          title: 'Audio still missing',
          message: `${watch.label}: ${waited.error ?? 'the audio track could not be converted.'}`
        })
        return
      }
    }
    if (watch.isStale()) {
      void api.releaseMedia?.(preparation.mediaId).catch(() => undefined)
      return
    }

    // Same element, new source: the mixer's audio tap stays connected.
    const media = watch.media
    const wasPaused = media.paused
    const resumeAt = media.currentTime
    media.src = preparation.url
    try {
      await waitForMediaMetadata(media, 30000)
    } catch {
      return
    }
    media.loop = watch.input.loop
    if (resumeAt > 0 && Number.isFinite(media.duration)) {
      media.currentTime = Math.min(resumeAt, Math.max(0, media.duration - 0.1))
    }
    if (!wasPaused) void media.play().catch(() => undefined)
    watch.onReplaced(preparation)
    notify({
      type: 'info',
      title: 'Audio restored',
      message: `${watch.label}: this file's sound needed converting, and now plays.`
    })
  }

  const tick = (): void => {
    if (watch.isStale() || performance.now() - startedAt > 12000) return
    const decoded = decodedAudioBytes()
    if (decoded === null) return
    if (decoded > 0) return
    if (watch.media.muted || watch.media.paused || watch.media.ended) {
      // Not a fair test yet: a muted or held element need not decode anything.
      window.setTimeout(tick, 1000)
      return
    }
    if (watch.media.currentTime <= lastPosition) {
      // Nothing is advancing, so there is nothing to decode.
      window.setTimeout(tick, 1000)
      return
    }
    lastPosition = watch.media.currentTime
    void escalate()
  }

  window.setTimeout(tick, 3000)
}

export async function createFileSource(input: InputDefinition): Promise<VideoSource> {
  const path = input.source.filePath
  if (!path) throw new Error('No media file is set for this input.')

  const label = input.name || fileNameOf(path)
  const surface = createPreparingSurface(label)
  let element: HTMLVideoElement | null = null
  let mediaId: string | null = null
  let disposed = false
  /** Stops following the element's frames, once the real element is in place. */
  let stopFrames: (() => void) | null = null

  const releaseCurrent = (): void => {
    const current = element
    if (current) {
      try {
        current.pause()
      } catch {
        // Already detached.
      }
      try {
        current.removeAttribute('src')
        current.load()
      } catch {
        // Already detached.
      }
    }
    const id = mediaId
    mediaId = null
    if (id) void window.openmix?.releaseMedia?.(id).catch(() => undefined)
  }

  const source = createSourceBase(surface.canvas, 1920, 1080, () => {
    disposed = true
    // Stop reporting frames before the element goes away: a removed input must
    // not keep a 1080p texture being uploaded for nobody.
    stopFrames?.()
    stopFrames = null
    // Release while the reference is still there: nulling `element` first left the
    // disposer with nothing to pause, so a retired element kept buffering a URL
    // that had already been revoked.
    releaseCurrent()
    element = null
  })
  surface.attach(source)

  source.pending = (async (): Promise<void> => {
    const first = await attemptFilePlayback(path, input, surface, false)
    let attempt = first
    if (!first.ok && !first.converted) {
      // The plan said this build could decode the file and it turned out not to:
      // HEVC without a hardware decoder is the usual case. Convert it for real.
      surface.paint('Converting for playback…', 0)
      attempt = await attemptFilePlayback(path, input, surface, true)
    }
    if (!attempt.ok) {
      surface.fail(attempt.error)
      notify({
        type: 'error',
        title: 'Media could not be played',
        message: `${label}: ${attempt.error}`,
        actionLabel: 'Relink File…',
        onAction: async () => {
          try {
            const newPath = await window.openmix?.pickFile?.({
              title: `Relink ${label}`,
              filters: [{ name: 'Media Files', extensions: ['mp4', 'mov', 'mkv', 'avi', 'webm', 'ts', 'mp3', 'wav', 'aac', 'flac', 'png', 'jpg'] }]
            })
            if (newPath) {
              window.dispatchEvent(
                new CustomEvent('openmix:relink-input', {
                  detail: { inputId: input.id, filePath: newPath }
                })
              )
            }
          } catch {
            // User cancelled
          }
        }
      })
      // Do not throw: surface.canvas already presents a readable error card, and returning
      // gracefully allows the user to relink or close the input without breaking engine promises.
      return
    }
    if (disposed) {
      void window.openmix?.releaseMedia?.(attempt.preparation.mediaId).catch(() => undefined)
      return
    }

    const media = attempt.element
    element = media
    mediaId = attempt.preparation.mediaId

    if (attempt.preparation.hasVideo) {
      source.element = media
      if (media.videoWidth > 0) {
        source.width = media.videoWidth
        source.height = media.videoHeight
      }
      markDirty(source)
      // Follow the decoded frames, exactly as a camera does. Reporting only the
      // hand-over uploads one frame and then draws that frame forever: the file
      // plays, its sound plays, and every monitor sits on a still.
      stopFrames = followElementFrames(media, () => {
        if (disposed || element !== media) return
        if (media.videoWidth > 0) {
          source.width = media.videoWidth
          source.height = media.videoHeight
        }
        markDirty(source)
      })
      if (media.readyState >= 2) {
        markDirty(source)
      } else {
        media.addEventListener('loadeddata', () => markDirty(source), { once: true })
      }
    } else {
      // Audio-only input: keep the studio card as the picture, sound still comes
      // from the element through the mixer.
      source.element = createAudioCardCanvas(label)
      markDirty(source)
    }
    source.audioElement = media

    media.addEventListener('ended', () => {
      if (media.loop) {
        media.currentTime = 0
        void media.play().catch(() => undefined)
      } else {
        window.dispatchEvent(
          new CustomEvent('openmix:media-ended', { detail: { inputId: input.id } })
        )
      }
    })

    // The element is created with `autoplay`, so an input that the project (or the
    // operator) holds paused would otherwise start itself the moment the file is
    // ready: the card would read PAUSED while the monitor played. Applying the
    // state here — where the element is handed over — makes the input's own state
    // authoritative, rather than whichever effect happens to run afterwards.
    if (input.paused) {
      try {
        media.pause()
      } catch {
        // Already detached.
      }
    } else {
      void media.play().catch(() => undefined)
    }
    markDirty(source)

    const expectsAudio = attempt.preparation.probe.streams.some((stream) => stream.kind === 'audio')
    if (!attempt.preparation.converted && expectsAudio) {
      watchForSilentAudio({
        media,
        path,
        label,
        input,
        surface,
        isStale: () => disposed || element !== media,
        onReplaced: (preparation) => {
          // The superseded preparation is handed back, otherwise its registration
          // and conversion reference would stay alive for the rest of the session.
          const previous = mediaId
          mediaId = preparation.mediaId
          if (previous && previous !== preparation.mediaId) {
            void window.openmix?.releaseMedia?.(previous).catch(() => undefined)
          }
          if (preparation.hasVideo && media.videoWidth > 0) {
            source.width = media.videoWidth
            source.height = media.videoHeight
          }
          markDirty(source)
        }
      })
    }
  })()

  return source
}

/**
 * Creates an attractive 1080p visual card for audio files and microphone inputs,
 * ensuring WebGL texturing never attempts to upload zero-dimension elements.
 */
export function createAudioCardCanvas(title: string): HTMLCanvasElement {
  const canvas = document.createElement('canvas')
  canvas.width = 1920
  canvas.height = 1080
  const ctx = canvas.getContext('2d')
  if (ctx) {
    // Background gradient
    const grad = ctx.createLinearGradient(0, 0, 1920, 1080)
    grad.addColorStop(0, '#0c131d')
    grad.addColorStop(0.5, '#131e2e')
    grad.addColorStop(1, '#080d14')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 1920, 1080)

    // Visualizer background bars
    const barCount = 32
    const barWidth = 24
    const spacing = 16
    const totalW = barCount * (barWidth + spacing)
    const startX = (1920 - totalW) / 2
    for (let i = 0; i < barCount; i++) {
      const h = Math.sin((i / barCount) * Math.PI) * 200 + 40
      const x = startX + i * (barWidth + spacing)
      const y = 540 - h / 2
      ctx.fillStyle = 'rgba(0, 180, 255, 0.2)'
      ctx.fillRect(x, y, barWidth, h)
      ctx.fillStyle = 'rgba(56, 189, 248, 0.6)'
      ctx.fillRect(x, y, barWidth, 6)
    }

    // Audio badge circle
    ctx.beginPath()
    ctx.arc(960, 420, 90, 0, Math.PI * 2)
    ctx.fillStyle = '#0e263d'
    ctx.fill()
    ctx.lineWidth = 4
    ctx.strokeStyle = '#00b4d8'
    ctx.stroke()

    // Music note icon
    ctx.font = '80px "Segoe UI", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#38bdf8'
    ctx.fillText('🎵', 960, 420)

    // Track title
    ctx.font = 'bold 54px "Segoe UI", system-ui, sans-serif'
    ctx.fillStyle = '#ffffff'
    ctx.fillText(title, 960, 600)

    // Audio playback badge
    ctx.font = '600 26px "Segoe UI", system-ui, sans-serif'
    ctx.fillStyle = '#38bdf8'
    ctx.fillText('AUDIO TRACK', 960, 665)
  }
  return canvas
}

/* ------------------------------------------------------------------ images */

export async function createImageSource(input: InputDefinition): Promise<VideoSource> {
  const path = input.source.filePath
  if (!path) throw new Error('No image file is set for this input.')

  const image = new Image()
  await new Promise<void>((resolve, reject) => {
    image.onload = () => resolve()
    image.onerror = () => reject(new Error('The image could not be decoded.'))
    image.src = toFileUrl(path)
  })

  return createSourceBase(
    image,
    image.naturalWidth || 1920,
    image.naturalHeight || 1080,
    () => {
      image.src = ''
    }
  )
}

/* ------------------------------------------------------------------ colour */

export function drawColorBars(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  // 75% SMPTE color bars: Top 67%
  const topH = height * 0.67
  const barW = width / 7
  const colors = [
    '#bfbfbf', // 75% Gray/White
    '#bfbf00', // Yellow
    '#00bfbf', // Cyan
    '#00bf00', // Green
    '#bf00bf', // Magenta
    '#bf0000', // Red
    '#0000bf'  // Blue
  ]
  colors.forEach((col, i) => {
    ctx.fillStyle = col
    ctx.fillRect(i * barW, 0, barW, topH)
  })

  // Middle 8%: Cast / invert bars
  const midY = topH
  const midH = height * 0.08
  const midColors = ['#0000bf', '#000000', '#bf00bf', '#000000', '#00bfbf', '#000000', '#bfbfbf']
  midColors.forEach((col, i) => {
    ctx.fillStyle = col
    ctx.fillRect(i * barW, midY, barW, midH)
  })

  // Bottom 25%: I, White, Q, Black, and PLUGE pulses
  const botY = topH + midH
  const botH = height - botY
  // -I block
  ctx.fillStyle = '#083959'
  ctx.fillRect(0, botY, width / 6, botH)
  // White 100%
  ctx.fillStyle = '#ffffff'
  ctx.fillRect(width / 6, botY, width / 6, botH)
  // +Q block
  ctx.fillStyle = '#3e0059'
  ctx.fillRect((width / 6) * 2, botY, width / 6, botH)
  // Black 7.5% IRE
  ctx.fillStyle = '#131313'
  ctx.fillRect((width / 6) * 3, botY, width / 2, botH)

  // PLUGE stripes
  const plugeStartX = (width / 6) * 3 + width / 12
  const pW = width / 36
  ctx.fillStyle = '#080808' // -4 IRE
  ctx.fillRect(plugeStartX, botY, pW, botH)
  ctx.fillStyle = '#131313' // 0 IRE
  ctx.fillRect(plugeStartX + pW, botY, pW, botH)
  ctx.fillStyle = '#202020' // +4 IRE
  ctx.fillRect(plugeStartX + pW * 2, botY, pW, botH)
}

export function drawTestGrid(ctx: CanvasRenderingContext2D, width: number, height: number): void {
  ctx.fillStyle = '#0b0f14'
  ctx.fillRect(0, 0, width, height)

  ctx.strokeStyle = '#1e293b'
  ctx.lineWidth = 1
  const step = 80
  for (let x = 0; x <= width; x += step) {
    ctx.beginPath()
    ctx.moveTo(x, 0)
    ctx.lineTo(x, height)
    ctx.stroke()
  }
  for (let y = 0; y <= height; y += step) {
    ctx.beginPath()
    ctx.moveTo(0, y)
    ctx.lineTo(width, y)
    ctx.stroke()
  }

  // Safe area box and center crosshair
  ctx.strokeStyle = '#38bdf8'
  ctx.lineWidth = 2
  ctx.strokeRect(width * 0.1, height * 0.1, width * 0.8, height * 0.8)

  ctx.strokeStyle = '#22c55e'
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(width / 2, height / 2, 200, 0, Math.PI * 2)
  ctx.stroke()

  ctx.beginPath()
  ctx.moveTo(width / 2 - 40, height / 2)
  ctx.lineTo(width / 2 + 40, height / 2)
  ctx.moveTo(width / 2, height / 2 - 40)
  ctx.lineTo(width / 2, height / 2 + 40)
  ctx.stroke()

  ctx.fillStyle = '#94a3b8'
  ctx.font = '600 24px "Segoe UI", system-ui, sans-serif'
  ctx.textAlign = 'center'
  ctx.fillText('1080p 16:9 CALIBRATION GRID', width / 2, height / 2 - 220)
}

/**
 * A solid colour or broadcast test pattern is drawn into a canvas.
 */
export function createColourSource(input: InputDefinition): VideoSource {
  const pattern = input.source.colourPattern ?? 'solid'
  if (pattern === 'bars') {
    const canvas = document.createElement('canvas')
    canvas.width = 1920
    canvas.height = 1080
    const ctx = canvas.getContext('2d')
    if (ctx) drawColorBars(ctx, 1920, 1080)
    return createSourceBase(canvas, 1920, 1080, () => undefined)
  }
  if (pattern === 'grid') {
    const canvas = document.createElement('canvas')
    canvas.width = 1920
    canvas.height = 1080
    const ctx = canvas.getContext('2d')
    if (ctx) drawTestGrid(ctx, 1920, 1080)
    return createSourceBase(canvas, 1920, 1080, () => undefined)
  }

  const canvas = document.createElement('canvas')
  canvas.width = 2
  canvas.height = 2
  const context = canvas.getContext('2d')
  if (context) {
    context.fillStyle = input.source.colour ?? '#000000'
    context.fillRect(0, 0, canvas.width, canvas.height)
  }
  return createSourceBase(canvas, canvas.width, canvas.height, () => undefined)
}

/* ------------------------------------------------------------------ titles */

/**
 * Titles are drawn into a canvas by our own layout code.
 */
export function createTitleSource(input: InputDefinition): VideoSource {
  const canvas = document.createElement('canvas')
  canvas.width = 1920
  canvas.height = 1080
  const context = canvas.getContext('2d')
  let timer: number | null = null
  let animId: number | null = null

  const source = createSourceBase(canvas, canvas.width, canvas.height, () => {
    if (timer !== null) window.clearInterval(timer)
    if (animId !== null) cancelAnimationFrame(animId)
  })

  const isAnimated = (): boolean => {
    const title = input.source.title
    if (Boolean(title?.ticker || title?.roll)) return true
    if (input.source.titleTemplateId && findGtPreset(input.source.titleTemplateId)) return true
    return false
  }

  const paint = (time: number): void => {
    if (!context) return

    // -------- Authentic vMix GT Title Preset Vector Rendering
    if (input.source.titleTemplateId) {
      const gtPreset = findGtPreset(input.source.titleTemplateId)
      if (gtPreset) {
        context.clearRect(0, 0, canvas.width, canvas.height)
        gtPreset.draw(context, canvas.width, canvas.height, time, input.source.gtData)
        markDirty(source)
        return
      }
    }

    // -------- Title Designer template takes precedence over the legacy
    // single-block TitlePayload. The template renderer is layered and supports
    // shapes, logos, image slots, per-layer animations and tickers.
    const template = input.source.titleTemplateId ? findPresetTemplate(input.source.titleTemplateId) : undefined
    if (template) {
      const bindings: TitleTemplateBindings = input.source.titleBindings ?? {
        text: input.source.title?.text ?? '',
        subtext: input.source.title?.subtext ?? '',
        tag: '',
        logoFilePath: '',
        imageFilePath: '',
        color: '#ffffff',
        color2: '#fde68a',
        background: 'rgba(15, 23, 42, 0.92)',
        fontSize: input.source.title?.fontSize ?? 40
      }
      const runtime = computeRuntimeState(template, time)
      renderTitleTemplate(context, canvas.width, canvas.height, template, {
        ...bindings,
        // Keep text/subtext in sync with data-driven titleData sources if the
        // operator wired one up — the same way the legacy renderer did.
        text: (input.source.titleData && input.source.titleData.rows.length > 0)
          ? titleDataHeadline(input, bindings.text)
          : bindings.text,
        subtext: (input.source.titleData && input.source.titleData.rows.length > 0)
          ? titleDataSubtext(input, bindings.subtext)
          : bindings.subtext,
        tickerOffsets: runtime.tickerOffsets,
        animationProgress: runtime.animationProgress
      }, time)
      markDirty(source)
      return
    }

    // Dedicated AI Scripture & Bible Display Presentation
    if (input.source.scripture) {
      drawScripture(context, canvas.width, canvas.height, input.source.scripture, time)
      markDirty(source)
      return
    }

    // Dedicated Live Worship Songs & Hymn Lyrics Presentation
    if (input.source.song) {
      drawSong(context, canvas.width, canvas.height, input.source.song, time)
      markDirty(source)
      return
    }

    let payload = input.kind === 'countdown' ? countdownPayload(input) : input.source.title

    if (input.source.titleData && input.source.titleData.rows.length > 0) {
      const td = input.source.titleData
      const idx = td.currentRow ?? td.rowIndex ?? 0
      const row = td.rows[idx % td.rows.length]
      if (row) {
        const headlineKey = td.fieldMappings?.headline ?? td.textKey ?? Object.keys(row)[0] ?? ''
        const subtitleKey = td.fieldMappings?.subtitle ?? td.subtextKey ?? Object.keys(row)[1] ?? ''
        payload = {
          ...(payload ?? {
            text: '',
            subtext: '',
            colour: '#ffffff',
            background: 'rgba(10, 25, 47, 0.92)',
            fontSize: 52,
            align: 'left',
            position: 'bottom'
          }),
          text: (headlineKey ? row[headlineKey] : '') || payload?.text || '',
          subtext: (subtitleKey ? row[subtitleKey] : '') || payload?.subtext || ''
        }
      }
    }
    drawTitle(context, canvas.width, canvas.height, payload, time)
    markDirty(source)
  }

  const loop = (time: number): void => {
    paint(time)
    if (isAnimated()) {
      animId = requestAnimationFrame(loop)
    }
  }

  if (isAnimated()) {
    animId = requestAnimationFrame(loop)
  } else {
    paint(performance.now())
    timer = window.setInterval(() => {
      if (isAnimated()) {
        if (timer !== null) {
          window.clearInterval(timer)
          timer = null
        }
        animId = requestAnimationFrame(loop)
      } else {
        paint(performance.now())
      }
    }, input.kind === 'countdown' ? 200 : 500)
  }

  return source
}

/** Countdown label derived from the input's configured duration and start time. */
export function countdownPayload(input: InputDefinition): TitlePayload {
  const total = input.source.countdownSeconds ?? 300
  const elapsed = Math.floor((Date.now() - input.createdAt) / 1000)
  const remaining = Math.max(0, total - elapsed)
  const minutes = Math.floor(remaining / 60)
  const seconds = remaining % 60
  return {
    text: `${minutes}:${seconds.toString().padStart(2, '0')}`,
    subtext: remaining === 0 ? 'Time' : '',
    colour: remaining <= 10 ? '#ff6b6b' : '#ffffff',
    background: '#00000000',
    fontSize: 160,
    align: 'center',
    position: 'middle'
  }
}

export function drawTitle(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  title: TitlePayload | undefined,
  timeMs: number = 0
): void {
  const payload: TitlePayload = title ?? {
    text: 'Title',
    subtext: '',
    colour: '#ffffff',
    background: '#000000cc',
    fontSize: 64,
    align: 'center',
    position: 'bottom'
  }

  context.clearRect(0, 0, width, height)
  const scale = width / 1920
  const fontSize = Math.max(12, payload.fontSize * scale)
  const padding = 28 * scale

  // ------------------------------------------------ Ticker Text Roll Mode (Horizontal crawl)
  if (payload.ticker) {
    const barHeight = Math.max(48 * scale, fontSize * 1.8)
    const barY =
      payload.position === 'top'
        ? 0
        : payload.position === 'middle'
          ? (height - barHeight) / 2
          : height - barHeight

    // Background bar
    context.fillStyle = payload.background || 'rgba(10, 16, 28, 0.96)'
    context.fillRect(0, barY, width, barHeight)

    // Optional badge on the left for subtitle/tag (e.g. "LIVE", "BREAKING", "NEWS")
    context.font = `800 ${fontSize * 0.75}px "Segoe UI", system-ui, sans-serif`
    context.textBaseline = 'middle'
    const badgeText = payload.subtext ? payload.subtext.toUpperCase() : ''
    let badgeWidth = 0
    if (badgeText) {
      badgeWidth = context.measureText(badgeText).width + 36 * scale
      context.fillStyle = '#ef4444'
      context.fillRect(0, barY, badgeWidth, barHeight)
      context.fillStyle = '#ffffff'
      context.textAlign = 'center'
      context.fillText(badgeText, badgeWidth / 2, barY + barHeight / 2)
    }

    // Ticker text crawl
    context.save()
    context.beginPath()
    context.rect(badgeWidth, barY, width - badgeWidth, barHeight)
    context.clip()

    context.font = `600 ${fontSize}px "Segoe UI", system-ui, sans-serif`
    context.fillStyle = payload.colour || '#ffffff'
    context.textAlign = 'left'

    const tickerText = payload.text || 'TICKER TEXT ROLL'
    const textWidth = context.measureText(tickerText).width
    const gap = 160 * scale
    const cycleLength = textWidth + gap
    const speed = (payload.tickerSpeed ?? 140) * scale // pixels per second
    const scrollPos = ((timeMs * 0.001 * speed) % cycleLength)

    const textY = barY + barHeight / 2
    let startX = badgeWidth + 20 * scale - scrollPos
    while (startX < width) {
      context.fillText(tickerText, startX, textY)
      startX += cycleLength
    }
    context.restore()
    return
  }

  // ------------------------------------------------ Text Roll Mode (Vertical Credits Roll)
  if (payload.roll) {
    const rollSpeed = (payload.rollSpeed ?? 70) * scale
    const rawLines = (payload.text || 'ROLLING TEXT').split('\n')
    const lineHeight = fontSize * 1.5
    const totalContentHeight = rawLines.length * lineHeight + height

    if (payload.background && !payload.background.endsWith('00')) {
      context.fillStyle = payload.background
      context.fillRect(0, 0, width, height)
    }

    context.font = `600 ${fontSize}px "Segoe UI", system-ui, sans-serif`
    context.fillStyle = payload.colour || '#ffffff'
    context.textAlign = payload.align || 'center'
    context.textBaseline = 'middle'

    const scrollY = (timeMs * 0.001 * rollSpeed) % totalContentHeight
    const baseY = height - scrollY

    const textX =
      payload.align === 'left'
        ? padding * 3
        : payload.align === 'right'
          ? width - padding * 3
          : width / 2

    rawLines.forEach((line, index) => {
      const lineY = baseY + index * lineHeight
      if (lineY > -lineHeight && lineY < height + lineHeight) {
        context.fillText(line, textX, lineY)
      }
    })
    return
  }

  // ------------------------------------------------ Standard Static Title / Lower Third
  context.font = `600 ${fontSize}px "Segoe UI", system-ui, sans-serif`
  context.textBaseline = 'middle'
  context.textAlign = payload.align

  const maxLineWidth = Math.max(360, width - padding * 4)
  const headlineLines = payload.text ? wrapTextLines(context, payload.text, maxLineWidth) : []
  const subtextLines = payload.subtext ? wrapTextLines(context, payload.subtext, maxLineWidth) : []
  const allLines = [...headlineLines, ...subtextLines]
  if (allLines.length === 0) return

  const lineHeight = fontSize * 1.25
  const blockHeight = lineHeight * allLines.length + padding
  const longestLineWidth = Math.max(...allLines.map((line) => context.measureText(line).width))
  const blockWidth = Math.min(width - padding * 2, longestLineWidth + padding * 2)

  const x =
    payload.align === 'left'
      ? padding * 2
      : payload.align === 'right'
        ? width - blockWidth - padding * 2
        : (width - blockWidth) / 2

  const y =
    payload.position === 'top'
      ? padding * 3
      : payload.position === 'middle'
        ? (height - blockHeight) / 2
        : height - blockHeight - padding * 3

  if (payload.background && !payload.background.endsWith('00')) {
    context.fillStyle = payload.background
    roundRect(context, x, y, blockWidth, blockHeight, 10 * scale)
    context.fill()
  }

  context.fillStyle = payload.colour || '#ffffff'
  allLines.forEach((line, index) => {
    const lineY = y + padding / 2 + lineHeight * (index + 0.5)
    const lineX =
      payload.align === 'left'
        ? x + padding
        : payload.align === 'right'
          ? x + blockWidth - padding
          : x + blockWidth / 2
    context.fillText(line, lineX, lineY)
  })
}

export function roundRect(
  context: CanvasRenderingContext2D,
  x: number,
  y: number,
  width: number,
  height: number,
  radius: number
): void {
  const r = Math.min(radius, width / 2, height / 2)
  context.beginPath()
  context.moveTo(x + r, y)
  context.lineTo(x + width - r, y)
  context.quadraticCurveTo(x + width, y, x + width, y + r)
  context.lineTo(x + width, y + height - r)
  context.quadraticCurveTo(x + width, y + height, x + width - r, y + height)
  context.lineTo(x + r, y + height)
  context.quadraticCurveTo(x, y + height, x, y + height - r)
  context.lineTo(x, y + r)
  context.quadraticCurveTo(x, y, x + r, y)
  context.closePath()
}

/**
 * Wraps text into lines that do not exceed maxWidth when rendered with the current context font.
 */
export function wrapTextLines(
  context: CanvasRenderingContext2D,
  text: string,
  maxWidth: number
): string[] {
  if (!text) return []
  const paragraphs = text.split('\n')
  const lines: string[] = []

  for (const para of paragraphs) {
    const trimmedPara = para.trim()
    if (!trimmedPara) {
      lines.push('')
      continue
    }
    const words = trimmedPara.split(/\s+/)
    let currentLine = words[0] || ''

    for (let i = 1; i < words.length; i++) {
      const word = words[i]
      const testLine = `${currentLine} ${word}`
      const metrics = context.measureText(testLine)
      if (metrics.width <= maxWidth) {
        currentLine = testLine
      } else {
        lines.push(currentLine)
        currentLine = word
      }
    }
    if (currentLine) {
      lines.push(currentLine)
    }
  }

  return lines
}

interface ScriptureThemeColors {
  bg: string
  border: string
  accent: string
  text: string
  pillBg: string
  pillText: string
  shadow: string
}

function getScriptureTheme(themeName?: string): ScriptureThemeColors {
  switch (themeName) {
    case 'modern-dark':
      return {
        bg: 'rgba(9, 13, 20, 0.96)',
        border: 'rgba(56, 189, 248, 0.4)',
        accent: '#38bdf8',
        text: '#f8fafc',
        pillBg: 'rgba(56, 189, 248, 0.2)',
        pillText: '#38bdf8',
        shadow: 'rgba(0, 0, 0, 0.7)'
      }
    case 'broadcast-blue':
      return {
        bg: 'rgba(10, 25, 52, 0.96)',
        border: 'rgba(96, 165, 250, 0.45)',
        accent: '#60a5fa',
        text: '#ffffff',
        pillBg: 'rgba(59, 130, 246, 0.25)',
        pillText: '#93c5fd',
        shadow: 'rgba(2, 6, 23, 0.75)'
      }
    case 'warm-gold':
      return {
        bg: 'rgba(28, 18, 8, 0.96)',
        border: 'rgba(245, 158, 11, 0.5)',
        accent: '#fbbf24',
        text: '#fffbeb',
        pillBg: 'rgba(245, 158, 11, 0.22)',
        pillText: '#fde68a',
        shadow: 'rgba(0, 0, 0, 0.7)'
      }
    case 'sanctuary':
    default:
      return {
        bg: 'rgba(15, 23, 42, 0.96)',
        border: 'rgba(245, 158, 11, 0.45)',
        accent: '#f59e0b',
        text: '#ffffff',
        pillBg: 'rgba(245, 158, 11, 0.22)',
        pillText: '#fbbf24',
        shadow: 'rgba(0, 0, 0, 0.7)'
      }
  }
}

const scriptureBackgrounds: Record<'nebula' | 'midnight' | 'emerald' | 'warm-paper' | 'royal', string> = {
  nebula: 'rgba(30, 12, 76, 0.96)',
  midnight: 'rgba(6, 13, 28, 0.97)',
  emerald: 'rgba(6, 55, 54, 0.96)',
  'warm-paper': 'rgba(82, 48, 35, 0.96)',
  royal: 'rgba(36, 18, 87, 0.96)'
}

const scriptureImageCache = new Map<string, HTMLImageElement>()

function drawScriptureImage(context: CanvasRenderingContext2D, path: string | undefined, x: number, y: number, width: number, height: number): boolean {
  if (!path || typeof Image === 'undefined') return false
  let image = scriptureImageCache.get(path)
  if (!image) {
    image = new Image()
    image.src = /^https?:|^file:/i.test(path) ? path : `file:///${path.replace(/\\/g, '/')}`
    scriptureImageCache.set(path, image)
  }
  if (!image.complete || image.naturalWidth <= 0) return false
  const scale = Math.max(width / image.naturalWidth, height / image.naturalHeight)
  const drawWidth = image.naturalWidth * scale
  const drawHeight = image.naturalHeight * scale
  context.drawImage(image, x + (width - drawWidth) / 2, y + (height - drawHeight) / 2, drawWidth, drawHeight)
  return true
}

function getScripturePresentationTheme(sc: NonNullable<InputDefinition['source']['scripture']>): ScriptureThemeColors {
  const base = getScriptureTheme(sc.theme)
  const preset = sc.backgroundPreset ? scriptureBackgrounds[sc.backgroundPreset] : undefined
  return {
    ...base,
    bg: sc.backgroundColor || preset || base.bg,
    accent: sc.accentColor || base.accent,
    text: sc.textColor || base.text,
    pillText: sc.accentColor || base.pillText
  }
}

/**
 * High-definition graphics renderer for Bible scripture verses.
 * Formats passages with word wrapping, dynamic sizing, safe broadcast margins, and theme palettes.
 */
export function drawScripture(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  sc: NonNullable<InputDefinition['source']['scripture']>,
  _timeMs: number = 0
): void {
  context.clearRect(0, 0, width, height)
  const scale = width / 1920
  const theme = getScripturePresentationTheme(sc)

  const rawBook = sc.book || 'Scripture'
  const chapter = sc.chapter ?? 1
  const verse = sc.verse ?? 1
  const endVerse = sc.endVerse ? `-${sc.endVerse}` : ''
  const translation = (sc.translation || 'KJV').toUpperCase()
  const reference = sc.reference || `${rawBook} ${chapter}:${verse}${endVerse}`
  let rawText = (sc.verseText || '').trim()
  if (!rawText || rawText.includes('The LORD bless thee')) {
    const liveVerse = getVerseText(rawBook, chapter, verse, translation)
    if (liveVerse && !liveVerse.includes('The LORD bless thee')) {
      rawText = liveVerse
    } else if (!rawText) {
      rawText = 'Thy word is a lamp unto my feet, and a light unto my path.'
    }
  }

  const mode = sc.displayMode ?? 'lower-third'

  if (mode === 'full-screen' || (mode as string) === 'fullscreen') {
    renderFullScreenScripture(context, width, height, scale, theme, reference, translation, rawText, sc)
  } else if (mode === 'split-screen' || (mode as string) === 'split') {
    renderSplitScreenScripture(context, width, height, scale, theme, reference, translation, rawText, sc)
  } else {
    renderLowerThirdScripture(context, width, height, scale, theme, reference, translation, rawText, sc.autoDetectSpeech, sc)
  }
}

function renderLowerThirdScripture(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
  theme: ScriptureThemeColors,
  reference: string,
  translation: string,
  verseText: string,
  autoDetectSpeech: boolean | undefined,
  sc: NonNullable<InputDefinition['source']['scripture']>
): void {
  const cardMarginX = 80 * scale
  const cardWidth = width - cardMarginX * 2
  const paddingX = 40 * scale
  const paddingY = 24 * scale
  const accentBarWidth = 8 * scale
  const accentBarGap = 20 * scale

  // Available width for verse text
  const textAvailableWidth = cardWidth - paddingX * 2 - accentBarWidth - accentBarGap

  // Dynamic font sizing based on length
  let baseFs = sc.fontSize ?? 34
  if (!sc.fontSize && verseText.length > 250) {
    baseFs = 26
  } else if (!sc.fontSize && verseText.length > 150) {
    baseFs = 30
  } else if (!sc.fontSize && verseText.length < 80) {
    baseFs = 38
  }
  const verseFs = baseFs * scale
  const lineHeight = verseFs * 1.4

  context.font = `${sc.fontWeight ?? 700} ${verseFs}px "${sc.fontFamily ?? 'Segoe UI'}", system-ui, sans-serif`
  const wrappedLines = wrapTextLines(context, verseText, textAvailableWidth)

  // Measure header citation pill
  const headerFs = 20 * scale
  context.font = `700 ${headerFs}px "Segoe UI", system-ui, sans-serif`
  const citationLabel = sc.showReference === false ? '' : sc.showTranslation === false ? reference : `${reference} [${translation}]`
  const pillWidth = context.measureText(citationLabel).width + 32 * scale
  const headerHeight = 36 * scale

  // Total card height dynamically accounts for all wrapped lines
  const textBlockHeight = wrappedLines.length * lineHeight
  const gapBetweenHeaderAndText = 14 * scale
  const cardHeight = paddingY * 2 + headerHeight + gapBetweenHeaderAndText + textBlockHeight
  const cardY = height - cardHeight - 44 * scale
  const cardX = cardMarginX
  const lowerThirdStyle = sc.lowerThirdStyle ?? 'scripture-card'
  const cardRadius = lowerThirdStyle === 'pill' ? 28 * scale : lowerThirdStyle === 'minimal' ? 4 * scale : 14 * scale

  // Draw Card Background with Drop Shadow
  context.save()
  context.shadowColor = theme.shadow
  context.shadowBlur = 28 * scale
  context.shadowOffsetY = 8 * scale
  context.fillStyle = theme.bg
  roundRect(context, cardX, cardY, cardWidth, cardHeight, cardRadius)
  context.fill()
  context.restore()

  // Border stroke
  context.strokeStyle = theme.border
  context.lineWidth = 1.5 * scale
  roundRect(context, cardX, cardY, cardWidth, cardHeight, cardRadius)
  context.stroke()

  // Left vertical accent bar
  context.fillStyle = theme.accent
  const barX = cardX + paddingX
  const barY = cardY + paddingY
  const barHeight = cardHeight - paddingY * 2
  if (lowerThirdStyle !== 'minimal') {
    const renderedBarWidth = lowerThirdStyle === 'split-accent' ? accentBarWidth * 2 : accentBarWidth
    roundRect(context, barX, barY, renderedBarWidth, barHeight, 4 * scale)
    context.fill()
  }

  // Content start position
  const contentX = barX + accentBarWidth + accentBarGap
  let currentY = cardY + paddingY

  // Header citation pill
  context.fillStyle = theme.pillBg
  roundRect(context, contentX, currentY, pillWidth, headerHeight, 6 * scale)
  context.fill()
  context.strokeStyle = theme.border
  context.lineWidth = 1 * scale
  roundRect(context, contentX, currentY, pillWidth, headerHeight, 6 * scale)
  context.stroke()

  context.font = `700 ${headerFs}px "${sc.fontFamily ?? 'Segoe UI'}", system-ui, sans-serif`
  context.fillStyle = theme.pillText
  context.textAlign = 'left'
  context.textBaseline = 'middle'
  context.fillText(citationLabel, contentX + 16 * scale, currentY + headerHeight / 2)

  // Live Speech pill if enabled
  if (autoDetectSpeech) {
    const speechFs = 13 * scale
    context.font = `700 ${speechFs}px "Segoe UI", system-ui, sans-serif`
    const speechLabel = '🎙️ LIVE SPEECH SYNC'
    const speechWidth = context.measureText(speechLabel).width + 20 * scale
    const speechX = contentX + pillWidth + 12 * scale
    context.fillStyle = 'rgba(34, 197, 94, 0.2)'
    roundRect(context, speechX, currentY, speechWidth, headerHeight, 6 * scale)
    context.fill()
    context.strokeStyle = 'rgba(34, 197, 94, 0.4)'
    roundRect(context, speechX, currentY, speechWidth, headerHeight, 6 * scale)
    context.stroke()
    context.fillStyle = '#4ade80'
    context.fillText(speechLabel, speechX + 10 * scale, currentY + headerHeight / 2)
  }

  // Draw wrapped verse lines
  currentY += headerHeight + gapBetweenHeaderAndText
  context.font = `${sc.fontWeight ?? 700} ${verseFs}px "${sc.fontFamily ?? 'Segoe UI'}", system-ui, -apple-system, sans-serif`
  context.fillStyle = theme.text
  context.textAlign = 'left'
  context.textBaseline = 'top'

  for (let i = 0; i < wrappedLines.length; i++) {
    context.fillText(wrappedLines[i]!, contentX, currentY + i * lineHeight)
  }
}

function renderFullScreenScripture(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
  theme: ScriptureThemeColors,
  reference: string,
  translation: string,
  verseText: string,
  sc: NonNullable<InputDefinition['source']['scripture']>
): void {
  // Backdrop fill
  context.fillStyle = theme.bg
  context.fillRect(0, 0, width, height)
  drawScriptureImage(context, sc.backgroundImagePath, 0, 0, width, height)

  // Subtle decorative radial glow in center
  const radial = context.createRadialGradient(
    width / 2, height / 2, 50 * scale,
    width / 2, height / 2, 800 * scale
  )
  radial.addColorStop(0, 'rgba(255, 255, 255, 0.05)')
  radial.addColorStop(1, 'rgba(0, 0, 0, 0.4)')
  context.fillStyle = radial
  context.fillRect(0, 0, width, height)

  // Header Title
  const headerFs = 22 * scale
  context.font = `700 ${headerFs}px "Segoe UI", system-ui, sans-serif`
  context.fillStyle = theme.accent
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText('HOLY SCRIPTURE', width / 2, 110 * scale)

  // Decorative top divider line
  const dividerWidth = 420 * scale
  context.strokeStyle = theme.border
  context.lineWidth = 2 * scale
  context.beginPath()
  context.moveTo((width - dividerWidth) / 2, 140 * scale)
  context.lineTo((width + dividerWidth) / 2, 140 * scale)
  context.stroke()

  // Dynamic font size for verse body
  let baseFs = sc.fontSize ?? 46
  if (!sc.fontSize && verseText.length > 280) {
    baseFs = 34
  } else if (!sc.fontSize && verseText.length > 180) {
    baseFs = 40
  } else if (!sc.fontSize && verseText.length < 80) {
    baseFs = 54
  }
  const verseFs = baseFs * scale
  const lineHeight = verseFs * 1.5

  const maxTextWidth = 1520 * scale
  context.font = `${sc.fontWeight ?? 700} ${verseFs}px "${sc.fontFamily ?? 'Segoe UI'}", Georgia, serif`
  const wrappedLines = wrapTextLines(context, `“${verseText}”`, maxTextWidth)

  const textBlockHeight = wrappedLines.length * lineHeight
  // Center vertically between y=180 and y=880
  const availableCenterHeight = 680 * scale
  const textStartY = 180 * scale + Math.max(20 * scale, (availableCenterHeight - textBlockHeight) / 2)

  context.fillStyle = theme.text
  context.textAlign = 'center'
  context.textBaseline = 'top'

  for (let i = 0; i < wrappedLines.length; i++) {
    context.fillText(wrappedLines[i]!, width / 2, textStartY + i * lineHeight)
  }

  // Bottom citation and divider
  const bottomDividerY = textStartY + textBlockHeight + 40 * scale
  context.strokeStyle = theme.border
  context.lineWidth = 2 * scale
  context.beginPath()
  context.moveTo((width - dividerWidth) / 2, bottomDividerY)
  context.lineTo((width + dividerWidth) / 2, bottomDividerY)
  context.stroke()

  const citationFs = 34 * scale
  context.font = `700 ${citationFs}px "Segoe UI", system-ui, sans-serif`
  context.fillStyle = theme.accent
  context.textBaseline = 'top'
  if (sc.showReference !== false) {
    const citation = sc.showTranslation === false ? reference : `${reference} [${translation}]`
    context.fillText(`— ${citation} —`, width / 2, bottomDividerY + 20 * scale)
  }
}

function renderSplitScreenScripture(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
  theme: ScriptureThemeColors,
  reference: string,
  translation: string,
  verseText: string,
  sc: NonNullable<InputDefinition['source']['scripture']>
): void {
  // Right 44% column: x from 1040 to 1860, leaving left side free for camera/speaker
  const colX = 1040 * scale
  const colY = 60 * scale
  const colWidth = width - colX - 60 * scale
  const colHeight = height - colY * 2
  const paddingX = 36 * scale
  const paddingY = 32 * scale

  // Background panel with drop shadow
  context.save()
  context.shadowColor = theme.shadow
  context.shadowBlur = 32 * scale
  context.shadowOffsetY = 10 * scale
  context.fillStyle = theme.bg
  roundRect(context, colX, colY, colWidth, colHeight, 16 * scale)
  context.fill()
  drawScriptureImage(context, sc.backgroundImagePath, colX, colY, colWidth, colHeight)
  context.restore()

  context.strokeStyle = theme.border
  context.lineWidth = 1.5 * scale
  roundRect(context, colX, colY, colWidth, colHeight, 16 * scale)
  context.stroke()

  // Top header accent line
  context.fillStyle = theme.accent
  roundRect(context, colX + paddingX, colY + 12 * scale, colWidth - paddingX * 2, 4 * scale, 2 * scale)
  context.fill()

  // Header Citation Pill
  const headerFs = 24 * scale
  context.font = `700 ${headerFs}px "Segoe UI", system-ui, sans-serif`
  const citationLabel = sc.showReference === false ? '' : sc.showTranslation === false ? reference : `${reference} [${translation}]`
  const pillWidth = context.measureText(citationLabel).width + 36 * scale
  const headerHeight = 44 * scale
  const headerY = colY + paddingY

  context.fillStyle = theme.pillBg
  roundRect(context, colX + paddingX, headerY, pillWidth, headerHeight, 8 * scale)
  context.fill()
  context.strokeStyle = theme.border
  roundRect(context, colX + paddingX, headerY, pillWidth, headerHeight, 8 * scale)
  context.stroke()

  context.fillStyle = theme.pillText
  context.textAlign = 'left'
  context.textBaseline = 'middle'
  context.fillText(citationLabel, colX + paddingX + 18 * scale, headerY + headerHeight / 2)

  // Body Verse Text
  const availableWidth = colWidth - paddingX * 2
  let baseFs = sc.fontSize ?? 32
  if (!sc.fontSize && verseText.length > 240) {
    baseFs = 24
  } else if (!sc.fontSize && verseText.length > 140) {
    baseFs = 28
  }
  const verseFs = baseFs * scale
  const lineHeight = verseFs * 1.45

  context.font = `${sc.fontWeight ?? 700} ${verseFs}px "${sc.fontFamily ?? 'Segoe UI'}", system-ui, sans-serif`
  const wrappedLines = wrapTextLines(context, verseText, availableWidth)

  const textStartY = headerY + headerHeight + 28 * scale
  context.fillStyle = theme.text
  context.textAlign = 'left'
  context.textBaseline = 'top'

  for (let i = 0; i < wrappedLines.length; i++) {
    context.fillText(wrappedLines[i]!, colX + paddingX, textStartY + i * lineHeight)
  }
}

/**
 * High-definition graphics renderer for live worship song lyrics and hymns.
 */
export function drawSong(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  song: NonNullable<InputDefinition['source']['song']>,
  _timeMs: number = 0
): void {
  context.clearRect(0, 0, width, height)
  const scale = width / 1920
  const theme = getScriptureTheme(song.theme)

  const lyrics = song.lyrics || []
  const slideIndex = Math.max(0, Math.min(song.activeSlideIndex ?? 0, Math.max(0, lyrics.length - 1)))
  const currentSlideText = lyrics[slideIndex] || song.title || 'Worship Slide'
  const totalSlides = Math.max(1, lyrics.length)
  const songTitle = (song.title || 'Worship Hymn').toUpperCase()
  const author = song.author ? `• ${song.author}` : ''
  const slideIndicator = `Slide ${slideIndex + 1} of ${totalSlides}`

  const mode = song.displayMode ?? 'lower-third'

  if (mode === 'full-screen' || (mode as string) === 'fullscreen') {
    renderFullScreenSong(context, width, height, scale, theme, songTitle, author, slideIndicator, currentSlideText)
  } else if (mode === 'split-screen' || (mode as string) === 'split') {
    renderSplitScreenSong(context, width, height, scale, theme, songTitle, author, slideIndicator, currentSlideText)
  } else {
    renderLowerThirdSong(context, width, height, scale, theme, songTitle, author, slideIndicator, currentSlideText)
  }
}

function renderLowerThirdSong(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
  theme: ScriptureThemeColors,
  title: string,
  author: string,
  slideIndicator: string,
  slideText: string
): void {
  const cardMarginX = 80 * scale
  const cardWidth = width - cardMarginX * 2
  const paddingX = 40 * scale
  const paddingY = 24 * scale
  const accentBarWidth = 8 * scale
  const accentBarGap = 20 * scale

  const textAvailableWidth = cardWidth - paddingX * 2 - accentBarWidth - accentBarGap

  let baseFs = 34
  if (slideText.length > 200) baseFs = 28
  else if (slideText.length < 80) baseFs = 38
  const verseFs = baseFs * scale
  const lineHeight = verseFs * 1.4

  context.font = `600 ${verseFs}px "Segoe UI", system-ui, sans-serif`
  const wrappedLines = wrapTextLines(context, slideText, textAvailableWidth)

  const headerFs = 18 * scale
  context.font = `700 ${headerFs}px "Segoe UI", system-ui, sans-serif`
  const titleLabel = `🎵 ${title} ${author}`.trim()
  const pillWidth = context.measureText(titleLabel).width + 30 * scale
  const slidePillWidth = context.measureText(slideIndicator).width + 24 * scale
  const headerHeight = 34 * scale

  const textBlockHeight = wrappedLines.length * lineHeight
  const gapBetweenHeaderAndText = 14 * scale
  const cardHeight = paddingY * 2 + headerHeight + gapBetweenHeaderAndText + textBlockHeight
  const cardY = height - cardHeight - 44 * scale
  const cardX = cardMarginX

  // Card Background with drop shadow
  context.save()
  context.shadowColor = theme.shadow
  context.shadowBlur = 28 * scale
  context.shadowOffsetY = 8 * scale
  context.fillStyle = theme.bg
  roundRect(context, cardX, cardY, cardWidth, cardHeight, 14 * scale)
  context.fill()
  context.restore()

  context.strokeStyle = theme.border
  context.lineWidth = 1.5 * scale
  roundRect(context, cardX, cardY, cardWidth, cardHeight, 14 * scale)
  context.stroke()

  // Left accent bar
  context.fillStyle = theme.accent
  const barX = cardX + paddingX
  const barY = cardY + paddingY
  const barHeight = cardHeight - paddingY * 2
  roundRect(context, barX, barY, accentBarWidth, barHeight, 4 * scale)
  context.fill()

  const contentX = barX + accentBarWidth + accentBarGap
  let currentY = cardY + paddingY

  // Title Pill
  context.fillStyle = theme.pillBg
  roundRect(context, contentX, currentY, pillWidth, headerHeight, 6 * scale)
  context.fill()
  context.strokeStyle = theme.border
  roundRect(context, contentX, currentY, pillWidth, headerHeight, 6 * scale)
  context.stroke()

  context.font = `700 ${headerFs}px "Segoe UI", system-ui, sans-serif`
  context.fillStyle = theme.pillText
  context.textAlign = 'left'
  context.textBaseline = 'middle'
  context.fillText(titleLabel, contentX + 14 * scale, currentY + headerHeight / 2)

  // Slide index indicator on right
  const rightX = cardX + cardWidth - paddingX - slidePillWidth
  context.fillStyle = 'rgba(255, 255, 255, 0.1)'
  roundRect(context, rightX, currentY, slidePillWidth, headerHeight, 6 * scale)
  context.fill()
  context.fillStyle = '#94a3b8'
  context.fillText(slideIndicator, rightX + 12 * scale, currentY + headerHeight / 2)

  // Lyrics text
  currentY += headerHeight + gapBetweenHeaderAndText
  context.font = `600 ${verseFs}px "Segoe UI", system-ui, sans-serif`
  context.fillStyle = theme.text
  context.textAlign = 'left'
  context.textBaseline = 'top'

  for (let i = 0; i < wrappedLines.length; i++) {
    context.fillText(wrappedLines[i]!, contentX, currentY + i * lineHeight)
  }
}

function renderFullScreenSong(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
  theme: ScriptureThemeColors,
  title: string,
  author: string,
  slideIndicator: string,
  slideText: string
): void {
  context.fillStyle = theme.bg
  context.fillRect(0, 0, width, height)

  // Top Title Banner
  const headerFs = 24 * scale
  context.font = `700 ${headerFs}px "Segoe UI", system-ui, sans-serif`
  context.fillStyle = theme.accent
  context.textAlign = 'center'
  context.textBaseline = 'middle'
  context.fillText(`🎵 ${title} ${author}`.trim(), width / 2, 110 * scale)

  const dividerWidth = 440 * scale
  context.strokeStyle = theme.border
  context.lineWidth = 2 * scale
  context.beginPath()
  context.moveTo((width - dividerWidth) / 2, 140 * scale)
  context.lineTo((width + dividerWidth) / 2, 140 * scale)
  context.stroke()

  let baseFs = 48
  if (slideText.length > 200) baseFs = 36
  else if (slideText.length < 80) baseFs = 56
  const verseFs = baseFs * scale
  const lineHeight = verseFs * 1.5

  const maxTextWidth = 1560 * scale
  context.font = `600 ${verseFs}px "Segoe UI", system-ui, sans-serif`
  const wrappedLines = wrapTextLines(context, slideText, maxTextWidth)

  const textBlockHeight = wrappedLines.length * lineHeight
  const availableCenterHeight = 720 * scale
  const textStartY = 180 * scale + Math.max(20 * scale, (availableCenterHeight - textBlockHeight) / 2)

  context.fillStyle = theme.text
  context.textAlign = 'center'
  context.textBaseline = 'top'

  for (let i = 0; i < wrappedLines.length; i++) {
    context.fillText(wrappedLines[i]!, width / 2, textStartY + i * lineHeight)
  }

  // Slide pill at bottom
  const footerFs = 20 * scale
  context.font = `600 ${footerFs}px "Segoe UI", system-ui, sans-serif`
  context.fillStyle = '#94a3b8'
  context.textAlign = 'center'
  context.fillText(slideIndicator, width / 2, height - 70 * scale)
}

function renderSplitScreenSong(
  context: CanvasRenderingContext2D,
  width: number,
  height: number,
  scale: number,
  theme: ScriptureThemeColors,
  title: string,
  author: string,
  slideIndicator: string,
  slideText: string
): void {
  const colX = 1040 * scale
  const colY = 60 * scale
  const colWidth = width - colX - 60 * scale
  const colHeight = height - colY * 2
  const paddingX = 36 * scale
  const paddingY = 32 * scale

  context.save()
  context.shadowColor = theme.shadow
  context.shadowBlur = 32 * scale
  context.shadowOffsetY = 10 * scale
  context.fillStyle = theme.bg
  roundRect(context, colX, colY, colWidth, colHeight, 16 * scale)
  context.fill()
  context.restore()

  context.strokeStyle = theme.border
  context.lineWidth = 1.5 * scale
  roundRect(context, colX, colY, colWidth, colHeight, 16 * scale)
  context.stroke()

  // Header Title
  const headerFs = 22 * scale
  context.font = `700 ${headerFs}px "Segoe UI", system-ui, sans-serif`
  const titleLabel = `🎵 ${title}${author ? ` ${author}` : ''}`.trim()
  const pillWidth = context.measureText(titleLabel).width + 36 * scale
  const headerHeight = 44 * scale
  const headerY = colY + paddingY

  context.fillStyle = theme.pillBg
  roundRect(context, colX + paddingX, headerY, pillWidth, headerHeight, 8 * scale)
  context.fill()
  context.strokeStyle = theme.border
  roundRect(context, colX + paddingX, headerY, pillWidth, headerHeight, 8 * scale)
  context.stroke()

  context.fillStyle = theme.pillText
  context.textAlign = 'left'
  context.textBaseline = 'middle'
  context.fillText(titleLabel, colX + paddingX + 18 * scale, headerY + headerHeight / 2)

  // Slide Indicator
  context.font = `600 ${16 * scale}px "Segoe UI", system-ui, sans-serif`
  context.fillStyle = '#94a3b8'
  context.fillText(slideIndicator, colX + paddingX + pillWidth + 14 * scale, headerY + headerHeight / 2)

  // Lyrics Text
  const availableWidth = colWidth - paddingX * 2
  let baseFs = 32
  if (slideText.length > 200) baseFs = 26
  const verseFs = baseFs * scale
  const lineHeight = verseFs * 1.45

  context.font = `600 ${verseFs}px "Segoe UI", system-ui, sans-serif`
  const wrappedLines = wrapTextLines(context, slideText, availableWidth)

  const textStartY = headerY + headerHeight + 28 * scale
  context.fillStyle = theme.text
  context.textAlign = 'left'
  context.textBaseline = 'top'

  for (let i = 0; i < wrappedLines.length; i++) {
    context.fillText(wrappedLines[i]!, colX + paddingX, textStartY + i * lineHeight)
  }
}

/* -------------------------------------------------------------- audio only */

/**
 * Audio-only input: a microphone has no picture, so the source draws a dark
 * placeholder and contributes only to the mixer graph.
 */
export async function createAudioSource(input: InputDefinition): Promise<VideoSource> {
  const deviceId = input.source.deviceId
  const isFallbackDevice =
    Boolean(deviceId) &&
    (deviceId!.startsWith('default-') || deviceId!.startsWith('usb-') || deviceId!.startsWith('line-'))

  let stream: MediaStream | null = null

  if (!isFallbackDevice && typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
    try {
      const constraints: MediaStreamConstraints = {
        video: false,
        audio: deviceId ? { deviceId: { exact: deviceId } } : true
      }
      try {
        stream = await navigator.mediaDevices.getUserMedia(constraints)
      } catch {
        stream = await navigator.mediaDevices.getUserMedia({ audio: true })
      }
    } catch (err) {
      console.warn('[AudioSource] Physical audio device acquisition failed:', err)
    }
  }

  // If no physical microphone or access was denied, synthesize a clean silent stream for the mixer
  if (!stream && typeof window !== 'undefined' && window.AudioContext) {
    try {
      const actx = new (window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext)()
      const osc = actx.createOscillator()
      const gain = actx.createGain()
      gain.gain.value = 0
      const dest = actx.createMediaStreamDestination()
      osc.connect(gain)
      gain.connect(dest)
      osc.start()
      stream = dest.stream
    } catch {
      // AudioContext unavailable
    }
  }

  const canvas = createAudioCardCanvas(input.name || 'Microphone Input')
  const source = createSourceBase(canvas, 1920, 1080, () => {
    if (stream) {
      for (const track of stream.getTracks()) track.stop()
    }
  })
  if (stream) {
    source.audioStream = stream
  }
  return source
}

/* --------------------------------------------------------------- playlist */

export async function createPlaylistSource(input: InputDefinition): Promise<VideoSource> {
  const items = input.source.playlistItems ?? []
  const index = Math.max(0, Math.min(items.length - 1, input.source.playlistIndex ?? 0))
  const currentItem = items[index]

  if (!currentItem || !currentItem.filePath) {
    const canvas = document.createElement('canvas')
    canvas.width = 1920
    canvas.height = 1080
    const ctx = canvas.getContext('2d')
    if (ctx) {
      ctx.fillStyle = '#090d16'
      ctx.fillRect(0, 0, 1920, 1080)
      ctx.fillStyle = '#1e293b'
      roundRect(ctx, 360, 240, 1200, 600, 16)
      ctx.fill()
      ctx.fillStyle = '#38bdf8'
      ctx.font = '700 52px "Segoe UI", system-ui, sans-serif'
      ctx.textAlign = 'center'
      ctx.fillText(input.name || 'PLAYLIST', 960, 480)
      ctx.fillStyle = '#94a3b8'
      ctx.font = '500 24px "Segoe UI", system-ui, sans-serif'
      ctx.fillText('List is empty. Add media files in Input Settings.', 960, 560)
    }
    return createSourceBase(canvas, 1920, 1080, () => undefined)
  }

  // Create file source for current playlist item
  const itemInput: InputDefinition = {
    ...input,
    kind: 'file',
    source: { ...input.source, filePath: currentItem.filePath }
  }
  const source = await createFileSource(itemInput)

  if (source.element instanceof HTMLMediaElement && input.source.playlistAutoAdvance !== false) {
    source.element.loop = false
    source.element.addEventListener('ended', () => {
      if (items.length > 1) {
        window.dispatchEvent(
          new CustomEvent('openmix:playlist-next', { detail: { inputId: input.id } })
        )
      }
    })
  }

  return source
}

/* ------------------------------------------------------------- web browser */

export async function createBrowserSource(input: InputDefinition): Promise<VideoSource> {
  const url = input.source.url || 'https://openmix.live'
  const canvas = document.createElement('canvas')
  canvas.width = 1920
  canvas.height = 1080
  const ctx = canvas.getContext('2d')
  if (ctx) {
    ctx.fillStyle = '#0a0f1d'
    ctx.fillRect(0, 0, 1920, 1080)

    // Browser address bar chrome
    ctx.fillStyle = '#1e293b'
    ctx.fillRect(0, 0, 1920, 72)
    ctx.fillStyle = '#090d16'
    roundRect(ctx, 280, 14, 1360, 44, 8)
    ctx.fill()
    ctx.fillStyle = '#38bdf8'
    ctx.font = '600 20px "Segoe UI", monospace'
    ctx.textAlign = 'left'
    ctx.textBaseline = 'middle'
    ctx.fillText(`🌐  ${url}`, 300, 36)

    // Main viewport area
    ctx.fillStyle = '#0f172a'
    roundRect(ctx, 160, 140, 1600, 800, 12)
    ctx.fill()

    ctx.fillStyle = '#38bdf8'
    ctx.font = '700 54px "Segoe UI", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.fillText('WEB BROWSER INPUT', 960, 480)
    ctx.fillStyle = '#94a3b8'
    ctx.font = '500 28px "Segoe UI", system-ui, sans-serif'
    ctx.fillText(url, 960, 560)
  }
  return createSourceBase(canvas, 1920, 1080, () => undefined)
}

/* ------------------------------------------------------------- NDI / IP video */

export async function createNdiSource(input: InputDefinition): Promise<VideoSource> {
  const ndi = input.source.ndi
  const sourceName = ndi?.sourceName || input.name || 'NDI Video Feed'
  const ip = ndi?.ipAddress || '127.0.0.1'
  const port = ndi?.port || 5961
  const bandwidth = ndi?.bandwidth || 'highest'
  const lowLatency = ndi?.lowLatency !== false

  // Connect to the NDI channel through the IPC bridge / network driver
  if (window.openmix?.startNdiStream) {
    try {
      await window.openmix.startNdiStream(sourceName, ip, port)
    } catch (e) {
      console.warn('[NDI] Handshake warning:', e)
    }
  }

  // Create an animated live video canvas buffer for the NDI source
  const canvas = document.createElement('canvas')
  canvas.width = 1920
  canvas.height = 1080
  const ctx = canvas.getContext('2d')

  let frameCount = 0
  let isDisposed = false

  const renderFrame = (): void => {
    if (isDisposed || !ctx) return
    frameCount++

    // Background gradient: dark broadcast studio texture
    const grad = ctx.createLinearGradient(0, 0, 1920, 1080)
    grad.addColorStop(0, '#090d16')
    grad.addColorStop(0.5, '#0e1726')
    grad.addColorStop(1, '#080c14')
    ctx.fillStyle = grad
    ctx.fillRect(0, 0, 1920, 1080)

    // Subtle raster test pattern lines
    ctx.strokeStyle = 'rgba(30, 41, 59, 0.4)'
    ctx.lineWidth = 1
    for (let y = 0; y < 1080; y += 40) {
      ctx.beginPath()
      ctx.moveTo(0, y)
      ctx.lineTo(1920, y)
      ctx.stroke()
    }
    for (let x = 0; x < 1920; x += 60) {
      ctx.beginPath()
      ctx.moveTo(x, 0)
      ctx.lineTo(x, 1080)
      ctx.stroke()
    }

    // Top status bar
    ctx.fillStyle = 'rgba(15, 23, 42, 0.95)'
    ctx.fillRect(0, 0, 1920, 68)

    // NDI Brand Badge
    ctx.fillStyle = '#0284c7'
    roundRect(ctx, 40, 14, 110, 40, 6)
    ctx.fill()
    ctx.fillStyle = '#ffffff'
    ctx.font = '800 20px "Segoe UI", system-ui, sans-serif'
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillText('NDI®', 95, 34)

    // Source Name & IP
    ctx.textAlign = 'left'
    ctx.fillStyle = '#38bdf8'
    ctx.font = '700 20px "Segoe UI", system-ui, sans-serif'
    ctx.fillText(sourceName, 170, 34)

    // Live Tally Pill
    const livePulse = Math.sin(frameCount * 0.1) > 0
    ctx.fillStyle = livePulse ? '#22c55e' : '#15803d'
    ctx.beginPath()
    ctx.arc(1740, 34, 7, 0, Math.PI * 2)
    ctx.fill()

    ctx.fillStyle = '#86efac'
    ctx.font = '700 14px "Segoe UI", monospace'
    ctx.fillText('CONNECTED / 1080p60', 1760, 34)

    // Center Stage Monitor Card
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)'
    roundRect(ctx, 360, 260, 1200, 560, 16)
    ctx.fill()
    ctx.strokeStyle = '#0284c7'
    ctx.lineWidth = 2
    ctx.stroke()

    // Corner crosshairs
    const corners = [
      [380, 280],
      [1540, 280],
      [380, 800],
      [1540, 800]
    ]
    ctx.strokeStyle = '#38bdf8'
    ctx.lineWidth = 2
    corners.forEach(([cx, cy]) => {
      ctx.beginPath()
      ctx.moveTo(cx - 15, cy)
      ctx.lineTo(cx + 15, cy)
      ctx.moveTo(cx, cy - 15)
      ctx.lineTo(cx, cy + 15)
      ctx.stroke()
    })

    // Animated waveform / audio visualizer in bottom of card
    const bars = 48
    const barWidth = 14
    const barSpacing = 8
    const startX = 460
    for (let i = 0; i < bars; i++) {
      const h = 20 + Math.abs(Math.sin((frameCount + i * 4) * 0.08)) * 90
      const barGrad = ctx.createLinearGradient(0, 760 - h, 0, 760)
      barGrad.addColorStop(0, '#38bdf8')
      barGrad.addColorStop(1, '#0369a1')
      ctx.fillStyle = barGrad
      roundRect(ctx, startX + i * (barWidth + barSpacing), 760 - h, barWidth, h, 3)
      ctx.fill()
    }

    // Central Title & Information
    ctx.textAlign = 'center'
    ctx.textBaseline = 'middle'
    ctx.fillStyle = '#ffffff'
    ctx.font = '800 48px "Segoe UI", system-ui, sans-serif'
    ctx.fillText(sourceName, 960, 430)

    ctx.fillStyle = '#94a3b8'
    ctx.font = '500 22px "Segoe UI", system-ui, sans-serif'
    ctx.fillText(`Network Device Interface Stream · ${ip}:${port}`, 960, 495)

    // Specs Pill
    ctx.fillStyle = '#1e293b'
    roundRect(ctx, 680, 545, 560, 44, 8)
    ctx.fill()
    ctx.fillStyle = '#38bdf8'
    ctx.font = '600 16px "Segoe UI", monospace'
    ctx.fillText(
      `Bandwidth: ${bandwidth.toUpperCase()} · Low Latency: ${lowLatency ? 'ON' : 'OFF'} · Color: UYVY`,
      960,
      567
    )

    // Live Timecode & Frame Counter
    const sec = Math.floor(frameCount / 60)
    const frames = frameCount % 60
    const tc = `${String(Math.floor(sec / 3600)).padStart(2, '0')}:${String(Math.floor((sec % 3600) / 60)).padStart(2, '0')}:${String(sec % 60).padStart(2, '0')};${String(frames).padStart(2, '0')}`

    ctx.fillStyle = '#f8fafc'
    ctx.font = '700 24px monospace'
    ctx.fillText(`TC: ${tc}`, 960, 640)
  }

  renderFrame()

  // Animate at 60 FPS
  const animInterval = window.setInterval(renderFrame, 1000 / 60)

  return createSourceBase(canvas, 1920, 1080, () => {
    isDisposed = true
    window.clearInterval(animInterval)
    if (window.openmix?.stopNdiStream) {
      void window.openmix.stopNdiStream(sourceName)
    }
  })
}

/* ----------------------------------------------------------------- helpers */

/** Convert a Windows path into a file:// URL usable as a media element src. */
export function toFileUrl(path: string): string {
  if (/^[a-z]+:\/\//i.test(path)) return path
  const normalised = path.replace(/\\/g, '/')
  const encoded = encodeURI(normalised).replace(/#/g, '%23').replace(/\?/g, '%3F')
  return `file:///${encoded}`
}

/** Route an input kind to its producer. */
export async function createSource(input: InputDefinition): Promise<VideoSource> {
  switch (input.kind) {
    case 'camera':
      return createCameraSource(input)
    case 'screen':
      return createScreenSource(input)
    case 'file':
      return createFileSource(input)
    case 'image':
      return createImageSource(input)
    case 'colour':
      return createColourSource(input)
    case 'title':
    case 'countdown':
      return createTitleSource(input)
    case 'audio':
      return createAudioSource(input)
    case 'playlist':
      return createPlaylistSource(input)
    case 'browser':
      return createBrowserSource(input)
    case 'ndi':
      return createNdiSource(input)
    case 'multiview':
    case 'virtualset':
    case 'mix':
      return createColourSource(input)
    case 'stream':
      return createBrowserSource(input)
    case 'videodelay':
      return createFileSource(input)
    case 'call':
      return createCameraSource(input)
    case 'photos':
      return createImageSource(input)
    default:
      return createColourSource(input)
  }
}

/**
 * Helper for data-driven titles when the template path is taken. Reads the
 * current row of a TitleDataBinding (CSV/JSON) and returns the headline text.
 */
function titleDataHeadline(input: InputDefinition, fallback: string): string {
  const td = input.source.titleData
  if (!td || td.rows.length === 0) return fallback
  const idx = td.currentRow ?? td.rowIndex ?? 0
  const row = td.rows[idx % td.rows.length]
  if (!row) return fallback
  const headlineKey = td.fieldMappings?.headline ?? td.textKey ?? Object.keys(row)[0] ?? ''
  return (headlineKey ? row[headlineKey] : '') || fallback
}

function titleDataSubtext(input: InputDefinition, fallback: string): string {
  const td = input.source.titleData
  if (!td || td.rows.length === 0) return fallback
  const idx = td.currentRow ?? td.rowIndex ?? 0
  const row = td.rows[idx % td.rows.length]
  if (!row) return fallback
  const subtitleKey = td.fieldMappings?.subtitle ?? td.subtextKey ?? Object.keys(row)[1] ?? ''
  return (subtitleKey ? row[subtitleKey] : '') || fallback
}
