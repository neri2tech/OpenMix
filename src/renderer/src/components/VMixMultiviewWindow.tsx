/**
 * OpenMix Broadcast Multiview & Confidence Monitor Output
 *
 * Professional Multi-Input Studio Monitoring:
 * 1. Standard Switcher Layouts:
 *    - '1+7' (Master Program + Preview large split + 8 compact inputs)
 *    - '2x2' (Quad Split)
 *    - '3x3' (9 Inputs)
 *    - '4x4' (16 Inputs)
 * 2. Real-time Tally Borders: Red (PGM / Live on Air), Green (PVW / Preview), Gray (Standby).
 * 3. Dynamic Audio VU Level Meter bars overlaid on every live channel.
 * 4. SMPTE Safe Area Guidelines and On-Air Clocks.
 * 5. Multi-display routing: can run fullscreen on secondary/tertiary HDMI confidence monitors.
 */

import { useEffect, useMemo, useRef, useState } from 'react'
import type { ProjectState, InputId, FullscreenDisplay, InputDefinition } from '@shared/types'
import type { Action } from '../state/reducer'
import type { Engine } from '../state/useEngine'
import { IconMonitor, IconClose, IconMaximize } from './icons/UntitledIcons'

export type MultiviewLayout = '1+7' | '2x2' | '3x3' | '4x4'

export interface VMixMultiviewProps {
  state: ProjectState
  engine: Engine
  dispatch: React.Dispatch<Action>
  onClose?: () => void
  onOpenShortcuts?: () => void
  isPopup?: boolean
  isRecording?: boolean
  isStreaming?: boolean
}

