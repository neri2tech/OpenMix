import { useState, useEffect, useRef, useCallback } from 'react'
import type { ProjectState, TransitionKind, FullscreenDisplay, FullscreenSettings } from '@shared/types'
import { OVERLAY_CHANNELS } from '@shared/types'
import { formatChord } from '@engine/shortcuts'
import { formatTransitionLabel } from '@engine/transitions'
import { levelToMeter } from '@engine/audio'
import type { Action } from '../state/reducer'
import { useEngineMedia, type Engine } from '../state/useEngine'
import {
  IconPalette,
  IconVolumeMax,
  IconSettings,
  IconCut,
  IconCamera,
  IconLayers,
  IconMaximize,
  IconPlay,
  IconPause
} from './icons/UntitledIcons'
import { VMixScopeOverlay, type ScopeMode } from './VMixScopeOverlay'
import { PanelDivider } from './PanelDivider'
import { VMixStreamRecordDock } from './VMixStreamRecordDock'
import { notify } from './VMixNotificationToast'
import {
  getRecordStartedAt,
  getStreamStartedAt,
  formatDuration,
  formatSystemTime,
  subscribeBroadcastTime
} from '../state/broadcastTime'

/**
 * Hook to dynamically calculate monitor dimensions so the video screen
 * strictly preserves targetAspect (e.g. 16:9) without stretching or letterboxing,
 * ensuring the header and screen have identical width and completely fill the frame.
 */
function useSlotMonitorSize(targetAspect: number, headerHeight = 24) {
  const ref = useRef<HTMLDivElement | null>(null)
  const [size, setSize] = useState<{ width: number; height: number } | null>(null)

  useEffect(() => {
    const el = ref.current
    if (!el) return

    const compute = (): void => {
      const availW = el.clientWidth
      const availH = el.clientHeight
      if (availW <= 0 || availH <= 0) return

      // Space remaining for the 16:9 / targetAspect video screen
      const maxScreenH = Math.max(20, availH - headerHeight)
      const wFromH = maxScreenH * targetAspect

      if (wFromH <= availW) {
        // Height constraint: video height matches maxScreenH, width matches aspect ratio
        const screenW = Math.round(wFromH)
        const screenH = Math.round(maxScreenH)
        setSize({
          width: screenW,
          height: screenH + headerHeight
        })
      } else {
        // Width constraint: video width matches availW, height matches aspect ratio
        const screenW = Math.round(availW)
        const screenH = Math.round(availW / targetAspect)
        setSize({
          width: screenW,
          height: screenH + headerHeight
        })
      }
    }

    compute()
    const ro = new ResizeObserver(compute)
    ro.observe(el)
    window.addEventListener('resize', compute)
    return () => {
      ro.disconnect()
      window.removeEventListener('resize', compute)
    }
  }, [targetAspect, headerHeight])

  return [ref, size] as const
}

interface MonitorTransportProps {
  inputId?: string
  inputName: string
  inputPaused?: boolean
  engine: Engine
  dispatch: React.Dispatch<Action>
}

function formatMediaTime(value: number): string {
  if (!Number.isFinite(value) || value < 0) return '00:00'
  const seconds = Math.floor(value)
  const minutes = Math.floor(seconds / 60)
  return `${String(minutes).padStart(2, '0')}:${String(seconds % 60).padStart(2, '0')}`
}

export function MonitorTransport({
  inputId,
  inputName,
  inputPaused,
  engine,
  dispatch
}: MonitorTransportProps): React.JSX.Element {
  const [position, setPosition] = useState(0)
  const [duration, setDuration] = useState(0)
  const [isPaused, setIsPaused] = useState(true)
  const mediaRef = useRef<HTMLMediaElement | null>(null)
  // The media element only exists once the source has been acquired, so the
  // transport has to follow the media snapshot rather than the engine object.
  const { sources, sourcesRevision } = useEngineMedia(engine)

  useEffect(() => {
    const source = inputId ? sources.get(inputId) : undefined
    const element = source?.audioElement ?? (
      typeof HTMLMediaElement !== 'undefined' && source?.element instanceof HTMLMediaElement
        ? source.element
        : null
    )
    mediaRef.current = element
    if (!element) {
      setPosition(0)
      setDuration(0)
      setIsPaused(true)
      return
    }

    const sync = (): void => {
      setPosition(Number.isFinite(element.currentTime) ? element.currentTime : 0)
      setDuration(Number.isFinite(element.duration) ? element.duration : 0)
      setIsPaused(element.paused)
    }
    const events = ['loadedmetadata', 'durationchange', 'timeupdate', 'play', 'pause', 'ended']
    events.forEach((event) => element.addEventListener(event, sync))
    sync()
    const timer = window.setInterval(sync, 250)
    return () => {
      events.forEach((event) => element.removeEventListener(event, sync))
      window.clearInterval(timer)
      mediaRef.current = null
    }
  }, [sources, sourcesRevision, inputId])

  const media = mediaRef.current
  const seekable = Boolean(media && Number.isFinite(media.duration) && media.duration > 0)
  // Camera/live elements may be HTMLMediaElements too, but have no finite
  // duration. Keep their transport controls inert rather than trying to seek
  // or alter capture playback.
  const canTransport = seekable
  const displayedPaused = media ? isPaused : inputPaused !== false
  const seek = (delta: number): void => {
    const current = mediaRef.current
    if (!current || !Number.isFinite(current.duration) || current.duration <= 0) return
    try {
      current.currentTime = Math.max(0, Math.min(current.duration, current.currentTime + delta))
    } catch {
      // Live/camera elements can change seekability between the checks above.
    }
  }
  const togglePlayback = (): void => {
    const current = mediaRef.current
    if (!current) return
    if (current.paused) {
      void current.play().catch(() => undefined)
    } else {
      current.pause()
    }
    if (inputId && inputPaused !== undefined) {
      dispatch({ type: 'input/togglePause', inputId })
    }
  }
  const restart = (): void => {
    const current = mediaRef.current
    if (!current || !Number.isFinite(current.duration) || current.duration <= 0) return
    try {
      current.currentTime = 0
      void current.play().catch(() => undefined)
      if (inputId && inputPaused) dispatch({ type: 'input/togglePause', inputId })
    } catch {
      // See seek(): media can become non-seekable while a source is replaced.
    }
  }

  return (
    <div className="vmix-monitor-transport" aria-label={`${inputName} transport controls`}>
      <button type="button" className="vmix-monitor-transport__button" disabled={!seekable} onClick={() => seek(-10)} title="Seek back 10 seconds">−10</button>
      <button type="button" className="vmix-monitor-transport__button vmix-monitor-transport__play" disabled={!canTransport} onClick={togglePlayback} title={displayedPaused ? 'Play' : 'Pause'}>
        {displayedPaused ? <IconPlay size={10} /> : <IconPause size={10} />}
      </button>
      <button type="button" className="vmix-monitor-transport__button" disabled={!seekable} onClick={() => seek(10)} title="Seek forward 10 seconds">+10</button>
      <button type="button" className="vmix-monitor-transport__button" disabled={!seekable} onClick={restart} title="Restart media">↺</button>
      <input
        className="vmix-monitor-transport__range"
        type="range"
        min={0}
        max={duration || 1}
        step={0.1}
        value={Math.min(position, duration || 1)}
        disabled={!seekable}
        onChange={(event) => {
          const current = mediaRef.current
          if (!current || !seekable) return
          try { current.currentTime = Number(event.target.value) } catch { /* no-op for a source that stopped being seekable */ }
        }}
        aria-label={`${inputName} playback position`}
      />
      <span className="vmix-monitor-transport__time">{formatMediaTime(position)} / {formatMediaTime(duration)}</span>
    </div>
  )
}

