import { useEffect, useState } from 'react'
import type { InputId, ProjectState } from '@shared/types'
import { formatDb, levelToMeter, isChannelOnBus, ALL_AUDIO_BUSES } from '@engine/audio'
import type { Action } from '../state/reducer'
import type { Engine } from '../state/useEngine'
import {
  IconClose,
  IconSettings,
  IconVolumeMax,
  IconVolumeMute,
  IconLock,
  IconUnlock,
  IconSliders,
  IconPlus
} from './icons/UntitledIcons'

export function VMixAudioMixerDock({
  state,
  dispatch,
  isOpen,
  onClose,
  onOpen,
  onOpenSettings,
  onOpenInputSettings,
  onOpenBusManager,
  width
}: {
  state: ProjectState
  dispatch: React.Dispatch<Action>
  engine: Engine
  isOpen: boolean
  onClose: () => void
  onOpen?: () => void
  onOpenSettings?: (tab?: string) => void
  onOpenInputSettings?: (inputId: InputId) => void
  onOpenBusManager?: () => void
  width?: number
}): React.JSX.Element | null {
  const [peaks, setPeaks] = useState<Map<InputId, number>>(new Map())
  const [pinned, setPinned] = useState(true)

  useEffect(() => {
    let raf = 0
    const sample = (): void => {
      const probe = (
        window as unknown as { __openmixAudioPeaks?: () => Map<InputId, number> }
      ).__openmixAudioPeaks
      if (probe) setPeaks(probe())
      raf = requestAnimationFrame(sample)
    }
    raf = requestAnimationFrame(sample)
    return () => cancelAnimationFrame(raf)
  }, [])

  const channels = state.audio.channels
  const masterPeak = Math.max(0, ...peaks.values())
  const masterMeter = levelToMeter(masterPeak)

  if (!isOpen) {
    return (
      <div
        className="vmix-mixer-dock vmix-mixer-dock--compact"
        onClick={onOpen}
        title="Audio Mixer (Hidden) — Click to expand"
      >
        <div className="vmix-mixer-dock__header vmix-mixer-dock__header--compact">
          <button
            className="vmix-unhide-btn"
            onClick={(e) => {
              e.stopPropagation()
              onOpen?.()
            }}
            title="Expand Audio Mixer"
          >
            ◀
          </button>
          <span className="vmix-compact-title">M</span>
        </div>

        <div className="vmix-compact-body">
          <div className="vmix-compact-stereo-meter">
            <div className="vmix-meter-bar">
              <div
                className="vmix-meter-fill"
                style={{
                  height: `${masterMeter * 100}%`,
                  opacity: state.audio.masterMuted ? 0.2 : 1
                }}
              />
            </div>
            <div className="vmix-meter-bar">
              <div
                className="vmix-meter-fill"
                style={{
                  height: `${masterMeter * 95}%`,
                  opacity: state.audio.masterMuted ? 0.2 : 1
                }}
              />
            </div>
            <div className="vmix-meter-scale">
              <span>+6</span>
              <span>0</span>
              <span>-6</span>
              <span>-12</span>
              <span>-20</span>
              <span>-30</span>
              <span>-∞</span>
            </div>
          </div>

          <div className="vmix-compact-db">{formatDb(state.audio.masterGain)}</div>

          <button
            className={`vmix-speaker-btn ${state.audio.masterMuted ? 'is-muted' : 'is-live'}`}
            onClick={(e) => {
              e.stopPropagation()
              dispatch({ type: 'audio/masterMute' })
            }}
            title={state.audio.masterMuted ? 'Unmute Master' : 'Mute Master'}
          >
            {state.audio.masterMuted ? <IconVolumeMute size={11} /> : <IconVolumeMax size={11} />}
          </button>
        </div>
      </div>
    )
  }

  return (
    <div
      className={`vmix-mixer-dock ${pinned ? 'is-pinned' : ''}`}
      style={{ width: width ? `${width}px` : undefined }}
    >
      {/* Top Bar of Mixer Dock */}
      <div className="vmix-mixer-dock__header">
        <button
          className={`vmix-pin-btn ${pinned ? 'is-active' : ''}`}
          onClick={() => setPinned((p) => !p)}
          title="Pin Audio Mixer"
        >
          {pinned ? <IconLock size={12} /> : <IconUnlock size={12} />}
        </button>
        <span className="vmix-mixer-dock__title">AUDIO MIXER</span>
        {onOpenBusManager && (
          <button
            className="vmix-bus-manager-btn"
            onClick={onOpenBusManager}
            title="Open Audio Bus Manager (vMix 29 Matrix)"
          >
            BUSES
          </button>
        )}
        <button className="vmix-close-btn" onClick={onClose} title="Close Mixer">
          <IconClose size={14} />
        </button>
      </div>

      <div
        className="vmix-mixer-plugin-bar"
        aria-label="Audio plugins"
      >
        <button
          className="vmix-mixer-plugin-btn"
          onClick={() => onOpenSettings?.('audio')}
          title="Open safe built-in audio processing: Voice Clean, noise gate, and channel effects"
        >
          <IconSliders size={11} />
          <span>Plugins</span>
          <span className="vmix-mixer-plugin-status">
            Voice Clean
          </span>
        </button>
        <button
          className="vmix-mixer-plugin-add"
          onClick={() => onOpenSettings?.('audio')}
          title="Add a managed plugin slot from Audio Settings. Custom code is not executed by OpenMix."
          aria-label="Add managed audio plugin slot"
        >
          <IconPlus size={11} />
        </button>
      </div>

      <div className="vmix-mixer-dock__body">
        {/* Left vertical tab: OUTPUTS */}
        <div className="vmix-mixer-side-tab vmix-mixer-side-tab--outputs">
          <span>OUTPUTS</span>
        </div>

        {/* Channels scroll container */}
        <div className="vmix-mixer-strips-wrap">
          {/* Master Channel Strip */}
          <div className="vmix-mixer-strip vmix-mixer-strip--master">
            <div className="vmix-mixer-strip__head">
              <span className="vmix-strip-accent" />
              <span className="vmix-strip-title">Master</span>
              <button
                className="vmix-strip-cog"
                title="Master Audio Settings"
                onClick={() => onOpenSettings?.('audio')}
              >
                <IconSettings size={11} />
              </button>
            </div>

            <div className="vmix-strip-controls">
              {/* Stereo Meter */}
              <div className="vmix-stereo-meter">
                <div className="vmix-meter-bar">
                  <div
                    className="vmix-meter-fill"
                    style={{
                      height: `${masterMeter * 100}%`,
                      opacity: state.audio.masterMuted ? 0.2 : 1
                    }}
                  />
                </div>
                <div className="vmix-meter-bar">
                  <div
                    className="vmix-meter-fill"
                    style={{
                      height: `${masterMeter * 95}%`,
                      opacity: state.audio.masterMuted ? 0.2 : 1
                    }}
                  />
                </div>
                <div className="vmix-meter-scale">
                  <span>+6</span>
                  <span>0</span>
                  <span>-6</span>
                  <span>-12</span>
                  <span>-20</span>
                  <span>-30</span>
                  <span>-∞</span>
                </div>
              </div>

              {/* Vertical Slider */}
              <div className="vmix-fader-wrap">
                <input
                  type="range"
                  min={0}
                  max={200}
                  value={Math.round(state.audio.masterGain * 100)}
                  disabled={state.locked}
                  onChange={(e) =>
                    dispatch({
                      type: 'audio/masterGain',
                      gain: Number(e.target.value) / 100
                    })
                  }
                  className="vmix-vertical-fader"
                  title={`Master Gain: ${formatDb(state.audio.masterGain)}`}
                />
              </div>
            </div>

            <div className="vmix-strip-db">{formatDb(state.audio.masterGain)}</div>

            {/* Bottom Buttons */}
            <div className="vmix-strip-actions">
              <button
                className={`vmix-speaker-btn ${state.audio.masterMuted ? 'is-muted' : 'is-live'}`}
                onClick={() => dispatch({ type: 'audio/masterMute' })}
                title={state.audio.masterMuted ? 'Unmute Master' : 'Mute Master'}
              >
                {state.audio.masterMuted ? <IconVolumeMute size={12} /> : <IconVolumeMax size={12} />}
              </button>
              <button
                className="vmix-headphone-btn is-active"
                title="Headphone Monitor"
              >
                <IconVolumeMax size={11} />
              </button>
            </div>
          </div>

          {/* Individual Input Audio Channels */}
          {channels.map((channel) => {
            const input = state.inputs.find((i) => i.id === channel.inputId)
            const peak = peaks.get(channel.inputId) ?? 0
            const meter = levelToMeter(peak)
            const isSilenced = channel.muted

            return (
              <div
                key={channel.inputId}
                className={`vmix-mixer-strip ${channel.solo ? 'is-solo' : ''}`}
              >
                <div className="vmix-mixer-strip__head">
                  <span className="vmix-strip-title" title={input?.name ?? channel.inputId}>
                    {input?.name ?? '(Input)'}
                  </span>
                  <button
                    className="vmix-strip-cog"
                    onClick={() => onOpenInputSettings?.(channel.inputId)}
                    title={`Open settings for ${input?.name ?? channel.inputId}`}
                  >
                    <IconSettings size={11} />
                  </button>
                </div>

                <div className="vmix-strip-controls">
                  <div className="vmix-stereo-meter">
                    <div className="vmix-meter-bar">
                      <div
                        className="vmix-meter-fill"
                        style={{
                          height: `${meter * 100}%`,
                          opacity: isSilenced ? 0.2 : 1
                        }}
                      />
                    </div>
                    <div className="vmix-meter-bar">
                      <div
                        className="vmix-meter-fill"
                        style={{
                          height: `${meter * 90}%`,
                          opacity: isSilenced ? 0.2 : 1
                        }}
                      />
                    </div>
                  </div>

                  <div className="vmix-fader-wrap">
                    <input
                      type="range"
                      min={0}
                      max={200}
                      value={Math.round(channel.gain * 100)}
                      disabled={state.locked}
                      onChange={(e) =>
                        dispatch({
                          type: 'audio/setGain',
                          inputId: channel.inputId,
                          gain: Number(e.target.value) / 100
                        })
                      }
                      className="vmix-vertical-fader"
                      title={`Gain: ${formatDb(channel.gain)}`}
                    />
                  </div>
                </div>

                <div className="vmix-strip-db">{formatDb(channel.gain)}</div>

                {/* Bus assignment buttons (vMix Audio Mixer: M, A-G) */}
                <div
                  className="vmix-strip-bus-group"
                  style={{
                    display: 'grid',
                    gridTemplateColumns: 'repeat(4, 1fr)',
                    gap: 2,
                    padding: '2px 0'
                  }}
                >
                  {ALL_AUDIO_BUSES.map((bus) => {
                    const active = isChannelOnBus(channel, bus)
                    return (
                      <button
                        key={bus}
                        className={`vmix-bus-btn ${active ? 'is-active' : ''}`}
                        onClick={() =>
                          dispatch({
                            type: 'audio/toggleBus',
                            inputId: channel.inputId,
                            bus
                          })
                        }
                        title={`${active ? 'Unroute from' : 'Route to'} Bus ${bus}`}
                        style={{
                          padding: '2px 0',
                          fontSize: 9.5,
                          fontWeight: active ? 800 : 500,
                          background: active ? (bus === 'M' ? '#eab308' : '#0284c7') : undefined,
                          color: active ? (bus === 'M' ? '#000000' : '#ffffff') : undefined
                        }}
                      >
                        {bus}
                      </button>
                    )
                  })}
                </div>

                <div className="vmix-strip-actions">
                  <button
                    className={`vmix-speaker-btn ${channel.muted || channel.afvMuted ? 'is-muted' : 'is-live'}`}
                    onClick={() =>
                      dispatch({ type: 'audio/toggleMute', inputId: channel.inputId })
                    }
                    title={
                      channel.muted
                        ? 'Muted (manual) — click to unmute'
                        : channel.afvMuted
                          ? 'Silent while off air (AFV) — click to mute manually'
                          : 'Mute'
                    }
                  >
                    {channel.muted || channel.afvMuted ? (
                      <IconVolumeMute size={12} />
                    ) : (
                      <IconVolumeMax size={12} />
                    )}
                  </button>
                  <button
                    className={`vmix-afv-btn ${channel.afv ? 'is-active' : ''}`}
                    onClick={() =>
                      dispatch({ type: 'audio/toggleAfv', inputId: channel.inputId })
                    }
                    title="Audio Follow Video (auto-unmute when Live on Program)"
                  >
                    AFV
                  </button>
                  <button
                    className={`vmix-solo-btn ${channel.solo ? 'is-active' : ''}`}
                    onClick={() =>
                      dispatch({ type: 'audio/toggleSolo', inputId: channel.inputId })
                    }
                    title="Solo"
                  >
                    S
                  </button>
                </div>
              </div>
            )
          })}
        </div>

        {/* Right vertical tab: INPUTS */}
        <div className="vmix-mixer-side-tab vmix-mixer-side-tab--inputs">
          <span>INPUTS</span>
        </div>
      </div>
    </div>
  )
}
