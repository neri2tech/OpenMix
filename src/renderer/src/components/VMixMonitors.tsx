import { useState, useEffect, useRef } from 'react'
import type { ProjectState, TransitionKind } from '@shared/types'
import { OVERLAY_CHANNELS } from '@shared/types'
import { formatChord } from '@engine/shortcuts'
import { formatTransitionLabel } from '@engine/transitions'
import { levelToMeter } from '@engine/audio'
import type { Action } from '../state/reducer'
import type { Engine } from '../state/useEngine'
import {
  IconPalette,
  IconVolumeMax,
  IconSettings,
  IconPlay,
  IconCut
} from './icons/UntitledIcons'
import { VMixScopeOverlay, type ScopeMode } from './VMixScopeOverlay'
import { PanelDivider } from './PanelDivider'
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
 * vMix Dual Monitors & Center Transition Column.
 *
 * Left: Preview Monitor (Orange header banner).
 * Center: Transition Column (Quick Play, Cut, Transitions, FTB, Overlays 1-4, Vertical T-Bar).
 * Right: Program Monitor (Green header banner).
 */
export function VMixMonitors({
  state,
  dispatch,
  engine,
  onOpenInputSettings,
  onOpenProductionClock
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  engine: Engine
  onOpenInputSettings: (inputId: string) => void
  onOpenProductionClock?: () => void
}): React.JSX.Element {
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

  const [previewSlotRef, previewSize] = useSlotMonitorSize(outputAspect, 24)
  const [programSlotRef, programSize] = useSlotMonitorSize(outputAspect, 24)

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

  useEffect(() => {
    const handleDocClick = (e: MouseEvent): void => {
      if (scopeMenuRef.current && !scopeMenuRef.current.contains(e.target as Node)) {
        setScopeMenuOpen(false)
      }
    }
    document.addEventListener('click', handleDocClick)
    return () => document.removeEventListener('click', handleDocClick)
  }, [])

  const previewTitle = previewInput
    ? `${previewInputIdx + 1}  ${previewInput.name}`
    : previewScene?.name ?? 'Preview'

  const programTitle = programInput
    ? `${programInputIdx + 1}  ${programInput.name}`
    : programScene?.name ?? 'Program'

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
          <div className="vmix-monitor__header vmix-monitor__header--orange">
            <div className="vmix-monitor__title" title={previewTitle}>
              {previewTitle}
            </div>
          <div className="vmix-monitor__header-icons" ref={scopeMenuRef} style={{ position: 'relative' }}>
            <span
              className="vmix-monitor__header-badge"
              title={`Output Format: ${state.output.width}×${state.output.height} @ ${state.output.fps}fps`}
            >
              {state.output.width}×{state.output.height} <span style={{ opacity: 0.75 }}>{state.output.fps}p</span>
            </span>
            <button
              className={`vmix-icon-btn ${scopeMode !== 'none' || scopeMenuOpen ? 'is-active' : ''}`}
              title="Waveform & Vectorscope (User Guide p. 233-236)"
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
              title="Audio monitor"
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
          <div className="vmix-monitor__header vmix-monitor__header--green">
            <div className="vmix-monitor__title" title={programTitle}>
              {programTitle}
            </div>
            <div className="vmix-monitor__header-icons">
              <span
                className="vmix-monitor__header-badge"
                title={`Output Format: ${state.output.width}×${state.output.height} @ ${state.output.fps}fps`}
              >
                {state.output.width}×{state.output.height} <span style={{ opacity: 0.75 }}>{state.output.fps}p</span>
              </span>
              <button
                className="vmix-icon-btn"
                title="Program settings"
                onClick={() => {
                  if (programInputId) onOpenInputSettings(programInputId)
                }}
              >
                <IconSettings size={13} />
              </button>
            </div>
          </div>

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
        </div>
      </div>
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

  const handleQuickPlay = (): void => {
    // Quick play sends preview to program with transition and resumes if paused
    const previewScene = state.scenes.find((s) => s.id === state.switcher.previewSceneId)
    const previewInputId = previewScene?.layers[0]?.inputId
    if (previewInputId) {
      const input = state.inputs.find((i) => i.id === previewInputId)
      if (input?.paused) {
        dispatch({ type: 'input/togglePause', inputId: previewInputId })
      }
    }
    dispatch({ type: 'bus/auto', now: performance.now() })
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
      <button
        className="vmix-trans-btn"
        onClick={handleQuickPlay}
        disabled={state.locked || !canSwitch}
        title="Quick Play — Transition and play preview"
      >
        <IconPlay size={10} style={{ marginRight: 4 }} /> Quick Play
      </button>

      <button
        className="vmix-trans-btn vmix-trans-btn--cut"
        onClick={handleCut}
        disabled={state.locked || !canSwitch}
        title={`Cut — ${formatChord('enter')}`}
      >
        <IconCut size={11} style={{ marginRight: 4 }} /> Cut
      </button>

      {/* 4 Configurable Transition Slots (vMix authentic: effect + duration picker) */}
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

      {/* Auto Transition Button (vMix authentic: triggers primary/selected transition) */}
      <button
        className="vmix-trans-btn vmix-trans-btn--auto"
        onClick={handleAuto}
        disabled={state.locked || !canSwitch}
        title={`Auto — Auto transition to Program (${formatChord('space')})`}
      >
        Auto
      </button>

      <button
        className={`vmix-trans-btn vmix-trans-btn--ftb ${state.switcher.ftb ? 'is-active' : ''}`}
        onClick={() => dispatch({ type: 'bus/ftb' })}
        title={`FTB — Fade to black (${formatChord('f')})`}
      >
        FTB
      </button>

      {/* Program Master Audio Playing Indicator (meter bar monitoring only, no controls) */}
      <VMixMasterAudioIndicator state={state} />

      {/* Overlay toggle buttons 1 … 10 */}
      <div className="vmix-overlay-buttons">
        {OVERLAY_CHANNELS.map((channel) => {
          const overlay = state.overlays.find((o) => o.channel === channel)
          const isAssigned = Boolean(overlay?.inputId)
          const isOnAir = isAssigned && Boolean(overlay?.active)
          return (
            <button
              key={channel}
              className={`vmix-overlay-btn ${isOnAir ? 'is-active' : isAssigned ? 'is-assigned' : ''}`}
              disabled={state.locked}
              onClick={() => {
                const previewScene = state.scenes.find(
                  (s) => s.id === state.switcher.previewSceneId
                )
                const fallbackInputId =
                  previewScene?.layers[0]?.inputId ??
                  state.scenes.find((s) => s.id === state.switcher.programSceneId)?.layers[0]?.inputId ??
                  state.inputs[0]?.id
                dispatch({ type: 'overlay/toggleOnAir', channel, fallbackInputId })
              }}
              title={
                isOnAir
                  ? `Overlay ${channel}: ON AIR on Program (Click to take OFF AIR, key: ${formatChord(channel === 10 ? '0' : String(channel))})`
                  : isAssigned
                  ? `Overlay ${channel}: Assigned (Click to take ON AIR, key: ${formatChord(channel === 10 ? '0' : String(channel))})`
                  : `Overlay ${channel}: Unassigned (Click to assign preview and take ON AIR, key: ${formatChord(channel === 10 ? '0' : String(channel))})`
              }
            >
              {channel}
            </button>
          )
        })}
      </div>

      {/* Horizontal Broadcast T-Bar Crossfader (Preview to Program) */}
      <div className="vmix-tbar-wrap" title="T-Bar Manual Crossfader (Drag left-to-right from Preview to Program)">
        <div className="vmix-tbar-header">
          <span className="vmix-tbar-tag vmix-tbar-tag--pvw">PVW</span>
          <span className="vmix-tbar-percent">{Math.round(tbarValue * 100)}%</span>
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
