import { useMemo, useState } from 'react'
import type { AudioBus, ProjectState } from '@shared/types'
import { ALL_AUDIO_BUSES, isChannelOnBus } from '@engine/audio'
import type { Action } from '../state/reducer'
import { DraggableModalWindow } from './DraggableModalWindow'
import {
  IconSettings,
  IconVolumeMax,
  IconClose,
  IconCamera,
  IconVideo,
  IconType,
  IconSignal
} from './icons/UntitledIcons'

export interface VMixAudioBusManagerModalProps {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  onClose: () => void
  onOpenInputSettings?: (inputId: string) => void
}

type InputFilter = 'all' | 'audio' | 'video' | 'camera' | 'title' | 'other'

const BUS_COLORS: Record<AudioBus, { activeBg: string; activeText: string; label: string }> = {
  M: { activeBg: '#eab308', activeText: '#000000', label: 'Master' },
  A: { activeBg: '#0284c7', activeText: '#ffffff', label: 'Bus A' },
  B: { activeBg: '#16a34a', activeText: '#ffffff', label: 'Bus B' },
  C: { activeBg: '#ea580c', activeText: '#ffffff', label: 'Bus C' },
  D: { activeBg: '#9333ea', activeText: '#ffffff', label: 'Bus D' },
  E: { activeBg: '#e11d48', activeText: '#ffffff', label: 'Bus E' },
  F: { activeBg: '#4f46e5', activeText: '#ffffff', label: 'Bus F' },
  G: { activeBg: '#0d9488', activeText: '#ffffff', label: 'Bus G' }
}