/**
 * On-Screen Vertical Dual LED Audio Meter with authentic broadcast dB ticks:
 * 0, -6, -12, -24, -40, -60 dB. Overlays the left edge of the video monitor frame.
 */
export function VMixScreenAudioMeter({
  inputId,
  isProgram = false,
  state
}: {
  inputId?: string
  isProgram?: boolean
  state: ProjectState
}): React.JSX.Element {
  const [levels, setLevels] = useState<{ left: number; right: number }>({ left: 0, right: 0 })

  useEffect(() => {
    let raf = 0
    const sample = (): void => {
      let l = 0
      let r = 0
      if (isProgram) {
        const masterGetter = (
          window as unknown as { __openmixAudioMasterPeak?: () => number }
        ).__openmixAudioMasterPeak
        const probe = (
          window as unknown as { __openmixAudioPeaks?: () => Map<string, number> }
        ).__openmixAudioPeaks
        let peak = masterGetter ? masterGetter() : 0
        if (peak === 0 && probe) {
          const peaks = probe()
          peak = Math.max(0, ...peaks.values())
        }
        if (!state.audio.masterMuted && peak > 0.001) {
          const norm = levelToMeter(peak)
          l = norm
          r = Math.min(1, norm * 0.94)
        }
      } else if (inputId) {
        const probe = (
          window as unknown as { __openmixAudioPeaks?: () => Map<string, number> }
        ).__openmixAudioPeaks
        const ch = state.audio.channels.find((c) => c.inputId === inputId)
        if (probe && ch && !ch.muted) {
          const peak = probe().get(inputId) ?? 0
          if (peak > 0.001) {
            const norm = levelToMeter(peak)
            l = norm
            r = Math.min(1, norm * 0.94)
          }
        }
      }
      setLevels({ left: l, right: r })
      raf = requestAnimationFrame(sample)
    }
    raf = requestAnimationFrame(sample)
    return () => cancelAnimationFrame(raf)
  }, [inputId, isProgram, state.audio.masterMuted, state.audio.channels])

  return (
    <div className="vmix-screen-audio-meter" aria-label="Audio level meter">
      <div className="vmix-screen-meter-ticks">
        <span>0</span>
        <span>-6</span>
        <span>-12</span>
        <span>-24</span>
        <span>-40</span>
        <span>-60</span>
      </div>
      <div className="vmix-screen-meter-bars">
        <div className="vmix-screen-meter-track">
          <div
            className="vmix-screen-meter-fill"
            style={{ height: `${Math.round(levels.left * 100)}%` }}
          />
        </div>
        <div className="vmix-screen-meter-track">
          <div
            className="vmix-screen-meter-fill"
            style={{ height: `${Math.round(levels.right * 100)}%` }}
          />
        </div>
      </div>
    </div>
  )
}

interface FullscreenDisplayMenuProps {
  source: 'preview' | 'program'
  displays: FullscreenDisplay[]
  currentSettings?: FullscreenSettings
  onSelectDisplay: (displayId?: number | null) => void
  onStop: () => void
  onClose: () => void
}

function FullscreenDisplayMenu({
  source,
  displays,
  currentSettings,
  onSelectDisplay,
  onStop,
  onClose
}: FullscreenDisplayMenuProps): React.JSX.Element {
  return (
    <div
      className="vmix-fullscreen-popover"
      style={{
        position: 'absolute',
        right: 0,
        top: '100%',
        marginTop: 4,
        width: 290,
        zIndex: 500,
        background: 'var(--vmix-bg-panel, #111827)',
        border: '1px solid var(--vmix-border, #374151)',
        boxShadow: '0 12px 28px rgba(0,0,0,0.5)',
        borderRadius: 6,
        padding: 8,
        color: 'var(--vmix-text, #f3f4f6)',
        fontSize: 12
      }}
      onClick={(e) => e.stopPropagation()}
    >
      <div
        style={{
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
          paddingBottom: 6,
          borderBottom: '1px solid var(--vmix-border, #1f2937)',
          marginBottom: 6
        }}
      >
        <span style={{ fontWeight: 700, fontSize: 11, color: 'var(--om-primary, #0284c7)', letterSpacing: '0.05em' }}>
          PROJECT {source.toUpperCase()} OUTPUT
        </span>
        <button
          type="button"
          onClick={onClose}
          style={{
            background: 'transparent',
            border: 'none',
            color: 'var(--vmix-text-faint, #9ca3af)',
            cursor: 'pointer',
            fontSize: 14,
            lineHeight: 1
          }}
          title="Close"
        >
          ×
        </button>
      </div>

      <div style={{ fontSize: 11, color: 'var(--vmix-text-faint, #9ca3af)', marginBottom: 8, lineHeight: 1.3 }}>
        Select a display to project on (e.g. secondary monitor, TV, or projector):
      </div>

      <div style={{ display: 'flex', flexDirection: 'column', gap: 4, maxHeight: 200, overflowY: 'auto' }}>
        {displays.length > 0 ? (
          displays.map((d, i) => {
            const isPrimary = d.primary ?? (d as unknown as { isPrimary?: boolean }).isPrimary
            const isActiveHere =
              currentSettings?.enabled &&
              currentSettings.displayId === d.id &&
              currentSettings.source === source
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => onSelectDisplay(d.id)}
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '6px 8px',
                  borderRadius: 4,
                  background: isActiveHere ? 'var(--om-primary, #0284c7)' : 'var(--vmix-bg-btn, #1f2937)',
                  border: isActiveHere ? '1px solid var(--om-primary, #0284c7)' : '1px solid var(--vmix-border, #374151)',
                  color: isActiveHere ? '#ffffff' : 'var(--vmix-text, #ffffff)',
                  cursor: 'pointer',
                  textAlign: 'left'
                }}
              >
                <div>
                  <div style={{ fontWeight: 600, fontSize: 11, color: isActiveHere ? '#ffffff' : 'var(--vmix-text, #e2e8f0)' }}>
                    {d.name || `Display ${i + 1}`}
                  </div>
                  <div style={{ fontSize: 10, color: 'var(--vmix-text-faint, #94a3b8)' }}>
                    {d.bounds.width} × {d.bounds.height}
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'flex-end', gap: 2 }}>
                  {isPrimary ? (
                    <span
                      style={{
                        fontSize: 9,
                        background: 'var(--vmix-border, #475569)',
                        color: 'var(--vmix-text, #f1f5f9)',
                        padding: '1px 4px',
                        borderRadius: 2
                      }}
                    >
                      PRIMARY
                    </span>
                  ) : (
                    <span
                      style={{
                        fontSize: 9,
                        background: 'var(--om-primary, #0284c7)',
                        color: '#ffffff',
                        padding: '1px 4px',
                        borderRadius: 2,
                        fontWeight: 600
                      }}
                    >
                      EXTENDED
                    </span>
                  )}
                  {isActiveHere && (
                    <span style={{ fontSize: 9, color: '#22c55e', fontWeight: 700 }}>● ON AIR</span>
                  )}
                </div>
              </button>
            )
          })
        ) : (
          <button
            type="button"
            onClick={() => onSelectDisplay(null)}
            style={{
              padding: '6px 8px',
              borderRadius: 4,
              background: 'var(--vmix-bg-btn, #1f2937)',
              border: '1px solid var(--vmix-border, #374151)',
              color: 'var(--vmix-text, #ffffff)',
              cursor: 'pointer',
              textAlign: 'left',
              fontSize: 11
            }}
          >
            <div>Display 1 (Primary / Borderless Window)</div>
            <div style={{ fontSize: 10, color: 'var(--vmix-text-faint, #94a3b8)' }}>Press ESC to exit fullscreen</div>
          </button>
        )}
      </div>

      {currentSettings?.enabled && (
        <div style={{ marginTop: 8, paddingTop: 6, borderTop: '1px solid var(--vmix-border, #1f2937)' }}>
          <button
            type="button"
            onClick={onStop}
            style={{
              width: '100%',
              padding: '5px 0',
              background: '#dc2626',
              border: '1px solid #ef4444',
              borderRadius: 4,
              color: '#ffffff',
              fontSize: 11,
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Stop Fullscreen Output
          </button>
        </div>
      )}
    </div>
  )
}