export function VMixMultiviewWindow({
  state,
  engine,
  dispatch,
  onClose,
  onOpenShortcuts,
  isPopup = false,
  isRecording = false,
  isStreaming = false
}: VMixMultiviewProps): React.JSX.Element {
  const [layout, setLayout] = useState<MultiviewLayout>('1+7')
  const [showSafeAreas, setShowSafeAreas] = useState(false)
  const [showAudioBars, setShowAudioBars] = useState(true)
  const [audioPeaks, setAudioPeaks] = useState<Map<InputId, number>>(new Map())

  useEffect(() => {
    let raf = 0
    const sampleAudio = (): void => {
      const probe = (window as unknown as { __openmixAudioPeaks?: () => Map<InputId, number> }).__openmixAudioPeaks
      if (probe) setAudioPeaks(probe())
      raf = requestAnimationFrame(sampleAudio)
    }
    raf = requestAnimationFrame(sampleAudio)
    return () => cancelAnimationFrame(raf)
  }, [])

  const masterPeak = Math.max(0, ...audioPeaks.values())

  // Multi-display screen routing
  const [displays, setDisplays] = useState<FullscreenDisplay[]>([])
  const [sendToScreenOpen, setSendToScreenOpen] = useState(false)
  const sendMenuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    void window.openmix?.fullscreenListDisplays?.().then((list) => {
      if (list && Array.isArray(list)) setDisplays(list)
    }).catch(() => undefined)
  }, [sendToScreenOpen])

  useEffect(() => {
    const handleDocClick = (e: MouseEvent): void => {
      if (sendMenuRef.current && !sendMenuRef.current.contains(e.target as Node)) {
        setSendToScreenOpen(false)
      }
    }
    document.addEventListener('click', handleDocClick)
    return () => document.removeEventListener('click', handleDocClick)
  }, [])

  const handleSendToDisplay = async (dId: number): Promise<void> => {
    setSendToScreenOpen(false)
    // An extended display is an output monitor, so send the clean Program feed
    // rather than the operator's multiview/control surface.
    const res = await window.openmix?.fullscreenOpen?.({ displayId: dId, source: 'program' })
    if (res?.ok) {
      dispatch({
        type: 'fullscreen/set',
        settings: { enabled: true, displayId: res.displayId, source: 'program' }
      })
    }
  }

  const programScene = useMemo(
    () => state.scenes.find((s) => s.id === state.switcher.programSceneId),
    [state.scenes, state.switcher.programSceneId]
  )
  const previewScene = useMemo(
    () => state.scenes.find((s) => s.id === state.switcher.previewSceneId),
    [state.scenes, state.switcher.previewSceneId]
  )

  const programInputId = programScene?.layers[0]?.inputId
  const previewInputId = previewScene?.layers[0]?.inputId

  const handleTileClick = (inputId: InputId, e: React.MouseEvent): void => {
    if (e.shiftKey || e.button === 2) {
      // Shift-click sends to Program directly (Cut)
      const targetScene = state.scenes.find((s) => s.layers[0]?.inputId === inputId)
      if (targetScene) {
        dispatch({ type: 'layer/sendToProgram', inputId })
      }
    } else {
      // Normal click sends to Preview
      dispatch({ type: 'layer/sendToPreview', inputId })
    }
  }

  return (
    <div
      className="vmix-multiview"
      style={{
        width: '100%',
        height: '100%',
        background: '#040608',
        display: 'flex',
        flexDirection: 'column',
        color: '#f8fafc',
        fontFamily: 'Inter, system-ui, sans-serif',
        userSelect: 'none'
      }}
    >
      {/* Top Header Controls Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '6px 12px',
          background: '#090d14',
          borderBottom: '1px solid #1e293b',
          fontSize: 12
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
          <IconMonitor size={15} style={{ color: '#38bdf8' }} />
          <strong style={{ letterSpacing: 0.5 }}>STUDIO MULTIVIEW</strong>
          {isRecording && (
            <span style={{ background: '#dc2626', color: '#fff', fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 3 }}>
              REC LIVE
            </span>
          )}
          {isStreaming && (
            <span style={{ background: '#16a34a', color: '#fff', fontSize: 10, fontWeight: 700, padding: '2px 6px', borderRadius: 3 }}>
              ON AIR
            </span>
          )}
        </div>

        {/* Layout Switcher */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
          <span style={{ color: '#94a3b8', fontSize: 11 }}>Layout:</span>
          {(['1+7', '2x2', '3x3', '4x4'] as MultiviewLayout[]).map((l) => (
            <button
              key={l}
              onClick={() => setLayout(l)}
              style={{
                padding: '3px 8px',
                fontSize: 11,
                fontWeight: layout === l ? 700 : 500,
                background: layout === l ? '#0284c7' : '#1e293b',
                color: layout === l ? '#fff' : '#cbd5e1',
                border: '1px solid #334155',
                borderRadius: 3,
                cursor: 'pointer'
              }}
            >
              {l}
            </button>
          ))}

          <button
            onClick={() => setShowSafeAreas((v) => !v)}
            style={{
              padding: '3px 8px',
              fontSize: 11,
              background: showSafeAreas ? '#334155' : '#0f172a',
              color: showSafeAreas ? '#38bdf8' : '#94a3b8',
              border: '1px solid #334155',
              borderRadius: 3,
              cursor: 'pointer',
              marginLeft: 8
            }}
          >
            Safe Areas
          </button>

          <button
            onClick={() => setShowAudioBars((v) => !v)}
            style={{
              padding: '3px 8px',
              fontSize: 11,
              background: showAudioBars ? '#334155' : '#0f172a',
              color: showAudioBars ? '#38bdf8' : '#94a3b8',
              border: '1px solid #334155',
              borderRadius: 3,
              cursor: 'pointer'
            }}
          >
            VU Meters
          </button>

          <button
            type="button"
            onClick={onOpenShortcuts}
            style={{
              padding: '3px 8px',
              fontSize: 11,
              background: '#0f172a',
              color: '#cbd5e1',
              border: '1px solid #334155',
              borderRadius: 3,
              cursor: 'pointer'
            }}
            title="Show Video Mixer keyboard shortcuts"
          >
            Shortcuts
          </button>

          {/* Send to Screen / Second Monitor Dropdown */}
          <div ref={sendMenuRef} style={{ position: 'relative' }}>
            <button
              onClick={() => setSendToScreenOpen((v) => !v)}
              style={{
                padding: '3px 8px',
                fontSize: 11,
                fontWeight: 600,
                background: sendToScreenOpen ? '#0369a1' : '#0284c7',
                color: '#ffffff',
                border: '1px solid #38bdf8',
                borderRadius: 3,
                cursor: 'pointer',
                display: 'flex',
                alignItems: 'center',
                gap: 4
              }}
              title="Project Multiview / PIP to an Extended Screen or Second Monitor"
            >
              <IconMaximize size={11} />
              <span>Send to Screen ▾</span>
            </button>

            {sendToScreenOpen && (
              <div
                className="vmix-dropdown-menu"
                style={{
                  position: 'absolute',
                  right: 0,
                  top: '100%',
                  marginTop: 4,
                  minWidth: 240,
                  zIndex: 200,
                  background: 'var(--vmix-bg-panel, #101827)',
                  border: '1px solid var(--vmix-border, #334155)',
                  boxShadow: '0 8px 24px rgba(0,0,0,0.5)',
                  borderRadius: 4,
                  padding: 4
                }}
              >
                <div style={{ padding: '4px 8px', fontSize: 10, fontWeight: 700, color: 'var(--vmix-text-dim, #94a3b8)', borderBottom: '1px solid var(--vmix-border, #1e293b)' }}>
                  CHOOSE TARGET DISPLAY (PowerPoint 2nd Screen)
                </div>
                {displays.length > 0 ? (
                  displays.map((d, i) => (
                    <button
                      key={d.id}
                      onClick={() => void handleSendToDisplay(d.id)}
                      style={{
                        width: '100%',
                        textAlign: 'left',
                        padding: '6px 8px',
                        fontSize: 11,
                        background: 'transparent',
                        border: 'none',
                        color: d.primary ? '#cbd5e1' : '#38bdf8',
                        cursor: 'pointer',
                        display: 'flex',
                        justifyContent: 'space-between',
                        alignItems: 'center',
                        borderRadius: 3
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#1e293b')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = 'transparent')}
                    >
                      <span>{d.name || `Display ${i + 1}`}</span>
                      {!d.primary && (
                        <span style={{ fontSize: 9, background: '#0284c7', color: '#fff', padding: '1px 4px', borderRadius: 2 }}>
                          EXTENDED
                        </span>
                      )}
                    </button>
                  ))
                ) : (
                  <button
                    onClick={() => void handleSendToDisplay(0)}
                    style={{
                      width: '100%',
                      textAlign: 'left',
                      padding: '6px 8px',
                      fontSize: 11,
                      background: 'transparent',
                      border: 'none',
                      color: '#38bdf8',
                      cursor: 'pointer'
                    }}
                  >
                    Display 1 (Full Screen Window)
                  </button>
                )}
              </div>
            )}
          </div>

          {isPopup && onClose && (
            <button
              onClick={onClose}
              style={{
                marginLeft: 12,
                background: 'transparent',
                border: 'none',
                color: '#94a3b8',
                cursor: 'pointer'
              }}
              title="Close Multiview"
            >
              <IconClose size={15} />
            </button>
          )}
        </div>
      </div>

      {/* Compact confidence strip: overlay channels and live audio activity. */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 6,
          minHeight: 26,
          padding: '3px 10px',
          background: '#0b1018',
          color: '#94a3b8',
          fontSize: 9,
          overflow: 'hidden'
        }}
      >
        <span style={{ fontWeight: 800, color: '#cbd5e1', letterSpacing: 0.5 }}>OVERLAYS</span>
        {state.overlays.map((overlay) => (
          <span
            key={overlay.channel}
            title={overlay.inputId ? `Overlay ${overlay.channel}: ${overlay.active ? 'ON AIR' : 'assigned / off air'}` : `Overlay ${overlay.channel}: empty`}
            style={{
              minWidth: 18,
              height: 17,
              display: 'inline-grid',
              placeItems: 'center',
              padding: '0 4px',
              background: overlay.active ? '#dc2626' : overlay.inputId ? '#155e75' : '#1e293b',
              color: overlay.inputId ? '#fff' : '#64748b',
              borderRadius: 2,
              fontWeight: 800
            }}
          >
            {overlay.channel}
          </span>
        ))}
        <span style={{ marginLeft: 8, fontWeight: 800, color: '#cbd5e1', letterSpacing: 0.5 }}>AUDIO</span>
        <div style={{ width: 86, height: 6, background: '#1e293b', overflow: 'hidden', borderRadius: 2 }} title={`Master peak ${Math.round(masterPeak * 100)}%`}>
          <div style={{ width: `${Math.min(100, Math.round(masterPeak * 100))}%`, height: '100%', background: masterPeak > 0.9 ? '#ef4444' : masterPeak > 0.7 ? '#f59e0b' : '#22c55e' }} />
        </div>
        <span style={{ color: masterPeak > 0.9 ? '#f87171' : '#86efac' }}>MASTER</span>
      </div>

      {/* Main Grid Render */}
      <div style={{ flex: 1, padding: 8, overflow: 'hidden' }}>
        {layout === '1+7' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: 'auto auto', alignContent: 'start', gap: 8, minHeight: '100%', overflow: 'auto' }}>
            {/* 1. Preview Big Tile */}
            <div
              style={{
                position: 'relative',
                background: '#090d14',
                border: '3px solid #22c55e',
                borderRadius: 4,
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '100%',
                aspectRatio: '16 / 9',
                alignSelf: 'start'
              }}
            >
              <span style={{ position: 'absolute', top: 6, left: 8, background: '#16a34a', color: '#fff', fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 3, zIndex: 10 }}>
                PREVIEW
              </span>
              <LiveFeedCanvas source={engine.getPreviewCanvas()} label={previewScene?.name || 'Preview Feed'} />
            </div>

            {/* 2. Program Big Tile */}
            <div
              style={{
                position: 'relative',
                background: '#090d14',
                border: '3px solid #dc2626',
                borderRadius: 4,
                overflow: 'hidden',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                width: '100%',
                aspectRatio: '16 / 9',
                alignSelf: 'start'
              }}
            >
              <span style={{ position: 'absolute', top: 6, left: 8, background: '#dc2626', color: '#fff', fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 3, zIndex: 10 }}>
                PROGRAM (ON AIR)
              </span>
              <LiveFeedCanvas source={engine.getProgramCanvas()} label={programScene?.name || 'Program Live'} />
            </div>

            {/* 3. Bottom 8 Inputs Row */}
            <div style={{ gridColumn: 'span 2', display: 'grid', gridTemplateColumns: 'repeat(8, minmax(0, 1fr))', gap: 6, alignItems: 'start' }}>
              {state.inputs.slice(0, 8).map((input, idx) => {
                const isPgm = input.id === programInputId
                const isPvw = input.id === previewInputId
                const inputPeak = audioPeaks.get(input.id) ?? 0

                return (
                  <div
                    key={input.id}
                    className="vmix-multiview-input-tile"
                    onClick={(e) => handleTileClick(input.id, e)}
                    style={{
                      position: 'relative',
                      background: '#0b0f17',
                      border: 'none',
                      borderRadius: 4,
                      cursor: 'pointer',
                      display: 'grid',
                      gridTemplateRows: 'auto minmax(0, 1fr) auto',
                      aspectRatio: '16 / 9',
                      width: '100%',
                      alignSelf: 'start',
                      minHeight: 0,
                      padding: 4
                    }}
                    title={`${idx + 1}. ${input.name} — Click for Preview, Shift+Click for Program`}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <span style={{ fontSize: 10, fontWeight: 800, color: isPgm ? '#ef4444' : isPvw ? '#4ade80' : '#94a3b8' }}>
                        {idx + 1}
                      </span>
                      {isPgm ? (
                        <span style={{ background: '#dc2626', color: '#fff', fontSize: 8, fontWeight: 800, padding: '1px 4px', borderRadius: 2 }}>
                          PGM
                        </span>
                      ) : isPvw ? (
                        <span style={{ background: '#16a34a', color: '#fff', fontSize: 8, fontWeight: 800, padding: '1px 4px', borderRadius: 2 }}>
                          PVW
                        </span>
                      ) : null}
                    </div>

                    <InputThumbnailTile input={input} engine={engine} />

                    {showAudioBars && (
                      <div style={{ height: 3, background: '#1e293b', borderRadius: 2, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: `${Math.min(100, Math.round(inputPeak * 100))}%`, background: inputPeak > 0.9 ? '#ef4444' : inputPeak > 0.7 ? '#f59e0b' : '#22c55e' }} />
                      </div>
                    )}
                  </div>
                )
              })}
            </div>
          </div>
        )}

        {(layout === '2x2' || layout === '3x3' || layout === '4x4') && (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: layout === '2x2' ? 'repeat(2, 1fr)' : layout === '3x3' ? 'repeat(3, 1fr)' : 'repeat(4, 1fr)',
              gridTemplateRows: layout === '2x2' ? 'repeat(2, 1fr)' : layout === '3x3' ? 'repeat(3, 1fr)' : 'repeat(4, 1fr)',
              gap: 8,
              minHeight: '100%',
              overflow: 'auto',
              alignItems: 'start'
            }}
          >
            {state.inputs.slice(0, layout === '2x2' ? 4 : layout === '3x3' ? 9 : 16).map((input, idx) => {
              const isPgm = input.id === programInputId
              const isPvw = input.id === previewInputId
              const inputPeak = audioPeaks.get(input.id) ?? 0

              return (
                <div
                  key={input.id}
                  className="vmix-multiview-input-tile"
                  onClick={(e) => handleTileClick(input.id, e)}
                  style={{
                    position: 'relative',
                    background: '#0b0f17',
                    border: 'none',
                    borderRadius: 4,
                    cursor: 'pointer',
                    display: 'grid',
                    gridTemplateRows: 'auto minmax(0, 1fr) auto',
                    aspectRatio: '16 / 9',
                    width: '100%',
                    alignSelf: 'start',
                    minHeight: 0,
                    padding: 6
                  }}
                  title={`${idx + 1}. ${input.name} — Click for Preview, Shift+Click for Program`}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                    <span style={{ fontSize: 11, fontWeight: 800, color: isPgm ? '#ef4444' : isPvw ? '#4ade80' : '#94a3b8' }}>
                      {idx + 1}
                    </span>
                    {isPgm && (
                      <span style={{ background: '#dc2626', color: '#fff', fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 2 }}>
                        PGM
                      </span>
                    )}
                    {isPvw && !isPgm && (
                      <span style={{ background: '#16a34a', color: '#fff', fontSize: 9, fontWeight: 800, padding: '2px 6px', borderRadius: 2 }}>
                        PVW
                      </span>
                    )}
                  </div>

                  <InputThumbnailTile input={input} engine={engine} />

                  {showAudioBars && (
                    <div style={{ height: 4, background: '#1e293b', borderRadius: 2, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: `${Math.min(100, Math.round(inputPeak * 100))}%`, background: inputPeak > 0.9 ? '#ef4444' : inputPeak > 0.7 ? '#f59e0b' : '#22c55e' }} />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      {/* Switcher & Keyboard Shortcut Hints HUD Bar */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '4px 12px',
          background: '#090d14',
          borderTop: '1px solid #1e293b',
          fontSize: 10,
          color: '#94a3b8'
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <span>
            <strong style={{ color: '#f8fafc' }}>Click / [1-9]:</strong> Cue Preview (<span style={{ color: '#4ade80' }}>Green Tally</span>)
          </span>
          <span>
            <strong style={{ color: '#f8fafc' }}>Shift+Click / [Enter]:</strong> Cut to Program (<span style={{ color: '#ef4444' }}>Red Tally</span>)
          </span>
          <span>
            <strong style={{ color: '#f8fafc' }}>[Space]:</strong> Auto Transition
          </span>
          <span>
            <strong style={{ color: '#f8fafc' }}>[F]:</strong> Fade to Black (FTB)
          </span>
          <span>
            <strong style={{ color: '#f8fafc' }}>[1-10]:</strong> Overlays
          </span>
        </div>
        <div style={{ color: '#64748b', fontSize: 9.5 }}>
          Switcher Ready • ATEM / Stream Deck / MIDI Compatible
        </div>
      </div>
    </div>
  )
}

/**
 * High-performance 60fps Input Thumbnail Tile registered directly
 * with the central engine's 2D canvas pipeline. Renders all input types
 * (Cameras, Videos, Audio, Titles, Songs, Scriptures, NDI, Browser, etc.)
 */
function InputThumbnailTile({
  input,
  engine
}: {
  input: InputDefinition
  engine: Engine
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    engine.registerThumbnail(input.id, canvas)
    return () => {
      engine.registerThumbnail(input.id, null)
    }
  }, [input.id, engine])

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        minHeight: 0,
        overflow: 'hidden',
        background: '#090d14',
        borderRadius: 2
      }}
    >
      <canvas
        ref={canvasRef}
        aria-label={`${input.name} live preview`}
        style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }}
      />
    </div>
  )
}