export function VMixAudioBusManagerModal({
  state,
  dispatch,
  onClose,
  onOpenInputSettings
}: VMixAudioBusManagerModalProps): React.JSX.Element {
  const [filter, setFilter] = useState<InputFilter>('all')
  const [searchTerm, setSearchTerm] = useState('')

  const filteredInputs = useMemo(() => {
    return state.inputs.filter((input) => {
      // Type filter
      if (filter === 'audio' && input.kind !== 'audio') return false
      if (filter === 'video' && input.kind !== 'file' && input.kind !== 'playlist') return false
      if (filter === 'camera' && input.kind !== 'camera' && input.kind !== 'screen') return false
      if (filter === 'title' && input.kind !== 'title' && input.kind !== 'countdown') return false
      if (
        filter === 'other' &&
        ['audio', 'file', 'playlist', 'camera', 'screen', 'title', 'countdown'].includes(input.kind)
      ) {
        return false
      }

      // Search term
      if (searchTerm.trim()) {
        const term = searchTerm.toLowerCase()
        return input.name.toLowerCase().includes(term) || input.kind.toLowerCase().includes(term)
      }

      return true
    })
  }, [state.inputs, filter, searchTerm])

  // Count active inputs per bus
  const busCounts = useMemo(() => {
    const counts: Record<AudioBus, number> = {
      M: 0,
      A: 0,
      B: 0,
      C: 0,
      D: 0,
      E: 0,
      F: 0,
      G: 0
    }
    for (const channel of state.audio.channels) {
      for (const bus of ALL_AUDIO_BUSES) {
        if (isChannelOnBus(channel, bus)) {
          counts[bus]++
        }
      }
    }
    return counts
  }, [state.audio.channels])

  const getInputIcon = (kind: string) => {
    switch (kind) {
      case 'audio':
        return <IconVolumeMax size={12} color="#38bdf8" />
      case 'camera':
      case 'screen':
        return <IconCamera size={12} color="#4ade80" />
      case 'file':
      case 'playlist':
        return <IconVideo size={12} color="#f59e0b" />
      case 'title':
      case 'countdown':
        return <IconType size={12} color="#a855f7" />
      default:
        return <IconSignal size={12} color="#94a3b8" />
    }
  }

  return (
    <DraggableModalWindow
      title="Audio Bus Manager"
      titleIcon={<IconVolumeMax size={16} color="#eab308" />}
      titleExtra={
        <span
          style={{
            fontSize: 11,
            color: '#94a3b8',
            background: '#1e293b',
            padding: '2px 8px',
            borderRadius: 4
          }}
        >
          vMix 29 Broadcast Audio Matrix
        </span>
      }
      initialWidth={860}
      initialHeight={620}
      minWidth={680}
      minHeight={420}
      storageKey="openmix_audio_bus_manager_bounds"
      onClose={onClose}
      footer={
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            width: '100%'
          }}
        >
          <div style={{ fontSize: 11, color: '#64748b' }}>
            Click squares in the grid to route or unroute inputs to Master and Buses A–G.
          </div>
          <button
            type="button"
            className="vmix-dialog-btn vmix-dialog-btn--ok"
            onClick={onClose}
            style={{ minWidth: 80 }}
          >
            Close
          </button>
        </div>
      }
    >
      <div
        className="vmix-audio-bus-manager"
        style={{
          display: 'flex',
          flexDirection: 'column',
          height: '100%',
          overflow: 'hidden',
          background: '#0b1118',
          color: '#e2e8f0',
          fontFamily: 'Segoe UI, system-ui, sans-serif'
        }}
      >
        {/* Top Control Bar: Filters & Search */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '10px 14px',
            borderBottom: '1px solid #1e293b',
            background: '#0f172a',
            gap: 12
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <label style={{ fontSize: 11, fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase' }}>
              Filter Inputs:
            </label>
            <select
              value={filter}
              onChange={(e) => setFilter(e.target.value as InputFilter)}
              style={{
                background: '#1e293b',
                color: '#f8fafc',
                border: '1px solid #334155',
                borderRadius: 4,
                padding: '4px 8px',
                fontSize: 12,
                outline: 'none',
                cursor: 'pointer'
              }}
            >
              <option value="all">All Inputs ({state.inputs.length})</option>
              <option value="audio">Audio Only</option>
              <option value="video">Video & Playlist</option>
              <option value="camera">Cameras & Screens</option>
              <option value="title">Titles & Clocks</option>
              <option value="other">Other Sources</option>
            </select>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <input
              type="text"
              placeholder="Search input name..."
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              style={{
                background: '#1e293b',
                color: '#f8fafc',
                border: '1px solid #334155',
                borderRadius: 4,
                padding: '4px 10px',
                fontSize: 12,
                width: 200,
                outline: 'none'
              }}
            />
            {searchTerm && (
              <button
                type="button"
                onClick={() => setSearchTerm('')}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: 2
                }}
                title="Clear search"
              >
                <IconClose size={12} />
              </button>
            )}
          </div>
        </div>

        {/* Matrix Grid Table Container */}
        <div style={{ flex: 1, overflow: 'auto', padding: '12px 14px' }}>
          {filteredInputs.length === 0 ? (
            <div
              style={{
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                justifyContent: 'center',
                height: 200,
                color: '#64748b',
                fontSize: 13
              }}
            >
              <IconVolumeMax size={32} color="#334155" style={{ marginBottom: 8 }} />
              <div>No inputs found matching current filter.</div>
            </div>
          ) : (
            <table
              style={{
                width: '100%',
                borderCollapse: 'collapse',
                fontSize: 12,
                textAlign: 'left'
              }}
            >
              <thead>
                <tr style={{ background: '#1e293b', color: '#94a3b8', borderBottom: '2px solid #334155' }}>
                  <th style={{ padding: '8px 10px', width: 36, textAlign: 'center' }}>#</th>
                  <th style={{ padding: '8px 10px' }}>Input</th>
                  <th style={{ padding: '8px 6px', width: 44, textAlign: 'center' }} title="Input Audio Mixer Cog">
                    Mixer
                  </th>
                  {ALL_AUDIO_BUSES.map((bus) => (
                    <th
                      key={bus}
                      style={{
                        padding: '8px 6px',
                        width: 58,
                        textAlign: 'center',
                        fontWeight: 700,
                        color: BUS_COLORS[bus].activeBg
                      }}
                      title={BUS_COLORS[bus].label}
                    >
                      {bus}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filteredInputs.map((input) => {
                  const index = state.inputs.findIndex((i) => i.id === input.id) + 1
                  const channel = state.audio.channels.find((c) => c.inputId === input.id)
                  const isMuted = channel?.muted || false

                  return (
                    <tr
                      key={input.id}
                      style={{
                        borderBottom: '1px solid #1e293b',
                        background: '#0f172a'
                      }}
                      onMouseEnter={(e) => (e.currentTarget.style.background = '#1e293b')}
                      onMouseLeave={(e) => (e.currentTarget.style.background = '#0f172a')}
                    >
                      <td
                        style={{
                          padding: '8px 10px',
                          textAlign: 'center',
                          color: '#64748b',
                          fontWeight: 700
                        }}
                      >
                        {index}
                      </td>
                      <td style={{ padding: '8px 10px' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                          {getInputIcon(input.kind)}
                          <span
                            style={{
                              fontWeight: 600,
                              color: isMuted ? '#94a3b8' : '#f8fafc',
                              textDecoration: isMuted ? 'line-through' : 'none'
                            }}
                            title={input.name}
                          >
                            {input.name}
                          </span>
                          {channel?.gain !== undefined && channel.gain !== 1 && (
                            <span
                              style={{
                                fontSize: 10,
                                background: '#1e293b',
                                color: '#38bdf8',
                                padding: '1px 4px',
                                borderRadius: 3
                              }}
                            >
                              {channel.gain > 1 ? '+' : ''}
                              {(20 * Math.log10(channel.gain)).toFixed(1)} dB
                            </span>
                          )}
                        </div>
                      </td>
                      <td style={{ padding: '6px 6px', textAlign: 'center' }}>
                        <button
                          type="button"
                          onClick={() => onOpenInputSettings?.(input.id)}
                          style={{
                            background: '#1e293b',
                            border: '1px solid #334155',
                            borderRadius: 4,
                            color: '#94a3b8',
                            cursor: 'pointer',
                            padding: '4px 6px',
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center'
                          }}
                          title={`Open audio settings & mixer for ${input.name}`}
                        >
                          <IconSettings size={12} />
                        </button>
                      </td>
                      {ALL_AUDIO_BUSES.map((bus) => {
                        const active = channel ? isChannelOnBus(channel, bus) : bus === 'M'
                        const colorInfo = BUS_COLORS[bus]

                        return (
                          <td key={bus} style={{ padding: '6px 6px', textAlign: 'center' }}>
                            <button
                              type="button"
                              onClick={() => dispatch({ type: 'audio/toggleBus', inputId: input.id, bus })}
                              style={{
                                width: 38,
                                height: 28,
                                borderRadius: 4,
                                border: active ? `1px solid ${colorInfo.activeBg}` : '1px solid #334155',
                                background: active ? colorInfo.activeBg : '#1e293b',
                                color: active ? colorInfo.activeText : '#64748b',
                                fontWeight: active ? 800 : 500,
                                fontSize: 11,
                                cursor: 'pointer',
                                transition: 'all 0.1s ease',
                                boxShadow: active ? `0 0 8px ${colorInfo.activeBg}44` : 'none'
                              }}
                              title={`${active ? 'Unroute' : 'Route'} ${input.name} to ${colorInfo.label}`}
                            >
                              {bus}
                            </button>
                          </td>
                        )
                      })}
                    </tr>
                  )
                })}
              </tbody>
              {/* Table Footer: Totals per bus */}
              <tfoot>
                <tr style={{ background: '#1e293b', borderTop: '2px solid #334155' }}>
                  <td colSpan={3} style={{ padding: '8px 10px', fontWeight: 700, color: '#94a3b8' }}>
                    Active Inputs per Bus:
                  </td>
                  {ALL_AUDIO_BUSES.map((bus) => (
                    <td
                      key={bus}
                      style={{
                        padding: '8px 6px',
                        textAlign: 'center',
                        fontWeight: 700,
                        color: busCounts[bus] > 0 ? BUS_COLORS[bus].activeBg : '#64748b'
                      }}
                    >
                      {busCounts[bus]}
                    </td>
                  ))}
                </tr>
              </tfoot>
            </table>
          )}
        </div>
      </div>
    </DraggableModalWindow>
  )
}
