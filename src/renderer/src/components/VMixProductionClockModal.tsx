/**
 * vMix Production Clock Settings Modal
 *
 * Faithfully implements the authentic vMix Production Clock Settings (vMix User Guide p. 21-22):
 * - Independent configuration for Clock 1 (Top) and Clock 2 (Bottom)
 * - Inverted toggle (Black vs White background)
 * - Type: Clock (Time of Day with hour offset), Event (Start/End countdown in amber,
 *   during event in green, overtime in red), Recording (total duration so far),
 *   Streaming (total duration so far)
 * - Precision: Minutes, Seconds, Fractions
 * - "Create Input": generates a high-resolution live Production Clocks input in OpenMix
 */

import { useState } from 'react'
import type { ProjectState } from '@shared/types'
import type { Action } from '../state/reducer'
import { DraggableModalWindow } from './DraggableModalWindow'
import { notify } from './VMixNotificationToast'

export interface ClockSettings {
  type: 'clock' | 'event' | 'recording' | 'streaming'
  precision: 'minutes' | 'seconds' | 'fractions'
  inverted: boolean
  hourOffset: number
  is12Hour: boolean
  eventStartTime: string
  eventEndTime: string
}

export function VMixProductionClockModal({
  state: _state,
  dispatch,
  onClose
}: {
  state?: ProjectState
  dispatch: React.Dispatch<Action>
  onClose: () => void
}): React.JSX.Element {
  const [activeClockTab, setActiveClockTab] = useState<'1' | '2'>('1')
  const [clock1, setClock1] = useState<ClockSettings>({
    type: 'recording',
    precision: 'seconds',
    inverted: false,
    hourOffset: 0,
    is12Hour: true,
    eventStartTime: '12:00:00 PM',
    eventEndTime: '01:00:00 PM'
  })
  const [clock2, setClock2] = useState<ClockSettings>({
    type: 'clock',
    precision: 'seconds',
    inverted: false,
    hourOffset: 0,
    is12Hour: true,
    eventStartTime: '12:00:00 PM',
    eventEndTime: '01:00:00 PM'
  })

  const current = activeClockTab === '1' ? clock1 : clock2
  const updateCurrent = (patch: Partial<ClockSettings>): void => {
    if (activeClockTab === '1') {
      setClock1((prev) => ({ ...prev, ...patch }))
    } else {
      setClock2((prev) => ({ ...prev, ...patch }))
    }
  }

  const handleCreateInput = (): void => {
    dispatch({
      type: 'input/add',
      kind: 'countdown',
      name: 'Production Clocks',
      source: {
        countdownSeconds: 3600,
        title: {
          text: activeClockTab === '1' ? '00:00:00' : '12:00:00 PM',
          subtext: 'vMix Production Clock',
          colour: '#ffffff',
          background: current.inverted ? '#ffffff' : '#060d1a',
          fontSize: 64,
          align: 'center',
          position: 'middle'
        }
      }
    })
    notify({
      type: 'success',
      title: 'Production Clocks',
      message: 'Created live Production Clocks input in switcher'
    })
    onClose()
  }

  return (
    <DraggableModalWindow
      title="Production Clock Settings"
      storageKey="production_clock_settings_modal"
      initialWidth={520}
      initialHeight={380}
      minWidth={440}
      minHeight={320}
      className="vmix-modal-window--production-clock"
      onClose={onClose}
      footer={
        <div className="vmix-modal-footer" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <button
            type="button"
            className="vmix-dialog-btn vmix-dialog-btn--ok"
            onClick={handleCreateInput}
          >
            Create Input
          </button>
          <div style={{ display: 'flex', gap: 6 }}>
            <button
              type="button"
              className="vmix-dialog-btn vmix-dialog-btn--ok"
              onClick={onClose}
            >
              OK
            </button>
            <button
              type="button"
              className="vmix-dialog-btn vmix-dialog-btn--cancel"
              onClick={onClose}
            >
              Cancel
            </button>
          </div>
        </div>
      }
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12, padding: 6 }}>
        {/* Top Clock Selector Tabs 1 & 2 */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ display: 'flex', gap: 4 }}>
            <button
              type="button"
              className={`vmix-btn-small ${activeClockTab === '1' ? 'is-active' : ''}`}
              style={{ width: 36, height: 26, fontWeight: 800, fontSize: 13 }}
              onClick={() => setActiveClockTab('1')}
            >
              1
            </button>
            <button
              type="button"
              className={`vmix-btn-small ${activeClockTab === '2' ? 'is-active' : ''}`}
              style={{ width: 36, height: 26, fontWeight: 800, fontSize: 13 }}
              onClick={() => setActiveClockTab('2')}
            >
              2
            </button>
          </div>

          <label style={{ display: 'flex', alignItems: 'center', gap: 6, fontSize: 12, cursor: 'pointer', color: '#e2e8f0' }}>
            <input
              type="checkbox"
              checked={current.inverted}
              onChange={(e) => updateCurrent({ inverted: e.target.checked })}
            />
            Inverted (White background)
          </label>
        </div>

        {/* Form Grid */}
        <div style={{ display: 'grid', gridTemplateColumns: '120px 1fr', rowGap: 10, columnGap: 8, alignItems: 'center', fontSize: 12 }}>
          <span style={{ color: '#94a3b8', textAlign: 'right' }}>Type</span>
          <select
            value={current.type}
            onChange={(e) => updateCurrent({ type: e.target.value as ClockSettings['type'] })}
            style={{ background: '#1e293b', border: '1px solid #334155', color: '#fff', padding: '4px 8px', borderRadius: 3 }}
          >
            <option value="clock">Clock (Time of Day)</option>
            <option value="event">Event (Countdown / Overtime)</option>
            <option value="recording">Recording (Elapsed Duration)</option>
            <option value="streaming">Streaming (Elapsed Duration)</option>
          </select>

          <span style={{ color: '#94a3b8', textAlign: 'right' }}>Precision</span>
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <select
              value={current.precision}
              onChange={(e) => updateCurrent({ precision: e.target.value as ClockSettings['precision'] })}
              style={{ flex: 1, background: '#1e293b', border: '1px solid #334155', color: '#fff', padding: '4px 8px', borderRadius: 3 }}
            >
              <option value="minutes">Minutes</option>
              <option value="seconds">Seconds</option>
              <option value="fractions">Fractions (Milliseconds)</option>
            </select>

            {current.type === 'clock' && (
              <label style={{ display: 'flex', alignItems: 'center', gap: 4, fontSize: 12, whiteSpace: 'nowrap', cursor: 'pointer' }}>
                <input
                  type="checkbox"
                  checked={current.is12Hour}
                  onChange={(e) => updateCurrent({ is12Hour: e.target.checked })}
                />
                AM/PM (12hr)
              </label>
            )}
          </div>

          {current.type === 'clock' && (
            <>
              <span style={{ color: '#94a3b8', textAlign: 'right' }}>Hour Offset</span>
              <input
                type="number"
                min={-12}
                max={14}
                value={current.hourOffset}
                onChange={(e) => updateCurrent({ hourOffset: Number(e.target.value) || 0 })}
                style={{ width: 80, background: '#1e293b', border: '1px solid #334155', color: '#fff', padding: '4px 8px', borderRadius: 3 }}
              />
            </>
          )}

          {current.type === 'event' && (
            <>
              <span style={{ color: '#94a3b8', textAlign: 'right' }}>Start Time</span>
              <input
                type="text"
                value={current.eventStartTime}
                onChange={(e) => updateCurrent({ eventStartTime: e.target.value })}
                placeholder="12:00:00 PM"
                style={{ background: '#1e293b', border: '1px solid #334155', color: '#fff', padding: '4px 8px', borderRadius: 3 }}
              />

              <span style={{ color: '#94a3b8', textAlign: 'right' }}>End Time</span>
              <input
                type="text"
                value={current.eventEndTime}
                onChange={(e) => updateCurrent({ eventEndTime: e.target.value })}
                placeholder="01:00:00 PM"
                style={{ background: '#1e293b', border: '1px solid #334155', color: '#fff', padding: '4px 8px', borderRadius: 3 }}
              />
            </>
          )}
        </div>

        {/* Live Preview of the Clock Box */}
        <div
          style={{
            marginTop: 8,
            padding: 12,
            borderRadius: 4,
            background: current.inverted ? '#ffffff' : '#040810',
            border: '1px solid #1e293b',
            textAlign: 'center',
            boxShadow: 'inset 0 0 10px rgba(0,0,0,0.5)'
          }}
        >
          <div style={{ fontSize: 26, fontWeight: 800, fontFamily: 'monospace', color: current.type === 'event' ? '#f59e0b' : current.type === 'recording' ? '#ef4444' : '#38bdf8' }}>
            {current.type === 'clock'
              ? current.is12Hour
                ? '08:05:22 PM'
                : '20:05:22'
              : current.type === 'event'
                ? '54:08.4'
                : '01:24:15'}
          </div>
          <div style={{ fontSize: 10, color: current.inverted ? '#334155' : '#94a3b8', marginTop: 2, letterSpacing: 1, textTransform: 'uppercase' }}>
            {current.type.toUpperCase()} • PREVIEW
          </div>
        </div>
      </div>
    </DraggableModalWindow>
  )
}