export interface VMixMonitorsProps {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  engine: Engine
  onOpenInputSettings: (inputId: string) => void
  onOpenProductionClock?: () => void
  streamControls?: {
    start: (channelId?: number) => Promise<void>
    stop: (channelId?: number) => Promise<void>
    isStreaming: boolean
    activeChannels: number[]
  } | null
  recordControls?: {
    start: (overrideSettings?: Partial<import('@shared/types').RecordSettings>) => Promise<void>
    stop: () => Promise<void>
    isRecording: boolean
  } | null
  onOpenStreamingSettings?: () => void
  onOpenRecordingSettings?: () => void
  onToggleExternalOutput?: () => void
  isExternalActive?: boolean
  onOpenMultiview?: () => void
}

/**
 * OpenMix Dual Monitors & Center Transition Column with integrated Stream & Record dock.
 * Matches broadcast studio layout from the design contract:
 * - Left: Preview Monitor with Cyan banner, dB audio meter, telemetry bar.
 * - Center: Transition Column with royal blue Cut, transition grid, T-Bar, AUTO/TAKE.
 * - Right: Program Monitor with Red banner, LIVE elapsed timer, dB meter, telemetry bar.
 * - Far Right: Stream & Record dock with 3 large action buttons and output destinations.
 */
export function VMixMonitors({
  state,
  dispatch,
  engine,
  onOpenInputSettings,
  onOpenProductionClock,
  streamControls = null,
  recordControls = null,
  onOpenStreamingSettings = () => {},
  onOpenRecordingSettings = () => {},
  onToggleExternalOutput = () => {},
  isExternalActive = false,
  onOpenMultiview = () => {}
}: VMixMonitorsProps): React.JSX.Element {
  const monitorsWrapRef = useRef<HTMLDivElement | null>(null)
  const [monitorRatio, setMonitorRatio] = useState<number>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_panel_monitors_ratio')
      if (saved) {
        const val = parseFloat(saved)
        if (!isNaN(val) && val >= 0.2 && val <= 0.8) return val
      }
    }
    return 0.5
  })

  const outputAspect =
    state.output.width > 0 && state.output.height > 0
      ? state.output.width / state.output.height
      : 16 / 9

  // 54px accounts for the 28px top header and 26px bottom telemetry bar
  const [previewSlotRef, previewSize] = useSlotMonitorSize(outputAspect, 54)
  const [programSlotRef, programSize] = useSlotMonitorSize(outputAspect, 54)

  const [streamDockVisible, setStreamDockVisible] = useState<boolean>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_panel_stream_dock_visible')
      if (saved !== null) return saved === 'true'
    }
    return true
  })

  const [streamDockWidth, setStreamDockWidth] = useState<number>(() => {
    if (typeof localStorage !== 'undefined') {
      const saved = localStorage.getItem('openmix_panel_stream_dock_width')
      if (saved) {
        const val = parseInt(saved, 10)
        if (!isNaN(val) && val >= 180 && val <= 500) return val
      }
    }
    return 236
  })

  const previewScene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)
  const programScene = state.scenes.find((s) => s.id === state.switcher.programSceneId)

  // Determine active input on preview and program for the headers
  const previewInputId = previewScene?.layers[0]?.inputId
  const previewInput = state.inputs.find((i) => i.id === previewInputId)
  const previewInputIdx = state.inputs.findIndex((i) => i.id === previewInputId)

  const programInputId = programScene?.layers[0]?.inputId
  const programInput = state.inputs.find((i) => i.id === programInputId)
  const programInputIdx = state.inputs.findIndex((i) => i.id === programInputId)

  const [scopeMode, setScopeMode] = useState<ScopeMode>('none')
  const [scopeMenuOpen, setScopeMenuOpen] = useState(false)
  const scopeMenuRef = useRef<HTMLDivElement | null>(null)

  // Live broadcast elapsed timer
  const [broadcastTimer, setBroadcastTimer] = useState('00:00:00')
  const [isLiveActive, setIsLiveActive] = useState(false)

  useEffect(() => {
    const update = (): void => {
      const strStart = getStreamStartedAt()
      const recStart = getRecordStartedAt()
      const activeStart = strStart || recStart
      setIsLiveActive(Boolean(strStart || recStart))
      if (activeStart) {
        setBroadcastTimer(formatDuration((Date.now() - activeStart) / 1000))
      } else {
        setBroadcastTimer('00:00:00')
      }
    }
    update()
    const timer = setInterval(update, 500)
    const unsub = subscribeBroadcastTime(update)
    return () => {
      clearInterval(timer)
      unsub()
    }
  }, [])

  useEffect(() => {
    const handleDocClick = (e: MouseEvent): void => {
      if (scopeMenuRef.current && !scopeMenuRef.current.contains(e.target as Node)) {
        setScopeMenuOpen(false)
      }
    }
    document.addEventListener('click', handleDocClick)
    return () => document.removeEventListener('click', handleDocClick)
  }, [])

  const [fullscreenPopover, setFullscreenPopover] = useState<'preview' | 'program' | null>(null)
  const [displays, setDisplays] = useState<FullscreenDisplay[]>([])
  const previewFullMenuRef = useRef<HTMLDivElement | null>(null)
  const programFullMenuRef = useRef<HTMLDivElement | null>(null)

  const refreshDisplays = useCallback(async (): Promise<void> => {
    if (window.openmix?.fullscreenListDisplays) {
      try {
        const list = await window.openmix.fullscreenListDisplays()
        setDisplays(list || [])
      } catch (err) {
        console.warn('Failed to query fullscreen displays:', err)
      }
    }
  }, [])

  useEffect(() => {
    void refreshDisplays()
  }, [refreshDisplays])

  useEffect(() => {
    const handleDocClick = (e: MouseEvent): void => {
      if (
        previewFullMenuRef.current &&
        !previewFullMenuRef.current.contains(e.target as Node) &&
        programFullMenuRef.current &&
        !programFullMenuRef.current.contains(e.target as Node)
      ) {
        setFullscreenPopover(null)
      }
    }
    document.addEventListener('mousedown', handleDocClick)
    return () => document.removeEventListener('mousedown', handleDocClick)
  }, [])

  const handleSelectDisplay = useCallback(
    async (targetSource: 'preview' | 'program', displayId?: number | null): Promise<void> => {
      setFullscreenPopover(null)
      if (
        state.fullscreen?.enabled &&
        state.fullscreen.displayId === displayId &&
        state.fullscreen.source === targetSource
      ) {
        await window.openmix?.fullscreenClose?.()
        dispatch({ type: 'fullscreen/set', settings: { enabled: false } })
        notify({
          type: 'info',
          title: 'Fullscreen Closed',
          message: 'Closed fullscreen projection'
        })
      } else {
        const res = await window.openmix?.fullscreenOpen?.({
          displayId: displayId ?? null,
          source: targetSource
        })
        if (res?.ok) {
          dispatch({
            type: 'fullscreen/set',
            settings: {
              enabled: true,
              displayId: res.displayId,
              source: targetSource
            }
          })
          notify({
            type: 'success',
            title: 'Fullscreen Active',
            message: `Projecting ${targetSource.toUpperCase()} to Display ${res.displayId ?? 'Primary'}`
          })
        }
      }
    },
    [state.fullscreen, dispatch]
  )

  const handleStopFullscreen = useCallback(async (): Promise<void> => {
    setFullscreenPopover(null)
    await window.openmix?.fullscreenClose?.()
    dispatch({ type: 'fullscreen/set', settings: { enabled: false } })
    notify({
      type: 'info',
      title: 'Fullscreen Stopped',
      message: 'Fullscreen projection turned off'
    })
  }, [dispatch])

  const handleSnapshot = useCallback((canvas: HTMLCanvasElement | null, prefix: string): void => {
    if (!canvas) return
    try {
      const dataUrl = canvas.toDataURL('image/png')
      const a = document.createElement('a')
      a.href = dataUrl
      a.download = `${prefix.toLowerCase().replace(/\s+/g, '_')}_${Date.now()}.png`
      document.body.appendChild(a)
      a.click()
      document.body.removeChild(a)
      notify({
        type: 'success',
        title: 'Snapshot Saved',
        message: `Saved ${prefix} frame to downloads.`
      })
    } catch (err) {
      notify({
        type: 'error',
        title: 'Snapshot Failed',
        message: err instanceof Error ? err.message : String(err)
      })
    }
  }, [])

  const previewTitle = previewInput
    ? `${previewInputIdx + 1}  ${previewInput.name}`
    : previewScene?.name ?? 'Camera 1'

  const programTitle = programInput
    ? `${programInputIdx + 1}  ${programInput.name}`
    : programScene?.name ?? 'Live Output'

  return (
    <div className="vmix-monitors-wrap" ref={monitorsWrapRef}>
      {/* Left: Preview Monitor Slot (Resizable ratio) */}
      <div
        ref={previewSlotRef}
        className="vmix-monitor-slot vmix-monitor-slot--preview"
        style={{ flex: `${monitorRatio * 2} 1 0%` }}
      >
        <div
          className="vmix-monitor vmix-monitor--preview"
          style={previewSize ? { width: previewSize.width, height: previewSize.height } : undefined}
        >
          {/* Header with Cyan Preview Pill Banner */}
          <div className="vmix-monitor__header vmix-monitor__header--cyan">
            <div className="vmix-monitor__title-group">
              <span className="om-monitor-badge om-monitor-badge--preview">PREVIEW</span>
              <div className="vmix-monitor__title" title={previewTitle}>
                {previewTitle}
              </div>
            </div>
            <div className="vmix-monitor__header-icons" ref={scopeMenuRef} style={{ position: 'relative' }}>
              <button
                className={`vmix-icon-btn ${scopeMode !== 'none' || scopeMenuOpen ? 'is-active' : ''}`}
                title="Waveform & Vectorscope"
                onClick={(e) => {
                  e.stopPropagation()
                  setScopeMenuOpen((v) => !v)
                }}
              >
                <IconPalette size={13} />
              </button>
              {scopeMenuOpen && (
                <div className="vmix-dropdown-menu" style={{ right: 0, top: '100%', minWidth: 160 }}>
                  <button
                    onClick={() => {
                      setScopeMode('none')
                      setScopeMenuOpen(false)
                    }}
                  >
                    Off (Normal Video)
                  </button>
                  <button
                    onClick={() => {
                      setScopeMode('waveform-rgb')
                      setScopeMenuOpen(false)
                    }}
                  >
                    Waveform RGB
                  </button>
                  <button
                    onClick={() => {
                      setScopeMode('waveform-y')
                      setScopeMenuOpen(false)
                    }}
                  >
                    Waveform Y (Luma)
                  </button>
                  <button
                    onClick={() => {
                      setScopeMode('parade-rgb')
                      setScopeMenuOpen(false)
                    }}
                  >
                    Parade RGB
                  </button>
                  <button
                    onClick={() => {
                      setScopeMode('vectorscope')
                      setScopeMenuOpen(false)
                    }}
                  >
                    Vectorscope
                  </button>
                  <button
                    onClick={() => {
                      setScopeMenuOpen(false)
                      const colourInput = state.inputs.find((i) => i.kind === 'colour')
                      if (colourInput) {
                        dispatch({ type: 'layer/sendToPreview', inputId: colourInput.id })
                      }
                    }}
                  >
                    Color Bars Test
                  </button>
                </div>
              )}
              <button
                className="vmix-icon-btn"
                title="Audio solo monitor"
                onClick={() => {
                  if (previewInput) {
                    dispatch({ type: 'audio/toggleSolo', inputId: previewInput.id })
                  }
                }}
              >
                <IconVolumeMax size={13} />
              </button>
              <button
                className="vmix-icon-btn"
                title="Input settings"
                onClick={() => {
                  if (previewInputId) onOpenInputSettings(previewInputId)
                }}
              >
                <IconSettings size={13} />
              </button>
            </div>
          </div>

          {/* Screen Frame with Video Canvas */}
          <div className="vmix-monitor__screen">
            <div className="vmix-monitor__frame">
              <canvas className="vmix-monitor__canvas" ref={engine.attachPreviewCanvas} />
              {state.safeAreas && <SafeAreaGuides />}
              {scopeMode !== 'none' && (
                <VMixScopeOverlay
                  mode={scopeMode}
                  previewCanvas={engine.getPreviewCanvas()}
                  onClose={() => setScopeMode('none')}
                />
              )}
              {!previewScene && <div className="vmix-monitor__empty">No Preview Input</div>}
            </div>
          </div>

          {/* Preview Monitor Bottom Telemetry & Tools Bar */}
          <div className="vmix-monitor-bottom-bar">
            <div className="vmix-monitor-bottom-info">
              <span className="vmix-monitor-format-badge">
                {state.output.width}×{state.output.height} {state.output.fps} FPS
              </span>
            </div>
            <div className="vmix-monitor-bottom-tools">
              <button
                type="button"
                className="vmix-monitor-tool-btn"
                title="Snapshot (Save PNG frame)"
                onClick={() => handleSnapshot(engine.getPreviewCanvas(), 'Preview')}
              >
                <IconCamera size={12} />
                <span className="vmix-tool-label">Snap</span>
              </button>
              <button
                type="button"
                className="vmix-monitor-tool-btn"
                title="Multiview / PIP"
                onClick={onOpenMultiview}
              >
                <IconLayers size={12} />
                <span className="vmix-tool-label">PIP</span>
              </button>
              <div ref={previewFullMenuRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  className={`vmix-monitor-tool-btn ${state.fullscreen?.enabled && state.fullscreen.source === 'preview' ? 'active' : ''}`}
                  title="Project Preview to Screen / Monitor (Click to choose screen)"
                  onClick={() => {
                    void refreshDisplays()
                    setFullscreenPopover((prev) => (prev === 'preview' ? null : 'preview'))
                  }}
                >
                  <IconMaximize size={12} />
                  <span className="vmix-tool-label">Full ▾</span>
                </button>
                {fullscreenPopover === 'preview' && (
                  <FullscreenDisplayMenu
                    source="preview"
                    displays={displays}
                    currentSettings={state.fullscreen}
                    onSelectDisplay={(dId) => void handleSelectDisplay('preview', dId)}
                    onStop={() => void handleStopFullscreen()}
                    onClose={() => setFullscreenPopover(null)}
                  />
                )}
              </div>
            </div>
          </div>
          <MonitorTransport
            inputId={previewInputId}
            inputName={previewTitle}
            inputPaused={previewInput?.paused}
            engine={engine}
            dispatch={dispatch}
          />
        </div>
      </div>

      {/* Resizable Divider between Preview Monitor and Transition Column */}
      <PanelDivider
        direction="vertical"
        title="Drag left or right to resize Preview vs Program monitors (Double-click to reset 50/50)"
        onDelta={(dx) => {
          const w = monitorsWrapRef.current?.clientWidth || 1000
          setMonitorRatio((prev) => {
            const next = Math.min(0.8, Math.max(0.2, prev + dx / (w * 0.5)))
            try {
              localStorage.setItem('openmix_panel_monitors_ratio', next.toFixed(3))
            } catch {}
            return next
          })
        }}
        onReset={() => {
          setMonitorRatio(0.5)
          try {
            localStorage.removeItem('openmix_panel_monitors_ratio')
          } catch {}
        }}
      />

      {/* Center: Vertical Transition Column */}
      <VMixTransitionColumn
        state={state}
        dispatch={dispatch}
        previewInputId={previewInputId}
        onOpenProductionClock={onOpenProductionClock}
      />

      {/* Resizable Divider between Transition Column and Program Monitor */}
      <PanelDivider
        direction="vertical"
        title="Drag left or right to resize Preview vs Program monitors (Double-click to reset 50/50)"
        onDelta={(dx) => {
          const w = monitorsWrapRef.current?.clientWidth || 1000
          setMonitorRatio((prev) => {
            const next = Math.min(0.8, Math.max(0.2, prev + dx / (w * 0.5)))
            try {
              localStorage.setItem('openmix_panel_monitors_ratio', next.toFixed(3))
            } catch {}
            return next
          })
        }}
        onReset={() => {
          setMonitorRatio(0.5)
          try {
            localStorage.removeItem('openmix_panel_monitors_ratio')
          } catch {}
        }}
      />

      {/* Right: Program Monitor Slot (Resizable ratio) */}
      <div
        ref={programSlotRef}
        className="vmix-monitor-slot vmix-monitor-slot--program"
        style={{ flex: `${(1 - monitorRatio) * 2} 1 0%` }}
      >
        <div
          className={`vmix-monitor vmix-monitor--program ${state.switcher.ftb ? 'is-ftb' : ''}`}
          style={programSize ? { width: programSize.width, height: programSize.height } : undefined}
        >
          {/* Header with Red Program Banner, Live Pill, and Timer */}
          <div className="vmix-monitor__header vmix-monitor__header--red">
            <div className="vmix-monitor__title-group">
              <span className="om-monitor-badge om-monitor-badge--program">PROGRAM</span>
              {isLiveActive ? (
                <span className="om-header-live-badge">
                  <span className="om-live-dot" /> LIVE
                </span>
              ) : null}
              <span className="om-header-timer" title="Live Broadcast Timer">
                <span className={`om-header-timer-ball ${isLiveActive ? 'is-live' : ''}`} />
                {broadcastTimer}
              </span>
            </div>
            <div className="vmix-monitor__header-icons">
              <button
                className="vmix-icon-btn"
                title="Program Settings"
                onClick={() => {
                  if (programInputId) onOpenInputSettings(programInputId)
                }}
              >
                <IconSettings size={13} />
              </button>
            </div>
          </div>

          {/* Screen Frame with Video Canvas */}
          <div className="vmix-monitor__screen">
            <div className="vmix-monitor__frame">
              <canvas className="vmix-monitor__canvas" ref={engine.attachProgramCanvas} />
              {state.safeAreas && <SafeAreaGuides />}
              {state.switcher.ftb && <div className="vmix-monitor__empty is-ftb-banner">FTB (Fade To Black)</div>}
              {!programScene && !state.switcher.ftb && (
                <div className="vmix-monitor__empty">No Program Input</div>
              )}
            </div>
          </div>

          {/* Program Monitor Bottom Telemetry & Tools Bar */}
          <div className="vmix-monitor-bottom-bar">
            <div className="vmix-monitor-bottom-info">
              <span className="vmix-monitor-format-badge">
                {state.output.width}×{state.output.height} {state.output.fps} FPS
              </span>
              <span className="vmix-monitor-bottom-name" title={programTitle}>
                <span className="om-live-dot" /> LIVE OUTPUT
              </span>
            </div>
            <div className="vmix-monitor-bottom-tools">
              <button
                type="button"
                className="vmix-monitor-tool-btn"
                title="Snapshot (Save PNG frame)"
                onClick={() => handleSnapshot(engine.getProgramCanvas(), 'Program')}
              >
                <IconCamera size={12} />
                <span className="vmix-tool-label">Snap</span>
              </button>
              <button
                type="button"
                className="vmix-monitor-tool-btn"
                title="Multiview / PIP"
                onClick={onOpenMultiview}
              >
                <IconLayers size={12} />
                <span className="vmix-tool-label">PIP</span>
              </button>
              <div ref={programFullMenuRef} style={{ position: 'relative' }}>
                <button
                  type="button"
                  className={`vmix-monitor-tool-btn ${state.fullscreen?.enabled && state.fullscreen.source === 'program' ? 'active' : ''}`}
                  title="Project Program to Screen / Monitor (Click to choose screen)"
                  onClick={() => {
                    void refreshDisplays()
                    setFullscreenPopover((prev) => (prev === 'program' ? null : 'program'))
                  }}
                >
                  <IconMaximize size={12} />
                  <span className="vmix-tool-label">Full ▾</span>
                </button>
                {fullscreenPopover === 'program' && (
                  <FullscreenDisplayMenu
                    source="program"
                    displays={displays}
                    currentSettings={state.fullscreen}
                    onSelectDisplay={(dId) => void handleSelectDisplay('program', dId)}
                    onStop={() => void handleStopFullscreen()}
                    onClose={() => setFullscreenPopover(null)}
                  />
                )}
              </div>
            </div>
          </div>
          <MonitorTransport
            inputId={programInputId}
            inputName={programTitle}
            inputPaused={programInput?.paused}
            engine={engine}
            dispatch={dispatch}
          />
        </div>
      </div>

      {/* Resizable Divider between Program Monitor and Stream & Record Dock */}
      {streamDockVisible && (
        <PanelDivider
          direction="vertical"
          title="Drag left or right to resize Stream & Record Dock (Double-click to reset)"
          onDelta={(dx) => {
            setStreamDockWidth((prev) => {
              const next = Math.min(480, Math.max(180, prev - dx))
              try {
                localStorage.setItem('openmix_panel_stream_dock_width', String(Math.round(next)))
              } catch {}
              return next
            })
          }}
          onReset={() => {
            setStreamDockWidth(236)
            try {
              localStorage.removeItem('openmix_panel_stream_dock_width')
            } catch {}
          }}
        />
      )}

      {/* Far Right: Stream & Record Dock or Collapsed Restore Button */}
      {streamDockVisible ? (
        <VMixStreamRecordDock
          state={state}
          dispatch={dispatch}
          width={streamDockWidth}
          onClose={() => {
            setStreamDockVisible(false)
            try {
              localStorage.setItem('openmix_panel_stream_dock_visible', 'false')
            } catch {}
          }}
          streamControls={streamControls}
          recordControls={recordControls}
          onOpenStreamingSettings={onOpenStreamingSettings}
          onOpenRecordingSettings={onOpenRecordingSettings}
          onToggleExternalOutput={onToggleExternalOutput}
          isExternalActive={isExternalActive}
        />
      ) : (
        <button
          type="button"
          className="om-stream-dock-restore-btn"
          onClick={() => {
            setStreamDockVisible(true)
            try {
              localStorage.setItem('openmix_panel_stream_dock_visible', 'true')
            } catch {}
          }}
          title="Show Stream & Record Panel"
          aria-label="Show Stream & Record Panel"
        >
          <span className="om-restore-text">« Stream & Record</span>
        </button>
      )}
    </div>
  )
}

