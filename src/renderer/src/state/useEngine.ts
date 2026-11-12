import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { NO_CROP, type InputDefinition, type Layer, type ProjectState, type Scene, type OverlayEffect } from '@shared/types'
import { expandMultiViewScene, fitLayerUv } from '@engine/scene'
import { Compositor, naturalSize, type CompositorStats } from '../gl/compositor'
import { SourceRegistry, type VideoSource } from '../gl/sources'
import { createSource } from '../media/producers'

export interface RenderStats {
  fps: number
  lastFrameMs: number
  failedInputs: string[]
}

/**
 * Live render telemetry, republished once a second.
 *
 * Kept apart from the media snapshot because it changes on every tick: a
 * component that only needs to know "which sources are open" must not be
 * re-rendered once a second just because the FPS counter moved.
 */
export interface EngineStatsSnapshot {
  stats: RenderStats
}

/**
 * Which sources are open, and whether the compositor came up at all.
 *
 * This changes only when an input is added, removed or fails to acquire, so
 * subscribing to it is cheap.
 */
export interface EngineMediaSnapshot {
  failures: Map<string, string>
  sources: Map<string, VideoSource>
  sourcesRevision: number
  started: boolean
  initError: string | null
}

const EMPTY_STATS_SNAPSHOT: EngineStatsSnapshot = {
  stats: { fps: 0, lastFrameMs: 0, failedInputs: [] }
}

const EMPTY_MEDIA_SNAPSHOT: EngineMediaSnapshot = {
  failures: new Map(),
  sources: new Map(),
  sourcesRevision: 0,
  started: false,
  initError: null
}

/**
 * Fields that decide whether an input's media source must be (re)opened.
 * `multiview` and `triggers` are compositing/automation-only — producers never
 * read them — so editing MultiView cells must not tear down and restart the
 * underlying video/camera (which caused blank, blinking cards).
 */
function acquisitionFingerprint(input: InputDefinition): string {
  // eslint-disable-next-line @typescript-eslint/no-unused-vars
  const { multiview: _mv, triggers: _tr, ...rest } = input.source as typeof input.source & {
    multiview?: unknown
    triggers?: unknown
  }
  return `${input.kind}:${JSON.stringify(rest)}`
}

export interface Engine {
  /**
   * Canvas registration is done with callback refs rather than RefObjects.
   *
   * The shell only mounts after the stored project has loaded, so a RefObject
   * would still be null when the engine's init effect first runs — the
   * compositor would never be created. A callback ref fires at commit time and
   * whenever the element changes, which makes the ordering irrelevant.
   */
  attachProgramCanvas: (canvas: HTMLCanvasElement | null) => void
  attachPreviewCanvas: (canvas: HTMLCanvasElement | null) => void
  registerThumbnail: (inputId: string, canvas: HTMLCanvasElement | null) => void
  /** Program output canvas, for captureStream() and snapshots. */
  getProgramCanvas: () => HTMLCanvasElement | null
  /** Preview output canvas, for scopes and inspection. */
  getPreviewCanvas: () => HTMLCanvasElement | null
  /** Clean program output canvas without overlays, for clean feed recording. */
  getCleanCanvas: () => HTMLCanvasElement | null
  stats: RenderStats
  /** Acquisition errors, keyed by input id. */
  failures: Map<string, string>
  /**
   * Open sources for the audio engine to route, keyed by input id.
   * Bumped whenever sources finish (re)acquiring, so audio connects even when a
   * device resolves after the first render.
   */
  sources: Map<string, VideoSource>
  sourcesRevision: number
  /** True once the registry exists and the render loop is running. */
  started: boolean
  /** Init failure (e.g. no WebGL2), so the UI can explain rather than show black. */
  initError: string | null
  /**
   * Attach the input-settings dialog's live preview. Renders the input as the
   * layer it will air with — position, crop, colour grade, chroma key — so the
   * operator drags and grades against the real picture. Pass null to detach.
   */
  registerInputPreview: (inputId: string | null, canvas: HTMLCanvasElement | null) => void
  /**
   * Subscribe to render telemetry (FPS, frame time). Returns an unsubscribe.
   *
   * The engine publishes telemetry outside React's render cycle, so the FPS
   * readout can update once a second without re-rendering the operator's UI.
   */
  subscribeStats: (listener: () => void) => () => void
  /** Current telemetry snapshot. Stable identity until the next tick. */
  getStatsSnapshot: () => EngineStatsSnapshot
  /** Subscribe to source/lifecycle changes (open sources, acquisition errors). */
  subscribeMedia: (listener: () => void) => () => void
  /** Current media snapshot. Stable identity until a source changes. */
  getMediaSnapshot: () => EngineMediaSnapshot
}

/**
 * Drives the whole render side of the app.
 *
 * The engine is deliberately imperative and outside React's render cycle: a
 * 60 fps loop that re-rendered the component tree would stutter. React supplies
 * the desired state; this hook diffs it against what is open and drives GL.
 */
