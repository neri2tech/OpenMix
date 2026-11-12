import { useEffect, useRef } from 'react'
import { StoreProvider, useStore } from './state/store'
import { useEngine, useEngineMedia } from './state/useEngine'
import { AudioEngine } from './media/audioEngine'
import { Shell } from './components/Shell'
import { FullscreenOutputView } from './components/FullscreenOutputView'
import { notify } from './components/VMixNotificationToast'
import { initTheme } from './theme/themeManager'

/**
 * Application root.
 *
 * If opened in external screen / projector mode (fullscreen=1), renders
 * the dedicated FullscreenOutputView component.
 */
export default function App(): React.JSX.Element {
  useEffect(() => {
    initTheme()
  }, [])
  const isFullscreenWindow =
    typeof window !== 'undefined' &&
    new URLSearchParams(window.location.search).get('fullscreen') === '1'

  if (isFullscreenWindow) {
    return <FullscreenOutputView />
  }

  return (
    <StoreProvider>
      <Workspace />
    </StoreProvider>
  )
}

function Workspace(): React.JSX.Element {
  const { state, dispatch, ready } = useStore()
  const engine = useEngine(state)
  const audioRef = useRef<AudioEngine | null>(null)

  // Global stability error handling & relink listener
  useEffect(() => {
    const unsubIpc = window.openmix?.onError?.((err) => {
      notify({
        type: 'error',
        title: err.title || 'System Error',
        message: err.message || 'An error occurred in the background process.'
      })
    })

    const handleWindowError = (e: ErrorEvent): void => {
      console.error('[OpenMix Renderer Error]', e.error ?? e.message)
      notify({
        type: 'error',
        title: 'Application Error',
        message: e.message || 'An unexpected error occurred.'
      })
    }

    const handleRejection = (e: PromiseRejectionEvent): void => {
      console.error('[OpenMix Unhandled Rejection]', e.reason)
      const msg = e.reason instanceof Error ? e.reason.message : String(e.reason)
      notify({
        type: 'error',
        title: 'Operation Failed',
        message: msg || 'An asynchronous operation failed.'
      })
    }

    const handleRelink = (e: Event): void => {
      const custom = e as CustomEvent<{ inputId: string; filePath: string }>
      if (!custom.detail) return
      const { inputId, filePath } = custom.detail
      if (!inputId || !filePath) return
      const fileName = filePath.split(/[/\\]/).pop() || filePath
      const currentInput = state.inputs.find((i) => i.id === inputId)
      if (currentInput) {
        dispatch({
          type: 'input/patch',
          inputId,
          patch: {
            source: { ...currentInput.source, filePath },
            name: currentInput.name || fileName
          }
        })
      }
    }

    window.addEventListener('error', handleWindowError)
    window.addEventListener('unhandledrejection', handleRejection)
    window.addEventListener('openmix:relink-input', handleRelink)

    return () => {
      unsubIpc?.()
      window.removeEventListener('error', handleWindowError)
      window.removeEventListener('unhandledrejection', handleRejection)
      window.removeEventListener('openmix:relink-input', handleRelink)
    }
  }, [state.inputs, dispatch])

  // Crash recovery on startup
  useEffect(() => {
    if (!ready) return
    window.openmix?.checkCrashRecovery?.().then((info) => {
      if (info && info.hasCrash && info.project) {
        notify({
          type: 'warning',
          title: 'Crash Recovery',
          message: `OpenMix recovered after an unexpected shutdown (${info.autosaveTime ? new Date(info.autosaveTime).toLocaleTimeString() : 'previous session'}).`,
          actionLabel: 'Restore Session',
          onAction: () => {
            dispatch({ type: 'project/replace', project: info.project! })
            notify({
              type: 'success',
              title: 'Session Restored',
              message: 'Previous production session successfully restored.'
            })
          }
        })
      }
    }).catch(() => undefined)
  }, [ready, dispatch])

  // Periodic autosave every 60 seconds
  useEffect(() => {
    if (!ready) return
    const timer = setInterval(() => {
      void window.openmix?.autosaveProject?.(state)
    }, 60000)
    return () => clearInterval(timer)
  }, [ready, state])

  // Device change watchdog
  useEffect(() => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.addEventListener) return
    const onDeviceChange = (): void => {
      notify({
        type: 'info',
        title: 'Hardware Changed',
        message: 'Camera or audio hardware connection state changed.'
      })
      window.dispatchEvent(new CustomEvent('openmix:devices-changed'))
    }
    navigator.mediaDevices.addEventListener('devicechange', onDeviceChange)
    return () => {
      navigator.mediaDevices.removeEventListener('devicechange', onDeviceChange)
    }
  }, [])

  useEffect(() => {
    let audio: AudioEngine
    try {
      audio = new AudioEngine()
    } catch {
      // Audio is optional: a machine with no output device can still composite
      // and record video, so this must not be fatal.
      return
    }
    audioRef.current = audio

    const peaks = (): Map<string, number> => audio.peaks()
    const masterPeak = (): number => audio.masterPeak()
    const stream = (): MediaStream | null => audio.outputStream
    const target = window as unknown as {
      __openmixAudioPeaks?: () => Map<string, number>
      __openmixAudioMasterPeak?: () => number
      __openmixAudioStream?: () => MediaStream | null
      __openmixAudio?: AudioEngine
    }
    target.__openmixAudioPeaks = peaks
    target.__openmixAudioMasterPeak = masterPeak
    target.__openmixAudioStream = stream
    target.__openmixAudio = audio

    const unlock = (): void => {
      void audio.resume()
    }
    window.addEventListener('pointerdown', unlock, { passive: true })
    window.addEventListener('keydown', unlock, { passive: true })
    window.addEventListener('click', unlock, { passive: true })

    return () => {
      window.removeEventListener('pointerdown', unlock)
      window.removeEventListener('keydown', unlock)
      window.removeEventListener('click', unlock)
      delete target.__openmixAudioPeaks
      delete target.__openmixAudioMasterPeak
      delete target.__openmixAudioStream
      delete target.__openmixAudio
      void audio.dispose()
      audioRef.current = null
    }
  }, [])

  // Connect each open input's audio to the mixer graph, then keep faders
  // applied. Both run on the same revision so a fader change never re-creates a
  // connection (which would throw, since a source can only be connected once).
  const { sources, sourcesRevision } = useEngineMedia(engine)
  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    for (const [inputId, source] of sources) {
      audio.connectSource(inputId, source)
    }
    for (const inputId of [...sources.keys()]) {
      if (!state.inputs.some((input) => input.id === inputId)) audio.disconnect(inputId)
    }
    // Diagnostic seam: reports what the audio graph actually contains. Used by
    // tools/audio-diag.mjs; harmless in production.
    const target = window as unknown as { __openmixAudioDebug?: () => unknown }
    target.__openmixAudioDebug = () => ({
      sourceInputIds: [...sources.keys()],
      connectedInputIds: audio.connectedInputIds(),
      connectedCount: audio.connectedCount,
      hasAudioStream: [...sources.values()].filter(
        (source) => (source.audioStream?.getAudioTracks().length ?? 0) > 0
      ).length,
      hasAudioElement: [...sources.values()].filter((source) => source.audioElement).length
    })
  }, [sources, sourcesRevision, state.inputs])

  useEffect(() => {
    const audio = audioRef.current
    if (!audio) return
    audio.apply(state.audio)
  }, [state.audio, sourcesRevision])

  /**
   * Read-only snapshot of the project, for automation and diagnostics.
   *
   * The verification tools need to assert on switcher and scene state, and
   * inferring it from the DOM is both fragile and ambiguous. This exposes a copy
   * only — nothing can be mutated through it.
   */
  useEffect(() => {
    const target = window as unknown as {
      __openmixState?: () => unknown
      __openmixGetProgramCanvas?: (source?: string) => HTMLCanvasElement | null
    }
    target.__openmixState = () => ({
      switcher: {
        programSceneId: state.switcher.programSceneId,
        previewSceneId: state.switcher.previewSceneId,
        transition: state.switcher.transition
          ? { kind: state.switcher.transition.kind, progress: state.switcher.transition.progress }
          : null,
        ftb: state.switcher.ftb
      },
      scenes: state.scenes.map((scene) => ({
        id: scene.id,
        name: scene.name,
        layers: scene.layers.map((layer) => ({ inputId: layer.inputId, visible: layer.visible }))
      })),
      inputs: state.inputs.map((input) => ({ id: input.id, name: input.name, kind: input.kind })),
      overlays: state.overlays.map((o) => ({ channel: o.channel, inputId: o.inputId }))
    })

    target.__openmixGetProgramCanvas = (source?: string) => {
      if (source === 'preview') return engine.getPreviewCanvas()
      if (source === 'clean') return engine.getCleanCanvas() ?? engine.getProgramCanvas()
      return engine.getProgramCanvas()
    }

    return () => {
      delete target.__openmixState
      delete target.__openmixGetProgramCanvas
    }
  }, [state, engine])

  /**
   * Drive automatic transitions.
   *
   * `bus/tick` is the only thing that advances a running transition, and nothing
   * else dispatches it: without this, Fade / Wipe / Merge (any `bus/auto`) sit at
   * progress 0 forever — and because `cut()` and `beginTransition()` both refuse
   * while a transition is active, one stuck transition silently blocks every
   * later take, leaving the T-bar as the only way out.
   *
   * Imperative on purpose: it runs only while a transition is on air and stops
   * the moment it is not, so an idle app never re-renders. rAF is dependable here
   * because the main process disables occlusion/backgrounding throttling for its
   * own windows; if that ever regresses, a take would stall mid-transition.
   */
  const transition = state.switcher.transition
  const transitionRunning = transition !== null && !transition.manual
  useEffect(() => {
    if (!transitionRunning) return
    let raf = 0
    const step = (): void => {
      dispatch({ type: 'bus/tick', now: performance.now() })
      raf = requestAnimationFrame(step)
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [transitionRunning, dispatch])

  /**
   * Handle Overlay Auto-Off (vMix 29 "Show for Duration" specification).
   * Automatically turns off an overlay after its configured display duration.
   */
  useEffect(() => {
    const timers: NodeJS.Timeout[] = []
    for (const ovl of state.overlays) {
      if (ovl.active && ovl.autoOffSeconds && ovl.autoOffSeconds > 0) {
        const totalDurationMs = (ovl.durationMs ?? 500) + ovl.autoOffSeconds * 1000
        const timer = setTimeout(() => {
          dispatch({ type: 'overlay/setSettings', channel: ovl.channel, patch: { active: false } })
        }, totalDurationMs)
        timers.push(timer)
      }
    }
    return () => {
      for (const t of timers) clearTimeout(t)
    }
  }, [state.overlays, dispatch])

  /**
   * BroadcastChannel & WebRTC Transmitter for Fullscreen Output (External Monitor/Projector).
   * Delivers zero-latency, hardware-accelerated 60fps video directly to secondary displays.
   */
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null)
  const mvCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const activeTransmissionSource = useRef<string>('program')

  useEffect(() => {
    const channel = new BroadcastChannel('openmix-fullscreen-output')

    // Continuous renderer for MultiView or custom Input bus
    let rafId: number | null = null
    const renderLoop = (): void => {
      const src = activeTransmissionSource.current
      if (src === 'multiview' && mvCanvasRef.current) {
        const canvas = mvCanvasRef.current
        const ctx = canvas.getContext('2d')
        if (ctx) {
          ctx.fillStyle = '#0a0f1d'
          ctx.fillRect(0, 0, canvas.width, canvas.height)

          const pvwCanvas = engine.getPreviewCanvas()
          const pgmCanvas = engine.getProgramCanvas()

          // Draw Preview (Top-Left)
          const topW = 936
          const topH = 526
          if (pvwCanvas) {
            ctx.drawImage(pvwCanvas, 16, 20, topW, topH)
          } else {
            ctx.fillStyle = '#0f172a'
            ctx.fillRect(16, 20, topW, topH)
          }
          ctx.lineWidth = 4
          ctx.strokeStyle = '#22c55e'
          ctx.strokeRect(16, 20, topW, topH)
          ctx.fillStyle = '#22c55e'
          ctx.fillRect(16, 20, 110, 24)
          ctx.fillStyle = '#000000'
          ctx.font = 'bold 12px Inter, sans-serif'
          ctx.fillText('PREVIEW', 24, 37)

          // Draw Program (Top-Right)
          if (pgmCanvas) {
            ctx.drawImage(pgmCanvas, 968, 20, topW, topH)
          } else {
            ctx.fillStyle = '#0f172a'
            ctx.fillRect(968, 20, topW, topH)
          }
          ctx.strokeStyle = '#ef4444'
          ctx.strokeRect(968, 20, topW, topH)
          ctx.fillStyle = '#ef4444'
          ctx.fillRect(968, 20, 110, 24)
          ctx.fillStyle = '#ffffff'
          ctx.fillText('PROGRAM', 976, 37)

          // Draw Bottom Grid of Inputs (Up to 8)
          const bottomY = 566
          const botW = 222
          const botH = 125
          const botGap = 16
          const currentPgmScene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
          const currentPvwScene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)

          state.inputs.slice(0, 8).forEach((input, idx) => {
            const col = idx % 4
            const row = Math.floor(idx / 4)
            const x = 16 + col * (botW + botGap + 215)
            const y = bottomY + row * (botH + botGap + 110)

            const srcObj = engine.sources.get(input.id)
            if (srcObj?.element) {
              try {
                ctx.drawImage(srcObj.element as CanvasImageSource, x, y, botW * 2, botH * 2)
              } catch {
                ctx.fillStyle = '#1e293b'
                ctx.fillRect(x, y, botW * 2, botH * 2)
              }
            } else {
              ctx.fillStyle = '#1e293b'
              ctx.fillRect(x, y, botW * 2, botH * 2)
            }

            const inPgm = currentPgmScene?.layers.some((l) => l.inputId === input.id)
            const inPvw = currentPvwScene?.layers.some((l) => l.inputId === input.id)

            ctx.lineWidth = 3
            ctx.strokeStyle = inPgm ? '#ef4444' : inPvw ? '#22c55e' : '#334155'
            ctx.strokeRect(x, y, botW * 2, botH * 2)

            ctx.fillStyle = 'rgba(0, 0, 0, 0.75)'
            ctx.fillRect(x, y + botH * 2 - 24, botW * 2, 24)
            ctx.fillStyle = '#ffffff'
            ctx.font = 'bold 12px Inter, sans-serif'
            ctx.fillText(`${idx + 1}: ${input.name}`, x + 8, y + botH * 2 - 8)
          })
        }
      } else if (src.startsWith('input:') && mvCanvasRef.current) {
        const inputId = src.slice(6)
        const srcObj = engine.sources.get(inputId)
        if (srcObj?.element) {
          const ctx = mvCanvasRef.current.getContext('2d')
          if (ctx) {
            try {
              ctx.drawImage(srcObj.element as CanvasImageSource, 0, 0, mvCanvasRef.current.width, mvCanvasRef.current.height)
            } catch {
              // Ignore draw error
            }
          }
        }
      }
      rafId = requestAnimationFrame(renderLoop)
    }
    rafId = requestAnimationFrame(renderLoop)

    const getCanvasForSource = (source: string): HTMLCanvasElement | null => {
      if (source === 'preview') {
        return engine.getPreviewCanvas()
      }
      if (source === 'clean') {
        return engine.getCleanCanvas() ?? engine.getProgramCanvas()
      }
      if (source === 'multiview' || source.startsWith('input:')) {
        if (!mvCanvasRef.current && typeof document !== 'undefined') {
          const c = document.createElement('canvas')
          c.width = 1920
          c.height = 1080
          mvCanvasRef.current = c
        }
        return mvCanvasRef.current
      }
      return engine.getProgramCanvas()
    }

    const startTransmitting = async (source: string): Promise<void> => {
      activeTransmissionSource.current = source
      try {
        if (peerConnectionRef.current) {
          peerConnectionRef.current.close()
          peerConnectionRef.current = null
        }

        const canvas = getCanvasForSource(source)
        if (!canvas) {
          setTimeout(() => void startTransmitting(source), 250)
          return
        }

        const stream = canvas.captureStream(60)
        const pc = new RTCPeerConnection({ iceServers: [] })
        peerConnectionRef.current = pc

        stream.getVideoTracks().forEach((track) => pc.addTrack(track, stream))

        pc.onicecandidate = (event) => {
          if (event.candidate) {
            channel.postMessage({
              type: 'ice-candidate',
              // Send the serializable ICE init, not the browser RTC object.
              candidate: event.candidate.toJSON(),
              target: 'fullscreen'
            })
          }
        }

        const offer = await pc.createOffer({
          offerToReceiveVideo: false,
          offerToReceiveAudio: false
        })
        await pc.setLocalDescription(offer)

        channel.postMessage({
          type: 'offer',
          offer: pc.localDescription,
          source,
          width: canvas.width,
          height: canvas.height
        })
      } catch (err) {
        console.error('Fullscreen WebRTC offer error:', err)
      }
    }

    channel.onmessage = async (event) => {
      const data = event.data
      if (!data) return

      if (data.type === 'request-feed') {
        const src = data.source ?? state.fullscreen?.source ?? 'program'
        await startTransmitting(src)
      } else if (data.type === 'answer' && data.answer) {
        if (peerConnectionRef.current) {
          try {
            await peerConnectionRef.current.setRemoteDescription(new RTCSessionDescription(data.answer))
          } catch (err) {
            console.error('Fullscreen setRemoteDescription error:', err)
          }
        }
      } else if (data.type === 'ice-candidate' && data.target === 'main' && data.candidate) {
        if (peerConnectionRef.current) {
          try {
            await peerConnectionRef.current.addIceCandidate(new RTCIceCandidate(data.candidate))
          } catch {
            // Ignore candidate race
          }
        }
      }
    }

    return () => {
      if (rafId) cancelAnimationFrame(rafId)
      if (peerConnectionRef.current) {
        peerConnectionRef.current.close()
        peerConnectionRef.current = null
      }
      channel.close()
    }
  }, [engine, state.switcher, state.inputs, state.scenes, state.fullscreen?.source])

  // Sync source updates to active fullscreen window
  useEffect(() => {
    if (state.fullscreen?.source) {
      try {
        const channel = new BroadcastChannel('openmix-fullscreen-output')
        channel.postMessage({ type: 'set-source', source: state.fullscreen.source })
        channel.close()
      } catch {
        // Ignored
      }
    }
  }, [state.fullscreen?.source])

  if (!ready) {
    return (
      <div className="splash">
        <div className="splash__box">
          <h1>
            Open<span>Mix</span>
          </h1>
          <p>Loading project…</p>
        </div>
      </div>
    )
  }

  return <Shell state={state} engine={engine} dispatch={dispatch} />
}
