import { useEffect, useRef, useState } from 'react'
import type { InputId, ProjectState } from '@shared/types'
import { formatDb, levelToMeter } from '@engine/audio'
import type { Action } from '../state/reducer'
import type { Engine } from '../state/useEngine'

const BUSES = ['A', 'B', 'C', 'D', 'M'] as const

/**
 * Audio mixer: one strip per input plus the master.
 *
 * Meters are driven from the WebAudio analysers in `AudioEngine`, sampled on an
 * animation frame so the display tracks real peaks rather than the model's gain
 * values (which would read full even on a silent camera).
 */
export function Mixer({
  state,
  dispatch,
  engine
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  engine: Engine
}): React.JSX.Element {
  const [peaks, setPeaks] = useState<Map<InputId, number>>(new Map())
  const engineRef = useRef(engine)
  engineRef.current = engine

  useEffect(() => {
    const events = new CustomEvent('openmix:mixer-probe')
    let raf = 0
    const sample = (): void => {
      const probe = (
        window as unknown as { __openmixAudioPeaks?: () => Map<InputId, number> }
      ).__openmixAudioPeaks
      if (probe) setPeaks(probe())
      raf = requestAnimationFrame(sample)
    }
    raf = requestAnimationFrame(sample)
    return () => {
      cancelAnimationFrame(raf)
      void events
    }
  }, [])

  const channels = state.audio.channels
  const masterLevel = Math.max(0, ...peaks.values())
  const anySolo = channels.some((channel) => channel.solo)

  return (
    <div className="mixer">
      <div className="mixer__channels">
        {channels.length === 0 && (
          <div className="mixer__empty">
            No audio channels yet. Add a camera, screen, video file or audio input to see its
            channel here.
          </div>
        )}

        {channels.map((channel) => {
          const input = state.inputs.find((i) => i.id === channel.inputId)
          const peak = peaks.get(channel.inputId) ?? 0
          const silenced = channel.muted || (anySolo && !channel.solo)
          return (
            <div
              className={`mixer__strip ${channel.solo ? 'is-solo' : ''}`}
              key={channel.inputId}
            >
              <div className="mixer__name" title={input?.name ?? channel.inputId}>
                {input?.name ?? '(closed)'}
              </div>

              <div className="mixer__meter">
                <div
                  className="mixer__meter-fill"
                  style={{
                    width: `${levelToMeter(peak) * 100}%`,
                    opacity: silenced ? 0.3 : 1
                  }}
                />
              </div>

              <input
                type="range"
                min={0}
                max={200}
                value={Math.round(channel.gain * 100)}
                disabled={state.locked}
                onChange={(event) =>
                  dispatch({
                    type: 'audio/setGain',
                    inputId: channel.inputId,
                    gain: Number(event.target.value) / 100
                  })
                }
                title={`Gain ${formatDb(channel.gain)}`}
              />

              <div
                style={{
                  textAlign: 'center',
                  fontSize: 10,
                  color: 'var(--text-faint)',
                  fontVariantNumeric: 'tabular-nums'
                }}
              >
                {formatDb(channel.gain)}
              </div>

              <div className="mixer__buttons">
                <button
                  className={channel.muted ? 'is-danger' : ''}
                  disabled={state.locked}
                  onClick={() => dispatch({ type: 'audio/toggleMute', inputId: channel.inputId })}
                  title="Mute"
                >
                  M
                </button>
                <button
                  className={channel.solo ? 'is-active' : ''}
                  disabled={state.locked}
                  onClick={() => dispatch({ type: 'audio/toggleSolo', inputId: channel.inputId })}
                  title="Solo — silences every other channel while active"
                >
                  S
                </button>
              </div>

              <select
                value={channel.bus}
                disabled={state.locked}
                onChange={(event) =>
                  dispatch({
                    type: 'audio/setBus',
                    inputId: channel.inputId,
                    bus: event.target.value as (typeof BUSES)[number]
                  })
                }
                title="Bus"
                style={{ fontSize: 10 }}
              >
                {BUSES.map((bus) => (
                  <option key={bus} value={bus}>
                    Bus {bus}
                  </option>
                ))}
              </select>

              <div className="field" style={{ gridTemplateColumns: '1fr', gap: 2, margin: 0 }}>
                <input
                  type="number"
                  min={0}
                  max={2000}
                  step={10}
                  value={channel.delayMs}
                  disabled={state.locked}
                  style={{ fontSize: 10, padding: '1px 3px' }}
                  onChange={(event) =>
                    dispatch({
                      type: 'audio/setDelay',
                      inputId: channel.inputId,
                      delayMs: Number(event.target.value)
                    })
                  }
                  title="Delay in milliseconds, for lip-sync correction"
                />
              </div>
            </div>
          )
        })}

        <div className="mixer__master">
          <div className="mixer__strip" style={{ width: '100%' }}>
            <div className="mixer__name">Master</div>
            <div className="mixer__meter">
              <div
                className="mixer__meter-fill"
                style={{ width: `${levelToMeter(masterLevel) * 100}%` }}
              />
            </div>
            <input
              type="range"
              min={0}
              max={200}
              value={Math.round(state.audio.masterGain * 100)}
              disabled={state.locked}
              onChange={(event) =>
                dispatch({ type: 'audio/masterGain', gain: Number(event.target.value) / 100 })
              }
            />
            <div
              style={{
                textAlign: 'center',
                fontSize: 10,
                color: 'var(--text-faint)',
                fontVariantNumeric: 'tabular-nums'
              }}
            >
              {formatDb(state.audio.masterGain)}
            </div>
            <button
              className={state.audio.masterMuted ? 'is-danger' : ''}
              disabled={state.locked}
              onClick={() => dispatch({ type: 'audio/masterMute' })}
              style={{ width: '100%' }}
            >
              {state.audio.masterMuted ? 'Muted' : 'Mute'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}