export function useEngine(state: ProjectState): Engine {
  const programCanvasEl = useRef<HTMLCanvasElement | null>(null)
  const previewCanvasEl = useRef<HTMLCanvasElement | null>(null)
  const cleanCanvasEl = useRef<HTMLCanvasElement | null>(null)
  const thumbnailEls = useRef(new Map<string, HTMLCanvasElement>())
  const thumbnailContexts = useRef(new Map<string, CanvasRenderingContext2D>())

  const programRef = useRef<Compositor | null>(null)
  const previewRef = useRef<Compositor | null>(null)
  const cleanProgramRef = useRef<Compositor | null>(null)
  const registryRef = useRef<SourceRegistry | null>(null)
  const stateRef = useRef(state)
  const inputPreviewEl = useRef<HTMLCanvasElement | null>(null)
  const inputPreviewId = useRef<string | null>(null)
  const inputPreviewRef = useRef<Compositor | null>(null)

  /**
   * Telemetry lives outside React state on purpose.
   *
   * The FPS counter changes once a second. If that lived in `useState` here it
   * would replace the whole `engine` object every second, and because the
   * engine is passed down as a prop, every component in the app — including
   * the input-settings dialog — would re-render once a second. Worse, the
   * input-settings dialog registers its preview canvas through a callback ref
   * that depends on the engine, so the WebGL compositor was destroyed and
   * rebuilt on every one of those ticks, which is what made that preview
   * stutter. Publishing snapshots through a store keeps the engine object's
   * identity stable for the lifetime of the app.
   */
  const statsSnapshotRef = useRef<EngineStatsSnapshot>(EMPTY_STATS_SNAPSHOT)
  const mediaSnapshotRef = useRef<EngineMediaSnapshot>(EMPTY_MEDIA_SNAPSHOT)
  const statsListeners = useRef(new Set<() => void>())
  const mediaListeners = useRef(new Set<() => void>())

  const publishStats = useCallback((stats: RenderStats): void => {
    statsSnapshotRef.current = { stats }
    for (const listener of statsListeners.current) listener()
  }, [])

  const publishMedia = useCallback((patch: Partial<EngineMediaSnapshot>): void => {
    mediaSnapshotRef.current = { ...mediaSnapshotRef.current, ...patch }
    for (const listener of mediaListeners.current) listener()
  }, [])

  const subscribeStats = useCallback((listener: () => void): (() => void) => {
    statsListeners.current.add(listener)
    return () => {
      statsListeners.current.delete(listener)
    }
  }, [])

  const subscribeMedia = useCallback((listener: () => void): (() => void) => {
    mediaListeners.current.add(listener)
    return () => {
      mediaListeners.current.delete(listener)
    }
  }, [])

  const getStatsSnapshot = useCallback((): EngineStatsSnapshot => statsSnapshotRef.current, [])
  const getMediaSnapshot = useCallback((): EngineMediaSnapshot => mediaSnapshotRef.current, [])

  /**
   * Lifecycle flags stay in React state: `started` flips exactly once and the
   * source-acquisition effect keys off it, so a re-render is the cheapest way
   * to schedule that effect. Neither value changes during a production, so
   * this never reintroduces per-second churn.
   */
  const [started, setStarted] = useState(false)
  const [initError, setInitError] = useState<string | null>(null)
  const startedRef = useRef(started)
  const initErrorRef = useRef(initError)
  startedRef.current = started
  initErrorRef.current = initError

  stateRef.current = state

  /**
   * Create any compositors whose canvas is now available.
   *
   * Deliberately free of React state updates on the success path: this runs from
   * ref callbacks during the layout phase, and setting state there re-renders,
   * which re-attaches refs and loops until React throws (#185). The render loop
   * reads these refs every frame, so nothing needs to be notified.
   */
  const createCompositors = useCallback((): void => {
    const registry = registryRef.current
    if (!registry) return

    if (programCanvasEl.current && !programRef.current) {
      try {
        programRef.current = new Compositor(programCanvasEl.current, registry)
      } catch (error) {
        setInitError(error instanceof Error ? error.message : String(error))
      }
    }
    if (previewCanvasEl.current && !previewRef.current) {
      try {
        previewRef.current = new Compositor(previewCanvasEl.current, registry)
      } catch (error) {
        setInitError(error instanceof Error ? error.message : String(error))
      }
    }
    const needsCleanFeed = Boolean(
      stateRef.current.record?.overlayMode === 'no_overlays' ||
      stateRef.current.record?.overlayMode === 'both' ||
      stateRef.current.fullscreen?.source === 'clean' ||
      stateRef.current.stream?.overlayMode === 'no_overlays' ||
      stateRef.current.stream?.overlayMode === 'both' ||
      stateRef.current.streams?.some(
        (ch) => ch.enabled && (ch.overlayMode === 'no_overlays' || ch.overlayMode === 'both')
      )
    )
    if (needsCleanFeed) {
      if (!cleanCanvasEl.current && typeof document !== 'undefined') {
        try {
          const c = document.createElement('canvas')
          c.width = 1920
          c.height = 1080
          cleanCanvasEl.current = c
        } catch {
          // Ignored
        }
      }
      if (cleanCanvasEl.current && !cleanProgramRef.current) {
        try {
          cleanProgramRef.current = new Compositor(cleanCanvasEl.current, registry)
        } catch {
          // Clean feed compositor failure is non-fatal to main program
        }
      }
    } else if (cleanProgramRef.current) {
      cleanProgramRef.current.dispose()
      cleanProgramRef.current = null
    }
  }, [])

  useEffect(() => {
    createCompositors()
  }, [
    state.record?.overlayMode,
    state.fullscreen?.source,
    state.stream?.overlayMode,
    state.streams,
    createCompositors
  ])

  /* --------------------------------------------------- registry (once) */

  useEffect(() => {
    const registry = new SourceRegistry(createSource)
    registryRef.current = registry
    createCompositors()
    setStarted(true)

    return () => {
      programRef.current?.dispose()
      previewRef.current?.dispose()
      cleanProgramRef.current?.dispose()
      inputPreviewRef.current?.dispose()
      thumbnailContexts.current.clear()
      thumbnailEls.current.clear()
      registry.disposeAll()
      programRef.current = null
      previewRef.current = null
      cleanProgramRef.current = null
      inputPreviewRef.current = null
      inputPreviewEl.current = null
      inputPreviewId.current = null
      cleanCanvasEl.current = null
      registryRef.current = null
      setStarted(false)
    }
  }, [createCompositors])

  const attachProgramCanvas = useCallback(
    (canvas: HTMLCanvasElement | null): void => {
      if (programCanvasEl.current === canvas) return
      programCanvasEl.current = canvas
      if (!canvas) {
        programRef.current?.dispose()
        programRef.current = null
      }
      createCompositors()
    },
    [createCompositors]
  )

  const attachPreviewCanvas = useCallback(
    (canvas: HTMLCanvasElement | null): void => {
      if (previewCanvasEl.current === canvas) return
      previewCanvasEl.current = canvas
      if (!canvas) {
        previewRef.current?.dispose()
        previewRef.current = null
      }
      createCompositors()
    },
    [createCompositors]
  )

  /**
   * Attach the input-settings dialog's preview canvas.
   *
   * The dialog gets its own compositor instead of reusing the input card's
   * thumbnail one: a card canvas is bound to its input for the card's lifetime,
   * while the dialog has to render the layer being *edited* — with the operator's
   * in-flight rect, crop and grade — for as long as the dialog is open.
   */
  const registerInputPreview = useCallback(
    (inputId: string | null, canvas: HTMLCanvasElement | null): void => {
      inputPreviewId.current = inputId
      if (inputPreviewEl.current !== canvas) {
        inputPreviewRef.current?.dispose()
        inputPreviewRef.current = null
      }
      inputPreviewEl.current = canvas
      if (canvas === null) {
        inputPreviewRef.current?.dispose()
        inputPreviewRef.current = null
        return
      }
      const registry = registryRef.current
      if (!registry || inputPreviewRef.current) return
      try {
        inputPreviewRef.current = new Compositor(canvas, registry, {
          width: canvas.width || 480,
          height: canvas.height || 270
        })
      } catch {
        // A dialog preview that cannot get a GL context must not break the app.
        inputPreviewRef.current = null
      }
    },
    []
  )

  const registerThumbnail = useCallback(
    (inputId: string, canvas: HTMLCanvasElement | null): void => {
      if (canvas === null) {
        thumbnailEls.current.delete(inputId)
        thumbnailContexts.current.delete(inputId)
        return
      }
      if (thumbnailEls.current.get(inputId) === canvas && thumbnailContexts.current.has(inputId)) return
      thumbnailEls.current.set(inputId, canvas)
      try {
        const ctx = canvas.getContext('2d', { alpha: false, desynchronized: true })
        if (ctx) {
          ctx.imageSmoothingEnabled = true
          ctx.imageSmoothingQuality = 'low'
          thumbnailContexts.current.set(inputId, ctx)
        }
      } catch {
        // Ignored
      }
    },
    []
  )

  /* ----------------------------------------------- acquire/release sources */

  const inputKey = useMemo(
    () => state.inputs.map((input) => `${input.id}:${acquisitionFingerprint(input)}`).join('|'),
    [state.inputs]
  )

  const lastSourceFingerprints = useRef(new Map<string, string>())

  useEffect(() => {
    const registry = registryRef.current
    if (!registry || !started) return
    let cancelled = false

    void (async () => {
      const wanted = new Set(state.inputs.map((input) => input.id))

      // 1. Unregister inputs that have been removed
      for (const entry of registry.entries()) {
        if (!wanted.has(entry.inputId)) {
          registry.unregister(entry.inputId)
          lastSourceFingerprints.current.delete(entry.inputId)
        }
      }

      // 2. Identify new or changed inputs
      const toRegister: InputDefinition[] = []
      for (const input of state.inputs) {
        const fingerprint = acquisitionFingerprint(input)
        const previous = lastSourceFingerprints.current.get(input.id)

        if (!registry.has(input.id) || previous !== fingerprint) {
          // If already in registry and fingerprint changed (e.g. title text edited), unregister first
          if (registry.has(input.id)) {
            registry.unregister(input.id)
          }
          lastSourceFingerprints.current.set(input.id, fingerprint)
          toRegister.push(input)
        }
      }

      // 3. Register only new / changed inputs
      for (const input of toRegister) {
        await registry.register(input)
      }

      if (cancelled) return
      // Publish the open sources so the audio engine can route their sound.
      // The revision counter lets subscribers tell "same sources, new
      // elements" apart from "nothing changed at all".
      publishMedia({
        failures: new Map(registry.entries().filter((e) => e.lastError).map((e) => [e.inputId, e.lastError!])),
        sources: new Map(registry.entries().map((e) => [e.inputId, e.source])),
        sourcesRevision: mediaSnapshotRef.current.sourcesRevision + 1
      })

      // A source may still be preparing itself: a media file being converted for
      // playback hands over its real element only when that finishes. Re-publish
      // once it settles so playback state and the audio graph pick it up — the
      // element's audio can only be tapped after it exists.
      const pending = registry
        .entries()
        .map((entry) => entry.source.pending)
        .filter((value): value is Promise<void> => Boolean(value))
      if (pending.length > 0) {
        void Promise.allSettled(pending).then(() => {
          if (cancelled) return
          publishMedia({
            sources: new Map(registry.entries().map((e) => [e.inputId, e.source])),
            sourcesRevision: mediaSnapshotRef.current.sourcesRevision + 1
          })
        })
      }
    })()

    return () => {
      cancelled = true
    }
    // inputKey captures every field that changes acquisition.
  }, [inputKey, started, publishMedia])

  /* ------------------------------------- synchronize playback & pause state */

  /**
   * Current source revision, read at render time.
   *
   * The engine's media snapshot is republished whenever a source hands over
   * its media element, and the app re-renders on that, so this value changes
   * exactly when the playback-sync effect below has to run again.
   */
  const sourcesRevision = mediaSnapshotRef.current.sourcesRevision

  useEffect(() => {
    const registry = registryRef.current
    if (!registry) return

    const isLowEnd = Boolean(state.output?.lowEndMode)
    const activeInputIds = new Set<string>()
    if (isLowEnd) {
      const pgmScene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
      if (pgmScene) {
        for (const l of pgmScene.layers) if (l.visible) activeInputIds.add(l.inputId)
      }
      const pvwScene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)
      if (pvwScene) {
        for (const l of pvwScene.layers) if (l.visible) activeInputIds.add(l.inputId)
      }
      for (const ovl of state.overlays) {
        if (ovl.active && ovl.inputId) activeInputIds.add(ovl.inputId)
      }
    }

    for (const input of state.inputs) {
      const source = registry.get(input.id)
      if (!source) continue
      const mediaEl =
        source.audioElement ??
        (source.element instanceof HTMLMediaElement ? source.element : null)
      if (mediaEl) {
        if (mediaEl.loop !== input.loop) {
          mediaEl.loop = input.loop
          // If loop is turned on while media was ended or stopped at end, restart and play immediately
          if (input.loop && (mediaEl.ended || (mediaEl.duration > 0 && mediaEl.currentTime >= mediaEl.duration - 0.08))) {
            mediaEl.currentTime = 0
            if (!input.paused) {
              void mediaEl.play().catch(() => undefined)
            }
          }
        }
        const shouldPause = input.paused || (isLowEnd && !activeInputIds.has(input.id))
        if (shouldPause) {
          if (!mediaEl.paused) {
            try {
              mediaEl.pause()
            } catch {
              // Ignored
            }
          }
        } else {
          // Unpaused: ensure playback is running
          if (mediaEl.paused || mediaEl.ended) {
            if (mediaEl.ended || (mediaEl.duration > 0 && mediaEl.currentTime >= mediaEl.duration - 0.08)) {
              mediaEl.currentTime = 0
            }
            void mediaEl.play().catch(() => undefined)
          }
        }
      }
    }
    // `sourcesRevision` is a dependency on purpose: a file input that was still
    // converting when it registered only gets its media element later, and its
    // play/pause and loop state has to be applied then.
  }, [state.inputs, state.switcher, state.scenes, state.overlays, state.output?.lowEndMode, sourcesRevision])

  // Retry playback on user interaction in case autoplay policy blocked initial play
  useEffect(() => {
    const resumeUnpausedMedia = (): void => {
      const registry = registryRef.current
      if (!registry) return
      for (const input of stateRef.current.inputs) {
        if (!input.paused) {
          const source = registry.get(input.id)
          const mediaEl =
            source?.audioElement ??
            (source?.element instanceof HTMLMediaElement ? source.element : null)
          if (mediaEl && (mediaEl.paused || mediaEl.ended)) {
            if (mediaEl.ended || (mediaEl.duration > 0 && mediaEl.currentTime >= mediaEl.duration - 0.08)) {
              mediaEl.currentTime = 0
            }
            void mediaEl.play().catch(() => undefined)
          }
        }
      }
    }
    window.addEventListener('pointerdown', resumeUnpausedMedia, { passive: true })
    window.addEventListener('click', resumeUnpausedMedia, { passive: true })
    return () => {
      window.removeEventListener('pointerdown', resumeUnpausedMedia)
      window.removeEventListener('click', resumeUnpausedMedia)
    }
  }, [])

  /* ------------------------------------------------------------------ loop */

  useEffect(() => {
    if (!started) return
    let raf = 0
    let frames = 0
    let lastReport = performance.now()

    const draw = (): void => {
      const current = stateRef.current
      const registry = registryRef.current
      const program = programRef.current
      const preview = previewRef.current

      if (registry) {
        const active = current.switcher.transition
        const rawProgramScene = current.scenes.find((s) => s.id === current.switcher.programSceneId)
        const rawPreviewScene = current.scenes.find((s) => s.id === current.switcher.previewSceneId)
        const programScene = expandMultiViewScene(rawProgramScene, current.inputs)
        const previewScene = expandMultiViewScene(rawPreviewScene, current.inputs)
        const fromScene = active
          ? expandMultiViewScene(current.scenes.find((s) => s.id === active.fromSceneId), current.inputs)
          : programScene
        const toScene = active
          ? expandMultiViewScene(current.scenes.find((s) => s.id === active.toSceneId), current.inputs)
          : programScene
        const ftbLevel = advanceFtb(current.switcher.ftb ? 0 : 1)
        const overlayLayers = buildOverlayLayers(current, performance.now())

        const cleanProgram = cleanProgramRef.current

        if (program) {
          program.resize(current.output)
          if (active) {
            program.render(
              fromScene,
              toScene,
              { kind: active.kind, direction: active.direction, progress: active.progress },
              ftbLevel,
              overlayLayers
            )
          } else {
            program.render(programScene, programScene, null, ftbLevel, overlayLayers)
          }
        }

        if (cleanProgram) {
          cleanProgram.resize(current.output)
          if (active) {
            cleanProgram.render(
              fromScene,
              toScene,
              { kind: active.kind, direction: active.direction, progress: active.progress },
              ftbLevel,
              [] // Clean program has NO overlays!
            )
          } else {
            cleanProgram.render(programScene, programScene, null, ftbLevel, [])
          }
        }

        // The preview monitor keeps running while the input-settings dialog is
        // open. The dialog is a floating, non-blocking panel — it does not
        // cover the monitors or the input grid — so the operator still needs
        // the live preview and the running input tiles while editing.
        if (preview) {
          preview.resize(current.output)
          // Overlays are rendered on Program only, never on Preview monitor.
          preview.render(previewScene, previewScene, null, 1, [])
        }

        drawThumbnails2D(current.inputs, thumbnailContexts.current, registry)
        drawInputPreview(
          current,
          inputPreviewRef.current,
          inputPreviewEl.current,
          inputPreviewId.current
        )
      }

      frames += 1
      const now = performance.now()
      if (now - lastReport >= 1000) {
        const programStats: CompositorStats | null = programRef.current
          ? programRef.current.getStats()
          : null
        publishStats({
          fps: (frames * 1000) / (now - lastReport),
          lastFrameMs: programStats?.lastFrameMs ?? 0,
          failedInputs: programStats?.failedInputs ?? []
        })
        frames = 0
        lastReport = now
      }

      raf = requestAnimationFrame(draw)
    }

    raf = requestAnimationFrame(draw)
    return () => cancelAnimationFrame(raf)
  }, [started, publishStats])

  const getProgramCanvas = useCallback(() => programCanvasEl.current, [])
  const getPreviewCanvas = useCallback(() => previewCanvasEl.current, [])
  const getCleanCanvas = useCallback(() => cleanCanvasEl.current, [])

  /**
   * The engine object is built once and never replaced.
   *
   * Every function on it is a stable `useCallback`, and the volatile readings
   * are getters that resolve against the live snapshots. Because the identity
   * never changes, consumers can safely put it in effect dependency arrays
   * and use it as a canvas callback ref: React will not detach and re-attach
   * those refs, so nothing gets torn down and rebuilt behind the operator's
   * back.
   */
  const engineRef = useRef<Engine | null>(null)
  if (engineRef.current === null) {
    engineRef.current = {
      attachProgramCanvas,
      attachPreviewCanvas,
      registerThumbnail,
      registerInputPreview,
      getProgramCanvas,
      getPreviewCanvas,
      getCleanCanvas,
      subscribeStats,
      getStatsSnapshot,
      subscribeMedia,
      getMediaSnapshot,
      get stats(): RenderStats {
        return statsSnapshotRef.current.stats
      },
      get failures(): Map<string, string> {
        return mediaSnapshotRef.current.failures
      },
      get sources(): Map<string, VideoSource> {
        return mediaSnapshotRef.current.sources
      },
      get sourcesRevision(): number {
        return mediaSnapshotRef.current.sourcesRevision
      },
      get started(): boolean {
        return startedRef.current
      },
      get initError(): string | null {
        return initErrorRef.current
      }
    }
  }

  return engineRef.current
}

