import { useState, useEffect, useRef, useCallback } from 'react'
import type { ProjectState, TransitionKind } from '@shared/types'
import { formatChord } from '@engine/shortcuts'
import { formatTransitionLabel } from '@engine/transitions'
import { levelToMeter } from '@engine/audio'
import type { Action } from '../state/reducer'
import type { Engine } from '../state/useEngine'
import {
  IconPalette,
  IconVolumeMax,
  IconSettings,
  IconCut,
  IconCamera,
  IconLayers,
  IconMaximize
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

/**
 * On-Screen Vertical Dual LED Audio Meter with authentic broadcast dB ticks:
 * 0, -6, -12, -24, -40, -60 dB. Overlays the left edge of the video monitor frame.
 */
function VMixScreenAudioMeter({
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

          {/* Screen Frame with Video Canvas + On-Screen LED Meter Overlay */}
          <div className="vmix-monitor__screen">
            <div className="vmix-monitor__frame">
              <canvas className="vmix-monitor__canvas" ref={engine.attachPreviewCanvas} />
              <VMixScreenAudioMeter inputId={previewInputId} state={state} />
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
              <span className="vmix-monitor-bottom-sep">|</span>
              <span className="vmix-monitor-bottom-name" title={previewTitle}>
                {previewTitle}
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
              <button
                type="button"
                className="vmix-monitor-tool-btn"
                title="Fullscreen Output"
                onClick={onToggleExternalOutput}
              >
                <IconMaximize size={12} />
                <span className="vmix-tool-label">Full</span>
              </button>
              <button
                type="button"
                className="vmix-monitor-tool-btn"
                title="Preview Input Settings"
                onClick={() => {
                  if (previewInputId) onOpenInputSettings(previewInputId)
                }}
              >
                <IconSettings size={12} />
              </button>
            </div>
          </div>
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
      <VMixTransitionColumn state={state} dispatch={dispatch} onOpenProductionClock={onOpenProductionClock} />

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
                🔴 {broadcastTimer}
              </span>
              <div className="vmix-monitor__title" title={programTitle}>
                {programTitle}
              </div>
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

          {/* Screen Frame with Video Canvas + Master Audio LED Meter Overlay */}
          <div className="vmix-monitor__screen">
            <div className="vmix-monitor__frame">
              <canvas className="vmix-monitor__canvas" ref={engine.attachProgramCanvas} />
              <VMixScreenAudioMeter isProgram state={state} />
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
              <span className="vmix-monitor-bottom-sep">|</span>
              <span className="vmix-monitor-bottom-name" title={programTitle}>
                🔴 Live Output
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
              <button
                type="button"
                className="vmix-monitor-tool-btn"
                title="Toggle Fullscreen Program"
                onClick={onToggleExternalOutput}
              >
                <IconMaximize size={12} />
                <span className="vmix-tool-label">Full</span>
              </button>
              <button
                type="button"
                className="vmix-monitor-tool-btn"
                title="Program Input Settings"
                onClick={() => {
                  if (programInputId) onOpenInputSettings(programInputId)
                }}
              >
                <IconSettings size={12} />
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Far Right: Stream & Record Dock */}
      <VMixStreamRecordDock
        state={state}
        dispatch={dispatch}
        streamControls={streamControls}
        recordControls={recordControls}
        onOpenStreamingSettings={onOpenStreamingSettings}
        onOpenRecordingSettings={onOpenRecordingSettings}
        onToggleExternalOutput={onToggleExternalOutput}
        isExternalActive={isExternalActive}
      />
    </div>
  )
}

/** Center transition controls column: Quick Play, Cut, Transitions, FTB, Overlays, and Vertical T-Bar */
function VMixTransitionColumn({
  state,
  dispatch,
  onOpenProductionClock
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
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
                className="vmix-trans-arrow"
                onClick={(e) => {
                  e.stopPropagation()
                  setOpenMenu(isMenuOpen ? null : `slot-${slot.id}`)
                }}
                title={`Configure Transition ${slot.id} Effect & Duration`}
              >
                ▾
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

      {/* Program Master Audio Playing Indicator */}
      <VMixMasterAudioIndicator state={state} />

      {/* Production Clocks (User Guide p. 21-22) */}
      <ProductionClocks onOpenProductionClock={onOpenProductionClock} />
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
 * Dual Production Clocks beneath T-Bar (vMix User Guide p. 21-22).
 * Clock 1: Recording or Streaming elapsed time.
 * Clock 2: System Time of Day.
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

  const clock1Tag = isRecording ? 'REC' : isStreaming ? 'STR' : 'REC'
  const clock1Class = isRecording
    ? 'vmix-prod-clock--recording'
    : isStreaming
      ? 'vmix-prod-clock--streaming'
      : 'vmix-prod-clock--idle'

  return (
    <div
      className="vmix-production-clocks"
      title="vMix Production Clocks (User Guide p. 21-22) — Double-click to configure"
      onDoubleClick={onOpenProductionClock}
      style={{ cursor: 'pointer' }}
    >
      <div className={`vmix-prod-clock ${clock1Class}`}>
        <span className="vmix-prod-clock__tag">{clock1Tag}</span>
        <span className="vmix-prod-clock__time">{recElapsed}</span>
      </div>
      <div className="vmix-prod-clock vmix-prod-clock--tod">
        <span className="vmix-prod-clock__tag">TIME</span>
        <span className="vmix-prod-clock__time">{timeStr}</span>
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