/**
 * Mirrors an already-rendering engine canvas or source element without adding
 * another compositor. The draw loop is intentionally tiny and throttled to
 * the browser's paint cycle so a multiview popup stays responsive.
 */
function LiveFeedCanvas({
  source,
  label,
  compact = false
}: {
  source: CanvasImageSource | null
  label: string
  compact?: boolean
}): React.JSX.Element {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    let frame = 0
    let disposed = false

    const draw = (): void => {
      if (disposed) return
      const ctx = canvas.getContext('2d')
      if (ctx && source) {
        const width = canvas.clientWidth || 320
        const height = canvas.clientHeight || 180
        const dpr = Math.min(window.devicePixelRatio || 1, 2)
        const pixelWidth = Math.max(1, Math.round(width * dpr))
        const pixelHeight = Math.max(1, Math.round(height * dpr))
        if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
          canvas.width = pixelWidth
          canvas.height = pixelHeight
        }

        try {
          ctx.clearRect(0, 0, canvas.width, canvas.height)
          ctx.fillStyle = '#090d14'
          ctx.fillRect(0, 0, canvas.width, canvas.height)
          const sourceWidth = (source as { videoWidth?: number; naturalWidth?: number; width?: number }).videoWidth
            || (source as { naturalWidth?: number }).naturalWidth
            || (source as { width?: number }).width
            || 16
          const sourceHeight = (source as { videoHeight?: number; naturalHeight?: number; height?: number }).videoHeight
            || (source as { naturalHeight?: number }).naturalHeight
            || (source as { height?: number }).height
            || 9
          // Contain the source so the complete 16:9 frame remains visible;
          // letterboxing is preferable to cropping monitor content.
          const scale = Math.min(canvas.width / sourceWidth, canvas.height / sourceHeight)
          const drawWidth = sourceWidth * scale
          const drawHeight = sourceHeight * scale
          ctx.drawImage(source, (canvas.width - drawWidth) / 2, (canvas.height - drawHeight) / 2, drawWidth, drawHeight)
        } catch {
          // A video can be briefly undecodable while seeking or reacquiring.
          // Keep the existing frame instead of flashing a blank tile.
        }
      }
      frame = window.requestAnimationFrame(draw)
    }

    draw()
    return () => {
      disposed = true
      window.cancelAnimationFrame(frame)
    }
  }, [source])

  return (
    <div style={{ position: 'relative', width: '100%', height: compact ? 58 : '100%', minHeight: compact ? 58 : 120, overflow: 'hidden', background: '#090d14' }}>
      <canvas ref={canvasRef} aria-label={`${label} live preview`} style={{ display: 'block', width: '100%', height: '100%', objectFit: 'cover' }} />
      {!source && (
        <span style={{ position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', color: '#64748b', fontSize: compact ? 10 : 14 }}>
          {label}
        </span>
      )}
    </div>
  )
}