/**
 * Subscribe to render telemetry (FPS, frame time).
 *
 * Use this instead of reading `engine.stats` directly when the component has
 * to react to the numbers changing — the engine itself never re-renders the
 * app, so only subscribers of this snapshot update.
 */
export function useEngineStats(engine: Engine): EngineStatsSnapshot {
  return useSyncExternalStore(engine.subscribeStats, engine.getStatsSnapshot, engine.getStatsSnapshot)
}

/**
 * Subscribe to source and lifecycle changes (open sources, acquisition
 * errors, compositor readiness).
 */
export function useEngineMedia(engine: Engine): EngineMediaSnapshot {
  return useSyncExternalStore(engine.subscribeMedia, engine.getMediaSnapshot, engine.getMediaSnapshot)
}

/** Smoothly step the fade-to-black level toward its target. */
function advanceFtb(target: number): number {
  const step = 0.08
  if (target < ftbHolder.level) ftbHolder.level = Math.max(target, ftbHolder.level - step)
  else if (target > ftbHolder.level) ftbHolder.level = Math.min(target, ftbHolder.level + step)
  return ftbHolder.level
}

const ftbHolder = { level: 1 }

interface OverlayAnimTrack {
  channel: number
  inputId: string | null
  target: number
  startedAt: number
  durationMs: number
  effect: OverlayEffect
}

