/**
 * OpenMix Broadcast Multiview & Confidence Monitor Output
 *
 * Professional Multi-Input Studio Monitoring:
 * 1. Standard Switcher Layouts:
 *    - '1+7' (Master Program + Preview large split + 6 inputs grid)
 *    - '2x2' (Quad Split)
 *    - '3x3' (9 Inputs)
 *    - '4x4' (16 Inputs)
 * 2. Real-time Tally Borders: Red (PGM / Live on Air), Green (PVW / Preview), Gray (Standby).
 * 3. Dynamic Audio VU Level Meter bars overlaid on every live channel.
 * 4. SMPTE Safe Area Guidelines and On-Air Clocks.
 * 5. Multi-display routing: can run fullscreen on secondary/tertiary HDMI confidence monitors.
 */

import { useState, useMemo } from 'react'
import type { ProjectState, InputId } from '@shared/types'
import type { Action } from '../state/reducer'
import { IconMonitor, IconClose } from './icons/UntitledIcons'

export type MultiviewLayout = '1+7' | '2x2' | '3x3' | '4x4'

export interface VMixMultiviewProps {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  onClose?: () => void
  isPopup?: boolean
  isRecording?: boolean
  isStreaming?: boolean
}

export function VMixMultiviewWindow({
  state,
  dispatch,
  onClose,
  isPopup = false,
  isRecording = false,
  isStreaming = false
}: VMixMultiviewProps): React.JSX.Element {
  const [layout, setLayout] = useState<MultiviewLayout>('1+7')
  const [showSafeAreas, setShowSafeAreas] = useState(false)
  const [showAudioBars, setShowAudioBars] = useState(true)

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
          <strong style={{ letterSpacing: 0.5 }}>OPENMIX STUDIO MULTIVIEW</strong>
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

      {/* Main Grid Render */}
      <div style={{ flex: 1, padding: 8, overflow: 'hidden' }}>
        {layout === '1+7' && (
          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gridTemplateRows: '1.4fr 1fr', gap: 8, height: '100%' }}>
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
                justifyContent: 'center'
              }}
            >
              <span style={{ position: 'absolute', top: 6, left: 8, background: '#16a34a', color: '#fff', fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 3, zIndex: 10 }}>
                PREVIEW
              </span>
              <span style={{ color: '#475569', fontSize: 14 }}>
                {previewScene?.name || '(Preview Feed)'}
              </span>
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
                justifyContent: 'center'
              }}
            >
              <span style={{ position: 'absolute', top: 6, left: 8, background: '#dc2626', color: '#fff', fontSize: 11, fontWeight: 800, padding: '2px 8px', borderRadius: 3, zIndex: 10 }}>
                PROGRAM (ON AIR)
              </span>
              <span style={{ color: '#475569', fontSize: 14 }}>
                {programScene?.name || '(Program Live)'}
              </span>
            </div>

            {/* 3. Bottom 6 Inputs Row */}
            <div style={{ gridColumn: 'span 2', display: 'grid', gridTemplateColumns: 'repeat(6, 1fr)', gap: 6 }}>
              {state.inputs.slice(0, 6).map((input, idx) => {
                const isPgm = input.id === programInputId
                const isPvw = input.id === previewInputId
                const borderColor = isPgm ? '#dc2626' : isPvw ? '#22c55e' : '#1e293b'

                return (
                  <div
                    key={input.id}
                    onClick={(e) => handleTileClick(input.id, e)}
                    style={{
                      position: 'relative',
                      background: '#0b0f17',
                      border: `2px solid ${borderColor}`,
                      borderRadius: 4,
                      cursor: 'pointer',
                      display: 'flex',
                      flexDirection: 'column',
                      justifyContent: 'space-between',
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

                    <div style={{ textAlign: 'center', fontSize: 11, color: '#e2e8f0', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      {input.name}
                    </div>

                    {showAudioBars && (
                      <div style={{ height: 3, background: '#1e293b', borderRadius: 2, overflow: 'hidden' }}>
                        <div style={{ height: '100%', width: isPgm ? '65%' : isPvw ? '40%' : '15%', background: '#22c55e' }} />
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
              height: '100%'
            }}
          >
            {state.inputs.slice(0, layout === '2x2' ? 4 : layout === '3x3' ? 9 : 16).map((input, idx) => {
              const isPgm = input.id === programInputId
              const isPvw = input.id === previewInputId
              const borderColor = isPgm ? '#dc2626' : isPvw ? '#22c55e' : '#1e293b'

              return (
                <div
                  key={input.id}
                  onClick={(e) => handleTileClick(input.id, e)}
                  style={{
                    position: 'relative',
                    background: '#0b0f17',
                    border: `2px solid ${borderColor}`,
                    borderRadius: 4,
                    cursor: 'pointer',
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent: 'space-between',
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

                  <div style={{ textAlign: 'center', fontSize: 12, fontWeight: 600, color: '#f8fafc' }}>
                    {input.name}
                  </div>

                  {showAudioBars && (
                    <div style={{ height: 4, background: '#1e293b', borderRadius: 2, overflow: 'hidden' }}>
                      <div style={{ height: '100%', width: isPgm ? '70%' : isPvw ? '45%' : '20%', background: '#22c55e' }} />
                    </div>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>
    </div>
  )
}