/** Center transition controls column: Quick Play, Cut, Transitions, FTB, Overlays, and Vertical T-Bar */
function VMixTransitionColumn({
  state,
  dispatch,
  previewInputId,
  onOpenProductionClock
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  previewInputId?: string
  onOpenProductionClock?: () => void
}): React.JSX.Element {
  const transition = state.switcher.transition
  const hasDistinctPreview = state.switcher.previewSceneId !== state.switcher.programSceneId
  const canSwitch = hasDistinctPreview || state.scenes.length > 1 || state.inputs.length > 1
  const tbarValue = transition ? transition.progress : 0

  const ensurePreviewCandidate = (): void => {
    if (state.switcher.previewSceneId === state.switcher.programSceneId) {
      if (state.inputs.length > 1) {
        const pgmScene = state.scenes.find((s) => s.id === state.switcher.programSceneId)
        const altInput = state.inputs.find((i) => i.id !== pgmScene?.layers[0]?.inputId)
        if (altInput) {
          dispatch({ type: 'layer/sendToPreview', inputId: altInput.id })
        }
      }
    }
  }

  const [openMenu, setOpenMenu] = useState<string | null>(null)
  const [slots, setSlots] = useState<Array<{ id: number; kind: TransitionKind; duration: number }>>(() => {
    try {
      const saved = localStorage.getItem('openmix_transition_slots_v1')
      if (saved) {
        const parsed = JSON.parse(saved)
        if (Array.isArray(parsed) && parsed.length === 4) return parsed
      }
    } catch {}
    return [
      { id: 1, kind: 'fade', duration: 500 },
      { id: 2, kind: 'merge', duration: 1000 },
      { id: 3, kind: 'wipe', duration: 500 },
      { id: 4, kind: 'cube', duration: 750 }
    ]
  })

  const updateSlot = (slotId: number, patch: Partial<{ kind: TransitionKind; duration: number }>): void => {
    setSlots((prev) => {
      const next = prev.map((s) => (s.id === slotId ? { ...s, ...patch } : s))
      try {
        localStorage.setItem('openmix_transition_slots_v1', JSON.stringify(next))
      } catch {}
      return next
    })
  }

  const allTransitions: TransitionKind[] = [
    'fade',
    'merge',
    'wipe',
    'slide',
    'zoom',
    'crosszoom',
    'fly',
    'flyrotate',
    'cube',
    'cubezoom',
    'verticalwipe',
    'verticalslide',
    'wiperiverse',
    'slidereverse'
  ]

  const durationOptions = [100, 250, 500, 750, 1000, 1500, 2000, 3000]

  useEffect(() => {
    const handleDocClick = (): void => setOpenMenu(null)
    document.addEventListener('click', handleDocClick)
    return () => document.removeEventListener('click', handleDocClick)
  }, [])

  const handleCut = (): void => {
    dispatch({ type: 'bus/cut' })
  }

  const handleAutoTransition = (kind: TransitionKind, durationMs = 500): void => {
    dispatch({ type: 'transition/setKind', kind })
    dispatch({ type: 'transition/setDuration', durationMs })
    dispatch({ type: 'bus/auto', now: performance.now() })
  }

  const handleAuto = (): void => {
    const primarySlot = slots[0] || { kind: 'fade' as TransitionKind, duration: 500 }
    const kind = state.switcher.transition?.kind || primarySlot.kind
    const duration = state.switcher.transition?.durationMs || primarySlot.duration
    handleAutoTransition(kind, duration)
  }

  const handleTBarChange = (e: React.ChangeEvent<HTMLInputElement>): void => {
    ensurePreviewCandidate()
    const val = Number(e.target.value) / 1000
    dispatch({
      type: 'bus/manual',
      progress: val,
      now: performance.now()
    })
  }

  const handleTBarMouseUp = (
    e: React.MouseEvent<HTMLInputElement> | React.TouchEvent<HTMLInputElement>
  ): void => {
    const val = Number(e.currentTarget.value) / 1000
    if (val >= 0.85) {
      dispatch({ type: 'bus/manual', progress: 1, now: performance.now() })
    } else if (val <= 0.15) {
      dispatch({ type: 'bus/manual', progress: 0, now: performance.now() })
    }
  }

  const handleTBarPointerDown = (e: React.PointerEvent<HTMLDivElement>): void => {
    if (state.locked || !canSwitch) return
    ensurePreviewCandidate()
    const target = e.currentTarget
    const rect = target.getBoundingClientRect()
    const updateFromPointer = (clientX: number): void => {
      const raw = (clientX - rect.left) / rect.width
      const clamped = Math.max(0, Math.min(1, raw))
      dispatch({ type: 'bus/manual', progress: clamped, now: performance.now() })
    }
    updateFromPointer(e.clientX)

    const onPointerMove = (ev: PointerEvent): void => {
      updateFromPointer(ev.clientX)
    }
    const onPointerUp = (ev: PointerEvent): void => {
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('pointerup', onPointerUp)
      const raw = (ev.clientX - rect.left) / rect.width
      const clamped = Math.max(0, Math.min(1, raw))
      if (clamped >= 0.85) {
        dispatch({ type: 'bus/manual', progress: 1, now: performance.now() })
      } else if (clamped <= 0.15) {
        dispatch({ type: 'bus/manual', progress: 0, now: performance.now() })
      }
    }
    window.addEventListener('pointermove', onPointerMove)
    window.addEventListener('pointerup', onPointerUp)
  }

  return (
    <div className="vmix-trans-col">
      <div className="vmix-trans-header">
        <span className="vmix-trans-header-title">Transition</span>
      </div>

      {/* Prominent Broadcast Cut Button (Vibrant Blue) */}
      <button
        className="vmix-trans-btn vmix-trans-btn--cut-prominent"
        onClick={handleCut}
        disabled={state.locked || !canSwitch}
        title={`Cut — Immediate switch to Program (${formatChord('enter')})`}
      >
        <IconCut size={13} style={{ marginRight: 6 }} /> Cut
      </button>

      {/* Transition Grid: Fade, Merge, Wipe, Stinger, FTB */}
      <div className="vmix-trans-grid">
        {slots.map((slot) => {
          const isMenuOpen = openMenu === `slot-${slot.id}`
          const isActive =
            state.switcher.transition !== null &&
            state.switcher.transition.kind === slot.kind

          return (
            <div key={slot.id} className="vmix-trans-btn-split" style={{ position: 'relative' }}>
              <button
                className={`vmix-trans-btn ${isActive ? 'is-active' : ''}`}
                onClick={() => handleAutoTransition(slot.kind, slot.duration)}
                disabled={state.locked || !canSwitch}
                title={`${formatTransitionLabel(slot.kind)} ${slot.duration}ms — Click to transition`}
              >
                {formatTransitionLabel(slot.kind)}
              </button>
              <button
                className={`vmix-trans-arrow ${isMenuOpen ? 'is-open' : ''}`}
                onClick={(e) => {
                  e.stopPropagation()
                  setOpenMenu(isMenuOpen ? null : `slot-${slot.id}`)
                }}
                title={`Configure Transition ${slot.id} Effect & Duration`}
                aria-label={`Choose transition effect for slot ${slot.id}`}
                aria-haspopup="menu"
                aria-expanded={isMenuOpen}
              >
                <span aria-hidden="true">⌄</span>
              </button>
              {isMenuOpen && (
                <div
                  className="vmix-dropdown-menu"
                  style={{
                    position: 'absolute',
                    right: '100%',
                    top: 0,
                    minWidth: 140,
                    maxHeight: 260,
                    overflowY: 'auto',
                    zIndex: 100
                  }}
                  onClick={(e) => e.stopPropagation()}
                >
                  <div
                    style={{
                      padding: '3px 8px',
                      fontSize: 9,
                      fontWeight: 700,
                      color: '#94a3b8',
                      borderBottom: '1px solid #334155'
                    }}
                  >
                    EFFECT:
                  </div>
                  {allTransitions.map((k) => (
                    <button
                      key={k}
                      className={slot.kind === k ? 'is-active' : ''}
                      onClick={() => {
                        updateSlot(slot.id, { kind: k })
                        setOpenMenu(null)
                      }}
                    >
                      {formatTransitionLabel(k)}
                    </button>
                  ))}
                  <div
                    style={{
                      padding: '3px 8px',
                      fontSize: 9,
                      fontWeight: 700,
                      color: '#94a3b8',
                      borderTop: '1px solid #334155',
                      borderBottom: '1px solid #334155',
                      marginTop: 2
                    }}
                  >
                    DURATION:
                  </div>
                  {durationOptions.map((ms) => (
                    <button
                      key={ms}
                      className={slot.duration === ms ? 'is-active' : ''}
                      onClick={() => {
                        updateSlot(slot.id, { duration: ms })
                        setOpenMenu(null)
                      }}
                    >
                      {ms}ms
                    </button>
                  ))}
                </div>
              )}
            </div>
          )
        })}

        <button
          className={`vmix-trans-btn vmix-trans-btn--ftb ${state.switcher.ftb ? 'is-active' : ''}`}
          onClick={() => dispatch({ type: 'bus/ftb' })}
          title={`FTB — Fade to black (${formatChord('f')})`}
        >
          FTB
        </button>
      </div>

      {/* Horizontal Broadcast T-Bar Crossfader with Duration Readout */}
      <div className="vmix-tbar-wrap" title="T-Bar Manual Crossfader (Drag left-to-right from Preview to Program)">
        <div className="vmix-tbar-header">
          <span className="vmix-tbar-tag vmix-tbar-tag--pvw">PVW</span>
          <span className="vmix-tbar-duration">
            {state.switcher.transition?.durationMs
              ? `${(state.switcher.transition.durationMs / 1000).toFixed(1)}s`
              : `${((slots[0]?.duration ?? 1000) / 1000).toFixed(1)}s`}
          </span>
          <span className="vmix-tbar-tag vmix-tbar-tag--pgm">PGM</span>
        </div>
        <div
          className={`vmix-tbar-track ${state.locked || !canSwitch ? 'is-disabled' : ''}`}
          onPointerDown={handleTBarPointerDown}
          onDoubleClick={() => dispatch({ type: 'bus/manual', progress: 0, now: performance.now() })}
        >
          {/* Recessed guide groove */}
          <div className="vmix-tbar-groove">
            <div className="vmix-tbar-fill" style={{ width: `${tbarValue * 100}%` }} />
          </div>

          {/* Physical broadcast "T" fader handle */}
          <div
            className="vmix-tbar-handle"
            style={{
              left: `calc(${tbarValue} * (100% - 22px))`
            }}
          >
            <div className="vmix-tbar-handle-bar">
              <span className="vmix-tbar-grip-line" />
              <span className="vmix-tbar-letter">T</span>
              <span className="vmix-tbar-grip-line" />
            </div>
            <div className="vmix-tbar-handle-stem">
              <span
                className="vmix-tbar-stem-led"
                style={{
                  background: tbarValue > 0.95 ? '#4ade80' : tbarValue < 0.05 ? '#fb923c' : '#38bdf8',
                  boxShadow: tbarValue > 0.95 ? '0 0 6px #4ade80' : tbarValue < 0.05 ? '0 0 6px #fb923c' : '0 0 6px #38bdf8'
                }}
              />
            </div>
          </div>

          {/* Accessible input for keyboard/screen-readers */}
          <input
            type="range"
            min={0}
            max={1000}
            value={Math.round(tbarValue * 1000)}
            disabled={state.locked || !canSwitch}
            onChange={handleTBarChange}
            onMouseUp={handleTBarMouseUp}
            onTouchEnd={handleTBarMouseUp}
            className="vmix-tbar-slider"
            aria-label="T-Bar Manual Crossfader"
          />
        </div>
      </div>

      {/* Keep the elapsed/production clock attached to the T-bar workflow. */}
      <ProductionClocks onOpenProductionClock={onOpenProductionClock} />

      {/* Dual Bottom Transition Actions: AUTO and TAKE */}
      <div className="vmix-trans-action-row">
        <button
          className="vmix-trans-action-btn vmix-trans-action-btn--auto"
          onClick={handleAuto}
          disabled={state.locked || !canSwitch}
          title={`Auto — Auto transition to Program (${formatChord('space')})`}
        >
          AUTO
        </button>
        <button
          className="vmix-trans-action-btn vmix-trans-action-btn--take"
          onClick={handleCut}
          disabled={state.locked || !canSwitch}
          title={`Take — Direct Cut to Program (${formatChord('enter')})`}
        >
          TAKE
        </button>
      </div>

      {/* Overlay Channels Control (vMix 1..10) */}
      <div className="vmix-trans-overlays-section" aria-label="Overlay Channels">
        <div className="vmix-trans-overlays-label">OVERLAY</div>
        <div className="vmix-trans-overlays-grid">
          {OVERLAY_CHANNELS.map((ch) => {
            const ovl = state.overlays.find((o) => o.channel === ch)
            const isOnAir = Boolean(ovl?.active)
            const isAssigned = Boolean(ovl?.inputId)
            const assignedInput = state.inputs.find((i) => i.id === ovl?.inputId)
            return (
              <button
                key={ch}
                type="button"
                className={`vmix-trans-ovl-btn ${isOnAir ? 'is-active' : isAssigned ? 'is-assigned' : ''}`}
                onClick={() => {
                  const fallbackInputId = previewInputId || state.inputs[0]?.id
                  dispatch({ type: 'overlay/toggleOnAir', channel: ch, fallbackInputId })
                }}
                title={
                  isOnAir
                    ? `Overlay ${ch} is ON AIR (${assignedInput?.name || 'Program'})\nClick to take OFF AIR`
                    : isAssigned
                    ? `Overlay ${ch} is assigned (${assignedInput?.name})\nClick to take ON AIR`
                    : `Overlay ${ch}: Take Preview on Program as Overlay ${ch}`
                }
              >
                {ch}
              </button>
            )
          })}
          <button
            type="button"
            className="vmix-trans-ovl-btn vmix-trans-ovl-btn--alloff"
            onClick={() => dispatch({ type: state.overlays.some((overlay) => overlay.active) ? 'overlay/allOff' : 'overlay/allOn' })}
            title={state.overlays.some((overlay) => overlay.active) ? 'Turn all assigned overlays off' : 'Turn all assigned overlays on'}
          >
            {state.overlays.some((overlay) => overlay.active) ? 'OFF' : 'ON'}
          </button>
        </div>
      </div>

      {/* Program Master Audio Playing Indicator */}
      <VMixMasterAudioIndicator state={state} />

    </div>
  )
}