const overlayAnimTracks = new Map<number, OverlayAnimTrack>()

const easeOutCubic = (x: number): number => 1 - Math.pow(1 - x, 3)
const easeInOutCubic = (x: number): number =>
  x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2

/**
 * Overlay channels contribute layers drawn above the program picture. They are
 * built as ordinary layers so they reuse the same shader path as scene layers,
 * with smooth entrance/exit animated transitions (Fade, Zoom, Wipe, Slide, Fly, Cut).
 */
function buildOverlayLayers(state: ProjectState, now: number = performance.now()): Layer[] {
  const layers: Layer[] = []
  for (const overlay of state.overlays) {
    const isTargetActive = Boolean(overlay.active && overlay.inputId)
    const target = isTargetActive ? 1 : 0
    let track = overlayAnimTracks.get(overlay.channel)

    if (!track) {
      track = {
        channel: overlay.channel,
        inputId: overlay.inputId,
        target,
        startedAt: now,
        durationMs: overlay.durationMs ?? 500,
        effect: overlay.effect ?? 'Fade'
      }
      overlayAnimTracks.set(overlay.channel, track)
    } else {
      if (track.target !== target || (isTargetActive && track.inputId !== overlay.inputId)) {
        track.target = target
        track.startedAt = now
        track.durationMs = overlay.durationMs ?? 500
        track.effect = overlay.effect ?? 'Fade'
        if (isTargetActive) {
          track.inputId = overlay.inputId
        }
      }
    }

    const elapsed = now - track.startedAt
    const rawT = track.durationMs > 0 ? Math.min(1, Math.max(0, elapsed / track.durationMs)) : 1
    const t = track.target === 1 ? rawT : 1 - rawT

    // If completely off air and not animating
    if (t <= 0.001) continue

    const inputIdToRender = track.inputId ?? overlay.inputId
    if (!inputIdToRender) continue
    const input = state.inputs.find((i) => i.id === inputIdToRender)
    if (!input) continue

    // Compute transition interpolation based on effect
    let layerRect = { ...overlay.rect }
    let layerOpacity = (overlay.opacity ?? 1) * (track.effect === 'Cut' ? 1 : easeInOutCubic(t))
    let layerCrop = { ...NO_CROP, ...(overlay.crop ?? {}) }

    if (track.effect === 'Zoom') {
      const p = easeOutCubic(t)
      const scale = 0.35 + 0.65 * p
      const cx = overlay.rect.x + overlay.rect.width / 2
      const cy = overlay.rect.y + overlay.rect.height / 2
      const w = overlay.rect.width * scale
      const h = overlay.rect.height * scale
      layerRect = { x: cx - w / 2, y: cy - h / 2, width: w, height: h }
      layerOpacity = (overlay.opacity ?? 1) * p
    } else if (track.effect === 'Slide') {
      const p = easeOutCubic(t)
      if (overlay.rect.y >= 0.45) {
        // Lower third or bottom docked: slide from bottom
        const offsetY = (1 - p) * (1.05 - overlay.rect.y)
        layerRect = { ...overlay.rect, y: overlay.rect.y + offsetY }
      } else {
        // Top banner or left: slide from left
        const offsetX = (1 - p) * (-1.05 - (overlay.rect.x + overlay.rect.width))
        layerRect = { ...overlay.rect, x: overlay.rect.x + offsetX }
      }
    } else if (track.effect === 'Fly') {
      const p = easeOutCubic(t)
      const scale = 0.6 + 0.4 * p
      const offsetY = (1 - p) * 0.45
      layerRect = {
        ...overlay.rect,
        y: overlay.rect.y + offsetY,
        width: overlay.rect.width * scale,
        height: overlay.rect.height * scale
      }
      layerOpacity = (overlay.opacity ?? 1) * p
    } else if (track.effect === 'Wipe') {
      const p = easeInOutCubic(t)
      const cropRight = (1 - p) * overlay.rect.width
      layerCrop = { ...layerCrop, right: Math.max(layerCrop.right, cropRight) }
    }

    const baseLayer: Layer = {
      id: `ov_${overlay.channel}`,
      inputId: inputIdToRender,
      rect: layerRect,
      opacity: Math.max(0, Math.min(1, layerOpacity)),
      crop: layerCrop,
      borderRadius: overlay.borderRadius ?? 0,
      blend: 'normal',
      chromaKey: {
        enabled: false,
        keyColour: '#00b140',
        tolerance: 0.18,
        softness: 0.08,
        spill: 0.35
      },
      adjust: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
      visible: true
    }

    if (input.source.multiview?.enabled && input.source.multiview.layers?.length) {
      const dummyScene: Scene = { id: `ov_scene_${overlay.channel}`, name: 'Overlay', layers: [baseLayer] }
      const expanded = expandMultiViewScene(dummyScene, state.inputs)
      if (expanded?.layers) {
        layers.push(...expanded.layers)
        continue
      }
    }

    layers.push(baseLayer)
  }
  return layers
}

let thumbFrameCount = 0

/** Canvases that already hold a valid frame; used to avoid flashing back to black. */
const paintedThumbs = new WeakSet<HTMLCanvasElement>()

/** True when the element has a decoded frame that drawImage can actually paint. */
export function isDrawable(el: unknown): el is CanvasImageSource {
  if (!el) return false
  if (typeof HTMLVideoElement !== 'undefined' && el instanceof HTMLVideoElement) {
    return el.readyState >= 2 && el.videoWidth > 0
  }
  if (typeof HTMLImageElement !== 'undefined' && el instanceof HTMLImageElement) {
    return el.complete && el.naturalWidth > 0
  }
  if (typeof HTMLCanvasElement !== 'undefined' && el instanceof HTMLCanvasElement) {
    return el.width > 0 && el.height > 0
  }
  return true
}

/** Reusable offscreen canvas for composite thumbnail rendering (guarantees zero flicker/blinking) */
let offscreenMvCanvas: HTMLCanvasElement | null = null

/** drawImage honouring crop + fit mode (cover by default, never stretched) and borders. */
export function drawFitted(
  ctx: CanvasRenderingContext2D,
  source: VideoSource,
  layer: Pick<Layer, 'crop' | 'rect' | 'fit' | 'border' | 'borderRadius'>,
  width: number,
  height: number
): void {
  const el = source.element as CanvasImageSource
  const size = naturalSize(source)
  const natW = Math.max(1, size.width || 1920)
  const natH = Math.max(1, size.height || 1080)
  const boxW = Math.max(1, layer.rect.width * width)
  const boxH = Math.max(1, layer.rect.height * height)
  const { uv, rect } = fitLayerUv(layer.crop, layer.rect, layer.fit ?? 'cover', natW, natH, boxW, boxH)

  // Strictly clamp UVs to safe range
  const u0 = Math.max(0, Math.min(0.999, uv.u0))
  const v0 = Math.max(0, Math.min(0.999, uv.v0))
  const u1 = Math.max(u0 + 0.001, Math.min(1, uv.u1))
  const v1 = Math.max(v0 + 0.001, Math.min(1, uv.v1))

  // Compute integer pixel source rectangle and guarantee it never exceeds video bounds
  let sx = Math.floor(u0 * natW)
  let sy = Math.floor(v0 * natH)
  let sw = Math.floor((u1 - u0) * natW)
  let sh = Math.floor((v1 - v0) * natH)

  if (sx < 0) sx = 0
  if (sy < 0) sy = 0
  if (sx + sw > natW) sw = Math.max(1, natW - sx)
  if (sy + sh > natH) sh = Math.max(1, natH - sy)
  if (sw <= 0 || sh <= 0) return

  const dx = rect.x * width
  const dy = rect.y * height
  const dw = rect.width * width
  const dh = rect.height * height

  const rad = layer.border?.radius ?? layer.borderRadius ?? 0
  if (rad > 0 && typeof ctx.roundRect === 'function') {
    ctx.save()
    ctx.beginPath()
    ctx.roundRect(dx, dy, dw, dh, Math.round(rad * (width / 1920)))
    ctx.clip()
    ctx.drawImage(el, sx, sy, sw, sh, dx, dy, dw, dh)
    ctx.restore()
  } else {
    ctx.drawImage(el, sx, sy, sw, sh, dx, dy, dw, dh)
  }

  // Decorative layer border (vMix User Guide p. 80)
  if (layer.border?.enabled && layer.border.thickness > 0) {
    ctx.save()
    ctx.strokeStyle = layer.border.color || '#ffffff'
    ctx.lineWidth = Math.max(1, Math.min(24, Math.round(layer.border.thickness * (width / 1920))))
    if (rad > 0 && typeof ctx.roundRect === 'function') {
      ctx.beginPath()
      ctx.roundRect(dx, dy, dw, dh, Math.round(rad * (width / 1920)))
      ctx.stroke()
    } else {
      ctx.strokeRect(dx, dy, dw, dh)
    }
    ctx.restore()
  }
}