/**
 * Real-time Master Audio Playing Indicator for the Center Transition Column.
 * Monitors whether audio is playing on the Program monitor output, animating
 * dual L/R VU meters without controls (monitoring only).
 */
export function VMixMasterAudioIndicator({ state }: { state: ProjectState }): React.JSX.Element {
  const [meter, setMeter] = useState<{ left: number; right: number; isPlaying: boolean }>({
    left: 0,
    right: 0,
    isPlaying: false
  })

  useEffect(() => {
    let raf = 0
    const sample = (): void => {
      const masterGetter = (
        window as unknown as { __openmixAudioMasterPeak?: () => number }
      ).__openmixAudioMasterPeak
      const probe = (
        window as unknown as { __openmixAudioPeaks?: () => Map<string, number> }
      ).__openmixAudioPeaks

      let masterPeak = masterGetter ? masterGetter() : 0
      if (masterPeak === 0 && probe) {
        const peaks = probe()
        masterPeak = Math.max(0, ...peaks.values())
      }
      const isMuted = state.audio.masterMuted
      const isPlaying = !isMuted && masterPeak > 0.002
      const norm = isMuted ? 0 : levelToMeter(masterPeak)
      setMeter({
        left: norm,
        right: Math.min(1, norm * 0.94),
        isPlaying
      })
      raf = requestAnimationFrame(sample)
    }
    raf = requestAnimationFrame(sample)
    return () => cancelAnimationFrame(raf)
  }, [state.audio.masterMuted])

  return (
    <div
      className={`vmix-trans-audio-meter ${meter.isPlaying ? 'is-playing' : ''} ${state.audio.masterMuted ? 'is-muted' : ''}`}
      title={
        state.audio.masterMuted
          ? 'Program Master Audio: Muted'
          : meter.isPlaying
            ? 'Program Master Audio: Playing (Live Monitoring)'
            : 'Program Master Audio: Silent'
      }
    >
      <div className="vmix-trans-audio-head">
        <span className="vmix-trans-audio-title">MASTER</span>
        <span
          className={`vmix-trans-audio-led ${state.audio.masterMuted ? 'is-muted' : meter.isPlaying ? 'is-live' : ''}`}
        >
          {state.audio.masterMuted ? 'MUTE' : meter.isPlaying ? 'AIR' : 'OFF'}
        </span>
      </div>

      <div className="vmix-trans-audio-bars">
        <div className="vmix-trans-audio-bar-row">
          <span className="vmix-trans-audio-ch">L</span>
          <div className="vmix-trans-audio-track">
            <div
              className="vmix-trans-audio-fill"
              style={{ width: `${Math.round(meter.left * 100)}%` }}
            />
          </div>
        </div>
        <div className="vmix-trans-audio-bar-row">
          <span className="vmix-trans-audio-ch">R</span>
          <div className="vmix-trans-audio-track">
            <div
              className="vmix-trans-audio-fill"
              style={{ width: `${Math.round(meter.right * 100)}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  )
}

/**
 * Mini Clean Timer Card with status ball indicator.
 * Displays live recording/streaming elapsed time and system time of day in a compact, sleek card.
 */
export function ProductionClocks({ onOpenProductionClock }: { onOpenProductionClock?: () => void } = {}): React.JSX.Element {
  const [timeStr, setTimeStr] = useState(() => formatSystemTime())
  const [recElapsed, setRecElapsed] = useState('00:00:00')
  const [isRecording, setIsRecording] = useState(false)
  const [isStreaming, setIsStreaming] = useState(false)

  useEffect(() => {
    const update = () => {
      setTimeStr(formatSystemTime())
      const recStart = getRecordStartedAt()
      const strStart = getStreamStartedAt()
      setIsRecording(Boolean(recStart))
      setIsStreaming(Boolean(strStart))

      if (recStart) {
        setRecElapsed(formatDuration((Date.now() - recStart) / 1000))
      } else if (strStart) {
        setRecElapsed(formatDuration((Date.now() - strStart) / 1000))
      } else {
        setRecElapsed('00:00:00')
      }
    }

    update()
    const timer = setInterval(update, 500)
    const unsub = subscribeBroadcastTime(update)

    return () => {
      clearInterval(timer)
      unsub()
    }
  }, [])

  const ballClass = isRecording
    ? 'vmix-timer-ball--recording'
    : isStreaming
    ? 'vmix-timer-ball--streaming'
    : 'vmix-timer-ball--idle'

  const tagLabel = isRecording ? 'REC' : isStreaming ? 'LIVE' : 'ELAPSED'

  return (
    <div
      className="vmix-timer-mini-card"
      title="Broadcast Timer & Production Clocks — Double-click to configure"
      onDoubleClick={onOpenProductionClock}
      role="timer"
      aria-label="Broadcast timer"
    >
      <div className="vmix-timer-mini-top">
        <div className="vmix-timer-ball-wrap">
          <span className={`vmix-timer-ball ${ballClass}`} />
        </div>
        <div className="vmix-timer-info">
          <span className="vmix-timer-tag">{tagLabel}</span>
          <span className="vmix-timer-digits">{recElapsed}</span>
        </div>
      </div>
      <div className="vmix-timer-mini-sub">
        <span className="vmix-timer-sub-tag">TIME</span>
        <span className="vmix-timer-sub-digits">{timeStr}</span>
      </div>
    </div>
  )
}

function SafeAreaGuides(): React.JSX.Element {
  return (
    <>
      <div className="safe-area-guide safe-area-guide--action" style={{ inset: '5%' }} title="Action Safe (90%)" />
      <div className="safe-area-guide safe-area-guide--title" style={{ inset: '10%', borderStyle: 'dotted' }} title="Title Safe (80%)" />
      <div className="safe-area-crosshair" />
    </>
  )
}