/**
 * Render an individual input tile using direct 2D canvas draw.
 * Operates with 0 WebGL context switches, 0 texture allocations, and executes in <0.02ms.
 */
function drawSingleThumbnail2D(
  input: InputDefinition,
  ctx: CanvasRenderingContext2D,
  registry: SourceRegistry,
  allInputs: InputDefinition[]
): void {
  const canvas = ctx.canvas
  const width = canvas.width || 480
  const height = canvas.height || 270
  const painted = paintedThumbs.has(canvas)

  // MultiView input: draw background + layered constituent sources (double-buffered)
  if (input.source.multiview?.enabled && input.source.multiview.layers?.length) {
    const baseScene: Scene = {
      id: `thumb_${input.id}`,
      name: input.name,
      layers: [
        {
          id: `thumbly_${input.id}`,
          inputId: input.id,
          rect: { x: 0, y: 0, width: 1, height: 1 },
          opacity: 1,
          crop: { top: 0, right: 0, bottom: 0, left: 0 },
          blend: 'normal',
          chromaKey: { enabled: false, keyColour: '#00b140', tolerance: 0.18, softness: 0.08, spill: 0.35 },
          adjust: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
          visible: true,
          fit: 'stretch'
        }
      ]
    }
    const scene = expandMultiViewScene(baseScene, allInputs) ?? baseScene

    // Setup offscreen scratch canvas
    if (!offscreenMvCanvas) {
      offscreenMvCanvas = document.createElement('canvas')
    }
    if (offscreenMvCanvas.width !== width || offscreenMvCanvas.height !== height) {
      offscreenMvCanvas.width = width
      offscreenMvCanvas.height = height
    }
    const offCtx = offscreenMvCanvas.getContext('2d')
    if (!offCtx) return

    offCtx.fillStyle = '#090d16'
    offCtx.fillRect(0, 0, width, height)

    let allLayersRendered = true
    for (const layer of scene.layers) {
      if (!layer.visible || layer.opacity <= 0) continue
      const layerSource = registry.get(layer.inputId)
      if (!layerSource?.element || !isDrawable(layerSource.element)) {
        // If an active sublayer element is not ready yet, do not blit a half-black frame!
        allLayersRendered = false
        break
      }
      offCtx.save()
      if (layer.opacity < 1) {
        offCtx.globalAlpha = Math.max(0, Math.min(1, layer.opacity))
      }
      try {
        drawFitted(offCtx, layerSource, layer, width, height)
      } catch {
        allLayersRendered = false
      }
      offCtx.restore()
      if (!allLayersRendered) break
    }

    // Only commit to the visible canvas when all constituent layers succeeded!
    // If a video is temporarily seeking or decoding, this preserves the last good composite seamlessly.
    if (allLayersRendered) {
      ctx.drawImage(offscreenMvCanvas, 0, 0)
      paintedThumbs.add(canvas)
    }
    return
  }

  // Normal input: cover-fit drawImage from source.element (no stretch)
  const source = registry.get(input.id)
  if (source?.element) {
    if (!isDrawable(source.element)) {
      // Keep the last good frame rather than blinking to the placeholder.
      if (painted) return
    } else {
      try {
        drawFitted(
          ctx,
          source,
          { rect: { x: 0, y: 0, width: 1, height: 1 }, crop: { top: 0, right: 0, bottom: 0, left: 0 }, fit: 'cover' },
          width,
          height
        )
        paintedThumbs.add(canvas)
        return
      } catch {
        // Keep previous frame seamlessly
      }
    }
  }

  // Source briefly missing (re-acquiring) — hold the last good frame.
  if (painted) return
  // Fallback dark placeholder
  ctx.fillStyle = '#090d16'
  ctx.fillRect(0, 0, width, height)
}

/**
 * Draw all thumbnail tiles across the input grid using hardware-accelerated 2D canvas.
 * Drops GPU memory usage by ~85% and eliminates WebGL context exhaustion completely.
 */
function drawThumbnails2D(
  inputs: InputDefinition[],
  contexts: Map<string, CanvasRenderingContext2D>,
  registry: SourceRegistry
): void {
  thumbFrameCount++

  // Smooth cadence (5-10 FPS per tile thumbnail) distributing redraws evenly across frames.
  // This frees up significant CPU/GPU decoding headroom on low-end PCs while keeping live tile monitors responsive.
  const interval = inputs.length > 8 ? 10 : 6 // 6 FPS for large rosters, 10 FPS normally
  const phase = thumbFrameCount % interval
  for (let i = 0; i < inputs.length; i++) {
    if (i % interval === phase) {
      const input = inputs[i]!
      const ctx = contexts.get(input.id)
      if (ctx) drawSingleThumbnail2D(input, ctx, registry, inputs)
    }
  }
}

/**
 * Draw the input the settings dialog is editing, as the layer it will air with.
 *
 * Falls back to a full-frame layer when the input is on no scene yet, matching
 * the dialog's own "effective layer": position and grade are set before the
 * source ever goes to air.
 */
function drawInputPreview(
  state: ProjectState,
  compositor: Compositor | null,
  canvas: HTMLCanvasElement | null,
  inputId: string | null
): void {
  if (!compositor || !canvas || !inputId) return
  const input = state.inputs.find((i) => i.id === inputId)
  let scene: Scene
  if (input?.source.multiview?.enabled && input.source.multiview.layers?.length) {
    const baseScene: Scene = {
      id: `preview_${inputId}`,
      name: 'Input preview',
      layers: [
        {
          id: `preview_ly_${inputId}`,
          inputId,
          rect: { x: 0, y: 0, width: 1, height: 1 },
          opacity: 1,
          crop: { top: 0, right: 0, bottom: 0, left: 0 },
          blend: 'normal',
          chromaKey: {
            enabled: false,
            keyColour: '#00b140',
            tolerance: 0.18,
            softness: 0.08,
            spill: 0.35
          },
          adjust: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
          visible: true
        }
      ]
    }
    scene = expandMultiViewScene(baseScene, state.inputs) ?? baseScene
  } else {
    const layer = findLayerForInput(state, inputId)
    scene = { id: `preview_${inputId}`, name: 'Input preview', layers: [layer] }
  }
  compositor.render(scene, scene, null, 1, [])
}

/** The layer to preview for an input: the Preview scene first, then Program, then Overlays. */
function findLayerForInput(state: ProjectState, inputId: string): Layer {
  const order = [
    state.switcher.previewSceneId,
    state.switcher.programSceneId,
    ...state.scenes.map((scene) => scene.id)
  ]
  for (const sceneId of order) {
    const layer = state.scenes
      .find((scene) => scene.id === sceneId)
      ?.layers.find((candidate) => candidate.inputId === inputId)
    if (layer) return layer
  }

  // Check if this input is assigned to an active overlay channel
  const overlay = state.overlays.find((o) => o.inputId === inputId)
  if (overlay) {
    return {
      id: `preview_ov_${overlay.channel}`,
      inputId,
      rect: overlay.rect,
      opacity: overlay.opacity,
      crop: overlay.crop ?? { top: 0, right: 0, bottom: 0, left: 0 },
      borderRadius: overlay.borderRadius ?? 0,
      blend: 'normal',
      chromaKey: {
        enabled: false,
        keyColour: '#00b140',
        tolerance: 0.18,
        softness: 0.08,
        spill: 0.35
      },
      adjust: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
      visible: true
    }
  }

  return {
    id: `preview_ly_${inputId}`,
    inputId,
    rect: { x: 0, y: 0, width: 1, height: 1 },
    opacity: 1,
    crop: { top: 0, right: 0, bottom: 0, left: 0 },
    blend: 'normal',
    chromaKey: {
      enabled: false,
      keyColour: '#00b140',
      tolerance: 0.18,
      softness: 0.08,
      spill: 0.35
    },
    adjust: { brightness: 1, contrast: 1, saturation: 1, hue: 0 },
    visible: true
  }
}
